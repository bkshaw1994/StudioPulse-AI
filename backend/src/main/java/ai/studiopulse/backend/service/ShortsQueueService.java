package ai.studiopulse.backend.service;

import ai.studiopulse.backend.config.AppProperties;
import ai.studiopulse.backend.dto.GenerationDtos.ChannelVideoDto;
import ai.studiopulse.backend.dto.ProjectDtos.ProjectResponse;
import ai.studiopulse.backend.dto.ShortsQueueDtos.AiEditPlanDto;
import ai.studiopulse.backend.dto.ShortsQueueDtos.BatchEnhanceShortsResponse;
import ai.studiopulse.backend.dto.ShortsQueueDtos.CreateQueuedShortRequest;
import ai.studiopulse.backend.dto.ShortsQueueDtos.EnhanceShortRequest;
import ai.studiopulse.backend.dto.ShortsQueueDtos.LongVideoSeed;
import ai.studiopulse.backend.dto.ShortsQueueDtos.QueuedShortResponse;
import ai.studiopulse.backend.dto.ShortsQueueDtos.PostProgressResponse;
import ai.studiopulse.backend.dto.ShortsQueueDtos.SyncNewLongUploadsRequest;
import ai.studiopulse.backend.dto.ShortsQueueDtos.SyncNewLongUploadsResponse;
import ai.studiopulse.backend.dto.ShortsQueueDtos.TimedCaptionBeatDto;
import ai.studiopulse.backend.dto.ShortsQueueDtos.UpdateQueuedShortRequest;
import ai.studiopulse.backend.entity.QueuedShort;
import ai.studiopulse.backend.exception.BadRequestException;
import ai.studiopulse.backend.exception.ResourceNotFoundException;
import ai.studiopulse.backend.repository.QueuedShortRepository;
import ai.studiopulse.backend.security.UploadSecurityValidator;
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
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Semaphore;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

@Slf4j
@Service
public class ShortsQueueService {

    private static final Set<String> ALLOWED_STATUSES = Set.of("READY", "SCHEDULED", "POSTED");
    private static final Set<String> ALLOWED_CUT_MODES = Set.of("SINGLE", "MIX");
    private static final Set<String> ALLOWED_EDIT_STYLES = Set.of(
        "AUTO", "VIRAL_HYPE", "GAMING_ADRENALINE", "CINEMATIC_EPIC", "CRISP_TUTORIAL"
    );
    private static final Pattern RANGE_PATTERN = Pattern.compile(
        "(\\d{1,2}:\\d{2})\\s*[-–—to]+\\s*(\\d{1,2}:\\d{2})"
    );
    private static final Pattern TRANSCRIPT_LINE_PATTERN = Pattern.compile(
        "\\[(\\d{1,2}:\\d{2})\\]\\s*(.+)"
    );
    private static final List<String> HIGHLIGHT_KEYWORDS = List.of(
        "best", "clutch", "insane", "secret", "hack", "tip", "trick", "mistake",
        "win", "won", "boss", "final", "crazy", "important", "unlock", "fix",
        "reveal", "secret", "never", "always", "biggest", "key", "huge", "warning"
    );
    private static final int MAX_SYNC_BATCH = 5;
    private static final int MAX_MIX_SEGMENTS = 8;
    private static final int MIN_MIX_DURATION_SECONDS = 60;
    private static final int MAX_MIX_DURATION_SECONDS = 90;
    private static final int TARGET_MIX_DURATION_SECONDS = 75;
    private static final long POST_PROGRESS_TTL_HOURS = 1;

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
    private final Map<UUID, UploadProgress> postProgressByShortId = new ConcurrentHashMap<>();
    private final ExecutorService cutExecutor = Executors.newVirtualThreadPerTaskExecutor();
    private final Semaphore cutConcurrencyLimiter = new Semaphore(4);

    @Autowired(required = false)
    private SupabaseSyncService supabaseSyncService;

    @Autowired(required = false)
    private InstagramPublishService instagramPublishService;

    private QueuedShort saveAndSync(QueuedShort entity) {
        QueuedShort saved = queuedShortRepository.save(entity);
        if (supabaseSyncService != null) {
            supabaseSyncService.syncQueuedShort(saved);
        }
        return saved;
    }

    private record UploadProgress(String status, int percent, Instant updatedAt) {}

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

    public PostProgressResponse getPostProgress(UUID shortId, UUID userId) {
        queuedShortRepository.findByIdAndUserId(shortId, userId)
            .orElseThrow(() -> new ResourceNotFoundException("Queued Short not found"));

        UploadProgress progress = postProgressByShortId.get(shortId);
        if (progress == null || progress.updatedAt().isBefore(Instant.now().minus(POST_PROGRESS_TTL_HOURS, ChronoUnit.HOURS))) {
            return new PostProgressResponse("IDLE", 0);
        }
        return new PostProgressResponse(progress.status(), progress.percent());
    }

    @Transactional
    public QueuedShortResponse createFromLongVideo(CreateQueuedShortRequest request, UUID userId) {
        String videoId = validateVideoId(request.sourceVideoId());
        ProjectResponse channel = projectService.getPrimaryChannelWorkspace(userId);
        if (channel == null) {
            throw new BadRequestException("Connect your YouTube channel first to create Shorts from long videos");
        }

        String cutMode = normalizeCutMode(request.cutMode());
        boolean regenerate = Boolean.TRUE.equals(request.regenerate());
        Optional<QueuedShort> existing = queuedShortRepository
            .findFirstByUserIdAndSourceVideoIdAndCutModeOrderByCreatedAtDesc(userId, videoId, cutMode);
        if (existing.isPresent() && !regenerate) {
            return toResponse(existing.get());
        }

        ChannelVideoDto videoDetails = fetchVideoDetailsSafe(videoId, channel.youtubeUrl(), request);
        String tone = hasText(request.tone()) ? request.tone().trim() : channel.defaultTone();
        Instant scheduledFor = parseScheduledInstant(request.scheduledForIso())
            .orElseGet(() -> Instant.now().plus(1, ChronoUnit.DAYS).truncatedTo(ChronoUnit.HOURS));

        ShortDraftPayload draft = ensureMixHighlightDraft(
            generateCrispShortDraft(userId, videoDetails, tone, cutMode),
            videoDetails,
            cutMode
        );
        ClipRange normalizedRange = normalizeClipRange(draft.clipTimeRange(), videoDetails.durationSeconds(), cutMode);

        QueuedShort entity = existing.filter(ignored -> regenerate).orElseGet(QueuedShort::new);
        if (regenerate && existing.isPresent()) {
            entity.setPublishedYoutubeVideoId(null);
            entity.setPublishedYoutubeUrl(null);
            entity.setPublishedInstagramMediaId(null);
            entity.setPublishedInstagramUrl(null);
        }
        entity.setUserId(userId);
        entity.setProjectId(channel.id());
        entity.setSourceVideoId(videoId);
        entity.setSourceVideoTitle(truncate(videoDetails.title(), 240));
        String sourceVideoUrl = "https://www.youtube.com/watch?v=" + videoId;
        entity.setSourceVideoUrl(sourceVideoUrl);
        entity.setSourceThumbnailUrl(hasText(videoDetails.thumbnailUrl())
            ? videoDetails.thumbnailUrl()
            : "https://i.ytimg.com/vi/" + videoId + "/hqdefault.jpg");
        entity.setSourceDurationSeconds(Math.max(0, videoDetails.durationSeconds()));
        entity.setCutMode(cutMode);
        entity.setClipTimeRange(truncate(normalizedRange.range(), 240));
        entity.setClipDurationSeconds(normalizedRange.durationSeconds());
        entity.setShortTitle(clampTitle50(draft.shortTitle(), videoDetails.title()));
        entity.setHookLine(truncate(ensureNonBlank(draft.hookLine(), "Watch this clutch moment before scrolling!"), 240));
        entity.setOnScreenText(truncate(ensureNonBlank(draft.onScreenText(), "WAIT FOR THIS MOMENT"), 160));
        entity.setVerticalCropNotes(truncate(
            ensureNonBlank(draft.verticalCropNotes(), "9:16 center-subject punch-in with dynamic top caption zone"),
            260
        ));
        entity.setShortsCaption(ensureShortsCaption(draft.shortsCaption(), videoDetails.title(), sourceVideoUrl));
        entity.setHashtagsCsv(joinHashtags(draft.hashtags()));
        entity.setCrispScore(Math.max(70, Math.min(100, draft.crispScore() > 0 ? draft.crispScore() : 91)));
        entity.setScriptBeats(ensureNonBlank(
            draft.scriptBeats(),
            "0-3s Hook: Immediate visual tension\n3-24s Payoff: Core highlight without filler\n24-30s Loop: Clean end frame linking back to full video"
        ));
        entity.setStatus("SCHEDULED");
        entity.setScheduledFor(scheduledFor);
        entity.setAutoCreated(Boolean.TRUE.equals(request.autoCreated()));
        String requestedEditStyle = normalizeEditStyle(request.editStyle());
        AiEditPlanDto editPlan = buildDeterministicEditPlan(
            requestedEditStyle,
            videoDetails.title(),
            entity.getShortTitle(),
            entity.getHookLine(),
            entity.getOnScreenText(),
            entity.getScriptBeats(),
            entity.getClipTimeRange(),
            entity.getClipDurationSeconds(),
            videoDetails.transcriptPreview(),
            null
        );
        entity.setEditStyle(editPlan.presetName());
        entity.setAiEditNotes(truncate(editPlan.aiRationale(), 400));
        entity.setEditPlanJson(writeEditPlanJson(editPlan));
        if (videoCutService != null) {
            entity.setCutClipStatus("CUTTING");
            entity.setCutClipError(null);
        } else {
            entity.setCutClipStatus("PENDING");
        }

        QueuedShort saved = saveAndSync(entity);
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
                break;
            }
            Instant slot = baseSlot.plus(created * 2L, ChronoUnit.DAYS);
            String syncMode = normalizeCutMode(request.cutMode());
            QueuedShortResponse queued = createFromLongVideo(
                new CreateQueuedShortRequest(
                    vid,
                    seed.title(),
                    seed.thumbnailUrl(),
                    seed.durationSeconds(),
                    request.tone(),
                    slot.toString(),
                    true,
                    false,
                    syncMode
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
        if (hasText(request.cutMode())) {
            String normalizedMode = normalizeCutMode(request.cutMode());
            if (!ALLOWED_CUT_MODES.contains(normalizedMode)) {
                throw new BadRequestException("Invalid cutMode. Allowed values: SINGLE, MIX");
            }
            entity.setCutMode(normalizedMode);
        }
        if (hasText(request.clipTimeRange())) {
            ClipRange range = normalizeClipRange(
                request.clipTimeRange(),
                entity.getSourceDurationSeconds(),
                entity.getCutMode()
            );
            entity.setClipTimeRange(truncate(range.range(), 240));
            entity.setClipDurationSeconds(range.durationSeconds());
        }
        if (hasText(request.onScreenText())) {
            entity.setOnScreenText(truncate(request.onScreenText().trim(), 160));
        }
        if (hasText(request.verticalCropNotes())) {
            entity.setVerticalCropNotes(truncate(request.verticalCropNotes().trim(), 260));
        }
        if (hasText(request.shortsCaption())) {
            String sourceUrl = resolveSourceVideoUrl(entity.getSourceVideoUrl(), entity.getSourceVideoId());
            entity.setShortsCaption(ensureShortsCaption(request.shortsCaption(), entity.getSourceVideoTitle(), sourceUrl));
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
        if (hasText(request.editStyle())) {
            String normalizedStyle = normalizeEditStyle(request.editStyle());
            AiEditPlanDto updatedPlan = buildDeterministicEditPlan(
                normalizedStyle,
                entity.getSourceVideoTitle(),
                entity.getShortTitle(),
                entity.getHookLine(),
                entity.getOnScreenText(),
                entity.getScriptBeats(),
                entity.getClipTimeRange(),
                entity.getClipDurationSeconds() != null ? entity.getClipDurationSeconds() : 30,
                null,
                null
            );
            entity.setEditStyle(updatedPlan.presetName());
            entity.setAiEditNotes(truncate(updatedPlan.aiRationale(), 400));
            entity.setEditPlanJson(writeEditPlanJson(updatedPlan));
        }

        return toResponse(saveAndSync(entity));
    }

    @Transactional
    public void deleteQueuedShort(UUID shortId, UUID userId) {
        QueuedShort entity = queuedShortRepository.findByIdAndUserId(shortId, userId)
            .orElseThrow(() -> new ResourceNotFoundException("Queued Short not found"));
        if (videoCutService != null) {
            videoCutService.deleteClipIfExists(entity.getCutClipPath());
        }
        queuedShortRepository.delete(entity);
        if (supabaseSyncService != null) {
            supabaseSyncService.deleteRecord("queued_shorts", entity.getId());
        }
    }

    public QueuedShortResponse cutClipNow(UUID shortId, MultipartFile sourceFile, UUID userId) {
        return cutClipNow(shortId, sourceFile, userId, false);
    }

    public QueuedShortResponse cutClipNow(UUID shortId, MultipartFile sourceFile, UUID userId, boolean preserveOriginalFormat) {
        if (videoCutService == null) {
            throw new BadRequestException("Automatic video cutting service is unavailable");
        }
        QueuedShort entity = queuedShortRepository.findByIdAndUserId(shortId, userId)
            .orElseThrow(() -> new ResourceNotFoundException("Queued Short not found"));

        entity.setCutClipStatus("CUTTING");
        entity.setCutClipError(null);
        saveAndSync(entity);

        try {
            AiEditPlanDto editPlan = resolveOrBuildEditPlan(entity);
            entity.setEditStyle(editPlan.presetName());
            entity.setAiEditNotes(truncate(editPlan.aiRationale(), 400));
            entity.setEditPlanJson(writeEditPlanJson(editPlan));

            Path cutPath;
            if (sourceFile != null && !sourceFile.isEmpty()) {
                byte[] sourceBytes = sourceFile.getBytes();
                UploadSecurityValidator.validateVideoPayload(
                    sourceBytes,
                    sourceFile.getContentType(),
                    UploadSecurityValidator.MAX_VIDEO_UPLOAD_BYTES
                );
                cutPath = videoCutService.cutUploadedSourceToShort(
                    entity.getId(),
                    sourceBytes,
                    entity.getClipTimeRange(),
                    entity.getOnScreenText(),
                    editPlan
                );
            } else {
                cutPath = videoCutService.cutYoutubeClipToShort(
                    entity.getId(),
                    entity.getSourceVideoId(),
                    entity.getClipTimeRange(),
                    entity.getOnScreenText(),
                    editPlan,
                    preserveOriginalFormat
                );
            }
            entity.setCutClipStatus("READY");
            entity.setCutClipPath(cutPath.toString());
            entity.setCutClipError(null);
            return toResponse(saveAndSync(entity));
        } catch (Exception ex) {
            entity.setCutClipStatus("FAILED");
            entity.setCutClipError(truncate(ex.getMessage(), 480));
            saveAndSync(entity);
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
        Path p = resolveClipPath(entity.getCutClipPath());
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

    private record ClipPayload(byte[] bytes, String mimeType) {}

    private ClipPayload resolveClipPayload(QueuedShort entity, MultipartFile videoFile, boolean useAutoCut) {
        if (videoFile != null && !videoFile.isEmpty()) {
            try {
                byte[] bytes = videoFile.getBytes();
                UploadSecurityValidator.validateVideoPayload(
                    bytes,
                    videoFile.getContentType(),
                    UploadSecurityValidator.MAX_VIDEO_UPLOAD_BYTES
                );
                String mime = hasText(videoFile.getContentType()) ? videoFile.getContentType() : "video/mp4";
                return new ClipPayload(bytes, mime);
            } catch (IOException ex) {
                throw new BadRequestException("Unable to read uploaded video clip: " + ex.getMessage());
            }
        }
        if (useAutoCut) {
            if (!hasText(entity.getCutClipPath())) {
                throw new BadRequestException("Auto-cut 9:16 video clip is not ready yet. Click Cut Video Now first.");
            }
            Path safeClipPath = resolveClipPath(entity.getCutClipPath());
            if (!Files.isRegularFile(safeClipPath)) {
                throw new BadRequestException("Auto-cut 9:16 video clip is not ready yet. Click Cut Video Now first.");
            }
            try {
                return new ClipPayload(Files.readAllBytes(safeClipPath), "video/mp4");
            } catch (IOException ex) {
                throw new BadRequestException("Unable to read cut video clip: " + ex.getMessage());
            }
        }
        return new ClipPayload(null, "video/mp4");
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
        postProgressByShortId.remove(shortId);

        ClipPayload clipPayload = resolveClipPayload(entity, videoFile, useAutoCut);
        if (clipPayload.bytes() != null && clipPayload.bytes().length > 0) {
            if (youtubePublishService == null) {
                throw new BadRequestException("YouTube publish service is unavailable");
            }
            List<String> hashtags = hasText(entity.getHashtagsCsv())
                ? Arrays.stream(entity.getHashtagsCsv().split(",")).map(String::trim).filter(s -> !s.isBlank()).toList()
                : List.of("shorts");

            String sourceUrl = resolveSourceVideoUrl(entity.getSourceVideoUrl(), entity.getSourceVideoId());
            String publishDescription = ensureShortsCaption(entity.getShortsCaption(), entity.getShortTitle(), sourceUrl);
            entity.setShortsCaption(publishDescription);

            updatePostProgress(shortId, "UPLOADING", 0);
            UploadedYoutubeVideoResult uploaded;
            try {
                uploaded = youtubePublishService.uploadShortVideo(
                    userId,
                    entity.getShortTitle(),
                    publishDescription,
                    hashtags,
                    privacyStatus,
                    clipPayload.bytes(),
                    clipPayload.mimeType(),
                    percent -> updatePostProgress(shortId, "UPLOADING", percent)
                );
            } catch (RuntimeException ex) {
                UploadProgress current = postProgressByShortId.get(shortId);
                updatePostProgress(shortId, "FAILED", current != null ? current.percent() : 0);
                throw ex;
            }
            updatePostProgress(shortId, "COMPLETE", 100);
            entity.setPublishedYoutubeVideoId(uploaded.videoId());
            entity.setPublishedYoutubeUrl(uploaded.shortsUrl());
        }

        entity.setStatus("POSTED");
        entity.setScheduledFor(Instant.now());
        return toResponse(saveAndSync(entity));
    }

    @Transactional
    public QueuedShortResponse postToInstagramReel(
        UUID shortId,
        MultipartFile videoFile,
        boolean useAutoCut,
        UUID userId
    ) {
        QueuedShort entity = queuedShortRepository.findByIdAndUserId(shortId, userId)
            .orElseThrow(() -> new ResourceNotFoundException("Queued Short not found"));
        postProgressByShortId.remove(shortId);

        ClipPayload clipPayload = resolveClipPayload(entity, videoFile, useAutoCut);
        if (clipPayload.bytes() == null || clipPayload.bytes().length == 0) {
            throw new BadRequestException(
                "Attach an .mp4 video file or generate the 9:16 cut clip first before posting to Instagram Reels."
            );
        }
        if (instagramPublishService == null) {
            throw new BadRequestException("Instagram publish service is unavailable");
        }

        String sourceUrl = resolveSourceVideoUrl(entity.getSourceVideoUrl(), entity.getSourceVideoId());
        String baseCaption = ensureShortsCaption(entity.getShortsCaption(), entity.getShortTitle(), sourceUrl);
        String tagsSuffix = hasText(entity.getHashtagsCsv())
            ? Arrays.stream(entity.getHashtagsCsv().split(","))
                .map(String::trim)
                .filter(s -> !s.isBlank())
                .map(tag -> tag.startsWith("#") ? tag : "#" + tag)
                .distinct()
                .reduce((a, b) -> a + " " + b)
                .orElse("")
            : "#reels #shorts";
        String reelCaption = baseCaption.contains("#") ? baseCaption : baseCaption + "\n\n" + tagsSuffix;

        updatePostProgress(shortId, "UPLOADING", 0);
        try {
            var uploaded = instagramPublishService.uploadReelVideo(
                userId,
                reelCaption,
                clipPayload.bytes(),
                clipPayload.mimeType(),
                percent -> updatePostProgress(shortId, "UPLOADING", percent)
            );
            updatePostProgress(shortId, "COMPLETE", 100);
            entity.setPublishedInstagramMediaId(uploaded.mediaId());
            entity.setPublishedInstagramUrl(uploaded.permalink());
            entity.setStatus("POSTED");
            if (entity.getScheduledFor() == null) {
                entity.setScheduledFor(Instant.now());
            }
            return toResponse(saveAndSync(entity));
        } catch (RuntimeException ex) {
            UploadProgress current = postProgressByShortId.get(shortId);
            updatePostProgress(shortId, "FAILED", current != null ? current.percent() : 0);
            throw ex;
        }
    }

    private Path resolveClipPath(String rawPath) {
        Path baseDir = videoCutService != null
            ? videoCutService.getClipsDirectory()
            : Path.of("data", "shorts-clips").toAbsolutePath().normalize();
        return UploadSecurityValidator.resolveContainedPath(baseDir, rawPath);
    }

    private void updatePostProgress(UUID shortId, String status, int percent) {
        Instant now = Instant.now();
        postProgressByShortId.entrySet().removeIf(entry ->
            entry.getValue().updatedAt().isBefore(now.minus(POST_PROGRESS_TTL_HOURS, ChronoUnit.HOURS))
        );
        postProgressByShortId.put(shortId, new UploadProgress(status, Math.max(0, Math.min(100, percent)), now));
    }

    public QueuedShortResponse enhanceShortWithAi(UUID shortId, EnhanceShortRequest request, UUID userId) {
        QueuedShort entity = queuedShortRepository.findByIdAndUserId(shortId, userId)
            .orElseThrow(() -> new ResourceNotFoundException("Queued Short not found"));
        String requestedStyle = hasText(request != null ? request.editStyle() : null)
            ? normalizeEditStyle(request.editStyle())
            : normalizeEditStyle(entity.getEditStyle());
        boolean useAi = request == null || !Boolean.FALSE.equals(request.regenerateWithAi());
        String customDirection = request != null ? request.customDirection() : null;

        EnhancementResult enhanced = applyAiEnhancementToEntity(entity, requestedStyle, customDirection, useAi, userId);
        return toResponse(saveAndSync(enhanced.entity()));
    }

    public BatchEnhanceShortsResponse enhanceAllShortsWithAi(EnhanceShortRequest request, UUID userId) {
        List<QueuedShort> allShorts = queuedShortRepository.findAllByUserIdOrderByCreatedAtDesc(userId);
        if (allShorts.isEmpty()) {
            return new BatchEnhanceShortsResponse(0, 0, 0, 0, List.of());
        }
        String requestedStyle = hasText(request != null ? request.editStyle() : null)
            ? normalizeEditStyle(request.editStyle())
            : "AUTO";
        boolean useAi = request == null || !Boolean.FALSE.equals(request.regenerateWithAi());
        String customDirection = request != null ? request.customDirection() : null;

        int enhancedCount = 0;
        int reRenderedCount = 0;
        int pendingCount = 0;
        List<QueuedShortResponse> responses = new ArrayList<>(allShorts.size());
        for (int i = 0; i < allShorts.size(); i++) {
            QueuedShort entity = allShorts.get(i);
            String targetStyle = "AUTO".equals(requestedStyle) && hasText(entity.getEditStyle())
                ? normalizeEditStyle(entity.getEditStyle())
                : requestedStyle;
            boolean allowLlm = useAi && i < 8;
            EnhancementResult result = applyAiEnhancementToEntity(entity, targetStyle, customDirection, allowLlm, userId);
            QueuedShort saved = saveAndSync(result.entity());
            responses.add(toResponse(saved));
            enhancedCount++;
            if (result.reRenderedLocalClip()) {
                reRenderedCount++;
            } else if (!"READY".equals(saved.getCutClipStatus())) {
                pendingCount++;
            }
        }
        return new BatchEnhanceShortsResponse(
            allShorts.size(),
            enhancedCount,
            reRenderedCount,
            pendingCount,
            responses
        );
    }

    private record EnhancementResult(QueuedShort entity, boolean reRenderedLocalClip) {}

    private EnhancementResult applyAiEnhancementToEntity(
        QueuedShort entity,
        String targetStyle,
        String customDirection,
        boolean allowLlm,
        UUID userId
    ) {
        AiEditPlanDto plan = allowLlm
            ? generateAiEditPlan(userId, entity, targetStyle, customDirection)
            : buildDeterministicEditPlan(
                targetStyle,
                entity.getSourceVideoTitle(),
                entity.getShortTitle(),
                entity.getHookLine(),
                entity.getOnScreenText(),
                entity.getScriptBeats(),
                entity.getClipTimeRange(),
                entity.getClipDurationSeconds() != null ? entity.getClipDurationSeconds() : 30,
                null,
                customDirection
            );
        entity.setEditStyle(plan.presetName());
        entity.setAiEditNotes(truncate(plan.aiRationale(), 400));
        entity.setEditPlanJson(writeEditPlanJson(plan));
        if (hasText(plan.hookBannerText())) {
            entity.setOnScreenText(truncate(plan.hookBannerText(), 160));
        }
        entity.setVerticalCropNotes(truncate(buildVerticalNotesFromPlan(plan), 260));
        int currentScore = entity.getCrispScore() != null ? entity.getCrispScore() : 90;
        entity.setCrispScore(Math.min(99, Math.max(91, currentScore + 3)));

        boolean reRendered = false;
        if (videoCutService != null && entity.getId() != null
            && videoCutService.hasLocalClipSource(entity.getId(), entity.getCutClipPath())) {
            Path currentPath = hasText(entity.getCutClipPath()) ? resolveClipPath(entity.getCutClipPath()) : null;
            Optional<Path> rendered = videoCutService.enhanceExistingClip(
                entity.getId(),
                currentPath,
                entity.getClipDurationSeconds() != null ? entity.getClipDurationSeconds() : 30,
                entity.getOnScreenText(),
                plan
            );
            if (rendered.isPresent()) {
                entity.setCutClipStatus("READY");
                entity.setCutClipPath(rendered.get().toString());
                entity.setCutClipError(null);
                reRendered = true;
            }
        }
        return new EnhancementResult(entity, reRendered);
    }

    private void scheduleAsyncVideoCut(QueuedShort saved) {
        if (videoCutService == null || saved.getId() == null) {
            return;
        }
        UUID id = saved.getId();
        String sourceVideoId = saved.getSourceVideoId();
        String clipRange = saved.getClipTimeRange();
        String overlayText = saved.getOnScreenText();
        AiEditPlanDto editPlan = resolveOrBuildEditPlan(saved);

        Runnable task = () -> CompletableFuture.runAsync(() -> {
            boolean acquired = false;
            try {
                cutConcurrencyLimiter.acquire();
                acquired = true;
                Path cutPath = videoCutService.cutYoutubeClipToShort(id, sourceVideoId, clipRange, overlayText, editPlan);
                queuedShortRepository.findById(id).ifPresent(row -> {
                    row.setCutClipStatus("READY");
                    row.setCutClipPath(cutPath.toString());
                    row.setCutClipError(null);
                    saveAndSync(row);
                });
            } catch (Exception ex) {
                log.warn("Background Short video cut failed: {}", ex.getClass().getSimpleName());
                queuedShortRepository.findById(id).ifPresent(row -> {
                    row.setCutClipStatus("FAILED");
                    row.setCutClipError(truncate(ex.getMessage(), 480));
                    saveAndSync(row);
                });
            } finally {
                if (acquired) {
                    cutConcurrencyLimiter.release();
                }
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

    private ShortDraftPayload generateCrispShortDraft(UUID userId, ChannelVideoDto video, String tone, String cutMode) {
        boolean mixMode = "MIX".equals(cutMode);
        try {
            ResolvedApiKey resolvedKey = settingsService.resolveKeyForExecution(userId, false);
            String model = hasText(appProperties.getGemini().getFastModel())
                ? appProperties.getGemini().getFastModel()
                : AiOrchestratorService.MODEL_FAST;

            String systemInstruction = mixMode
                ? """
                    You are StudioPulse AI's Senior YouTube Shorts Highlight Editor.
                    Create ONE cohesive **1 to 1.5 minute (60-90 second) Mix Highlight Short** by stitching 5 to 7 high-impact highlight clips taken ONLY from the best/good areas of the Long-Form video.
                    Rules:
                    - clipTimeRange: 5 to 7 chronological highlight windows separated by commas, e.g. "00:45 - 00:58, 02:15 - 02:30, 04:10 - 04:24, 06:05 - 06:20, 08:40 - 08:55" (each clip 10-18 seconds, total combined duration strictly 60-90 seconds when source video >= 90s).
                    - Highlight Selection: Pick ONLY the highest-energy, high-value highlights (clutch plays, key breakthroughs, best tips, dramatic turns, payoff/climax). Strictly SKIP channel intros, greetings, sponsor reads, loading screens, dead air, and outros. Prioritize any [MOST REPLAYED PEAKS] if provided.
                    - shortTitle: <= 50 characters highlighting the best moments/payoff clearly.
                    - hookLine: 1 sharp spoken/opening hook sentence (< 12 words) teasing the top highlights.
                    - onScreenText: 2 to 5 bold words displayed in top-third vertical safe zone (e.g. "TOP HIGHLIGHTS (1 MIN)").
                    - verticalCropNotes: concise 9:16 crop + dynamic audio-leveled jump-cut transition cues linking the highlight clips cleanly.
                    - shortsCaption: punchy 1-2 line highlight reel caption ending with #shorts and 2 relevant tags (NO 00:00 chapters).
                    - scriptBeats: map each Part 1..N highlight timestamp cleanly with what makes that moment exciting.
                    - crispScore: 85-99 quality/retention rating.
                    Return ONLY valid JSON matching the schema.
                    """
                : """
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
                Cut Mode: %s
                Target Tone: %s
                Long Video Title: %s
                Duration Seconds: %d
                Description: %s
                Timestamped Transcript / Peak Highlights:
                %s
                """.formatted(
                mixMode ? "MIX_HIGHLIGHT_REEL_60_TO_90S" : "SINGLE_BEST_MOMENT",
                tone,
                video.title(),
                video.durationSeconds(),
                ensureNonBlank(video.descriptionSnippet(), "None"),
                ensureNonBlank(
                    video.transcriptPreview(),
                    mixMode
                        ? "No transcript available; select 5-6 chronological highlight areas from the peak action/value zones across the full video (total 60-90s, skipping intro and outro filler)."
                        : "No transcript available; base cut on strongest middle payoff segment."
                )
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
            log.debug("Using smart fallback Short draft: {}", ex.getClass().getSimpleName());
        }
        return buildFallbackShortDraft(video, cutMode);
    }

    private ShortDraftPayload buildFallbackShortDraft(ChannelVideoDto video, String cutMode) {
        int dur = video.durationSeconds();
        String baseTitle = ensureNonBlank(video.title(), "Best Highlight Moment");
        String crispTitle = clampTitle50(baseTitle.replaceAll("\\|.*$", "").trim(), baseTitle);

        if ("MIX".equals(cutMode)) {
            int safeDur = dur > 30 ? dur : 300;
            List<int[]> selected = selectHighlightMixWindows(safeDur, video.transcriptPreview(), List.of());
            String range = formatMixWindows(selected);
            int totalSec = selected.stream().mapToInt(w -> w[1] - w[0]).sum();
            StringBuilder beats = new StringBuilder();
            for (int i = 0; i < selected.size(); i++) {
                if (i > 0) beats.append('\n');
                int[] w = selected.get(i);
                String label = i == 0
                    ? "Opening highlight hook"
                    : (i == selected.size() - 1 ? "Climax payoff & key takeaway" : "Peak highlight #" + (i + 1));
                beats.append("Part ").append(i + 1)
                    .append(" (").append(formatMmSs(w[0])).append("-").append(formatMmSs(w[1])).append("): ")
                    .append(label);
            }
            return new ShortDraftPayload(
                range,
                totalSec,
                clampTitle50("Highlights: " + crispTitle, crispTitle),
                "The best moments from " + clampWords(crispTitle, 5) + " with zero filler!",
                "TOP HIGHLIGHTS",
                "9:16 Highlight Mix (" + totalSec + "s): audio-leveled cuts stitching only peak moments while skipping intro and outro filler.",
                "Best highlights from " + crispTitle + " — watch the full video on the channel! #shorts #highlights",
                List.of("shorts", "highlights", "recap"),
                93,
                beats.toString()
            );
        }

        int startSec = dur > 90 ? Math.min(dur / 3, 45) : (dur > 45 ? 10 : 0);
        int endSec = dur > 0 ? Math.min(dur, startSec + 30) : 30;
        if (endSec - startSec < 15 && dur >= 15) {
            startSec = Math.max(0, dur - 25);
            endSec = dur;
        }
        String range = formatMmSs(startSec) + " - " + formatMmSs(Math.max(startSec + 15, endSec));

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
        String keyHash = sha256HexKey(apiKey);
        if (clientCache.size() >= 32 && !clientCache.containsKey(keyHash)) {
            var it = clientCache.entrySet().iterator();
            if (it.hasNext()) {
                var removed = it.next();
                it.remove();
                try {
                    removed.getValue().close();
                } catch (Exception ignored) {
                    // Best-effort client cleanup
                }
            }
        }
        Client client = clientCache.computeIfAbsent(keyHash, ignored -> Client.builder()
            .apiKey(apiKey)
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

    private static String sha256HexKey(String raw) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256")
                .digest(raw.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(digest);
        } catch (NoSuchAlgorithmException ex) {
            return String.valueOf(raw.hashCode());
        }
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

    private AiEditPlanDto generateAiEditPlan(
        UUID userId,
        QueuedShort entity,
        String targetStyle,
        String customDirection
    ) {
        int clipDuration = entity.getClipDurationSeconds() != null && entity.getClipDurationSeconds() > 0
            ? entity.getClipDurationSeconds()
            : 30;
        String resolvedStyle = resolveConcreteStyle(targetStyle, entity.getSourceVideoTitle(), entity.getHookLine());
        String transcriptPreview = "";
        try {
            if (youtubeIngestionService != null && hasText(entity.getSourceVideoId())) {
                ChannelVideoDto details = youtubeIngestionService.fetchVideoDetails(entity.getSourceVideoId(), null);
                if (details != null && hasText(details.transcriptPreview())) {
                    transcriptPreview = details.transcriptPreview();
                }
            }
        } catch (Exception ignored) {
            // Transcript fetch is optional enrichment
        }

        try {
            ResolvedApiKey resolvedKey = settingsService.resolveKeyForExecution(userId, false);
            String model = hasText(appProperties.getGemini().getFastModel())
                ? appProperties.getGemini().getFastModel()
                : AiOrchestratorService.MODEL_FAST;
            String systemInstruction = """
                You are StudioPulse AI's Retention Video Editor & Colorist.
                Create a high-retention, appetizing post-production Edit Plan JSON for a vertical 9:16 Short/Reel so viewers stay hooked from 0.0s to the loop end.
                Allowed enums:
                - presetName: VIRAL_HYPE | GAMING_ADRENALINE | CINEMATIC_EPIC | CRISP_TUTORIAL
                - motionCurve: PUNCH_ZOOM | HEARTBEAT_PULSE | SLOW_PUSH | DYNAMIC_DRIFT
                - colorMood: APPETIZING_WARM | NEON_PUNCH | HIGH_CONTRAST_EPIC | CRISP_CLEAN
                - audioProfile: PUNCHY_VOICE | HYPE_BASS | CLEAN_PODCAST
                - transitionStyle: WHIP_SLIDE | ZOOM_FLASH | SMOOTH_DISSOLVE
                Rules:
                - hookBannerText: 2 to 5 explosive uppercase words for the first 3 seconds.
                - ctaBannerText: <= 5 words for the closing loop banner (e.g. "FULL VIDEO IN CAPTION").
                - accentColorHex: high-contrast hex matching the mood (#00EAFF, #FFB800, #FF3D71, or #34D399).
                - pacingMultiplier: 1.00 to 1.07 (slightly faster pace eliminates sluggish energy).
                - captionBeats: 4 to 10 short punchy 2-6 word phrases evenly timed across 0.2s .. %ds, each with ONE lowercase/exact `highlightWord` from `text` to color pop!
                Return ONLY valid JSON matching the schema.
                """.formatted(clipDuration);

            String prompt = """
                Requested Style: %s
                Source Title: %s
                Short Title: %s
                Hook Line: %s
                Clip Time Range: %s
                Duration Seconds: %d
                Script Beats:
                %s
                Transcript / Peaks:
                %s
                Custom Direction: %s
                """.formatted(
                resolvedStyle,
                ensureNonBlank(entity.getSourceVideoTitle(), "Highlight Clip"),
                ensureNonBlank(entity.getShortTitle(), "Short"),
                ensureNonBlank(entity.getHookLine(), "Watch till the end"),
                ensureNonBlank(entity.getClipTimeRange(), "00:00 - 00:30"),
                clipDuration,
                ensureNonBlank(entity.getScriptBeats(), "None"),
                ensureNonBlank(transcriptPreview, "None"),
                ensureNonBlank(customDirection, "Maximize retention, vibrant appetizing look, punchy kinetic captions")
            );

            GenerateContentConfig config = GenerateContentConfig.builder()
                .systemInstruction(Content.fromParts(Part.fromText(systemInstruction)))
                .responseMimeType("application/json")
                .responseSchema(buildAiEditPlanSchema())
                .temperature(0.55f)
                .build();

            String json = shortDraftCaller.generateShortDraftJson(resolvedKey.apiKey(), model, prompt, config);
            if (hasText(json)) {
                AiEditPlanDto parsed = objectMapper.readValue(json, AiEditPlanDto.class);
                if (parsed != null && hasText(parsed.hookBannerText()) && parsed.captionBeats() != null && !parsed.captionBeats().isEmpty()) {
                    return sanitizeEditPlan(parsed, resolvedStyle, clipDuration);
                }
            }
        } catch (Exception ex) {
            log.debug("Using smart fallback AI Edit Plan: {}", ex.getClass().getSimpleName());
        }

        return buildDeterministicEditPlan(
            resolvedStyle,
            entity.getSourceVideoTitle(),
            entity.getShortTitle(),
            entity.getHookLine(),
            entity.getOnScreenText(),
            entity.getScriptBeats(),
            entity.getClipTimeRange(),
            clipDuration,
            transcriptPreview,
            customDirection
        );
    }

    private Schema buildAiEditPlanSchema() {
        Map<String, Schema> beatProps = new LinkedHashMap<>();
        beatProps.put("startSeconds", Schema.builder().type(Type.Known.NUMBER).build());
        beatProps.put("endSeconds", Schema.builder().type(Type.Known.NUMBER).build());
        beatProps.put("text", Schema.builder().type(Type.Known.STRING).build());
        beatProps.put("highlightWord", Schema.builder().type(Type.Known.STRING).build());
        Schema beatSchema = Schema.builder()
            .type(Type.Known.OBJECT)
            .properties(beatProps)
            .required(List.of("startSeconds", "endSeconds", "text", "highlightWord"))
            .build();

        Map<String, Schema> props = new LinkedHashMap<>();
        props.put("presetName", Schema.builder().type(Type.Known.STRING).build());
        props.put("hookBannerText", Schema.builder().type(Type.Known.STRING).build());
        props.put("ctaBannerText", Schema.builder().type(Type.Known.STRING).build());
        props.put("accentColorHex", Schema.builder().type(Type.Known.STRING).build());
        props.put("motionCurve", Schema.builder().type(Type.Known.STRING).build());
        props.put("colorMood", Schema.builder().type(Type.Known.STRING).build());
        props.put("audioProfile", Schema.builder().type(Type.Known.STRING).build());
        props.put("transitionStyle", Schema.builder().type(Type.Known.STRING).build());
        props.put("pacingMultiplier", Schema.builder().type(Type.Known.NUMBER).build());
        props.put("trimSilence", Schema.builder().type(Type.Known.BOOLEAN).build());
        props.put("progressBar", Schema.builder().type(Type.Known.BOOLEAN).build());
        props.put("aiRationale", Schema.builder().type(Type.Known.STRING).build());
        props.put("captionBeats", Schema.builder().type(Type.Known.ARRAY).items(beatSchema).build());

        return Schema.builder()
            .type(Type.Known.OBJECT)
            .properties(props)
            .required(List.of(
                "presetName", "hookBannerText", "ctaBannerText", "accentColorHex",
                "motionCurve", "colorMood", "audioProfile", "transitionStyle",
                "pacingMultiplier", "trimSilence", "progressBar", "aiRationale", "captionBeats"
            ))
            .build();
    }

    private AiEditPlanDto resolveOrBuildEditPlan(QueuedShort entity) {
        AiEditPlanDto parsed = parseEditPlanJson(entity.getEditPlanJson());
        if (parsed != null) {
            return parsed;
        }
        return buildDeterministicEditPlan(
            entity.getEditStyle(),
            entity.getSourceVideoTitle(),
            entity.getShortTitle(),
            entity.getHookLine(),
            entity.getOnScreenText(),
            entity.getScriptBeats(),
            entity.getClipTimeRange(),
            entity.getClipDurationSeconds() != null ? entity.getClipDurationSeconds() : 30,
            null,
            null
        );
    }

    static AiEditPlanDto buildDeterministicEditPlan(
        String rawStyle,
        String sourceVideoTitle,
        String shortTitle,
        String hookLine,
        String onScreenText,
        String scriptBeats,
        String clipTimeRange,
        int durationSeconds,
        String transcriptPreview,
        String customDirection
    ) {
        int safeDur = Math.max(8, durationSeconds);
        String style = resolveConcreteStyle(rawStyle, sourceVideoTitle, hookLine);
        String hookBanner = hasText(onScreenText)
            ? clampWords(onScreenText.trim().toUpperCase(Locale.ROOT), 5)
            : clampWords(ensureNonBlank(shortTitle, "WAIT FOR THIS"), 4).toUpperCase(Locale.ROOT);
        String ctaBanner = "FULL VIDEO IN CAPTION";

        String motionCurve;
        String colorMood;
        String audioProfile;
        String transitionStyle;
        String accentHex;
        double pacing;
        String moodSummary;

        switch (style) {
            case "GAMING_ADRENALINE" -> {
                motionCurve = "HEARTBEAT_PULSE";
                colorMood = "NEON_PUNCH";
                audioProfile = "HYPE_BASS";
                transitionStyle = "ZOOM_FLASH";
                accentHex = "#FF3D71";
                pacing = 1.05;
                moodSummary = "Gaming Adrenaline: heartbeat pulse zoom, vibrant neon contrast pop, crisp bass-boosted audio, flash transitions & synced magenta captions.";
            }
            case "CINEMATIC_EPIC" -> {
                motionCurve = "SLOW_PUSH";
                colorMood = "HIGH_CONTRAST_EPIC";
                audioProfile = "HYPE_BASS";
                transitionStyle = "SMOOTH_DISSOLVE";
                accentHex = "#FFB800";
                pacing = 1.01;
                moodSummary = "Cinematic Epic: smooth push-in camera motion, filmic shadow/warmth grade, resonant audio mastering & gold kinetic captions.";
            }
            case "CRISP_TUTORIAL" -> {
                motionCurve = "DYNAMIC_DRIFT";
                colorMood = "CRISP_CLEAN";
                audioProfile = "CLEAN_PODCAST";
                transitionStyle = "WHIP_SLIDE";
                accentHex = "#34D399";
                pacing = 1.03;
                moodSummary = "Crisp Tutorial: steady dynamic drift framing, bright daylight color clarity, vocal-presence podcast EQ & emerald callout captions.";
            }
            default -> {
                style = "VIRAL_HYPE";
                motionCurve = "PUNCH_ZOOM";
                colorMood = "APPETIZING_WARM";
                audioProfile = "PUNCHY_VOICE";
                transitionStyle = "WHIP_SLIDE";
                accentHex = "#00EAFF";
                pacing = 1.04;
                moodSummary = "Viral Hype: 1.5s punch-zoom hook, appetizing warm color pop, broadcast vocal compression, whip-slide cuts & cyan retention bar.";
            }
        }
        if (hasText(customDirection)) {
            moodSummary = moodSummary + " Focus: " + truncate(customDirection.trim(), 110);
        }

        List<TimedCaptionBeatDto> beats = buildTimedCaptionBeats(
            safeDur, hookLine, shortTitle, scriptBeats, transcriptPreview, clipTimeRange
        );
        return new AiEditPlanDto(
            style,
            hookBanner,
            ctaBanner,
            accentHex,
            motionCurve,
            colorMood,
            audioProfile,
            transitionStyle,
            pacing,
            true,
            true,
            moodSummary,
            beats
        );
    }

    private AiEditPlanDto sanitizeEditPlan(AiEditPlanDto raw, String fallbackStyle, int durationSeconds) {
        String preset = normalizeConcreteStyle(raw.presetName(), fallbackStyle);
        String hook = clampWords(ensureNonBlank(raw.hookBannerText(), "WATCH THIS"), 5).toUpperCase(Locale.ROOT);
        String cta = clampWords(ensureNonBlank(raw.ctaBannerText(), "FULL VIDEO IN CAPTION"), 5).toUpperCase(Locale.ROOT);
        String hex = (raw.accentColorHex() != null && raw.accentColorHex().trim().matches("^#[0-9A-Fa-f]{6}$"))
            ? raw.accentColorHex().trim().toUpperCase(Locale.ROOT)
            : "#00EAFF";
        String motion = switch (ensureNonBlank(raw.motionCurve(), "PUNCH_ZOOM").toUpperCase(Locale.ROOT)) {
            case "HEARTBEAT_PULSE", "SLOW_PUSH", "DYNAMIC_DRIFT" -> raw.motionCurve().toUpperCase(Locale.ROOT);
            default -> "PUNCH_ZOOM";
        };
        String color = switch (ensureNonBlank(raw.colorMood(), "APPETIZING_WARM").toUpperCase(Locale.ROOT)) {
            case "NEON_PUNCH", "HIGH_CONTRAST_EPIC", "CRISP_CLEAN" -> raw.colorMood().toUpperCase(Locale.ROOT);
            default -> "APPETIZING_WARM";
        };
        String audio = switch (ensureNonBlank(raw.audioProfile(), "PUNCHY_VOICE").toUpperCase(Locale.ROOT)) {
            case "HYPE_BASS", "CLEAN_PODCAST" -> raw.audioProfile().toUpperCase(Locale.ROOT);
            default -> "PUNCHY_VOICE";
        };
        String transition = switch (ensureNonBlank(raw.transitionStyle(), "WHIP_SLIDE").toUpperCase(Locale.ROOT)) {
            case "ZOOM_FLASH", "SMOOTH_DISSOLVE" -> raw.transitionStyle().toUpperCase(Locale.ROOT);
            default -> "WHIP_SLIDE";
        };
        double pacing = Math.max(1.0, Math.min(1.07, raw.pacingMultiplier() > 0.9 ? raw.pacingMultiplier() : 1.04));
        List<TimedCaptionBeatDto> cleanedBeats = new ArrayList<>();
        if (raw.captionBeats() != null) {
            for (TimedCaptionBeatDto b : raw.captionBeats()) {
                if (b == null || !hasText(b.text())) continue;
                double s = Math.max(0.0, Math.min(durationSeconds - 0.8, b.startSeconds()));
                double e = Math.max(s + 0.8, Math.min(durationSeconds, b.endSeconds()));
                String text = clampWords(b.text().trim(), 7);
                String hw = pickHighlightWord(text, b.highlightWord());
                cleanedBeats.add(new TimedCaptionBeatDto(round2(s), round2(e), text, hw));
                if (cleanedBeats.size() >= 12) break;
            }
        }
        if (cleanedBeats.isEmpty()) {
            cleanedBeats = buildTimedCaptionBeats(durationSeconds, hook, hook, "", null, null);
        }
        return new AiEditPlanDto(
            preset,
            hook,
            cta,
            hex,
            motion,
            color,
            audio,
            transition,
            round2(pacing),
            true,
            true,
            ensureNonBlank(raw.aiRationale(), "AI-directed kinetic pacing, warm color grade, and synced captions."),
            cleanedBeats
        );
    }

    private static List<TimedCaptionBeatDto> buildTimedCaptionBeats(
        int durationSeconds,
        String hookLine,
        String shortTitle,
        String scriptBeats,
        String transcriptPreview,
        String clipTimeRange
    ) {
        List<TimedCaptionBeatDto> beats = new ArrayList<>();
        if (hasText(transcriptPreview) && hasText(clipTimeRange)) {
            List<VideoCutService.CutTimeWindow> windows = VideoCutService.parseTimeWindows(clipTimeRange);
            String[] lines = transcriptPreview.split("\\r?\\n");
            for (String line : lines) {
                Matcher m = TRANSCRIPT_LINE_PATTERN.matcher(line.trim());
                if (!m.find()) continue;
                int absSec = parseMmSs(m.group(1));
                double relativeOffset = 0.0;
                boolean matched = false;
                for (VideoCutService.CutTimeWindow win : windows) {
                    if (absSec >= win.startSeconds() && absSec < win.endSeconds()) {
                        double startRel = relativeOffset + (absSec - win.startSeconds());
                        double endRel = Math.min(durationSeconds, startRel + 3.0);
                        String chunk = clampWords(m.group(2).trim(), 6);
                        if (hasText(chunk)) {
                            beats.add(new TimedCaptionBeatDto(
                                round2(startRel),
                                round2(Math.max(startRel + 1.0, endRel)),
                                chunk,
                                pickHighlightWord(chunk, null)
                            ));
                        }
                        matched = true;
                        break;
                    }
                    relativeOffset += win.durationSeconds();
                }
                if (matched && beats.size() >= 10) break;
            }
        }
        if (beats.size() >= 2) {
            return beats;
        }

        List<String> phrases = new ArrayList<>();
        if (hasText(hookLine)) {
            phrases.add(clampWords(hookLine, 6));
        }
        if (hasText(scriptBeats)) {
            for (String line : scriptBeats.split("\\r?\\n")) {
                String clean = line.replaceFirst("^[^:]{1,36}:\\s*", "").trim();
                if (hasText(clean)) {
                    phrases.add(clampWords(clean, 6));
                }
            }
        }
        if (phrases.isEmpty()) {
            phrases.add(clampWords(ensureNonBlank(shortTitle, "Watch this highlight"), 5));
        }
        if (phrases.size() == 1) {
            phrases.add("Zero wasted frames right here");
            phrases.add("Watch till the final moment");
        } else if (phrases.size() == 2) {
            phrases.add("Watch the payoff right here");
        }

        double window = Math.max(2.2, (durationSeconds - 0.6) / phrases.size());
        double cursor = 0.25;
        beats.clear();
        for (String phrase : phrases) {
            if (cursor >= durationSeconds - 0.5) break;
            double end = Math.min(durationSeconds - 0.15, cursor + window);
            beats.add(new TimedCaptionBeatDto(round2(cursor), round2(end), phrase, pickHighlightWord(phrase, null)));
            cursor = end;
        }
        return beats;
    }

    private static String pickHighlightWord(String phrase, String preferred) {
        if (hasText(preferred) && phrase.toLowerCase(Locale.ROOT).contains(preferred.trim().toLowerCase(Locale.ROOT))) {
            return preferred.trim();
        }
        String[] words = phrase.replaceAll("[^A-Za-z0-9'\\- ]", " ").trim().split("\\s+");
        String best = words.length > 0 ? words[0] : "";
        for (String w : words) {
            String lower = w.toLowerCase(Locale.ROOT);
            if (HIGHLIGHT_KEYWORDS.contains(lower)) {
                return w;
            }
            if (w.length() > best.length()) {
                best = w;
            }
        }
        return best;
    }

    private static String resolveConcreteStyle(String rawStyle, String title, String hook) {
        String normalized = normalizeEditStyle(rawStyle);
        if (!"AUTO".equals(normalized)) {
            return normalized;
        }
        String combined = ((title != null ? title : "") + " " + (hook != null ? hook : "")).toLowerCase(Locale.ROOT);
        if (combined.contains("tutorial") || combined.contains("guide") || combined.contains("how to")
            || combined.contains("tip") || combined.contains("fix") || combined.contains("review")) {
            return "CRISP_TUTORIAL";
        }
        if (combined.contains("boss") || combined.contains("clutch") || combined.contains("ps5")
            || combined.contains("game") || combined.contains("quest") || combined.contains("walkthrough")) {
            return "GAMING_ADRENALINE";
        }
        if (combined.contains("story") || combined.contains("cinematic") || combined.contains("film")
            || combined.contains("ending") || combined.contains("lore")) {
            return "CINEMATIC_EPIC";
        }
        return "VIRAL_HYPE";
    }

    private static String normalizeEditStyle(String rawStyle) {
        if (!hasText(rawStyle)) {
            return "VIRAL_HYPE";
        }
        String upper = rawStyle.trim().toUpperCase(Locale.ROOT);
        return ALLOWED_EDIT_STYLES.contains(upper) ? upper : "VIRAL_HYPE";
    }

    private static String normalizeConcreteStyle(String rawStyle, String fallbackStyle) {
        String normalized = normalizeEditStyle(rawStyle);
        return "AUTO".equals(normalized) ? fallbackStyle : normalized;
    }

    private static String buildVerticalNotesFromPlan(AiEditPlanDto plan) {
        return "9:16 AI Edit (" + plan.presetName() + "): "
            + plan.motionCurve() + " motion, "
            + plan.colorMood() + " grade, "
            + plan.audioProfile() + " audio, "
            + (plan.captionBeats() != null ? plan.captionBeats().size() : 0) + " synced captions.";
    }

    private String writeEditPlanJson(AiEditPlanDto plan) {
        try {
            return objectMapper.writeValueAsString(plan);
        } catch (Exception ex) {
            return null;
        }
    }

    private AiEditPlanDto parseEditPlanJson(String json) {
        if (!hasText(json)) return null;
        try {
            return objectMapper.readValue(json, AiEditPlanDto.class);
        } catch (Exception ex) {
            return null;
        }
    }

    private static double round2(double value) {
        return Math.round(value * 100.0) / 100.0;
    }

    private QueuedShortResponse toResponse(QueuedShort entity) {
        List<String> hashtags = hasText(entity.getHashtagsCsv())
            ? Arrays.stream(entity.getHashtagsCsv().split(","))
                .map(String::trim)
                .filter(s -> !s.isBlank())
                .toList()
            : List.of("shorts");

        boolean clipReady = false;
        if ("READY".equals(entity.getCutClipStatus()) && hasText(entity.getCutClipPath())) {
            try {
                clipReady = Files.isRegularFile(resolveClipPath(entity.getCutClipPath()));
            } catch (Exception ignored) {
                clipReady = false;
            }
        }

        AiEditPlanDto editPlan = resolveOrBuildEditPlan(entity);
        String editStyle = hasText(entity.getEditStyle()) ? normalizeEditStyle(entity.getEditStyle()) : editPlan.presetName();
        String editNotes = hasText(entity.getAiEditNotes()) ? entity.getAiEditNotes() : editPlan.aiRationale();

        return new QueuedShortResponse(
            entity.getId(),
            entity.getProjectId(),
            entity.getSourceVideoId(),
            entity.getSourceVideoTitle(),
            entity.getSourceVideoUrl(),
            entity.getSourceThumbnailUrl(),
            entity.getSourceDurationSeconds() != null ? entity.getSourceDurationSeconds() : 0,
            normalizeCutMode(entity.getCutMode()),
            entity.getClipTimeRange(),
            splitSegments(entity.getClipTimeRange()),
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
            entity.getPublishedInstagramMediaId(),
            entity.getPublishedInstagramUrl(),
            hasText(entity.getCutClipStatus()) ? entity.getCutClipStatus() : "PENDING",
            clipReady,
            clipReady ? "/api/shorts-queue/" + entity.getId() + "/clip.mp4" : null,
            entity.getCutClipError(),
            entity.getCreatedAt(),
            entity.getUpdatedAt(),
            editStyle,
            editNotes,
            editPlan
        );
    }

    private record ClipRange(String range, int durationSeconds) {}

    private static String normalizeCutMode(String rawMode) {
        if (hasText(rawMode) && "MIX".equalsIgnoreCase(rawMode.trim())) {
            return "MIX";
        }
        return "SINGLE";
    }

    private static List<String> splitSegments(String clipTimeRange) {
        if (!hasText(clipTimeRange)) {
            return List.of();
        }
        Matcher m = RANGE_PATTERN.matcher(clipTimeRange.trim());
        List<String> segments = new ArrayList<>();
        while (m.find() && segments.size() < MAX_MIX_SEGMENTS) {
            segments.add(m.group(1) + " - " + m.group(2));
        }
        return segments.isEmpty() ? List.of(clipTimeRange.trim()) : segments;
    }

    private static ClipRange normalizeClipRange(String rawRange, Integer totalDurationSeconds, String cutMode) {
        int maxDur = (totalDurationSeconds != null && totalDurationSeconds > 0) ? totalDurationSeconds : 600;
        if ("MIX".equals(cutMode)) {
            List<String> parts = new ArrayList<>();
            int totalSec = 0;
            int prevEnd = -1;
            if (hasText(rawRange)) {
                Matcher m = RANGE_PATTERN.matcher(rawRange.trim());
                while (m.find() && parts.size() < MAX_MIX_SEGMENTS && totalSec < MAX_MIX_DURATION_SECONDS) {
                    int s = parseMmSs(m.group(1));
                    int e = parseMmSs(m.group(2));
                    if (s >= maxDur) continue;
                    if (s < prevEnd) s = prevEnd;
                    if (e <= s) e = Math.min(maxDur, s + 12);
                    if (e - s > 24) e = s + 20;
                    if (e - s < 4 && maxDur >= s + 5) e = Math.min(maxDur, s + 6);
                    e = Math.min(maxDur, e);
                    int remainingBudget = MAX_MIX_DURATION_SECONDS - totalSec;
                    if (e - s > remainingBudget) {
                        e = s + remainingBudget;
                    }
                    if (e - s >= 4) {
                        parts.add(formatMmSs(s) + " - " + formatMmSs(e));
                        totalSec += (e - s);
                        prevEnd = e;
                    }
                }
            }
            if (parts.size() >= 2) {
                return new ClipRange(String.join(", ", parts), Math.max(12, Math.min(MAX_MIX_DURATION_SECONDS, totalSec)));
            }
            List<int[]> fallbackWindows = selectHighlightMixWindows(maxDur, null, List.of());
            if (!fallbackWindows.isEmpty()) {
                int fallbackTotal = fallbackWindows.stream().mapToInt(w -> w[1] - w[0]).sum();
                return new ClipRange(formatMixWindows(fallbackWindows), Math.max(10, fallbackTotal));
            }
        }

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

    private static ShortDraftPayload ensureMixHighlightDraft(
        ShortDraftPayload draft,
        ChannelVideoDto videoDetails,
        String cutMode
    ) {
        if (!"MIX".equals(cutMode)) {
            return draft;
        }
        int maxDur = videoDetails.durationSeconds() > 30 ? videoDetails.durationSeconds() : 300;
        List<int[]> seedWindows = new ArrayList<>();
        if (hasText(draft.clipTimeRange())) {
            Matcher m = RANGE_PATTERN.matcher(draft.clipTimeRange().trim());
            while (m.find() && seedWindows.size() < MAX_MIX_SEGMENTS) {
                int s = parseMmSs(m.group(1));
                int e = parseMmSs(m.group(2));
                if (s < maxDur) {
                    if (e <= s) e = Math.min(maxDur, s + 13);
                    if (e - s > 24) e = s + 20;
                    e = Math.min(maxDur, e);
                    if (e - s >= 5) {
                        seedWindows.add(new int[] {s, e});
                    }
                }
            }
        }
        int seedTotal = seedWindows.stream().mapToInt(w -> w[1] - w[0]).sum();
        if (maxDur >= 90 && (seedTotal < MIN_MIX_DURATION_SECONDS || seedTotal > MAX_MIX_DURATION_SECONDS || seedWindows.size() < 4)) {
            List<int[]> upgraded = selectHighlightMixWindows(maxDur, videoDetails.transcriptPreview(), seedWindows);
            int total = upgraded.stream().mapToInt(w -> w[1] - w[0]).sum();
            return new ShortDraftPayload(
                formatMixWindows(upgraded),
                total,
                draft.shortTitle(),
                draft.hookLine(),
                draft.onScreenText(),
                draft.verticalCropNotes(),
                draft.shortsCaption(),
                draft.hashtags(),
                draft.crispScore(),
                draft.scriptBeats()
            );
        }
        return draft;
    }

    static List<int[]> selectHighlightMixWindows(
        int totalDurationSeconds,
        String transcriptPreview,
        List<int[]> initialSeeds
    ) {
        int safeDur = Math.max(30, totalDurationSeconds);
        boolean canHitFullTarget = safeDur >= 90;
        int minTarget = canHitFullTarget ? MIN_MIX_DURATION_SECONDS : Math.max(15, (int) Math.round(safeDur * 0.65));
        int desiredTarget = canHitFullTarget ? TARGET_MIX_DURATION_SECONDS : Math.min(safeDur - 2, minTarget + 8);
        int maxTarget = canHitFullTarget ? MAX_MIX_DURATION_SECONDS : Math.max(minTarget, safeDur - 1);

        int introCutoff = safeDur >= 120 ? Math.min(20, (int) Math.round(safeDur * 0.06)) : 0;
        int outroCutoff = safeDur >= 120 ? (int) Math.round(safeDur * 0.94) : safeDur;

        List<int[]> chosen = new ArrayList<>();
        int totalSec = 0;

        if (initialSeeds != null) {
            for (int[] seed : initialSeeds) {
                if (chosen.size() >= MAX_MIX_SEGMENTS || totalSec >= maxTarget) break;
                totalSec = addNonOverlappingWindow(chosen, seed[0], seed[1], safeDur, maxTarget, totalSec);
            }
        }

        if (totalSec < minTarget && hasText(transcriptPreview)) {
            List<int[]> extracted = extractHighlightSeeds(transcriptPreview, safeDur, introCutoff, outroCutoff);
            for (int[] seed : extracted) {
                if (chosen.size() >= MAX_MIX_SEGMENTS || totalSec >= desiredTarget) break;
                totalSec = addNonOverlappingWindow(chosen, seed[0], seed[1], safeDur, maxTarget, totalSec);
            }
        }

        if (totalSec < minTarget) {
            int segLen = canHitFullTarget ? 14 : Math.max(6, Math.min(12, safeDur / 4));
            double[] anchors = canHitFullTarget
                ? new double[] {0.14, 0.30, 0.46, 0.62, 0.77, 0.87, 0.22, 0.54}
                : new double[] {0.12, 0.42, 0.72, 0.27, 0.58};
            for (double anchor : anchors) {
                if (chosen.size() >= MAX_MIX_SEGMENTS || totalSec >= desiredTarget) break;
                int start = Math.max(introCutoff, Math.min(outroCutoff - segLen, (int) Math.round(safeDur * anchor)));
                int end = Math.min(safeDur, start + segLen);
                totalSec = addNonOverlappingWindow(chosen, start, end, safeDur, maxTarget, totalSec);
            }
        }

        if (chosen.isEmpty()) {
            chosen.add(new int[] {0, Math.min(safeDur, Math.min(30, maxTarget))});
        }
        chosen.sort(java.util.Comparator.comparingInt(w -> w[0]));
        return chosen;
    }

    private static int addNonOverlappingWindow(
        List<int[]> chosen,
        int rawStart,
        int rawEnd,
        int safeDur,
        int maxTarget,
        int currentTotal
    ) {
        if (currentTotal >= maxTarget) return currentTotal;
        int start = Math.max(0, Math.min(safeDur - 6, rawStart));
        int end = Math.max(start + 6, Math.min(safeDur, rawEnd));
        int len = Math.min(20, end - start);
        int remaining = maxTarget - currentTotal;
        if (len > remaining) {
            len = remaining;
        }
        if (len < 6) return currentTotal;
        end = Math.min(safeDur, start + len);
        for (int[] existing : chosen) {
            if (start < existing[1] + 3 && end > existing[0] - 3) {
                return currentTotal;
            }
        }
        chosen.add(new int[] {start, end});
        return currentTotal + (end - start);
    }

    private static List<int[]> extractHighlightSeeds(
        String transcriptPreview,
        int safeDur,
        int introCutoff,
        int outroCutoff
    ) {
        List<int[]> peakRanges = new ArrayList<>();
        List<int[]> scoredTranscriptWindows = new ArrayList<>();
        String[] lines = transcriptPreview.split("\\r?\\n");
        for (String line : lines) {
            Matcher peakMatcher = RANGE_PATTERN.matcher(line);
            if (peakMatcher.find() && !line.startsWith("[")) {
                int s = parseMmSs(peakMatcher.group(1));
                int e = parseMmSs(peakMatcher.group(2));
                if (s >= introCutoff && s < outroCutoff - 5) {
                    int clippedEnd = Math.min(safeDur, Math.max(s + 13, Math.min(s + 16, e)));
                    peakRanges.add(new int[] {s, clippedEnd, 100});
                }
                continue;
            }
            Matcher lineMatcher = TRANSCRIPT_LINE_PATTERN.matcher(line.trim());
            if (lineMatcher.find()) {
                int sec = parseMmSs(lineMatcher.group(1));
                if (sec < introCutoff || sec >= outroCutoff - 6) continue;
                int score = scoreHighlightLine(lineMatcher.group(2));
                if (score > 0) {
                    int endSec = Math.min(safeDur, sec + 14);
                    scoredTranscriptWindows.add(new int[] {sec, endSec, score});
                }
            }
        }
        scoredTranscriptWindows.sort((a, b) -> Integer.compare(b[2], a[2]));
        List<int[]> combined = new ArrayList<>();
        for (int[] p : peakRanges) {
            combined.add(new int[] {p[0], p[1]});
        }
        for (int[] s : scoredTranscriptWindows) {
            combined.add(new int[] {s[0], s[1]});
        }
        return combined;
    }

    private static int scoreHighlightLine(String text) {
        if (!hasText(text)) return 0;
        String lower = text.toLowerCase(Locale.ROOT);
        if (lower.contains("subscribe") || lower.contains("sponsor") || lower.contains("welcome back to the channel")) {
            return 0;
        }
        int score = 1;
        if (lower.contains("!") || lower.contains("?")) score += 2;
        for (String kw : HIGHLIGHT_KEYWORDS) {
            if (lower.contains(kw)) {
                score += 3;
            }
        }
        return score;
    }

    private static String formatMixWindows(List<int[]> windows) {
        List<String> parts = new ArrayList<>(windows.size());
        for (int[] w : windows) {
            parts.add(formatMmSs(w[0]) + " - " + formatMmSs(w[1]));
        }
        return String.join(", ", parts);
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

    private static String resolveSourceVideoUrl(String existingUrl, String sourceVideoId) {
        if (hasText(existingUrl)) {
            return existingUrl.trim();
        }
        return hasText(sourceVideoId) ? "https://www.youtube.com/watch?v=" + sourceVideoId.trim() : "";
    }

    private static String ensureShortsCaption(String caption, String fallbackTitle, String sourceVideoUrl) {
        String base = hasText(caption)
            ? caption.trim()
            : clampTitle50(fallbackTitle, "Crisp Highlight");

        if (hasText(sourceVideoUrl)) {
            String trimmedUrl = sourceVideoUrl.trim();
            String vid = "";
            int vIdx = trimmedUrl.indexOf("v=");
            if (vIdx >= 0) {
                String tail = trimmedUrl.substring(vIdx + 2);
                int ampIdx = tail.indexOf('&');
                vid = ampIdx >= 0 ? tail.substring(0, ampIdx) : tail;
            }
            boolean alreadyIncludesUrl = base.contains(trimmedUrl)
                || (hasText(vid) && (base.contains("youtu.be/" + vid) || base.contains("watch?v=" + vid)));
            if (!alreadyIncludesUrl) {
                String lower = base.toLowerCase(Locale.ROOT);
                int shortTagIdx = lower.lastIndexOf("#short");
                if (shortTagIdx >= 0 && lower.indexOf(' ', shortTagIdx) < 0) {
                    String beforeTag = base.substring(0, shortTagIdx).trim();
                    String tagSuffix = base.substring(shortTagIdx).trim();
                    base = (beforeTag.isEmpty() ? "" : beforeTag + "\n\n")
                        + "Watch full video: " + trimmedUrl + "\n" + tagSuffix;
                } else {
                    base = base + "\n\nWatch full video: " + trimmedUrl;
                }
            }
        }

        if (!base.toLowerCase(Locale.ROOT).contains("#short")) {
            base = base + "\n#shorts";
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
