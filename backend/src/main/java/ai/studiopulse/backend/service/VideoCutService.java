package ai.studiopulse.backend.service;

import ai.studiopulse.backend.dto.ShortsQueueDtos.AiEditPlanDto;
import ai.studiopulse.backend.dto.ShortsQueueDtos.TimedCaptionBeatDto;
import ai.studiopulse.backend.exception.BadRequestException;
import ai.studiopulse.backend.security.UploadSecurityValidator;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.TimeUnit;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Stream;

@Slf4j
@Service
public class VideoCutService {

    private static final Pattern RANGE_PATTERN = Pattern.compile(
        "(\\d{1,2}):(\\d{2})\\s*[-–—to]+\\s*(\\d{1,2}):(\\d{2})"
    );
    private static final int MAX_CUT_DURATION_SECONDS = 58;
    private static final int MAX_MIX_DURATION_SECONDS = 90;
    private static final int MAX_MIX_SEGMENTS = 8;
    private static final double MIX_FADE_SECONDS = 0.08;
    private static final double MIX_AUDIO_FADE_SECONDS = 0.06;
    private static final ThreadLocal<Boolean> PRESERVE_ORIGINAL_FORMAT = ThreadLocal.withInitial(() -> false);

    public interface CommandRunner {
        CommandResult run(List<String> command, Duration timeout) throws IOException, InterruptedException;
    }

    public record CommandResult(int exitCode, String output) {}

    public record CutTimeWindow(int startSeconds, int endSeconds, String startMmSs, String endMmSs) {
        public int durationSeconds() {
            return Math.max(5, endSeconds - startSeconds);
        }
    }

    private final Path clipsDirectory;
    private final CommandRunner commandRunner;
    private final String customFfmpegPath;
    private final String customYtDlpPath;
    private final String ytDlpPoToken;
    private final String ytDlpCookiesFromBrowser;

    public VideoCutService() {
        this("", "");
    }

    @Autowired
    public VideoCutService(
        @Value("${ytdlp.po-token:${YTDLP_PO_TOKEN:}}") String ytDlpPoToken,
        @Value("${ytdlp.cookies-from-browser:${YTDLP_COOKIES_FROM_BROWSER:}}") String ytDlpCookiesFromBrowser
    ) {
        this(Path.of("data", "shorts-clips").toAbsolutePath(), VideoCutService::executeProcess, null, null, ytDlpPoToken, ytDlpCookiesFromBrowser);
    }

    VideoCutService(
        Path clipsDirectory,
        CommandRunner commandRunner,
        String customFfmpegPath,
        String customYtDlpPath
    ) {
        this(clipsDirectory, commandRunner, customFfmpegPath, customYtDlpPath, "", "");
    }

    VideoCutService(
        Path clipsDirectory,
        CommandRunner commandRunner,
        String customFfmpegPath,
        String customYtDlpPath,
        String ytDlpPoToken
    ) {
        this(clipsDirectory, commandRunner, customFfmpegPath, customYtDlpPath, ytDlpPoToken, "");
    }

    VideoCutService(
        Path clipsDirectory,
        CommandRunner commandRunner,
        String customFfmpegPath,
        String customYtDlpPath,
        String ytDlpPoToken,
        String ytDlpCookiesFromBrowser
    ) {
        this.clipsDirectory = clipsDirectory;
        this.commandRunner = commandRunner;
        this.customFfmpegPath = customFfmpegPath;
        this.customYtDlpPath = customYtDlpPath;
        this.ytDlpPoToken = ytDlpPoToken;
        this.ytDlpCookiesFromBrowser = ytDlpCookiesFromBrowser;
    }

    public Path cutYoutubeClipToShort(
        UUID shortId,
        String sourceVideoId,
        String clipTimeRange,
        String onScreenText
    ) {
        return cutYoutubeClipToShort(shortId, sourceVideoId, clipTimeRange, onScreenText, null);
    }

    /**
     * Cuts and enhances a queued Short directly from its YouTube source, optionally applying
     * an AI Edit Plan (motion curve, color grade, ASS kinetic captions, retention bar, and audio boost).
     */
    public Path cutYoutubeClipToShort(
        UUID shortId,
        String sourceVideoId,
        String clipTimeRange,
        String onScreenText,
        AiEditPlanDto editPlan
    ) {
        return cutYoutubeClipToShort(shortId, sourceVideoId, clipTimeRange, onScreenText, editPlan, false);
    }

    public Path cutYoutubeClipToShort(
        UUID shortId,
        String sourceVideoId,
        String clipTimeRange,
        String onScreenText,
        AiEditPlanDto editPlan,
        boolean preserveOriginalFormat
    ) {
        PRESERVE_ORIGINAL_FORMAT.set(preserveOriginalFormat);
        try {
            return cutYoutubeClipToShortInternal(shortId, sourceVideoId, clipTimeRange, onScreenText, editPlan);
        } finally {
            PRESERVE_ORIGINAL_FORMAT.remove();
        }
    }

    private Path cutYoutubeClipToShortInternal(
        UUID shortId,
        String sourceVideoId,
        String clipTimeRange,
        String onScreenText,
        AiEditPlanDto editPlan
    ) {
        if (sourceVideoId == null || !sourceVideoId.matches("^[A-Za-z0-9_-]{6,15}$")) {
            throw new BadRequestException("Invalid source YouTube video ID");
        }
        String ffmpeg = resolveFfmpegExecutable()
            .orElseThrow(() -> new BadRequestException("FFmpeg binary not found on server for automatic video cutting"));
        String ytDlp = resolveYtDlpExecutable()
            .orElseThrow(() -> new BadRequestException("yt-dlp binary not found on server for automatic video download"));

        List<CutTimeWindow> windows = parseTimeWindows(clipTimeRange);
        ensureDirectory();

        String runToken = shortId + "_" + UUID.randomUUID().toString().substring(0, 8);
        Path outputClip = clipsDirectory.resolve(shortId + ".mp4");
        Path rawClip = clipsDirectory.resolve(shortId + "_raw.mp4");
        Path stagedOutput = clipsDirectory.resolve(runToken + "_out.mp4");
        List<Path> tempFiles = new ArrayList<>();
        tempFiles.add(stagedOutput);
        try {
            if (windows.size() == 1) {
                CutTimeWindow single = windows.getFirst();
                Path tempSource = clipsDirectory.resolve(runToken + "_src.mp4");
                tempFiles.add(tempSource);
                boolean needsLocalSeek = downloadYoutubeSection(
                    ytDlp,
                    ffmpeg,
                    sourceVideoId,
                    single,
                    clipsDirectory.resolve(runToken + "_src.%(ext)s"),
                    tempSource
                );
                int encodeStartSec = needsLocalSeek ? single.startSeconds() : -1;
                if (editPlan != null) {
                    encodeRawVerticalBase(ffmpeg, tempSource, rawClip, encodeStartSec, single.durationSeconds());
                    renderAiEnhancedShort(ffmpeg, runToken, rawClip, stagedOutput, single.durationSeconds(), editPlan, onScreenText, false, tempFiles);
                } else {
                    encodeVerticalShort(
                        ffmpeg,
                        tempSource,
                        stagedOutput,
                        encodeStartSec,
                        single.durationSeconds(),
                        onScreenText,
                        false,
                        false
                    );
                }
                Files.move(stagedOutput, outputClip, java.nio.file.StandardCopyOption.REPLACE_EXISTING);
                return outputClip;
            }

            List<Path> partOutputs = new ArrayList<>();
            List<Integer> partDurations = new ArrayList<>();
            Path reusableFullSource = null;
            for (int i = 0; i < windows.size(); i++) {
                CutTimeWindow partWindow = windows.get(i);
                Path encodedPart = clipsDirectory.resolve(runToken + "_p" + i + ".mp4");
                tempFiles.add(encodedPart);

                Path segmentInput;
                int encodeStartSec;
                if (reusableFullSource != null) {
                    segmentInput = reusableFullSource;
                    encodeStartSec = partWindow.startSeconds();
                } else {
                    Path rawPart = clipsDirectory.resolve(runToken + "_p" + i + "_src.mp4");
                    tempFiles.add(rawPart);
                    boolean downloadedFull = downloadYoutubeSection(
                        ytDlp,
                        ffmpeg,
                        sourceVideoId,
                        partWindow,
                        clipsDirectory.resolve(runToken + "_p" + i + "_src.%(ext)s"),
                        rawPart
                    );
                    segmentInput = rawPart;
                    encodeStartSec = downloadedFull ? partWindow.startSeconds() : -1;
                    if (downloadedFull) {
                        reusableFullSource = rawPart;
                    }
                }

                if (editPlan != null) {
                    encodeRawVerticalBase(ffmpeg, segmentInput, encodedPart, encodeStartSec, partWindow.durationSeconds());
                } else {
                    String partOverlay = i == 0 ? onScreenText : "";
                    encodeVerticalShort(
                        ffmpeg,
                        segmentInput,
                        encodedPart,
                        encodeStartSec,
                        partWindow.durationSeconds(),
                        partOverlay,
                        i > 0,
                        i < windows.size() - 1
                    );
                }
                partOutputs.add(encodedPart);
                partDurations.add(partWindow.durationSeconds());
            }
            if (editPlan != null) {
                int combinedDur = mergePartsWithTransitions(ffmpeg, runToken, partOutputs, partDurations, rawClip, editPlan, tempFiles);
                renderAiEnhancedShort(ffmpeg, runToken, rawClip, stagedOutput, combinedDur, editPlan, onScreenText, false, tempFiles);
            } else {
                concatenateNormalizedParts(ffmpeg, runToken, partOutputs, stagedOutput, tempFiles);
            }
            Files.move(stagedOutput, outputClip, java.nio.file.StandardCopyOption.REPLACE_EXISTING);
            return outputClip;
        } catch (BadRequestException bre) {
            deleteQuietly(rawClip);
            throw bre;
        } catch (Exception ex) {
            deleteQuietly(rawClip);
            throw new IllegalStateException("Automatic Short video cut failed: " + ex.getMessage(), ex);
        } finally {
            tempFiles.forEach(VideoCutService::deleteQuietly);
            cleanupRunTokenFiles(runToken);
        }
    }

    public byte[] downloadFullYoutubeShortMp4(String videoId) {
        if (videoId == null || !videoId.matches("^[A-Za-z0-9_-]{6,15}$")) {
            throw new BadRequestException("Invalid YouTube Short video ID");
        }
        String ffmpeg = resolveFfmpegExecutable()
            .orElseThrow(() -> new BadRequestException("FFmpeg binary not found on server for Short download"));
        String ytDlp = resolveYtDlpExecutable()
            .orElseThrow(() -> new BadRequestException("yt-dlp binary not found on server for Short download"));
        ensureDirectory();

        String runToken = "ig_" + videoId + "_" + UUID.randomUUID().toString().substring(0, 8);
        Path templatePath = clipsDirectory.resolve(runToken + ".%(ext)s");
        Path downloadedMp4 = clipsDirectory.resolve(runToken + ".mp4");
        Path normalizedMp4 = clipsDirectory.resolve(runToken + "_reel.mp4");
        List<Path> tempFiles = List.of(downloadedMp4, normalizedMp4);
        String shortsUrl = "https://www.youtube.com/shorts/" + videoId;
        try {
            List<String> cmd = new ArrayList<>();
            cmd.add(ytDlp);
            cmd.add("--ffmpeg-location");
            cmd.add(ffmpeg);
            resolveNodeExecutable().ifPresent(nodeBin -> {
                cmd.add("--js-runtimes");
                cmd.add("node:" + nodeBin);
            });
            appendYtDlpPoTokenArgs(cmd);
            cmd.add("-f");
            cmd.add("bv*+ba/b");
            cmd.add("--merge-output-format");
            cmd.add("mp4");
            cmd.add("--no-playlist");
            cmd.add("--no-warnings");
            cmd.add("--force-overwrites");
            cmd.add("--no-continue");
            cmd.add("--extractor-args");
            cmd.add("youtube:player_client=android_vr,tv,web");
            cmd.add("-o");
            cmd.add(templatePath.toString());
            cmd.add(shortsUrl);

            CommandResult dlRes = commandRunner.run(cmd, Duration.ofSeconds(180));
            if (dlRes.exitCode() != 0 || !Files.exists(downloadedMp4)) {
                String rawOut = dlRes.output() != null ? dlRes.output() : "";
                String lowerOut = rawOut.toLowerCase(Locale.ROOT);
                if (lowerOut.contains("sign in to confirm") || lowerOut.contains("not a bot") || lowerOut.contains("use --cookies")) {
                    throw new BadRequestException(
                        "YouTube requires viewer verification to download this Short on the server. Attach your local .mp4 file below to upload directly to Instagram Reels."
                    );
                }
                if (lowerOut.contains("http error 429") || lowerOut.contains("too many requests")) {
                    throw new BadRequestException(
                        "YouTube temporarily rate-limited server downloads (HTTP 429). Wait a few minutes or attach your local .mp4 file."
                    );
                }
                if (isHttp403(rawOut)) {
                    throw new BadRequestException(
                        "YouTube denied server-side Short download (HTTP 403). Attach your local .mp4 file to upload directly to Instagram Reels."
                    );
                }
                throw new BadRequestException("Unable to fetch YouTube Short MP4: " + safeYtDlpOutput(rawOut));
            }

            List<String> normCmd = List.of(
                ffmpeg,
                "-y",
                "-i", downloadedMp4.toString(),
                "-c:v", "libx264",
                "-preset", "fast",
                "-crf", "22",
                "-pix_fmt", "yuv420p",
                "-c:a", "aac",
                "-b:a", "128k",
                "-movflags", "+faststart",
                normalizedMp4.toString()
            );
            CommandResult normRes = commandRunner.run(normCmd, Duration.ofSeconds(120));
            Path finalFile = (normRes.exitCode() == 0 && Files.exists(normalizedMp4)) ? normalizedMp4 : downloadedMp4;
            byte[] bytes = Files.readAllBytes(finalFile);
            UploadSecurityValidator.validateVideoPayload(bytes, "video/mp4", UploadSecurityValidator.MAX_VIDEO_UPLOAD_BYTES);
            return bytes;
        } catch (BadRequestException bre) {
            throw bre;
        } catch (Exception ex) {
            throw new BadRequestException("Failed to prepare YouTube Short for Instagram upload: " + ex.getMessage());
        } finally {
            tempFiles.forEach(VideoCutService::deleteQuietly);
        }
    }

    public Path cutUploadedSourceToShort(
        UUID shortId,
        byte[] sourceVideoBytes,
        String clipTimeRange,
        String onScreenText
    ) {
        return cutUploadedSourceToShort(shortId, sourceVideoBytes, clipTimeRange, onScreenText, null);
    }

    /**
     * Cuts and enhances a queued Short from a user-uploaded source video file.
     */
    public Path cutUploadedSourceToShort(
        UUID shortId,
        byte[] sourceVideoBytes,
        String clipTimeRange,
        String onScreenText,
        AiEditPlanDto editPlan
    ) {
        if (sourceVideoBytes == null || sourceVideoBytes.length == 0) {
            throw new BadRequestException("Uploaded long video clip is empty");
        }
        String ffmpeg = resolveFfmpegExecutable()
            .orElseThrow(() -> new BadRequestException("FFmpeg binary not found on server for automatic video cutting"));

        List<CutTimeWindow> windows = parseTimeWindows(clipTimeRange);
        ensureDirectory();

        String runToken = shortId + "_" + UUID.randomUUID().toString().substring(0, 8);
        Path tempSource = clipsDirectory.resolve(runToken + "_upload.mp4");
        Path outputClip = clipsDirectory.resolve(shortId + ".mp4");
        Path rawClip = clipsDirectory.resolve(shortId + "_raw.mp4");
        Path stagedOutput = clipsDirectory.resolve(runToken + "_out.mp4");
        List<Path> tempFiles = new ArrayList<>();
        tempFiles.add(tempSource);
        tempFiles.add(stagedOutput);
        try {
            Files.write(tempSource, sourceVideoBytes);

            if (windows.size() == 1) {
                CutTimeWindow window = windows.getFirst();
                if (editPlan != null) {
                    encodeRawVerticalBase(ffmpeg, tempSource, rawClip, window.startSeconds(), window.durationSeconds());
                    renderAiEnhancedShort(ffmpeg, runToken, rawClip, stagedOutput, window.durationSeconds(), editPlan, onScreenText, false, tempFiles);
                } else {
                    encodeVerticalShort(
                        ffmpeg,
                        tempSource,
                        stagedOutput,
                        window.startSeconds(),
                        window.durationSeconds(),
                        onScreenText,
                        false,
                        false
                    );
                }
                Files.move(stagedOutput, outputClip, java.nio.file.StandardCopyOption.REPLACE_EXISTING);
                return outputClip;
            }

            List<Path> partOutputs = new ArrayList<>();
            List<Integer> partDurations = new ArrayList<>();
            for (int i = 0; i < windows.size(); i++) {
                CutTimeWindow window = windows.get(i);
                Path encodedPart = clipsDirectory.resolve(runToken + "_up" + i + ".mp4");
                tempFiles.add(encodedPart);
                if (editPlan != null) {
                    encodeRawVerticalBase(ffmpeg, tempSource, encodedPart, window.startSeconds(), window.durationSeconds());
                } else {
                    String partOverlay = i == 0 ? onScreenText : "";
                    encodeVerticalShort(
                        ffmpeg,
                        tempSource,
                        encodedPart,
                        window.startSeconds(),
                        window.durationSeconds(),
                        partOverlay,
                        i > 0,
                        i < windows.size() - 1
                    );
                }
                partOutputs.add(encodedPart);
                partDurations.add(window.durationSeconds());
            }
            if (editPlan != null) {
                int combinedDur = mergePartsWithTransitions(ffmpeg, runToken, partOutputs, partDurations, rawClip, editPlan, tempFiles);
                renderAiEnhancedShort(ffmpeg, runToken, rawClip, stagedOutput, combinedDur, editPlan, onScreenText, false, tempFiles);
            } else {
                concatenateNormalizedParts(ffmpeg, runToken, partOutputs, stagedOutput, tempFiles);
            }
            Files.move(stagedOutput, outputClip, java.nio.file.StandardCopyOption.REPLACE_EXISTING);
            return outputClip;
        } catch (BadRequestException bre) {
            deleteQuietly(rawClip);
            throw bre;
        } catch (Exception ex) {
            deleteQuietly(rawClip);
            throw new IllegalStateException("Local video trim failed: " + ex.getMessage(), ex);
        } finally {
            tempFiles.forEach(VideoCutService::deleteQuietly);
            cleanupRunTokenFiles(runToken);
        }
    }

    /**
     * Re-renders an existing cut Short (preferring preserved raw base) with updated AI post-production.
     */
    public Optional<Path> enhanceExistingClip(
        UUID shortId,
        Path currentClipPath,
        int durationSeconds,
        String onScreenText,
        AiEditPlanDto editPlan
    ) {
        if (shortId == null || editPlan == null) {
            return Optional.empty();
        }
        Optional<String> ffmpegOpt = resolveFfmpegExecutable();
        if (ffmpegOpt.isEmpty()) {
            return Optional.empty();
        }
        ensureDirectory();
        Path rawClip = clipsDirectory.resolve(shortId + "_raw.mp4");
        Path outputClip = clipsDirectory.resolve(shortId + ".mp4");
        boolean usingLegacyOutputAsInput = !Files.isRegularFile(rawClip);
        Path sourceInput = !usingLegacyOutputAsInput
            ? rawClip
            : (currentClipPath != null && Files.isRegularFile(currentClipPath) ? currentClipPath : outputClip);
        if (!Files.isRegularFile(sourceInput)) {
            return Optional.empty();
        }

        String runToken = shortId + "_enh_" + UUID.randomUUID().toString().substring(0, 8);
        Path stagedOutput = clipsDirectory.resolve(runToken + "_out.mp4");
        List<Path> tempFiles = new ArrayList<>();
        tempFiles.add(stagedOutput);
        try {
            if (usingLegacyOutputAsInput) {
                Files.copy(sourceInput, rawClip, java.nio.file.StandardCopyOption.REPLACE_EXISTING);
                sourceInput = rawClip;
            }
            renderAiEnhancedShort(
                ffmpegOpt.get(),
                runToken,
                sourceInput,
                stagedOutput,
                Math.max(6, durationSeconds),
                editPlan,
                onScreenText,
                usingLegacyOutputAsInput,
                tempFiles
            );
            Files.move(stagedOutput, outputClip, java.nio.file.StandardCopyOption.REPLACE_EXISTING);
            return Optional.of(outputClip);
        } catch (Exception ex) {
            log.warn("Local AI clip enhancement failed for {}: {}", shortId, ex.getMessage());
            return Optional.empty();
        } finally {
            tempFiles.forEach(VideoCutService::deleteQuietly);
        }
    }

    public boolean hasLocalClipSource(UUID shortId, String cutClipPath) {
        if (shortId == null) return false;
        if (Files.isRegularFile(clipsDirectory.resolve(shortId + "_raw.mp4"))) {
            return true;
        }
        if (cutClipPath != null && !cutClipPath.isBlank()) {
            try {
                Path safe = UploadSecurityValidator.resolveContainedPath(clipsDirectory, cutClipPath);
                if (Files.isRegularFile(safe)) return true;
            } catch (Exception ignored) {
                // ignore invalid path
            }
        }
        return Files.isRegularFile(clipsDirectory.resolve(shortId + ".mp4"));
    }

    public Path getClipsDirectory() {
        return clipsDirectory.toAbsolutePath().normalize();
    }

    public void deleteClipIfExists(String pathText) {
        if (pathText == null || pathText.isBlank()) return;
        try {
            Path safePath = UploadSecurityValidator.resolveContainedPath(clipsDirectory, pathText);
            Files.deleteIfExists(safePath);
            String fileName = safePath.getFileName() != null ? safePath.getFileName().toString() : "";
            if (fileName.endsWith(".mp4")) {
                String stem = fileName.substring(0, fileName.length() - 4);
                Files.deleteIfExists(safePath.resolveSibling(stem + "_raw.mp4"));
            }
        } catch (Exception ignored) {
            // Best-effort cleanup
        }
    }

    private boolean downloadYoutubeSection(
        String ytDlp,
        String ffmpeg,
        String sourceVideoId,
        CutTimeWindow window,
        Path templatePath,
        Path expectedMp4
    ) throws IOException, InterruptedException {
        deleteQuietly(expectedMp4);
        String watchUrl = "https://www.youtube.com/watch?v=" + sourceVideoId;
        List<String> dlCmd = new ArrayList<>();
        dlCmd.add(ytDlp);
        dlCmd.add("--ffmpeg-location");
        dlCmd.add(ffmpeg);
        resolveNodeExecutable().ifPresent(nodeBin -> {
            dlCmd.add("--js-runtimes");
            dlCmd.add("node:" + nodeBin);
        });
        appendYtDlpPoTokenArgs(dlCmd);
        dlCmd.add("--download-sections");
        dlCmd.add("*" + window.startMmSs() + "-" + window.endMmSs());
        dlCmd.add("--force-keyframes-at-cuts");
        dlCmd.add("-f");
        dlCmd.add("bv*+ba/b");
        dlCmd.add("--merge-output-format");
        dlCmd.add("mp4");
        dlCmd.add("--no-playlist");
        dlCmd.add("--no-warnings");
        dlCmd.add("-o");
        dlCmd.add(templatePath.toString());
        dlCmd.add(watchUrl);

        boolean usedFullFallback = false;
        CommandResult dlRes = commandRunner.run(dlCmd, Duration.ofSeconds(300));
        if ((dlRes.exitCode() != 0 || !Files.exists(expectedMp4)) && isHttp403(dlRes.output())) {
            log.warn("YouTube returned HTTP 403 for FFmpeg section download; retrying once via native yt-dlp stream");
            deleteQuietly(expectedMp4);
            List<String> retryCommand = new ArrayList<>();
            retryCommand.add(ytDlp);
            retryCommand.add("--ffmpeg-location");
            retryCommand.add(ffmpeg);
            resolveNodeExecutable().ifPresent(nodeBin -> {
                retryCommand.add("--js-runtimes");
                retryCommand.add("node:" + nodeBin);
            });
            appendYtDlpPoTokenArgs(retryCommand);
            retryCommand.add("-f");
            retryCommand.add("b[height<=720][ext=mp4]/bv*[height<=720][ext=mp4]+ba[ext=m4a]/b[ext=mp4]/b");
            retryCommand.add("--merge-output-format");
            retryCommand.add("mp4");
            retryCommand.add("--no-playlist");
            retryCommand.add("--no-warnings");
            retryCommand.add("--force-overwrites");
            retryCommand.add("--no-continue");
            retryCommand.add("--extractor-args");
            retryCommand.add("youtube:player_client=android_vr,tv,web");
            retryCommand.add("-o");
            retryCommand.add(templatePath.toString());
            retryCommand.add(watchUrl);

            dlRes = commandRunner.run(retryCommand, Duration.ofSeconds(180));
            usedFullFallback = dlRes.exitCode() == 0 && Files.exists(expectedMp4);
        }
        if (dlRes.exitCode() != 0 || !Files.exists(expectedMp4)) {
            String rawOut = dlRes.output() != null ? dlRes.output() : "";
            String lowerOut = rawOut.toLowerCase(Locale.ROOT);
            if (lowerOut.contains("sign in to confirm") || lowerOut.contains("not a bot") || lowerOut.contains("use --cookies")) {
                throw new IllegalStateException(
                    "YouTube requires viewer verification to download this video on the server. Upload your original local video file (.mp4/.mov) using 'Cut from Local Video' to generate the 9:16 clip directly, or preview the timestamped parts in the browser."
                );
            }
            if (lowerOut.contains("http error 429") || lowerOut.contains("too many requests")) {
                throw new IllegalStateException(
                    "YouTube temporarily rate-limited server download requests (HTTP 429). Wait a few minutes before retrying, or use 'Cut from Local Video' with your original file."
                );
            }
            if (isHttp403(rawOut)) {
                throw new IllegalStateException(
                    "YouTube denied the server-side segment request with HTTP 403 after one retry. Try again later, or use 'Cut from Local Video' with the original file."
                );
            }
            throw new IllegalStateException(
                "Unable to fetch video segment via yt-dlp: " + safeYtDlpOutput(rawOut)
            );
        }
        return usedFullFallback;
    }

    private void encodeVerticalShort(
        String ffmpeg,
        Path input,
        Path output,
        int startSeconds,
        int maxDurationSec,
        String onScreenText,
        boolean fadeIn,
        boolean fadeOut
    ) throws IOException, InterruptedException {
        Path overlayTextFile = null;
        try {
            Optional<Path> fontPath = resolveOverlayFont();
            if (fontPath.isPresent() && onScreenText != null && !onScreenText.isBlank()) {
                overlayTextFile = Files.createTempFile(clipsDirectory, "sp_overlay_", ".txt");
                String cleanedOverlay = onScreenText.trim()
                    .replace('\r', ' ')
                    .replace('\n', ' ')
                    .replaceAll("\\s+", " ")
                    .toUpperCase(Locale.ROOT);
                Files.writeString(overlayTextFile, cleanedOverlay, StandardCharsets.UTF_8);
            }
            List<String> withTextCmd = buildFfmpegTrimAndCropCommand(
                ffmpeg, input, output, startSeconds, maxDurationSec, overlayTextFile, fontPath.orElse(null), fadeIn, fadeOut
            );
            CommandResult res = commandRunner.run(withTextCmd, Duration.ofSeconds(120));
            if (res.exitCode() == 0 && Files.exists(output)) {
                return;
            }
            // Fallback cleanly without drawtext if font rendering is unavailable on host
            List<String> cleanCmd = buildFfmpegTrimAndCropCommand(
                ffmpeg, input, output, startSeconds, maxDurationSec, null, null, fadeIn, fadeOut
            );
            CommandResult fallbackRes = commandRunner.run(cleanCmd, Duration.ofSeconds(120));
            if (fallbackRes.exitCode() != 0 || !Files.exists(output)) {
                throw new IllegalStateException("FFmpeg vertical encode failed: " + tailOutput(fallbackRes.output()));
            }
        } finally {
            deleteQuietly(overlayTextFile);
        }
    }

    private void concatenateNormalizedParts(
        String ffmpeg,
        String runToken,
        List<Path> parts,
        Path outputClip,
        List<Path> tempFiles
    ) throws IOException, InterruptedException {
        Path concatManifest = clipsDirectory.resolve(runToken + "_concat.txt");
        tempFiles.add(concatManifest);
        StringBuilder manifestBody = new StringBuilder();
        for (Path part : parts) {
            String safePath = part.toAbsolutePath().toString().replace("'", "'\\''");
            manifestBody.append("file '").append(safePath).append("'\n");
        }
        Files.writeString(concatManifest, manifestBody.toString(), StandardCharsets.UTF_8);

        List<String> cmd = List.of(
            ffmpeg,
            "-y",
            "-fflags", "+genpts",
            "-f", "concat",
            "-safe", "0",
            "-i", concatManifest.toString(),
            "-c:v", "copy",
            "-c:a", "aac",
            "-b:a", "128k",
            "-movflags", "+faststart",
            outputClip.toString()
        );
        CommandResult res = commandRunner.run(cmd, Duration.ofSeconds(120));
        if (res.exitCode() != 0 || !Files.exists(outputClip)) {
            throw new IllegalStateException("FFmpeg mix short concat failed: " + tailOutput(res.output()));
        }
    }

    private List<String> buildFfmpegTrimAndCropCommand(
        String ffmpeg,
        Path input,
        Path output,
        int startSeconds,
        int durationSeconds,
        Path overlayTextFile,
        Path fontPath,
        boolean fadeIn,
        boolean fadeOut
    ) {
        StringBuilder filter = new StringBuilder(
            Boolean.TRUE.equals(PRESERVE_ORIGINAL_FORMAT.get())
                ? "scale=trunc(iw/2)*2:trunc(ih/2)*2:flags=lanczos,setsar=1,unsharp=5:5:0.45:5:5:0.0"
                : "crop='min(iw,ih*9/16)':'min(ih,iw*16/9)':'(iw-ow)/2':'(ih-oh)/2',scale=1080:1920:flags=lanczos,setsar=1,fps=30,unsharp=5:5:0.45:5:5:0.0"
        );
        if (fontPath != null && overlayTextFile != null) {
            filter.append(",drawtext=fontfile='")
                .append(escapeFilterPath(fontPath.toString()))
                .append("':textfile='")
                .append(escapeFilterPath(overlayTextFile.toString()))
                .append("':reload=0:fontcolor=white:fontsize=48:box=1:boxcolor=black@0.62:boxborderw=22")
                .append(":borderw=2:bordercolor=white@0.9:shadowcolor=black@0.8:shadowy=4")
                .append(":x=(w-text_w)/2:y=220:fix_bounds=1");
        }
        if (fadeIn) {
            filter.append(",fade=t=in:st=0:d=")
                .append(String.format(Locale.ROOT, "%.2f", MIX_FADE_SECONDS));
        }
        if (fadeOut) {
            filter.append(",fade=t=out:st=")
                .append(String.format(Locale.ROOT, "%.2f", Math.max(0, durationSeconds - MIX_FADE_SECONDS)))
                .append(":d=")
                .append(String.format(Locale.ROOT, "%.2f", MIX_FADE_SECONDS));
        }

        StringBuilder audioFilter = new StringBuilder("dynaudnorm=f=150:g=15");
        if (fadeIn) {
            audioFilter.append(",afade=t=in:st=0:d=")
                .append(String.format(Locale.ROOT, "%.2f", MIX_AUDIO_FADE_SECONDS));
        }
        if (fadeOut) {
            audioFilter.append(",afade=t=out:st=")
                .append(String.format(Locale.ROOT, "%.2f", Math.max(0, durationSeconds - MIX_AUDIO_FADE_SECONDS)))
                .append(":d=")
                .append(String.format(Locale.ROOT, "%.2f", MIX_AUDIO_FADE_SECONDS));
        }

        List<String> cmd = new ArrayList<>();
        cmd.add(ffmpeg);
        cmd.add("-y");
        if (startSeconds >= 0) {
            cmd.add("-ss");
            cmd.add(String.valueOf(startSeconds));
        }
        cmd.add("-i");
        cmd.add(input.toString());
        cmd.add("-t");
        cmd.add(String.valueOf(durationSeconds));
        cmd.add("-vf");
        cmd.add(filter.toString());
        cmd.add("-af");
        cmd.add(audioFilter.toString());
        cmd.add("-pix_fmt");
        cmd.add("yuv420p");
        cmd.add("-c:v");
        cmd.add("libx264");
        cmd.add("-preset");
        cmd.add("veryfast");
        cmd.add("-crf");
        cmd.add("22");
        cmd.add("-c:a");
        cmd.add("aac");
        cmd.add("-ar");
        cmd.add("44100");
        cmd.add("-ac");
        cmd.add("2");
        cmd.add("-b:a");
        cmd.add("128k");
        cmd.add("-movflags");
        cmd.add("+faststart");
        cmd.add(output.toString());
        return cmd;
    }

    private void encodeRawVerticalBase(
        String ffmpeg,
        Path input,
        Path output,
        int startSeconds,
        int durationSeconds
    ) throws IOException, InterruptedException {
        List<String> cmd = new ArrayList<>();
        cmd.add(ffmpeg);
        cmd.add("-y");
        if (startSeconds >= 0) {
            cmd.add("-ss");
            cmd.add(String.valueOf(startSeconds));
        }
        cmd.add("-i");
        cmd.add(input.toString());
        cmd.add("-t");
        cmd.add(String.valueOf(Math.max(2, durationSeconds)));
        cmd.add("-vf");
        cmd.add(
            Boolean.TRUE.equals(PRESERVE_ORIGINAL_FORMAT.get())
                ? "scale=trunc(iw/2)*2:trunc(ih/2)*2:flags=lanczos,setsar=1"
                : "crop='min(iw,ih*9/16)':'min(ih,iw*16/9)':'(iw-ow)/2':'(ih-oh)/2',scale=1080:1920:flags=lanczos,setsar=1,fps=30"
        );
        cmd.add("-pix_fmt");
        cmd.add("yuv420p");
        cmd.add("-c:v");
        cmd.add("libx264");
        cmd.add("-preset");
        cmd.add("veryfast");
        cmd.add("-crf");
        cmd.add("20");
        cmd.add("-c:a");
        cmd.add("aac");
        cmd.add("-ar");
        cmd.add("44100");
        cmd.add("-ac");
        cmd.add("2");
        cmd.add("-b:a");
        cmd.add("128k");
        cmd.add("-movflags");
        cmd.add("+faststart");
        cmd.add(output.toString());
        CommandResult res = commandRunner.run(cmd, Duration.ofSeconds(120));
        if (res.exitCode() != 0 || !Files.exists(output)) {
            throw new IllegalStateException("FFmpeg raw vertical extraction failed: " + tailOutput(res.output()));
        }
    }

    private int mergePartsWithTransitions(
        String ffmpeg,
        String runToken,
        List<Path> partOutputs,
        List<Integer> partDurations,
        Path mergedOutput,
        AiEditPlanDto editPlan,
        List<Path> tempFiles
    ) throws IOException, InterruptedException {
        int totalNominal = partDurations.stream().mapToInt(Integer::intValue).sum();
        if (partOutputs.size() >= 2 && partDurations.stream().allMatch(d -> d >= 3)) {
            String filterComplex = buildMixXfadeFilterComplex(partDurations, editPlan.transitionStyle());
            List<String> xfadeCmd = new ArrayList<>();
            xfadeCmd.add(ffmpeg);
            xfadeCmd.add("-y");
            for (Path part : partOutputs) {
                xfadeCmd.add("-i");
                xfadeCmd.add(part.toString());
            }
            xfadeCmd.add("-filter_complex");
            xfadeCmd.add(filterComplex);
            xfadeCmd.add("-map");
            xfadeCmd.add("[vout]");
            xfadeCmd.add("-map");
            xfadeCmd.add("[aout]");
            xfadeCmd.add("-pix_fmt");
            xfadeCmd.add("yuv420p");
            xfadeCmd.add("-c:v");
            xfadeCmd.add("libx264");
            xfadeCmd.add("-preset");
            xfadeCmd.add("veryfast");
            xfadeCmd.add("-crf");
            xfadeCmd.add("20");
            xfadeCmd.add("-c:a");
            xfadeCmd.add("aac");
            xfadeCmd.add("-ar");
            xfadeCmd.add("44100");
            xfadeCmd.add("-ac");
            xfadeCmd.add("2");
            xfadeCmd.add("-b:a");
            xfadeCmd.add("128k");
            xfadeCmd.add("-movflags");
            xfadeCmd.add("+faststart");
            xfadeCmd.add(mergedOutput.toString());

            CommandResult xfadeRes = commandRunner.run(xfadeCmd, Duration.ofSeconds(180));
            if (xfadeRes.exitCode() == 0 && Files.exists(mergedOutput)) {
                double overlap = (partOutputs.size() - 1) * 0.22;
                return Math.max(6, (int) Math.round(totalNominal - overlap));
            }
        }
        concatenateNormalizedParts(ffmpeg, runToken, partOutputs, mergedOutput, tempFiles);
        return Math.max(6, totalNominal);
    }

    static String buildMixXfadeFilterComplex(List<Integer> partDurationsSec, String transitionStyle) {
        String normalizedStyle = transitionStyle != null ? transitionStyle.trim().toUpperCase(Locale.ROOT) : "WHIP_SLIDE";
        List<String> transitions = switch (normalizedStyle) {
            case "ZOOM_FLASH" -> List.of("fadefast", "radial", "smoothleft", "zoomin");
            case "SMOOTH_DISSOLVE" -> List.of("dissolve", "fade", "smoothright");
            default -> List.of("slideleft", "wipeleft", "fadefast", "slideright");
        };
        double fadeDur = 0.22;
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < partDurationsSec.size(); i++) {
            sb.append("[").append(i).append(":v]settb=AVTB,setpts=PTS-STARTPTS[vp").append(i).append("];");
            sb.append("[").append(i).append(":a]asetpts=PTS-STARTPTS[ap").append(i).append("];");
        }
        double runningDur = partDurationsSec.getFirst();
        String prevVideo = "vp0";
        String prevAudio = "ap0";
        for (int i = 1; i < partDurationsSec.size(); i++) {
            double offset = Math.max(0.5, runningDur - fadeDur);
            boolean last = i == partDurationsSec.size() - 1;
            String outVideo = last ? "vout" : "vx" + i;
            String outAudio = last ? "aout" : "ax" + i;
            String tr = transitions.get((i - 1) % transitions.size());
            sb.append("[").append(prevVideo).append("][vp").append(i).append("]")
                .append("xfade=transition=").append(tr)
                .append(":duration=").append(String.format(Locale.ROOT, "%.2f", fadeDur))
                .append(":offset=").append(String.format(Locale.ROOT, "%.2f", offset))
                .append("[").append(outVideo).append("];");
            sb.append("[").append(prevAudio).append("][ap").append(i).append("]")
                .append("acrossfade=d=").append(String.format(Locale.ROOT, "%.2f", fadeDur))
                .append(":c1=tri:c2=tri[").append(outAudio).append("]");
            if (!last) {
                sb.append(";");
            }
            runningDur += partDurationsSec.get(i) - fadeDur;
            prevVideo = outVideo;
            prevAudio = outAudio;
        }
        return sb.toString();
    }

    private void renderAiEnhancedShort(
        String ffmpeg,
        String runToken,
        Path rawInput,
        Path output,
        int durationSeconds,
        AiEditPlanDto editPlan,
        String fallbackOnScreenText,
        boolean suppressDuplicateHook,
        List<Path> tempFiles
    ) throws IOException, InterruptedException {
        Path assPath = clipsDirectory.resolve(runToken + "_captions.ass");
        tempFiles.add(assPath);
        String assScript = buildAssSubtitleScript(editPlan, fallbackOnScreenText, durationSeconds, suppressDuplicateHook);
        Files.writeString(assPath, assScript, StandardCharsets.UTF_8);

        double pacing = sanitizePacing(editPlan.pacingMultiplier());
        int pacedDuration = Math.max(4, (int) Math.round(durationSeconds / pacing));

        List<String> fullCmd = buildAiEnhanceCommand(
            ffmpeg, rawInput, output, pacedDuration, editPlan, assPath, true, true
        );
        CommandResult fullRes = commandRunner.run(fullCmd, Duration.ofSeconds(180));
        if (fullRes.exitCode() == 0 && Files.exists(output)) {
            return;
        }

        // Fallback cleanly if ASS/zoompan is unsupported by a minimalist ffmpeg build
        List<String> fallbackCmd = buildAiEnhanceCommand(
            ffmpeg, rawInput, output, pacedDuration, editPlan, null, false, false
        );
        CommandResult fallbackRes = commandRunner.run(fallbackCmd, Duration.ofSeconds(150));
        if (fallbackRes.exitCode() != 0 || !Files.exists(output)) {
            throw new IllegalStateException("FFmpeg AI edit render failed: " + tailOutput(fallbackRes.output()));
        }
    }

    private List<String> buildAiEnhanceCommand(
        String ffmpeg,
        Path input,
        Path output,
        int pacedDurationSeconds,
        AiEditPlanDto plan,
        Path assPath,
        boolean useZoompan,
        boolean useAss
    ) {
        String vf = buildEnhancedVideoFilter(plan, pacedDurationSeconds, assPath, useZoompan, useAss);
        String af = buildEnhancedAudioFilter(plan, false, false, pacedDurationSeconds);
        return List.of(
            ffmpeg,
            "-y",
            "-i", input.toString(),
            "-vf", vf,
            "-af", af,
            "-pix_fmt", "yuv420p",
            "-c:v", "libx264",
            "-preset", "veryfast",
            "-crf", "22",
            "-c:a", "aac",
            "-ar", "44100",
            "-ac", "2",
            "-b:a", "128k",
            "-movflags", "+faststart",
            output.toString()
        );
    }

    static String buildEnhancedVideoFilter(
        AiEditPlanDto plan,
        int durationSeconds,
        Path assPath,
        boolean useZoompan,
        boolean useAss
    ) {
        StringBuilder vf = new StringBuilder(
            "crop='min(iw,ih*9/16)':'min(ih,iw*16/9)':'(iw-ow)/2':'(ih-oh)/2'"
        );
        double pacing = sanitizePacing(plan.pacingMultiplier());
        if (pacing > 1.01) {
            vf.append(",setpts=PTS/").append(String.format(Locale.ROOT, "%.3f", pacing));
        }
        vf.append(",fps=30");

        if (useZoompan) {
            String motion = plan.motionCurve() != null ? plan.motionCurve().toUpperCase(Locale.ROOT) : "PUNCH_ZOOM";
            String zoomExpr = switch (motion) {
                case "HEARTBEAT_PULSE" -> "1.02+0.06*pow(sin(in*3.14159/45),4)";
                case "SLOW_PUSH" -> "min(1.10,1.0+0.0008*in)";
                case "DYNAMIC_DRIFT" -> "1.06";
                default -> "1.0+0.07*if(lt(in,45),in/45,pow(sin((in-45)*3.14159/90),2))";
            };
            String xExpr = "DYNAMIC_DRIFT".equals(motion)
                ? "(iw-iw/zoom)/2+0.32*(iw-iw/zoom)*sin(in*3.14159/120)"
                : "iw/2-(iw/zoom/2)";
            vf.append(",scale=1188:2112:flags=bilinear")
                .append(",zoompan=z='").append(zoomExpr)
                .append("':x='").append(xExpr)
                .append("':y='ih/2-(ih/zoom/2)':d=1:s=1080x1920:fps=30");
        } else {
            vf.append(",scale=1080:1920:flags=lanczos");
        }
        vf.append(",setsar=1");

        String colorMood = plan.colorMood() != null ? plan.colorMood().toUpperCase(Locale.ROOT) : "APPETIZING_WARM";
        switch (colorMood) {
            case "NEON_PUNCH" -> vf.append(
                ",eq=contrast=1.11:brightness=0.01:saturation=1.24,vibrance=intensity=0.20,colorbalance=rs=-0.01:gs=0.01:bs=0.03,unsharp=5:5:0.70:5:5:0.0,vignette=PI/6"
            );
            case "HIGH_CONTRAST_EPIC" -> vf.append(
                ",eq=contrast=1.12:brightness=0.00:saturation=1.16,vibrance=intensity=0.14,colorbalance=rs=0.02:gs=0.00:bs=-0.01,unsharp=5:5:0.68:5:5:0.0,vignette=PI/5.5"
            );
            case "CRISP_CLEAN" -> vf.append(
                ",eq=contrast=1.06:brightness=0.02:saturation=1.12,vibrance=intensity=0.10,unsharp=5:5:0.55:5:5:0.0"
            );
            default -> vf.append(
                ",eq=contrast=1.08:brightness=0.02:saturation=1.20,vibrance=intensity=0.16,colorbalance=rs=0.025:gs=0.01:bs=-0.02:rh=0.02:gh=0.01:bh=-0.01,unsharp=5:5:0.62:5:5:0.0,vignette=PI/7"
            );
        }

        if (useAss && assPath != null) {
            // Bottom ASS captions disabled; keep only top overlay text.
            // vf.append(",ass='").append(escapeFilterPath(assPath.toString())).append("'");
        }
        // Bottom progress/retention border disabled.
        // if (plan.progressBar()) {
        //     String hex = sanitizeHexColor(plan.accentColorHex());
        //     vf.append(",drawbox=x=0:y=ih-12:w=iw:h=12:color=black@0.45:t=fill")
        //         .append(",drawbox=x=0:y=ih-12:w='iw*min(1,t/")
        //         .append(Math.max(4, durationSeconds))
        //         .append(".0)':h=12:color=").append(hex).append("@0.95:t=fill");
        // }
        return vf.toString();
    }

    static String buildEnhancedAudioFilter(
        AiEditPlanDto plan,
        boolean fadeIn,
        boolean fadeOut,
        int durationSeconds
    ) {
        String profile = plan.audioProfile() != null ? plan.audioProfile().toUpperCase(Locale.ROOT) : "PUNCHY_VOICE";
        StringBuilder af = new StringBuilder();
        switch (profile) {
            case "HYPE_BASS" -> af.append(
                "highpass=f=55,bass=g=2.5:f=95,treble=g=2.0:f=5500,acompressor=threshold=-17dB:ratio=3.5:attack=4:release=50,dynaudnorm=f=110:g=11"
            );
            case "CLEAN_PODCAST" -> af.append(
                "highpass=f=90,equalizer=f=2800:t=q:w=1.2:g=2.0,acompressor=threshold=-19dB:ratio=2.5:attack=8:release=80,dynaudnorm=f=150:g=15"
            );
            default -> af.append(
                "highpass=f=85,equalizer=f=3200:t=q:w=1.4:g=2.5,acompressor=threshold=-18dB:ratio=3:attack=5:release=60,dynaudnorm=f=120:g=13"
            );
        }
        double pacing = sanitizePacing(plan.pacingMultiplier());
        if (pacing > 1.01) {
            af.append(",atempo=").append(String.format(Locale.ROOT, "%.3f", pacing));
        }
        if (fadeIn) {
            af.append(",afade=t=in:st=0:d=").append(String.format(Locale.ROOT, "%.2f", MIX_AUDIO_FADE_SECONDS));
        }
        if (fadeOut) {
            af.append(",afade=t=out:st=")
                .append(String.format(Locale.ROOT, "%.2f", Math.max(0, durationSeconds - MIX_AUDIO_FADE_SECONDS)))
                .append(":d=").append(String.format(Locale.ROOT, "%.2f", MIX_AUDIO_FADE_SECONDS));
        }
        return af.toString();
    }

    static String buildAssSubtitleScript(
        AiEditPlanDto plan,
        String fallbackOnScreenText,
        int durationSeconds,
        boolean suppressHookBanner
    ) {
        String accentBgr = toAssBgrColor(plan.accentColorHex());
        double pacing = sanitizePacing(plan.pacingMultiplier());
        StringBuilder ass = new StringBuilder();
        ass.append("[Script Info]\n")
            .append("ScriptType: v4.00+\n")
            .append("PlayResX: 1080\n")
            .append("PlayResY: 1920\n\n")
            .append("[V4+ Styles]\n")
            .append("Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding\n")
            .append("Style: Hook,Arial,58,").append(accentBgr).append(",&H000000FF,&H00101016,&HCC0A0A12,-1,0,0,0,100,100,1,0,3,20,0,8,64,64,195,1\n")
            .append("Style: Caption,Arial,62,&H00FFFFFF,").append(accentBgr).append(",&H00000000,&HAA000000,-1,0,0,0,100,100,0,0,1,7,4,2,72,72,410,1\n")
            .append("Style: Cta,Arial,44,&H00FFFFFF,").append(accentBgr).append(",&H00000000,&HBB111118,-1,0,0,0,100,100,1,0,3,14,0,2,64,64,120,1\n\n")
            .append("[Events]\n")
            .append("Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n");

        if (!suppressHookBanner) {
            String hookText = (plan.hookBannerText() != null && !plan.hookBannerText().isBlank())
                ? plan.hookBannerText()
                : fallbackOnScreenText;
            if (hookText != null && !hookText.isBlank()) {
                double hookEnd = Math.min(3.2, Math.max(2.0, durationSeconds / pacing));
                ass.append("Dialogue: 0,0:00:00.00,").append(formatAssTime(hookEnd))
                    .append(",Hook,,0,0,0,,{\\fad(120,180)\\fscx85\\fscy85\\t(0,180,\\fscx105\\fscy105)}")
                    .append(escapeAssText(hookText.trim().toUpperCase(Locale.ROOT)))
                    .append("\n");
            }
        }

        List<TimedCaptionBeatDto> beats = plan.captionBeats();
        if (beats != null) {
            for (TimedCaptionBeatDto beat : beats) {
                if (beat == null || beat.text() == null || beat.text().isBlank()) continue;
                double s = Math.max(0.0, beat.startSeconds() / pacing);
                double e = Math.max(s + 0.6, beat.endSeconds() / pacing);
                if (s >= durationSeconds) continue;
                String formattedText = formatHighlightedAssLine(beat.text(), beat.highlightWord(), accentBgr);
                ass.append("Dialogue: 0,").append(formatAssTime(s)).append(",").append(formatAssTime(e))
                    .append(",Caption,,0,0,0,,{\\fad(60,60)\\fscx94\\fscy94\\t(0,120,\\fscx100\\fscy100)}")
                    .append(formattedText)
                    .append("\n");
            }
        }

        if (plan.ctaBannerText() != null && !plan.ctaBannerText().isBlank() && durationSeconds >= 8) {
            double totalPaced = Math.max(6.0, durationSeconds / pacing);
            double ctaStart = Math.max(3.5, totalPaced - 2.6);
            ass.append("Dialogue: 0,").append(formatAssTime(ctaStart)).append(",").append(formatAssTime(totalPaced))
                .append(",Cta,,0,0,0,,{\\fad(140,140)}")
                .append(escapeAssText(plan.ctaBannerText().trim().toUpperCase(Locale.ROOT)))
                .append("\n");
        }
        return ass.toString();
    }

    private static String formatHighlightedAssLine(String line, String highlightWord, String accentBgr) {
        String safe = escapeAssText(line.trim());
        if (highlightWord == null || highlightWord.isBlank()) {
            return safe;
        }
        String cleanWord = escapeAssText(highlightWord.trim());
        int idx = safe.toLowerCase(Locale.ROOT).indexOf(cleanWord.toLowerCase(Locale.ROOT));
        if (idx < 0) {
            return safe;
        }
        String before = safe.substring(0, idx);
        String match = safe.substring(idx, idx + cleanWord.length()).toUpperCase(Locale.ROOT);
        String after = safe.substring(idx + cleanWord.length());
        return before + "{\\c" + accentBgr + "}" + match + "{\\c&H00FFFFFF&}" + after;
    }

    static String toAssBgrColor(String hexColor) {
        String clean = sanitizeHexColor(hexColor).substring(1);
        String r = clean.substring(0, 2);
        String g = clean.substring(2, 4);
        String b = clean.substring(4, 6);
        return "&H00" + b + g + r + "&";
    }

    private static String sanitizeHexColor(String hexColor) {
        if (hexColor != null && hexColor.trim().matches("^#[0-9A-Fa-f]{6}$")) {
            return hexColor.trim().toUpperCase(Locale.ROOT);
        }
        return "#00EAFF";
    }

    private static double sanitizePacing(double raw) {
        if (Double.isNaN(raw) || raw < 1.0) return 1.0;
        return Math.min(1.08, raw);
    }

    private static String formatAssTime(double seconds) {
        int centi = Math.max(0, (int) Math.round(seconds * 100.0));
        int hrs = centi / 360000;
        int rem = centi % 360000;
        int mins = rem / 6000;
        int sec = (rem % 6000) / 100;
        int cs = rem % 100;
        return String.format(Locale.ROOT, "%d:%02d:%02d.%02d", hrs, mins, sec, cs);
    }

    private static String escapeAssText(String text) {
        return text
            .replace("\\", " ")
            .replace("{", "(")
            .replace("}", ")")
            .replace("\r", "")
            .replace("\n", "\\N");
    }

    public static List<CutTimeWindow> parseTimeWindows(String clipTimeRange) {
        List<CutTimeWindow> windows = new ArrayList<>();
        if (clipTimeRange != null && !clipTimeRange.isBlank()) {
            List<int[]> rawMatches = new ArrayList<>();
            Matcher m = RANGE_PATTERN.matcher(clipTimeRange.trim());
            while (m.find() && rawMatches.size() < MAX_MIX_SEGMENTS) {
                int start = Integer.parseInt(m.group(1)) * 60 + Integer.parseInt(m.group(2));
                int end = Integer.parseInt(m.group(3)) * 60 + Integer.parseInt(m.group(4));
                if (end <= start) {
                    end = start + 12;
                }
                rawMatches.add(new int[] {start, end});
            }
            boolean isMix = rawMatches.size() >= 2;
            int maxTotalSeconds = isMix ? MAX_MIX_DURATION_SECONDS : MAX_CUT_DURATION_SECONDS;
            int totalSeconds = 0;
            for (int[] pair : rawMatches) {
                if (totalSeconds >= maxTotalSeconds) break;
                int start = pair[0];
                int end = pair[1];
                int remaining = maxTotalSeconds - totalSeconds;
                if (end - start > remaining) {
                    end = start + Math.max(4, remaining);
                }
                CutTimeWindow win = new CutTimeWindow(start, end, formatMmSs(start), formatMmSs(end));
                windows.add(win);
                totalSeconds += win.durationSeconds();
            }
        }
        if (windows.isEmpty()) {
            windows.add(parseTimeWindow(clipTimeRange));
        }
        return windows;
    }

    public static CutTimeWindow parseTimeWindow(String clipTimeRange) {
        int start = 0;
        int end = 30;
        if (clipTimeRange != null && !clipTimeRange.isBlank()) {
            Matcher m = RANGE_PATTERN.matcher(clipTimeRange.trim());
            if (m.find()) {
                start = Integer.parseInt(m.group(1)) * 60 + Integer.parseInt(m.group(2));
                end = Integer.parseInt(m.group(3)) * 60 + Integer.parseInt(m.group(4));
            }
        }
        if (end <= start) {
            end = start + 30;
        }
        if (end - start > MAX_CUT_DURATION_SECONDS) {
            end = start + MAX_CUT_DURATION_SECONDS;
        }
        return new CutTimeWindow(start, end, formatMmSs(start), formatMmSs(end));
    }

    private static String formatMmSs(int totalSeconds) {
        int safe = Math.max(0, totalSeconds);
        return String.format(Locale.ROOT, "%02d:%02d", safe / 60, safe % 60);
    }

    Optional<String> resolveFfmpegExecutable() {
        if (customFfmpegPath != null && !customFfmpegPath.isBlank()) {
            return Optional.of(customFfmpegPath);
        }
        List<Path> candidates = List.of(
            Path.of("../.tools/venv/lib"),
            Path.of(".tools/venv/lib")
        );
        for (Path base : candidates) {
            if (Files.isDirectory(base)) {
                try (Stream<Path> walk = Files.walk(base, 5)) {
                    Optional<Path> found = walk
                        .filter(Files::isRegularFile)
                        .filter(Files::isExecutable)
                        .filter(p -> p.getFileName().toString().startsWith("ffmpeg"))
                        .findFirst();
                    if (found.isPresent()) {
                        return Optional.of(found.get().toAbsolutePath().toString());
                    }
                } catch (IOException ignored) {
                    // Continue scanning fallback locations
                }
            }
        }
        for (String fixed : List.of("/opt/homebrew/bin/ffmpeg", "/usr/local/bin/ffmpeg", "/usr/bin/ffmpeg")) {
            if (Files.isExecutable(Path.of(fixed))) {
                return Optional.of(fixed);
            }
        }
        return Optional.empty();
    }

    Optional<String> resolveYtDlpExecutable() {
        if (customYtDlpPath != null && !customYtDlpPath.isBlank()) {
            return Optional.of(customYtDlpPath);
        }
        for (String candidate : List.of(
            "../.tools/venv/bin/yt-dlp",
            ".tools/venv/bin/yt-dlp",
            "/opt/homebrew/bin/yt-dlp",
            "/usr/local/bin/yt-dlp",
            "/usr/bin/yt-dlp"
        )) {
            Path p = Path.of(candidate).toAbsolutePath();
            if (Files.isExecutable(p)) {
                return Optional.of(p.toString());
            }
        }
        return Optional.empty();
    }

    private void appendYtDlpPoTokenArgs(List<String> cmd) {
        if (ytDlpCookiesFromBrowser != null && !ytDlpCookiesFromBrowser.isBlank()) {
            cmd.add("--cookies-from-browser");
            cmd.add(ytDlpCookiesFromBrowser.trim());
        }
        if (ytDlpPoToken != null && !ytDlpPoToken.isBlank()) {
            cmd.add("--extractor-args");
            cmd.add("youtube:po_token=" + ytDlpPoToken.trim());
        }
    }

    private Optional<String> resolveNodeExecutable() {
        for (String fixed : List.of("/opt/homebrew/bin/node", "/usr/local/bin/node", "/usr/bin/node")) {
            if (Files.isExecutable(Path.of(fixed))) {
                return Optional.of(fixed);
            }
        }
        String home = System.getProperty("user.home", "");
        Path nvmVersions = Path.of(home, ".nvm", "versions", "node");
        if (Files.isDirectory(nvmVersions)) {
            try (Stream<Path> dirs = Files.list(nvmVersions)) {
                Optional<String> found = dirs
                    .filter(dir -> Files.isExecutable(dir.resolve("bin/node")))
                    .sorted((a, b) -> Integer.compare(
                        parseNodeMajorVersion(b.getFileName().toString()),
                        parseNodeMajorVersion(a.getFileName().toString())
                    ))
                    .map(dir -> dir.resolve("bin/node").toString())
                    .findFirst();
                if (found.isPresent()) {
                    return found;
                }
            } catch (IOException ignored) {
                // Ignore scan error
            }
        }
        return Optional.empty();
    }

    private static int parseNodeMajorVersion(String folderName) {
        String cleaned = folderName.startsWith("v") ? folderName.substring(1) : folderName;
        int dot = cleaned.indexOf('.');
        String major = dot > 0 ? cleaned.substring(0, dot) : cleaned;
        try {
            return Integer.parseInt(major);
        } catch (NumberFormatException ex) {
            return 0;
        }
    }

    private Optional<Path> resolveOverlayFont() {
        for (String font : List.of(
            "/System/Library/Fonts/Supplemental/Arial Bold.ttf",
            "/System/Library/Fonts/Helvetica.ttc",
            "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
        )) {
            Path p = Path.of(font);
            if (Files.isRegularFile(p)) {
                return Optional.of(p);
            }
        }
        return Optional.empty();
    }

    private void ensureDirectory() {
        try {
            Files.createDirectories(clipsDirectory);
        } catch (IOException ex) {
            throw new IllegalStateException("Cannot create shorts clips directory: " + ex.getMessage(), ex);
        }
    }

    private static final int MAX_PROCESS_OUTPUT_BYTES = 2 * 1024 * 1024;

    static CommandResult executeProcess(List<String> command, Duration timeout)
        throws IOException, InterruptedException {
        ProcessBuilder pb = new ProcessBuilder(command);
        pb.redirectErrorStream(true);
        Process process = pb.start();
        java.io.ByteArrayOutputStream buffer = new java.io.ByteArrayOutputStream();
        Thread reader = Thread.ofVirtual().start(() -> {
            byte[] chunk = new byte[8192];
            int total = 0;
            try (var in = process.getInputStream()) {
                int read;
                while ((read = in.read(chunk)) != -1) {
                    if (total < MAX_PROCESS_OUTPUT_BYTES) {
                        int writable = Math.min(read, MAX_PROCESS_OUTPUT_BYTES - total);
                        buffer.write(chunk, 0, writable);
                        total += writable;
                    }
                }
            } catch (IOException ignored) {
                // Process stream closed on termination
            }
        });
        boolean finished = process.waitFor(timeout.toSeconds(), TimeUnit.SECONDS);
        if (!finished) {
            process.destroyForcibly();
            reader.join(1000);
            return new CommandResult(-1, "Command timed out after " + timeout.toSeconds() + "s");
        }
        reader.join(2000);
        return new CommandResult(process.exitValue(), buffer.toString(StandardCharsets.UTF_8));
    }

    private void cleanupRunTokenFiles(String runToken) {
        if (runToken == null || runToken.isBlank() || !Files.isDirectory(clipsDirectory)) {
            return;
        }
        try (Stream<Path> files = Files.list(clipsDirectory)) {
            files.filter(p -> p.getFileName() != null && p.getFileName().toString().startsWith(runToken))
                .forEach(VideoCutService::deleteQuietly);
        } catch (IOException ignored) {
            // Best-effort cleanup of temp prefixes
        }
    }

    private static String escapeFilterPath(String path) {
        return path.replace("\\", "\\\\").replace(":", "\\:").replace("'", "\\'");
    }

    private static String tailOutput(String output) {
        if (output == null || output.isBlank()) return "No process output";
        String trimmed = output.trim();
        return trimmed.length() > 350 ? trimmed.substring(trimmed.length() - 350) : trimmed;
    }

    private static boolean isHttp403(String output) {
        if (output == null) return false;
        String normalized = output.toLowerCase(Locale.ROOT);
        return normalized.contains("403 forbidden") || normalized.contains("http error 403");
    }

    private static String safeYtDlpOutput(String output) {
        if (output == null || output.isBlank()) return "No process output";
        String sanitized = output.replaceAll("https?://[^\\s\"'<>]+", "[URL redacted]");
        sanitized = sanitized.replaceAll(
            "(?i)((?:[?&]|\\b)(?:sig|lsig|signature|token|key|sparams|lsparams|pot)=)[^&\\s]+",
            "$1[redacted]"
        );
        return tailOutput(sanitized);
    }

    private static void deleteQuietly(Path p) {
        if (p == null) return;
        try {
            Files.deleteIfExists(p);
        } catch (IOException ignored) {
            // Ignore cleanup failure
        }
    }
}
