package ai.studiopulse.backend.service;

import ai.studiopulse.backend.config.AppProperties;
import ai.studiopulse.backend.dto.GenerationDtos.ChannelVideoDto;
import ai.studiopulse.backend.dto.ProjectDtos.ProjectResponse;
import ai.studiopulse.backend.dto.ShortsQueueDtos.CreateQueuedShortRequest;
import ai.studiopulse.backend.dto.ShortsQueueDtos.LongVideoSeed;
import ai.studiopulse.backend.dto.ShortsQueueDtos.QueuedShortResponse;
import ai.studiopulse.backend.dto.ShortsQueueDtos.SyncNewLongUploadsRequest;
import ai.studiopulse.backend.dto.ShortsQueueDtos.SyncNewLongUploadsResponse;
import ai.studiopulse.backend.dto.ShortsQueueDtos.UpdateQueuedShortRequest;
import ai.studiopulse.backend.entity.QueuedShort;
import ai.studiopulse.backend.exception.BadRequestException;
import ai.studiopulse.backend.exception.ResourceNotFoundException;
import ai.studiopulse.backend.repository.QueuedShortRepository;
import ai.studiopulse.backend.service.SettingsService.ResolvedApiKey;
import ai.studiopulse.backend.service.YoutubePublishService.UploadedYoutubeVideoResult;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.google.genai.Client;
import com.google.genai.types.Content;
import com.google.genai.types.GenerateContentConfig;
import com.google.genai.types.GenerateContentResponse;
import com.google.genai.types.HttpOptions;
import com.google.genai.types.HttpRetryOptions;
import com.google.genai.types.Part;
import com.google.genai.types.Schema;
import com.google.genai.types.Type;
import jakarta.annotation.PreDestroy;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

@Slf4j
@Service
public class ShortsQueueService {

    private static final Set<String> ALLOWED_STATUSES = Set.of("READY", "SCHEDULED", "POSTED");
    private static final Pattern RANGE_PATTERN = Pattern.compile(
        "(\\d{1,2}:\\d{2})\\s*[-–—to]+\\s*(\\d{1,2}:\\d{2})"
    );
    private static final int MAX_SYNC_BATCH = 5;

    private final QueuedShortRepository queuedShortRepository;
    private final ProjectService projectService;
    private final SettingsService settingsService;
    private final YoutubeIngestionService youtubeIngestionService;
    private final YoutubePublishService youtubePublishService;
    private final VideoCutService videoCutService;
    private final AppProperties appProperties;
    private final ObjectMapper objectMapper;
    private final ShortDraftCaller shortDraftCaller;
    private final Map<String, Client> clientCache = new ConcurrentHashMap<>();
    private final ExecutorService cutExecutor = Executors.newVirtualThreadPerTaskExecutor();

    public interface ShortDraftCaller {
        String generateShortDraftJson(String apiKey, String model, String prompt, GenerateContentConfig config);
    }

    private record ShortDraftPayload(
        String clipTimeRange,
        int clipDurationSeconds,
        String shortTitle,
        String hookLine,
        String onScreenText,
        String verticalCropNotes,
        String shortsCaption,
        List<String> hashtags,
        int crispScore,
        String scriptBeats
    ) {}

    @Autowired
    public ShortsQueueService(
        QueuedShortRepository queuedShortRepository,
        ProjectService projectService,
        SettingsService settingsService,
        YoutubeIngestionService youtubeIngestionService,
        YoutubePublishService youtubePublishService,
        VideoCutService videoCutService,
        AppProperties appProperties,
        ObjectMapper objectMapper
    ) {
        this(queuedShortRepository, projectService, settingsService, youtubeIngestionService, youtubePublishService, videoCutService, appProperties, objectMapper, null);
    }

    ShortsQueueService(
        QueuedShortRepository queuedShortRepository,
        ProjectService projectService,
        SettingsService settingsService,
        YoutubeIngestionService youtubeIngestionService,
        AppProperties appProperties,
        ObjectMapper objectMapper,
        ShortDraftCaller customCaller
    ) {
        this(queuedShortRepository, projectService, settingsService, youtubeIngestionService, null, null, appProperties, objectMapper, customCaller);
    }

    ShortsQueueService(
        QueuedShortRepository queuedShortRepository,
        ProjectService projectService,
        SettingsService settingsService,
        YoutubeIngestionService youtubeIngestionService,
        YoutubePublishService youtubePublishService,
        AppProperties appProperties,
        ObjectMapper objectMapper,
        ShortDraftCaller customCaller
    ) {
        this(queuedShortRepository, projectService, settingsService, youtubeIngestionService, youtubePublishService, null, appProperties, objectMapper, customCaller);
    }

    ShortsQueueService(
        QueuedShortRepository queuedShortRepository,
        ProjectService projectService,
        SettingsService settingsService,
        YoutubeIngestionService youtubeIngestionService,
        YoutubePublishService youtubePublishService,
        VideoCutService videoCutService,
        AppProperties appProperties,
        ObjectMapper objectMapper,
        ShortDraftCaller customCaller
    ) {
        this.queuedShortRepository = queuedShortRepository;
        this.projectService = projectService;
        this.settingsService = settingsService;
        this.youtubeIngestionService = youtubeIngestionService;
        this.youtubePublishService = youtubePublishService;
        this.videoCutService = videoCutService;
        this.appProperties = appProperties;
        this.objectMapper = objectMapper;
        this.shortDraftCaller = customCaller != null ? customCaller : this::callGeminiShortDraft;
    }

    @PreDestroy
    public void shutdownClients() {
        cutExecutor.shutdownNow();
        clientCache.values().forEach(client -> {
            try {
                client.close();
            } catch (Exception ignored) {
                // Ignore client shutdown failure
            }
        });
        clientCache.clear();
    }

    public List<QueuedShortResponse> listShorts(UUID userId) {
        return queuedShortRepository.findAllByUserIdOrderByCreatedAtDesc(userId).stream()
            .map(this::toResponse)
            .toList();
    }

    @Transactional
    public QueuedShortResponse createFromLongVideo(CreateQueuedShortRequest request, UUID userId) {
        String videoId = validateVideoId(request.sourceVideoId());
        ProjectResponse channel = projectService.getPrimaryChannelWorkspace(userId);
        if (channel == null) {
            throw new BadRequestException("Connect your YouTube channel first to create Shorts from long videos");
        }

        boolean regenerate = Boolean.TRUE.equals(request.regenerate());
        Optional<QueuedShort> existing = queuedShortRepository
            .findFirstByUserIdAndSourceVideoIdOrderByCreatedAtDesc(userId, videoId);
        if (existing.isPresent() && !regenerate) {
            return toResponse(existing.get());
        }

        ChannelVideoDto videoDetails = fetchVideoDetailsSafe(videoId, channel.youtubeUrl(), request);
        String tone = hasText(request.tone()) ? request.tone().trim() : channel.defaultTone();
        Instant scheduledFor = parseScheduledInstant(request.scheduledForIso())
            .orElseGet(() -> Instant.now().plus(1, ChronoUnit.DAYS).truncatedTo(ChronoUnit.HOURS));

        ShortDraftPayload draft = generateCrispShortDraft(userId, videoDetails, tone);
        ClipRange normalizedRange = normalizeClipRange(draft.clipTimeRange(), videoDetails.durationSeconds());

        QueuedShort entity = existing.filter(ignored -> regenerate).orElseGet(QueuedShort::new);
        entity.setUserId(userId);
        entity.setProjectId(channel.id());
        entity.setSourceVideoId(videoId);
        entity.setSourceVideoTitle(truncate(videoDetails.title(), 240));
        entity.setSourceVideoUrl("https://www.youtube.com/watch?v=" + videoId);
        entity.setSourceThumbnailUrl(hasText(videoDetails.thumbnailUrl())
            ? videoDetails.thumbnailUrl()
            : "https://i.ytimg.com/vi/" + videoId + "/hqdefault.jpg");
        entity.setSourceDurationSeconds(Math.max(0, videoDetails.durationSeconds()));
        entity.setClipTimeRange(normalizedRange.range());
        entity.setClipDurationSeconds(normalizedRange.durationSeconds());
        entity.setShortTitle(clampTitle50(draft.shortTitle(), videoDetails.title()));
        entity.setHookLine(truncate(ensureNonBlank(draft.hookLine(), "Watch this clutch moment before scrolling!"), 240));
        entity.setOnScreenText(truncate(ensureNonBlank(draft.onScreenText(), "WAIT FOR THIS MOMENT"), 160));
        entity.setVerticalCropNotes(truncate(
            ensureNonBlank(draft.verticalCropNotes(), "9:16 center-subject punch-in with dynamic top caption zone"),
            260
        ));
        entity.setShortsCaption(ensureShortsCaption(draft.shortsCaption(), videoDetails.title()));
        entity.setHashtagsCsv(joinHashtags(draft.hashtags()));
        entity.setCrispScore(Math.max(70, Math.min(100, draft.crispScore() > 0 ? draft.crispScore() : 91)));
        entity.setScriptBeats(ensureNonBlank(
            draft.scriptBeats(),
            "0-3s Hook: Immediate visual tension\n3-24s Payoff: Core highlight without filler\n24-30s Loop: Clean end frame linking back to full video"
        ));
        entity.setStatus("SCHEDULED");
        entity.setScheduledFor(scheduledFor);
        entity.setAutoCreated(Boolean.TRUE.equals(request.autoCreated()));
        if (videoCutService != null) {
            entity.setCutClipStatus("CUTTING");
            entity.setCutClipError(null);
        } else {
            entity.setCutClipStatus("PENDING");
        }

        QueuedShort saved = queuedShortRepository.save(entity);
        scheduleAsyncVideoCut(saved);
        return toResponse(saved);
    }

    @Transactional
    public SyncNewLongUploadsResponse syncNewLongUploads(SyncNewLongUploadsRequest request, UUID userId) {
        ProjectResponse channel = projectService.getPrimaryChannelWorkspace(userId);
        if (channel == null) {
            return new SyncNewLongUploadsResponse(0, 0, List.of());
        }
        List<LongVideoSeed> seeds = request.videos() != null ? request.videos() : List.of();
        Instant baseSlot = parseScheduledInstant(request.scheduledForIso())
            .orElseGet(() -> Instant.now().plus(1, ChronoUnit.DAYS).truncatedTo(ChronoUnit.HOURS));

        int skipped = 0;
        int created = 0;
        List<QueuedShortResponse> createdShorts = new ArrayList<>();

        for (LongVideoSeed seed : seeds) {
            if (seed == null || !hasText(seed.videoId())) {
                continue;
            }
            String vid = seed.videoId().trim();
            if (!vid.matches("^[A-Za-z0-9_-]{6,15}$")) {
                continue;
            }
            if (queuedShortRepository.existsByUserIdAndSourceVideoId(userId, vid)) {
                skipped++;
                continue;
            }
            if (created >= MAX_SYNC_BATCH) {
                continue;
            }
            Instant slot = baseSlot.plus(created * 2L, ChronoUnit.DAYS);
            QueuedShortResponse queued = createFromLongVideo(
                new CreateQueuedShortRequest(
                    vid,
                    seed.title(),
                    seed.thumbnailUrl(),
                    seed.durationSeconds(),
                    request.tone(),
                    slot.toString(),
                    true,
                    false
                ),
                userId
            );
            createdShorts.add(queued);
            created++;
        }

        return new SyncNewLongUploadsResponse(created, skipped, createdShorts);
    }

    @Transactional
    public QueuedShortResponse updateQueuedShort(UUID shortId, UpdateQueuedShortRequest request, UUID userId) {
        QueuedShort entity = queuedShortRepository.findByIdAndUserId(shortId, userId)
            .orElseThrow(() -> new ResourceNotFoundException("Queued Short not found"));

        if (hasText(request.shortTitle())) {
            entity.setShortTitle(clampTitle50(request.shortTitle(), entity.getSourceVideoTitle()));
        }
        if (hasText(request.hookLine())) {
            entity.setHookLine(truncate(request.hookLine().trim(), 240));
        }
        if (hasText(request.clipTimeRange())) {
            ClipRange range = normalizeClipRange(request.clipTimeRange(), entity.getSourceDurationSeconds());
            entity.setClipTimeRange(range.range());
            entity.setClipDurationSeconds(range.durationSeconds());
        }
        if (hasText(request.onScreenText())) {
            entity.setOnScreenText(truncate(request.onScreenText().trim(), 160));
        }
        if (hasText(request.verticalCropNotes())) {
            entity.setVerticalCropNotes(truncate(request.verticalCropNotes().trim(), 260));
        }
        if (hasText(request.shortsCaption())) {
            entity.setShortsCaption(ensureShortsCaption(request.shortsCaption(), entity.getSourceVideoTitle()));
        }
        if (request.hashtagsCsv() != null) {
            entity.setHashtagsCsv(truncate(request.hashtagsCsv().trim(), 400));
        }
        if (hasText(request.status())) {
            String normalizedStatus = request.status().trim().toUpperCase(Locale.ROOT);
            if (!ALLOWED_STATUSES.contains(normalizedStatus)) {
                throw new BadRequestException("Invalid status. Allowed values: READY, SCHEDULED, POSTED");
            }
            entity.setStatus(normalizedStatus);
        }
        if (request.scheduledForIso() != null) {
            if (request.scheduledForIso().isBlank()) {
                entity.setScheduledFor(null);
            } else {
                Instant parsed = parseScheduledInstant(request.scheduledForIso())
                    .orElseThrow(() -> new BadRequestException("Invalid scheduledForIso timestamp"));
                entity.setScheduledFor(parsed);
            }
        }

        return toResponse(queuedShortRepository.save(entity));
    }

    @Transactional
    public void deleteQueuedShort(UUID shortId, UUID userId) {
        QueuedShort entity = queuedShortRepository.findByIdAndUserId(shortId, userId)
            .orElseThrow(() -> new ResourceNotFoundException("Queued Short not found"));
        if (videoCutService != null) {
            videoCutService.deleteClipIfExists(entity.getCutClipPath());
        }
        queuedShortRepository.delete(entity);
    }

    @Transactional
    public QueuedShortResponse cutClipNow(UUID shortId, MultipartFile sourceFile, UUID userId) {
        if (videoCutService == null) {
            throw new BadRequestException("Automatic video cutting service is unavailable");
        }
        QueuedShort entity = queuedShortRepository.findByIdAndUserId(shortId, userId)
            .orElseThrow(() -> new ResourceNotFoundException("Queued Short not found"));

        entity.setCutClipStatus("CUTTING");
        entity.setCutClipError(null);
        queuedShortRepository.save(entity);

        try {
            Path cutPath;
            if (sourceFile != null && !sourceFile.isEmpty()) {
                cutPath = videoCutService.cutUploadedSourceToShort(
                    entity.getId(),
                    sourceFile.getBytes(),
                    entity.getClipTimeRange(),
                    entity.getOnScreenText()
                );
            } else {
                cutPath = videoCutService.cutYoutubeClipToShort(
                    entity.getId(),
                    entity.getSourceVideoId(),
                    entity.getClipTimeRange(),
                    entity.getOnScreenText()
                );
            }
            entity.setCutClipStatus("READY");
            entity.setCutClipPath(cutPath.toString());
            entity.setCutClipError(null);
            return toResponse(queuedShortRepository.save(entity));
        } catch (Exception ex) {
            entity.setCutClipStatus("FAILED");
            entity.setCutClipError(truncate(ex.getMessage(), 480));
            queuedShortRepository.save(entity);
            throw ex instanceof RuntimeException re ? re : new BadRequestException("Video cut failed: " + ex.getMessage());
        }
    }

    @Transactional(readOnly = true)
    public Resource loadCutClipResource(UUID shortId, UUID userId) {
        QueuedShort entity = queuedShortRepository.findByIdAndUserId(shortId, userId)
            .orElseThrow(() -> new ResourceNotFoundException("Queued Short not found"));
        if (!hasText(entity.getCutClipPath())) {
            throw new ResourceNotFoundException("Cut video clip is not ready yet");
        }
        Path p = Path.of(entity.getCutClipPath());
        if (!Files.isRegularFile(p)) {
            throw new ResourceNotFoundException("Cut video clip file was not found on disk");
        }
        return new FileSystemResource(p);
    }

    public QueuedShortResponse postImmediately(
        UUID shortId,
        MultipartFile videoFile,
        String privacyStatus,
        UUID userId
    ) {
        return postImmediately(shortId, videoFile, false, privacyStatus, userId);
    }

    @Transactional
    public QueuedShortResponse postImmediately(
        UUID shortId,
        MultipartFile videoFile,
        boolean useAutoCut,
        String privacyStatus,
        UUID userId
    ) {
        QueuedShort entity = queuedShortRepository.findByIdAndUserId(shortId, userId)
            .orElseThrow(() -> new ResourceNotFoundException("Queued Short not found"));

        byte[] clipBytes = null;
        String clipMime = "video/mp4";

        if (videoFile != null && !videoFile.isEmpty()) {
            try {
                clipBytes = videoFile.getBytes();
                if (hasText(videoFile.getContentType())) {
                    clipMime = videoFile.getContentType();
                }
            } catch (IOException ex) {
                throw new BadRequestException("Unable to read uploaded video clip: " + ex.getMessage());
            }
        } else if (useAutoCut) {
            if (!hasText(entity.getCutClipPath()) || !Files.isRegularFile(Path.of(entity.getCutClipPath()))) {
                throw new BadRequestException("Auto-cut 9:16 video clip is not ready yet. Click Cut Video Now first.");
            }
            try {
                clipBytes = Files.readAllBytes(Path.of(entity.getCutClipPath()));
            } catch (IOException ex) {
                throw new BadRequestException("Unable to read cut video clip: " + ex.getMessage());
            }
        }

        if (clipBytes != null && clipBytes.length > 0) {
            if (youtubePublishService == null) {
                throw new BadRequestException("YouTube publish service is unavailable");
            }
            List<String> hashtags = hasText(entity.getHashtagsCsv())
                ? Arrays.stream(entity.getHashtagsCsv().split(",")).map(String::trim).filter(s -> !s.isBlank()).toList()
                : List.of("shorts");

            UploadedYoutubeVideoResult uploaded = youtubePublishService.uploadShortVideo(
                userId,
                entity.getShortTitle(),
                entity.getShortsCaption(),
                hashtags,
                privacyStatus,
                clipBytes,
                clipMime
            );
            entity.setPublishedYoutubeVideoId(uploaded.videoId());
            entity.setPublishedYoutubeUrl(uploaded.shortsUrl());
        }

        entity.setStatus("POSTED");
        entity.setScheduledFor(Instant.now());
        return toResponse(queuedShortRepository.save(entity));
    }

    private void scheduleAsyncVideoCut(QueuedShort saved) {
        if (videoCutService == null || saved.getId() == null) {
            return;
        }
        UUID id = saved.getId();
        String sourceVideoId = saved.getSourceVideoId();
        String clipRange = saved.getClipTimeRange();
        String overlayText = saved.getOnScreenText();

        Runnable task = () -> CompletableFuture.runAsync(() -> {
            try {
                Path cutPath = videoCutService.cutYoutubeClipToShort(id, sourceVideoId, clipRange, overlayText);
                queuedShortRepository.findById(id).ifPresent(row -> {
                    row.setCutClipStatus("READY");
                    row.setCutClipPath(cutPath.toString());
                    row.setCutClipError(null);
                    queuedShortRepository.save(row);
                });
            } catch (Exception ex) {
                log.warn("Background Short video cut failed for {}: {}", id, ex.getMessage());
                queuedShortRepository.findById(id).ifPresent(row -> {
                    row.setCutClipStatus("FAILED");
                    row.setCutClipError(truncate(ex.getMessage(), 480));
                    queuedShortRepository.save(row);
                });
            }
        }, cutExecutor);

        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    task.run();
                }
            });
        } else {
            task.run();
        }
    }

    private ShortDraftPayload generateCrispShortDraft(UUID userId, ChannelVideoDto video, String tone) {
        try {
            ResolvedApiKey resolvedKey = settingsService.resolveKeyForExecution(userId, false);
            String model = hasText(appProperties.getGemini().getFastModel())
                ? appProperties.getGemini().getFastModel()
                : AiOrchestratorService.MODEL_FAST;

            String systemInstruction = """
                You are StudioPulse AI's Senior YouTube Shorts Editor.
                Convert a Long-Form YouTube video into ONE crisp, high-retention 15-to-40 second vertical YouTube Short ready to post in the future.
                Rules:
                - clipTimeRange: exact tight slice in "MM:SS - MM:SS" inside the long video's duration (15 to 40 seconds, zero slow intro/filler).
                - shortTitle: <= 50 characters, punchy scroll-stopping hook without spoiling the ending.
                - hookLine: 1 sharp spoken/opening hook sentence (< 12 words) for the first 2.5 seconds.
                - onScreenText: 2 to 5 bold words displayed in top-third vertical safe zone.
                - verticalCropNotes: concise 9:16 crop/framing/zoom cut instructions so the clip looks crisp and native.
                - shortsCaption: punchy 1-2 line vertical caption ending with #shorts and 2 relevant tags (NO 00:00 chapters).
                - scriptBeats: 3 crisp timing beats (0-3s Hook, 3-22s Payoff, 22-30s Loop/CTA).
                - crispScore: 80-99 quality/retention rating.
                Return ONLY valid JSON matching the schema.
                """;

            String prompt = """
                Target Tone: %s
                Long Video Title: %s
                Duration Seconds: %d
                Description: %s
                Timestamped Transcript / Context:
                %s
                """.formatted(
                tone,
                video.title(),
                video.durationSeconds(),
                ensureNonBlank(video.descriptionSnippet(), "None"),
                ensureNonBlank(video.transcriptPreview(), "No transcript available; base cut on strongest middle payoff segment.")
            );

            GenerateContentConfig config = GenerateContentConfig.builder()
                .systemInstruction(Content.fromParts(Part.fromText(systemInstruction)))
                .responseMimeType("application/json")
                .responseSchema(buildShortDraftSchema())
                .temperature(0.45f)
                .build();

            String json = shortDraftCaller.generateShortDraftJson(resolvedKey.apiKey(), model, prompt, config);
            if (hasText(json)) {
                return objectMapper.readValue(json, ShortDraftPayload.class);
            }
        } catch (Exception ex) {
            log.debug("Using smart fallback Short draft for video {}: {}", video.videoId(), ex.getMessage());
        }
        return buildFallbackShortDraft(video);
    }

    private ShortDraftPayload buildFallbackShortDraft(ChannelVideoDto video) {
        int dur = video.durationSeconds();
        int startSec = dur > 90 ? Math.min(dur / 3, 45) : (dur > 45 ? 10 : 0);
        int endSec = dur > 0 ? Math.min(dur, startSec + 30) : 30;
        if (endSec - startSec < 15 && dur >= 15) {
            startSec = Math.max(0, dur - 25);
            endSec = dur;
        }
        String range = formatMmSs(startSec) + " - " + formatMmSs(Math.max(startSec + 15, endSec));
        String baseTitle = ensureNonBlank(video.title(), "Best Highlight Moment");
        String crispTitle = clampTitle50(baseTitle.replaceAll("\\|.*$", "").trim(), baseTitle);

        return new ShortDraftPayload(
            range,
            Math.max(15, Math.min(45, endSec - startSec)),
            crispTitle,
            "Wait until you see the turning point in " + clampWords(crispTitle, 6) + "!",
            "WATCH THIS CLUTCH CUT",
            "Crop 9:16 centered on main action; punch in 115% at 0:03 and add bold dynamic captions in the upper safe zone.",
            crispTitle + " — full breakdown on the channel! #shorts #youtube",
            List.of("shorts", "highlights", "creator"),
            89,
            "0-3s Hook: Start mid-action at " + formatMmSs(startSec) + "\n3-24s Payoff: Trim all pauses and dead air\n24-30s Loop: Cut sharply back to opening frame + Related Video CTA"
        );
    }

    private ChannelVideoDto fetchVideoDetailsSafe(String videoId, String channelUrl, CreateQueuedShortRequest req) {
        try {
            ChannelVideoDto fetched = youtubeIngestionService.fetchVideoDetails(videoId, channelUrl);
            if (req.sourceDurationSeconds() != null && req.sourceDurationSeconds() > 0 && fetched.durationSeconds() == 0) {
                return new ChannelVideoDto(
                    fetched.videoId(),
                    hasText(fetched.title()) ? fetched.title() : ensureNonBlank(req.sourceVideoTitle(), "Long Video " + videoId),
                    fetched.url(),
                    hasText(req.sourceThumbnailUrl()) ? req.sourceThumbnailUrl() : fetched.thumbnailUrl(),
                    fetched.publishedAt(),
                    fetched.views(),
                    fetched.ratingAverage(),
                    fetched.ratingCount(),
                    fetched.descriptionSnippet(),
                    false,
                    fetched.titleLength(),
                    req.sourceDurationSeconds(),
                    fetched.commentsCount(),
                    fetched.watchTimeMinutes(),
                    fetched.avgViewDurationSeconds(),
                    fetched.subscribersGained(),
                    fetched.hasCaptions(),
                    fetched.transcriptPreview()
                );
            }
            return fetched;
        } catch (Exception ex) {
            String title = ensureNonBlank(req.sourceVideoTitle(), "YouTube Video (" + videoId + ")");
            String thumb = hasText(req.sourceThumbnailUrl())
                ? req.sourceThumbnailUrl().trim()
                : "https://i.ytimg.com/vi/" + videoId + "/hqdefault.jpg";
            return new ChannelVideoDto(
                videoId,
                title,
                "https://www.youtube.com/watch?v=" + videoId,
                thumb,
                "",
                0L,
                0.0,
                0L,
                "",
                false,
                title.length(),
                req.sourceDurationSeconds() != null ? req.sourceDurationSeconds() : 0,
                0L,
                0.0,
                0.0,
                0L,
                false,
                ""
            );
        }
    }

    private String callGeminiShortDraft(String apiKey, String model, String prompt, GenerateContentConfig config) {
        Client client = clientCache.computeIfAbsent(apiKey, key -> Client.builder()
            .apiKey(key)
            .httpOptions(HttpOptions.builder()
                .retryOptions(HttpRetryOptions.builder().attempts(1).build())
                .build())
            .build());
        GenerateContentResponse response = client.models.generateContent(
            model,
            Content.fromParts(Part.fromText(prompt)),
            config
        );
        return response != null ? response.text() : null;
    }

    private Schema buildShortDraftSchema() {
        Map<String, Schema> props = new LinkedHashMap<>();
        props.put("clipTimeRange", Schema.builder().type(Type.Known.STRING).build());
        props.put("clipDurationSeconds", Schema.builder().type(Type.Known.INTEGER).build());
        props.put("shortTitle", Schema.builder().type(Type.Known.STRING).build());
        props.put("hookLine", Schema.builder().type(Type.Known.STRING).build());
        props.put("onScreenText", Schema.builder().type(Type.Known.STRING).build());
        props.put("verticalCropNotes", Schema.builder().type(Type.Known.STRING).build());
        props.put("shortsCaption", Schema.builder().type(Type.Known.STRING).build());
        props.put("hashtags", Schema.builder().type(Type.Known.ARRAY)
            .items(Schema.builder().type(Type.Known.STRING).build()).build());
        props.put("crispScore", Schema.builder().type(Type.Known.INTEGER).build());
        props.put("scriptBeats", Schema.builder().type(Type.Known.STRING).build());

        return Schema.builder()
            .type(Type.Known.OBJECT)
            .properties(props)
            .required(List.of(
                "clipTimeRange", "clipDurationSeconds", "shortTitle", "hookLine",
                "onScreenText", "verticalCropNotes", "shortsCaption", "hashtags", "crispScore", "scriptBeats"
            ))
            .build();
    }

    private QueuedShortResponse toResponse(QueuedShort entity) {
        List<String> hashtags = hasText(entity.getHashtagsCsv())
            ? Arrays.stream(entity.getHashtagsCsv().split(","))
                .map(String::trim)
                .filter(s -> !s.isBlank())
                .toList()
            : List.of("shorts");

        boolean clipReady = "READY".equals(entity.getCutClipStatus())
            && hasText(entity.getCutClipPath())
            && Files.isRegularFile(Path.of(entity.getCutClipPath()));

        return new QueuedShortResponse(
            entity.getId(),
            entity.getProjectId(),
            entity.getSourceVideoId(),
            entity.getSourceVideoTitle(),
            entity.getSourceVideoUrl(),
            entity.getSourceThumbnailUrl(),
            entity.getSourceDurationSeconds() != null ? entity.getSourceDurationSeconds() : 0,
            entity.getClipTimeRange(),
            entity.getClipDurationSeconds() != null ? entity.getClipDurationSeconds() : 30,
            entity.getShortTitle(),
            entity.getHookLine(),
            entity.getOnScreenText(),
            entity.getVerticalCropNotes(),
            entity.getShortsCaption(),
            hashtags,
            entity.getCrispScore() != null ? entity.getCrispScore() : 90,
            entity.getScriptBeats(),
            entity.getStatus(),
            entity.getScheduledFor(),
            Boolean.TRUE.equals(entity.getAutoCreated()),
            entity.getPublishedYoutubeVideoId(),
            entity.getPublishedYoutubeUrl(),
            hasText(entity.getCutClipStatus()) ? entity.getCutClipStatus() : "PENDING",
            clipReady,
            clipReady ? "/api/shorts-queue/" + entity.getId() + "/clip.mp4" : null,
            entity.getCutClipError(),
            entity.getCreatedAt(),
            entity.getUpdatedAt()
        );
    }

    private record ClipRange(String range, int durationSeconds) {}

    private static ClipRange normalizeClipRange(String rawRange, Integer totalDurationSeconds) {
        int maxDur = (totalDurationSeconds != null && totalDurationSeconds > 0) ? totalDurationSeconds : 600;
        int start = 0;
        int end = Math.min(30, maxDur);
        if (hasText(rawRange)) {
            Matcher m = RANGE_PATTERN.matcher(rawRange.trim());
            if (m.find()) {
                start = parseMmSs(m.group(1));
                end = parseMmSs(m.group(2));
            }
        }
        if (start >= maxDur && maxDur > 20) {
            start = Math.max(0, maxDur - 30);
        }
        if (end <= start) {
            end = Math.min(maxDur, start + 30);
        }
        if (end - start > 55) {
            end = start + 35;
        }
        if (end - start < 15 && maxDur >= start + 15) {
            end = start + 25;
        }
        end = Math.min(maxDur > 15 ? maxDur : 45, end);
        int duration = Math.max(10, end - start);
        return new ClipRange(formatMmSs(start) + " - " + formatMmSs(end), duration);
    }

    private static int parseMmSs(String mmss) {
        String[] parts = mmss.split(":");
        if (parts.length != 2) return 0;
        return Math.max(0, Integer.parseInt(parts[0]) * 60 + Integer.parseInt(parts[1]));
    }

    private static String formatMmSs(int totalSeconds) {
        int safe = Math.max(0, totalSeconds);
        return String.format(Locale.ROOT, "%02d:%02d", safe / 60, safe % 60);
    }

    private static String clampTitle50(String candidate, String fallbackTitle) {
        String base = hasText(candidate) ? candidate.trim() : ensureNonBlank(fallbackTitle, "Must-Watch Short");
        if (base.length() <= 50) {
            return base;
        }
        String sliced = base.substring(0, 49).trim();
        int lastSpace = sliced.lastIndexOf(' ');
        if (lastSpace > 24) {
            sliced = sliced.substring(0, lastSpace);
        }
        return sliced;
    }

    private static String clampWords(String text, int maxWords) {
        String[] words = text.trim().split("\\s+");
        if (words.length <= maxWords) return text.trim();
        return String.join(" ", Arrays.copyOfRange(words, 0, maxWords));
    }

    private static String ensureShortsCaption(String caption, String fallbackTitle) {
        String base = hasText(caption)
            ? caption.trim()
            : clampTitle50(fallbackTitle, "Crisp Highlight") + " #shorts";
        if (!base.toLowerCase(Locale.ROOT).contains("#short")) {
            base = base + " #shorts";
        }
        return base;
    }

    private static String joinHashtags(List<String> tags) {
        if (tags == null || tags.isEmpty()) {
            return "shorts,highlights";
        }
        List<String> cleaned = tags.stream()
            .filter(ShortsQueueService::hasText)
            .map(t -> t.trim().replaceFirst("^#+", ""))
            .distinct()
            .limit(8)
            .toList();
        return cleaned.isEmpty() ? "shorts,highlights" : String.join(",", cleaned);
    }

    private static Optional<Instant> parseScheduledInstant(String iso) {
        if (!hasText(iso)) return Optional.empty();
        try {
            return Optional.of(Instant.parse(iso.trim()));
        } catch (Exception ex) {
            return Optional.empty();
        }
    }

    private static String validateVideoId(String videoId) {
        if (!hasText(videoId) || !videoId.trim().matches("^[A-Za-z0-9_-]{6,15}$")) {
            throw new BadRequestException("Invalid YouTube source video ID");
        }
        return videoId.trim();
    }

    private static String ensureNonBlank(String value, String fallback) {
        return hasText(value) ? value.trim() : fallback;
    }

    private static String truncate(String value, int maxLen) {
        if (value == null) return "";
        String t = value.trim();
        return t.length() <= maxLen ? t : t.substring(0, maxLen);
    }

    private static boolean hasText(String val) {
        return val != null && !val.isBlank();
    }
}
