package ai.studiopulse.backend.service;

import ai.studiopulse.backend.dto.SettingsDtos.ApiKeyStatusResponse;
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
import java.util.List;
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
            if (!youtubePublishService.getStatus(userId).connected()) {
                throw new BadRequestException("Connect YouTube before enabling automatic comment replies.");
            }
            ApiKeyStatusResponse apiKeyStatus = settingsService.getApiKeyStatus(userId);
            if (!apiKeyStatus.hasByokKey() && !apiKeyStatus.serverFallbackAvailable()) {
                throw new BadRequestException("Configure a Gemini API key before enabling automatic comment replies.");
            }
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

    private void processChannel(YoutubeAutoReplySettings settings) {
        if (!settings.isEnabled()) {
            return;
        }
        Instant cursor = settings.getLastCheckedAt() != null
            ? settings.getLastCheckedAt()
            : Instant.now().minusSeconds(2).truncatedTo(ChronoUnit.SECONDS);
        List<YoutubePublishService.YoutubeComment> comments =
            youtubePublishService.fetchNewPublicComments(settings.getUserId(), cursor);

        for (YoutubePublishService.YoutubeComment comment : comments) {
            if (attemptRepository.existsByUserIdAndCommentId(settings.getUserId(), comment.id())) {
                continue;
            }
            Optional<String> generatedReply = aiOrchestratorService.generateYoutubeCommentReply(
                settings.getUserId(),
                comment.text(),
                settings.getInstructions()
            );
            if (generatedReply.isEmpty()) {
                claimAttempt(settings.getUserId(), comment.id(), YoutubeAutoReplyAttempt.SKIPPED);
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
                log.warn("YouTube automatic comment reply failed: {}", ex.getClass().getSimpleName());
                continue;
            }
            attempt.setStatus(YoutubeAutoReplyAttempt.REPLIED);
            YoutubeAutoReplyAttempt repliedAttempt = attemptRepository.save(attempt);
            if (supabaseSyncService != null) {
                supabaseSyncService.syncAutoReplyAttempt(repliedAttempt);
            }
            historyService.record(settings.getUserId(), "YOUTUBE", "COMMENT_AUTO_REPLIED");
            log.info("Posted an automatic YouTube comment reply");
        }

        settings.setLastCheckedAt(Instant.now().minusSeconds(2).truncatedTo(ChronoUnit.SECONDS));
        YoutubeAutoReplySettings updatedSettings = settingsRepository.save(settings);
        if (supabaseSyncService != null) {
            supabaseSyncService.syncAutoReplySettings(updatedSettings);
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
