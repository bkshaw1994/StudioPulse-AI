package ai.studiopulse.backend.service;

import ai.studiopulse.backend.exception.BadRequestException;
import ai.studiopulse.backend.security.UploadSecurityValidator;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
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

    @Autowired
    public VideoCutService() {
        this(Path.of("data", "shorts-clips").toAbsolutePath(), VideoCutService::executeProcess, null, null);
    }

    VideoCutService(
        Path clipsDirectory,
        CommandRunner commandRunner,
        String customFfmpegPath,
        String customYtDlpPath
    ) {
        this.clipsDirectory = clipsDirectory;
        this.commandRunner = commandRunner;
        this.customFfmpegPath = customFfmpegPath;
        this.customYtDlpPath = customYtDlpPath;
    }

    public Path cutYoutubeClipToShort(
        UUID shortId,
        String sourceVideoId,
        String clipTimeRange,
        String onScreenText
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
                encodeVerticalShort(
                    ffmpeg,
                    tempSource,
                    stagedOutput,
                    needsLocalSeek ? single.startSeconds() : -1,
                    single.durationSeconds(),
                    onScreenText,
                    false,
                    false
                );
                Files.move(stagedOutput, outputClip, java.nio.file.StandardCopyOption.REPLACE_EXISTING);
                return outputClip;
            }

            List<Path> partOutputs = new ArrayList<>();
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
                partOutputs.add(encodedPart);
            }
            concatenateNormalizedParts(ffmpeg, runToken, partOutputs, stagedOutput, tempFiles);
            Files.move(stagedOutput, outputClip, java.nio.file.StandardCopyOption.REPLACE_EXISTING);
            return outputClip;
        } catch (BadRequestException bre) {
            throw bre;
        } catch (Exception ex) {
            throw new IllegalStateException("Automatic Short video cut failed: " + ex.getMessage(), ex);
        } finally {
            tempFiles.forEach(VideoCutService::deleteQuietly);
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
                cmd.add("--remote-components");
                cmd.add("ejs:github");
            });
            cmd.add("-f");
            cmd.add("bv*[vcodec^=avc][height<=1080][ext=mp4]+ba[acodec^=mp4a]/b[height<=1080][ext=mp4]/b[ext=mp4]/b");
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
        Path stagedOutput = clipsDirectory.resolve(runToken + "_out.mp4");
        List<Path> tempFiles = new ArrayList<>();
        tempFiles.add(tempSource);
        tempFiles.add(stagedOutput);
        try {
            Files.write(tempSource, sourceVideoBytes);

            if (windows.size() == 1) {
                CutTimeWindow window = windows.getFirst();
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
                Files.move(stagedOutput, outputClip, java.nio.file.StandardCopyOption.REPLACE_EXISTING);
                return outputClip;
            }

            List<Path> partOutputs = new ArrayList<>();
            for (int i = 0; i < windows.size(); i++) {
                CutTimeWindow window = windows.get(i);
                Path encodedPart = clipsDirectory.resolve(runToken + "_up" + i + ".mp4");
                tempFiles.add(encodedPart);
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
                partOutputs.add(encodedPart);
            }
            concatenateNormalizedParts(ffmpeg, runToken, partOutputs, stagedOutput, tempFiles);
            Files.move(stagedOutput, outputClip, java.nio.file.StandardCopyOption.REPLACE_EXISTING);
            return outputClip;
        } catch (BadRequestException bre) {
            throw bre;
        } catch (Exception ex) {
            throw new IllegalStateException("Local video trim failed: " + ex.getMessage(), ex);
        } finally {
            tempFiles.forEach(VideoCutService::deleteQuietly);
        }
    }

    public Path getClipsDirectory() {
        return clipsDirectory.toAbsolutePath().normalize();
    }

    public void deleteClipIfExists(String pathText) {
        if (pathText == null || pathText.isBlank()) return;
        try {
            Path safePath = UploadSecurityValidator.resolveContainedPath(clipsDirectory, pathText);
            Files.deleteIfExists(safePath);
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
            dlCmd.add("--remote-components");
            dlCmd.add("ejs:github");
        });
        dlCmd.add("--download-sections");
        dlCmd.add("*" + window.startMmSs() + "-" + window.endMmSs());
        dlCmd.add("--force-keyframes-at-cuts");
        dlCmd.add("-f");
        dlCmd.add("bv*[height<=1080][ext=mp4]+ba[ext=m4a]/b[height<=1080][ext=mp4]/b");
        dlCmd.add("--merge-output-format");
        dlCmd.add("mp4");
        dlCmd.add("--no-playlist");
        dlCmd.add("--no-warnings");
        dlCmd.add("-o");
        dlCmd.add(templatePath.toString());
        dlCmd.add(watchUrl);

        boolean usedFullFallback = false;
        CommandResult dlRes = commandRunner.run(dlCmd, Duration.ofSeconds(120));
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
                retryCommand.add("--remote-components");
                retryCommand.add("ejs:github");
            });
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
        List<String> withTextCmd = buildFfmpegTrimAndCropCommand(
            ffmpeg, input, output, startSeconds, maxDurationSec, onScreenText, true, fadeIn, fadeOut
        );
        CommandResult res = commandRunner.run(withTextCmd, Duration.ofSeconds(120));
        if (res.exitCode() == 0 && Files.exists(output)) {
            return;
        }
        // Fallback cleanly without drawtext if font rendering is unavailable on host
        List<String> cleanCmd = buildFfmpegTrimAndCropCommand(
            ffmpeg, input, output, startSeconds, maxDurationSec, onScreenText, false, fadeIn, fadeOut
        );
        CommandResult fallbackRes = commandRunner.run(cleanCmd, Duration.ofSeconds(120));
        if (fallbackRes.exitCode() != 0 || !Files.exists(output)) {
            throw new IllegalStateException("FFmpeg vertical encode failed: " + tailOutput(fallbackRes.output()));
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
        String onScreenText,
        boolean includeOverlayText,
        boolean fadeIn,
        boolean fadeOut
    ) {
        StringBuilder filter = new StringBuilder(
            "crop=ih*9/16:ih:(iw-ih*9/16)/2:0,scale=1080:1920:flags=lanczos,setsar=1,fps=30,unsharp=5:5:0.45:5:5:0.0"
        );
        Optional<Path> fontPath = includeOverlayText ? resolveOverlayFont() : Optional.empty();
        if (fontPath.isPresent() && onScreenText != null && !onScreenText.isBlank()) {
            String escapedText = escapeDrawtext(onScreenText.trim().toUpperCase(Locale.ROOT));
            filter.append(",drawtext=fontfile='")
                .append(escapeFilterPath(fontPath.get().toString()))
                .append("':text='")
                .append(escapedText)
                .append("':fontcolor=white:fontsize=48:box=1:boxcolor=black@0.62:boxborderw=22")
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

    static CommandResult executeProcess(List<String> command, Duration timeout)
        throws IOException, InterruptedException {
        ProcessBuilder pb = new ProcessBuilder(command);
        pb.redirectErrorStream(true);
        Process process = pb.start();
        byte[] outputBytes = process.getInputStream().readAllBytes();
        boolean finished = process.waitFor(timeout.toSeconds(), TimeUnit.SECONDS);
        if (!finished) {
            process.destroyForcibly();
            return new CommandResult(-1, "Command timed out after " + timeout.toSeconds() + "s");
        }
        return new CommandResult(process.exitValue(), new String(outputBytes, StandardCharsets.UTF_8));
    }

    private static String escapeDrawtext(String text) {
        return text
            .replace("\\", "\\\\")
            .replace(":", "\\:")
            .replace("'", "")
            .replace("%", "\\%");
    }

    private static String escapeFilterPath(String path) {
        return path.replace("\\", "\\\\").replace(":", "\\:");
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
        try {
            Files.deleteIfExists(p);
        } catch (IOException ignored) {
            // Ignore cleanup failure
        }
    }
}
