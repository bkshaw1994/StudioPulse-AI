package ai.studiopulse.backend.service;

import ai.studiopulse.backend.dto.SettingsDtos.ApiKeyStatusResponse;
import ai.studiopulse.backend.dto.YoutubeAutoReplyDtos.PostManualReplyRequest;
import ai.studiopulse.backend.dto.YoutubeAutoReplyDtos.PreviewReplyRequest;
import ai.studiopulse.backend.dto.YoutubeAutoReplyDtos.PreviewReplyResponse;
import ai.studiopulse.backend.dto.YoutubeAutoReplyDtos.RecentCommentItem;
import ai.studiopulse.backend.dto.YoutubeAutoReplyDtos.ScanResultResponse;
import ai.studiopulse.backend.dto.YoutubeAutoReplyDtos.SettingsResponse;
import ai.studiopulse.backend.dto.YoutubeAutoReplyDtos.UpdateSettingsRequest;
import ai.studiopulse.backend.entity.YoutubeAutoReplyAttempt;
import ai.studiopulse.backend.entity.YoutubeAutoReplySettings;
import ai.studiopulse.backend.exception.BadRequestException;
import ai.studiopulse.backend.repository.YoutubeAutoReplyAttemptRepository;
import ai.studiopulse.backend.repository.YoutubeAutoReplySettingsRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

@Slf4j
@Service
@RequiredArgsConstructor
public class YoutubeAutoReplyService {

    public static final String DEFAULT_INSTRUCTIONS =
        "Friendly, concise, and professional. Match the channel's voice.";

    private final YoutubeAutoReplySettingsRepository settingsRepository;
    private final YoutubeAutoReplyAttemptRepository attemptRepository;
    private final YoutubePublishService youtubePublishService;
    private final AiOrchestratorService aiOrchestratorService;
    private final SettingsService settingsService;
    private final HistoryService historyService;
    private final Set<UUID> usersBeingProcessed = ConcurrentHashMap.newKeySet();

    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private SupabaseSyncService supabaseSyncService;

    @Transactional(readOnly = true)
    public SettingsResponse getSettings(UUID userId) {
        return toResponse(settingsRepository.findByUserId(userId).orElse(null), userId);
    }

    @Transactional
    public SettingsResponse saveSettings(UUID userId, UpdateSettingsRequest request) {
        if (Boolean.TRUE.equals(request.enabled())) {
            ensureYoutubeConnected(userId, "Connect YouTube before enabling automatic comment replies.");
            ensureGeminiConfigured(userId, "Configure a Gemini API key before enabling automatic comment replies.");
        }

        YoutubeAutoReplySettings settings = settingsRepository.findByUserId(userId)
            .orElseGet(() -> YoutubeAutoReplySettings.builder().userId(userId).build());
        boolean isBeingEnabled = Boolean.TRUE.equals(request.enabled()) && !settings.isEnabled();
        settings.setEnabled(Boolean.TRUE.equals(request.enabled()));
        settings.setInstructions(normalizeInstructions(request.instructions()));
        if (isBeingEnabled || (settings.isEnabled() && settings.getLastCheckedAt() == null)) {
            settings.setLastCheckedAt(Instant.now().minusSeconds(2).truncatedTo(ChronoUnit.SECONDS));
        }
        YoutubeAutoReplySettings saved = settingsRepository.save(settings);
        if (supabaseSyncService != null) {
            supabaseSyncService.syncAutoReplySettings(saved);
        }
        return toResponse(saved, userId);
    }

    @Transactional
    public ScanResultResponse scanNow(UUID userId) {
        ensureYoutubeConnected(userId, "Connect YouTube before scanning for comments.");
        ensureGeminiConfigured(userId, "Configure a Gemini API key before scanning for comments.");

        YoutubeAutoReplySettings settings = settingsRepository.findByUserId(userId)
            .orElseThrow(() -> new BadRequestException(
                "Enable Auto-Reply first before running an automatic scan, or preview and reply individually below."
            ));
        if (!settings.isEnabled()) {
            throw new BadRequestException(
                "Enable Auto-Reply first before running an automatic scan, or preview and reply individually below."
            );
        }
        if (!usersBeingProcessed.add(userId)) {
            throw new BadRequestException("A comment scan is already in progress for your channel.");
        }
        try {
            return processChannel(settings);
        } finally {
            usersBeingProcessed.remove(userId);
        }
    }

    @Transactional(readOnly = true)
    public List<RecentCommentItem> listRecentPublicComments(UUID userId) {
        ensureYoutubeConnected(userId, "Connect YouTube before loading recent channel comments.");

        List<YoutubePublishService.YoutubeComment> comments =
            youtubePublishService.fetchRecentPublicComments(userId, 100);
        if (comments.isEmpty()) {
            return List.of();
        }

        List<String> commentIds = comments.stream()
            .map(YoutubePublishService.YoutubeComment::id)
            .toList();
        Map<String, String> statusByCommentId = new HashMap<>();
        for (YoutubeAutoReplyAttempt attempt : attemptRepository.findAllByUserIdAndCommentIdIn(userId, commentIds)) {
            statusByCommentId.put(attempt.getCommentId(), attempt.getStatus());
        }

        return comments.stream()
            .map(comment -> new RecentCommentItem(
                comment.id(),
                comment.videoId(),
                comment.videoTitle(),
                comment.authorDisplayName(),
                comment.likeCount(),
                comment.text(),
                comment.publishedAt(),
                comment.alreadyRepliedByOwner(),
                statusByCommentId.getOrDefault(comment.id(), "NONE")
            ))
            .toList();
    }

    public PreviewReplyResponse previewReply(UUID userId, PreviewReplyRequest request) {
        ensureGeminiConfigured(userId, "Configure a Gemini API key before generating an AI reply preview.");
        String effectiveInstructions = request.instructions() != null && !request.instructions().isBlank()
            ? request.instructions().trim()
            : settingsRepository.findByUserId(userId)
                .map(YoutubeAutoReplySettings::getInstructions)
                .filter(s -> s != null && !s.isBlank())
                .orElse(DEFAULT_INSTRUCTIONS);

        Optional<String> reply = generateReplyForComment(
            userId,
            request.commentText().trim(),
            effectiveInstructions,
            request.videoTitle()
        );
        if (reply.isEmpty()) {
            return new PreviewReplyResponse(
                "",
                true,
                "Skipped by safety and relevance guardrails (spam, links, private data, or unsafe content)."
            );
        }
        return new PreviewReplyResponse(reply.get(), false, null);
    }

    @Transactional
    public void postManualReply(UUID userId, PostManualReplyRequest request) {
        ensureYoutubeConnected(userId, "Connect YouTube before posting a comment reply.");
        String trimmedCommentId = request.commentId().trim();
        String trimmedReply = request.replyText().trim();
        youtubePublishService.postYoutubeCommentReply(userId, trimmedCommentId, trimmedReply);

        Optional<YoutubeAutoReplyAttempt> existing =
            attemptRepository.findByUserIdAndCommentId(userId, trimmedCommentId);
        if (existing.isPresent()) {
            YoutubeAutoReplyAttempt attempt = existing.get();
            attempt.setStatus(YoutubeAutoReplyAttempt.REPLIED);
            YoutubeAutoReplyAttempt saved = attemptRepository.save(attempt);
            if (supabaseSyncService != null) {
                supabaseSyncService.syncAutoReplyAttempt(saved);
            }
        } else {
            claimAttempt(userId, trimmedCommentId, YoutubeAutoReplyAttempt.REPLIED);
        }
        historyService.record(userId, "YOUTUBE", "COMMENT_AUTO_REPLIED");
    }

    @Scheduled(fixedDelay = 60_000L)
    public void processEnabledChannels() {
        for (YoutubeAutoReplySettings settings : settingsRepository.findAllByEnabledTrue()) {
            UUID userId = settings.getUserId();
            if (!usersBeingProcessed.add(userId)) {
                continue;
            }
            try {
                processChannel(settings);
            } catch (RuntimeException ex) {
                log.warn("YouTube automatic comment-reply scan failed: {}", ex.getClass().getSimpleName());
            } finally {
                usersBeingProcessed.remove(userId);
            }
        }
    }

    private ScanResultResponse processChannel(YoutubeAutoReplySettings settings) {
        if (!settings.isEnabled()) {
            return new ScanResultResponse(0, 0, 0, 0, settings.getLastCheckedAt());
        }
        Instant cursor = settings.getLastCheckedAt() != null
            ? settings.getLastCheckedAt()
            : Instant.now().minusSeconds(2).truncatedTo(ChronoUnit.SECONDS);
        List<YoutubePublishService.YoutubeComment> comments =
            youtubePublishService.fetchNewPublicComments(settings.getUserId(), cursor);

        int checked = 0;
        int replied = 0;
        int skipped = 0;
        int failed = 0;

        for (YoutubePublishService.YoutubeComment comment : comments) {
            if (comment.alreadyRepliedByOwner()
                || attemptRepository.existsByUserIdAndCommentId(settings.getUserId(), comment.id())) {
                continue;
            }
            checked++;
            Optional<String> generatedReply = generateReplyForComment(
                settings.getUserId(),
                comment.text(),
                settings.getInstructions(),
                comment.videoTitle()
            );
            if (generatedReply.isEmpty()) {
                if (claimAttempt(settings.getUserId(), comment.id(), YoutubeAutoReplyAttempt.SKIPPED) != null) {
                    skipped++;
                }
                continue;
            }

            YoutubeAutoReplyAttempt attempt = claimAttempt(
                settings.getUserId(),
                comment.id(),
                YoutubeAutoReplyAttempt.PROCESSING
            );
            if (attempt == null) {
                continue;
            }
            try {
                youtubePublishService.postYoutubeCommentReply(
                    settings.getUserId(),
                    comment.id(),
                    generatedReply.get()
                );
            } catch (RuntimeException ex) {
                attempt.setStatus(YoutubeAutoReplyAttempt.FAILED);
                YoutubeAutoReplyAttempt failedAttempt = attemptRepository.save(attempt);
                if (supabaseSyncService != null) {
                    supabaseSyncService.syncAutoReplyAttempt(failedAttempt);
                }
                failed++;
                log.warn("YouTube automatic comment reply failed: {}", ex.getClass().getSimpleName());
                continue;
            }
            attempt.setStatus(YoutubeAutoReplyAttempt.REPLIED);
            YoutubeAutoReplyAttempt repliedAttempt = attemptRepository.save(attempt);
            if (supabaseSyncService != null) {
                supabaseSyncService.syncAutoReplyAttempt(repliedAttempt);
            }
            historyService.record(settings.getUserId(), "YOUTUBE", "COMMENT_AUTO_REPLIED");
            replied++;
            log.info("Posted an automatic YouTube comment reply");
        }

        Instant newCursor = Instant.now().minusSeconds(2).truncatedTo(ChronoUnit.SECONDS);
        settings.setLastCheckedAt(newCursor);
        YoutubeAutoReplySettings updatedSettings = settingsRepository.save(settings);
        if (supabaseSyncService != null) {
            supabaseSyncService.syncAutoReplySettings(updatedSettings);
        }
        return new ScanResultResponse(checked, replied, skipped, failed, updatedSettings.getLastCheckedAt());
    }

    private Optional<String> generateReplyForComment(
        UUID userId,
        String commentText,
        String instructions,
        String videoTitle
    ) {
        if (videoTitle != null && !videoTitle.isBlank()) {
            return aiOrchestratorService.generateYoutubeCommentReply(
                userId,
                commentText,
                instructions,
                videoTitle
            );
        }
        return aiOrchestratorService.generateYoutubeCommentReply(userId, commentText, instructions);
    }

    private void ensureYoutubeConnected(UUID userId, String message) {
        if (!youtubePublishService.getStatus(userId).connected()) {
            throw new BadRequestException(message);
        }
    }

    private void ensureGeminiConfigured(UUID userId, String message) {
        ApiKeyStatusResponse apiKeyStatus = settingsService.getApiKeyStatus(userId);
        if (!apiKeyStatus.hasByokKey() && !apiKeyStatus.serverFallbackAvailable()) {
            throw new BadRequestException(message);
        }
    }

    private YoutubeAutoReplyAttempt claimAttempt(UUID userId, String commentId, String status) {
        YoutubeAutoReplyAttempt attempt = YoutubeAutoReplyAttempt.builder()
            .userId(userId)
            .commentId(commentId)
            .status(status)
            .build();
        try {
            YoutubeAutoReplyAttempt savedAttempt = attemptRepository.saveAndFlush(attempt);
            if (supabaseSyncService != null) {
                supabaseSyncService.syncAutoReplyAttempt(savedAttempt);
            }
            return savedAttempt;
        } catch (DataIntegrityViolationException ex) {
            return null;
        }
    }

    private SettingsResponse toResponse(YoutubeAutoReplySettings settings, UUID userId) {
        boolean enabled = settings != null && settings.isEnabled();
        String instructions = settings != null && settings.getInstructions() != null
            ? settings.getInstructions()
            : DEFAULT_INSTRUCTIONS;
        return new SettingsResponse(
            enabled,
            instructions,
            settings != null ? settings.getLastCheckedAt() : null,
            attemptRepository.countByUserIdAndStatus(userId, YoutubeAutoReplyAttempt.REPLIED),
            attemptRepository.countByUserIdAndStatus(userId, YoutubeAutoReplyAttempt.FAILED)
        );
    }

    private static String normalizeInstructions(String rawInstructions) {
        if (rawInstructions == null || rawInstructions.isBlank()) {
            return DEFAULT_INSTRUCTIONS;
        }
        return rawInstructions.trim();
    }
}
