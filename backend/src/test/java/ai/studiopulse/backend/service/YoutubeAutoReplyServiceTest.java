package ai.studiopulse.backend.service;

import ai.studiopulse.backend.controller.YoutubeAutoReplyController;
import ai.studiopulse.backend.dto.SettingsDtos.ApiKeyStatusResponse;
import ai.studiopulse.backend.dto.YoutubeAutoReplyDtos.PostManualReplyRequest;
import ai.studiopulse.backend.dto.YoutubeAutoReplyDtos.PreviewReplyRequest;
import ai.studiopulse.backend.dto.YoutubeAutoReplyDtos.UpdateSettingsRequest;
import ai.studiopulse.backend.dto.YoutubePublishDtos.YoutubeConnectionStatusResponse;
import ai.studiopulse.backend.entity.User;
import ai.studiopulse.backend.entity.YoutubeAutoReplyAttempt;
import ai.studiopulse.backend.entity.YoutubeAutoReplySettings;
import ai.studiopulse.backend.exception.BadRequestException;
import ai.studiopulse.backend.repository.YoutubeAutoReplyAttemptRepository;
import ai.studiopulse.backend.repository.YoutubeAutoReplySettingsRepository;
import ai.studiopulse.backend.security.CustomUserDetails;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class YoutubeAutoReplyServiceTest {

    @Mock
    private YoutubeAutoReplySettingsRepository settingsRepository;
    @Mock
    private YoutubeAutoReplyAttemptRepository attemptRepository;
    @Mock
    private YoutubePublishService youtubePublishService;
    @Mock
    private AiOrchestratorService aiOrchestratorService;
    @Mock
    private SettingsService settingsService;
    @Mock
    private HistoryService historyService;

    @Test
    void enablesRepliesOnlyAfterYouTubeAndGeminiAreConnected() {
        UUID userId = UUID.randomUUID();
        when(youtubePublishService.getStatus(userId)).thenReturn(new YoutubeConnectionStatusResponse(
            true, true, false, null, "Channel", "http://localhost:8080/api/youtube/oauth/callback"
        ));
        when(settingsService.getApiKeyStatus(userId)).thenReturn(new ApiKeyStatusResponse(
            true, "...1234", false, 0, 10, java.time.LocalDate.now()
        ));
        when(settingsRepository.findByUserId(userId)).thenReturn(Optional.empty());
        when(settingsRepository.save(any(YoutubeAutoReplySettings.class))).thenAnswer(inv -> inv.getArgument(0));
        when(attemptRepository.countByUserIdAndStatus(userId, YoutubeAutoReplyAttempt.REPLIED)).thenReturn(0L);
        when(attemptRepository.countByUserIdAndStatus(userId, YoutubeAutoReplyAttempt.FAILED)).thenReturn(0L);

        YoutubeAutoReplyService service = createService();
        var saved = service.saveSettings(userId, new UpdateSettingsRequest(true, "Warm and brief."));

        ArgumentCaptor<YoutubeAutoReplySettings> settingsCaptor =
            ArgumentCaptor.forClass(YoutubeAutoReplySettings.class);
        verify(settingsRepository).save(settingsCaptor.capture());
        assertThat(settingsCaptor.getValue().isEnabled()).isTrue();
        assertThat(settingsCaptor.getValue().getInstructions()).isEqualTo("Warm and brief.");
        assertThat(settingsCaptor.getValue().getLastCheckedAt()).isNotNull();
        assertThat(saved.enabled()).isTrue();
    }

    @Test
    void refusesToEnableWithoutYouTubeConnection() {
        UUID userId = UUID.randomUUID();
        when(youtubePublishService.getStatus(userId)).thenReturn(new YoutubeConnectionStatusResponse(
            false, true, false, null, null, "http://localhost:8080/api/youtube/oauth/callback"
        ));

        assertThatThrownBy(() -> createService().saveSettings(userId, new UpdateSettingsRequest(true, null)))
            .isInstanceOf(BadRequestException.class)
            .hasMessageContaining("Connect YouTube");
    }

    @Test
    void scheduledReplyPostsOnceAndPersistsNoCommentText() {
        UUID userId = UUID.randomUUID();
        Instant cursor = Instant.parse("2026-12-12T10:00:00Z");
        YoutubeAutoReplySettings settings = YoutubeAutoReplySettings.builder()
            .userId(userId)
            .enabled(true)
            .instructions("Warm and brief.")
            .lastCheckedAt(cursor)
            .build();
        when(settingsRepository.findAllByEnabledTrue()).thenReturn(List.of(settings));
        when(youtubePublishService.fetchNewPublicComments(userId, cursor)).thenReturn(List.of(
            new YoutubePublishService.YoutubeComment(
                "comment-123",
                "A viewer comment that is not stored.",
                Instant.parse("2026-12-12T10:01:00Z")
            )
        ));
        when(attemptRepository.existsByUserIdAndCommentId(userId, "comment-123")).thenReturn(false);
        when(aiOrchestratorService.generateYoutubeCommentReply(
            userId,
            "A viewer comment that is not stored.",
            "Warm and brief."
        )).thenReturn(Optional.of("Thanks for watching!"));
        when(attemptRepository.saveAndFlush(any(YoutubeAutoReplyAttempt.class))).thenAnswer(inv -> inv.getArgument(0));
        when(attemptRepository.save(any(YoutubeAutoReplyAttempt.class))).thenAnswer(inv -> inv.getArgument(0));

        createService().processEnabledChannels();

        verify(youtubePublishService).postYoutubeCommentReply(userId, "comment-123", "Thanks for watching!");
        ArgumentCaptor<YoutubeAutoReplyAttempt> attemptCaptor =
            ArgumentCaptor.forClass(YoutubeAutoReplyAttempt.class);
        verify(attemptRepository).saveAndFlush(any(YoutubeAutoReplyAttempt.class));
        verify(attemptRepository).save(attemptCaptor.capture());
        assertThat(attemptCaptor.getValue().getCommentId()).isEqualTo("comment-123");
        assertThat(attemptCaptor.getValue().getStatus()).isEqualTo(YoutubeAutoReplyAttempt.REPLIED);
        verify(historyService).record(userId, "YOUTUBE", "COMMENT_AUTO_REPLIED");
        verify(settingsRepository).save(settings);
    }

    @Test
    void getSettingsAndDisableWithBlankInstructionsAndMissingGeminiKey() {
        UUID userId = UUID.randomUUID();
        when(settingsRepository.findByUserId(userId)).thenReturn(Optional.empty());
        when(attemptRepository.countByUserIdAndStatus(userId, YoutubeAutoReplyAttempt.REPLIED)).thenReturn(2L);
        when(attemptRepository.countByUserIdAndStatus(userId, YoutubeAutoReplyAttempt.FAILED)).thenReturn(1L);

        YoutubeAutoReplyService service = createService();
        var initial = service.getSettings(userId);
        assertThat(initial.enabled()).isFalse();
        assertThat(initial.instructions()).isEqualTo(YoutubeAutoReplyService.DEFAULT_INSTRUCTIONS);
        assertThat(initial.totalReplies()).isEqualTo(2L);
        assertThat(initial.failedReplies()).isEqualTo(1L);

        when(youtubePublishService.getStatus(userId)).thenReturn(new YoutubeConnectionStatusResponse(
            true, true, false, null, "Channel", "http://localhost:8080/api/youtube/oauth/callback"
        ));
        when(settingsService.getApiKeyStatus(userId)).thenReturn(new ApiKeyStatusResponse(
            false, null, false, 0, 10, java.time.LocalDate.now()
        ));
        assertThatThrownBy(() -> service.saveSettings(userId, new UpdateSettingsRequest(true, "  ")))
            .isInstanceOf(BadRequestException.class)
            .hasMessageContaining("Gemini API key");

        when(settingsRepository.save(any(YoutubeAutoReplySettings.class))).thenAnswer(inv -> inv.getArgument(0));
        var disabled = service.saveSettings(userId, new UpdateSettingsRequest(false, "   "));
        assertThat(disabled.enabled()).isFalse();
        assertThat(disabled.instructions()).isEqualTo(YoutubeAutoReplyService.DEFAULT_INSTRUCTIONS);
    }

    @Test
    void handlesSkippedAndFailedReplyAttemptsAndControllerEndpoints() {
        UUID userId = UUID.randomUUID();
        YoutubeAutoReplySettings settings = YoutubeAutoReplySettings.builder()
            .userId(userId)
            .enabled(true)
            .instructions("Concise")
            .build();
        when(settingsRepository.findAllByEnabledTrue()).thenReturn(List.of(settings));
        when(youtubePublishService.fetchNewPublicComments(any(), any())).thenReturn(List.of(
            new YoutubePublishService.YoutubeComment("c-skip", "Skipped comment", Instant.now()),
            new YoutubePublishService.YoutubeComment("c-fail", "Failed comment", Instant.now())
        ));
        when(attemptRepository.existsByUserIdAndCommentId(userId, "c-skip")).thenReturn(false);
        when(attemptRepository.existsByUserIdAndCommentId(userId, "c-fail")).thenReturn(false);
        when(aiOrchestratorService.generateYoutubeCommentReply(userId, "Skipped comment", "Concise"))
            .thenReturn(Optional.empty());
        when(aiOrchestratorService.generateYoutubeCommentReply(userId, "Failed comment", "Concise"))
            .thenReturn(Optional.of("Reply"));
        when(attemptRepository.saveAndFlush(any(YoutubeAutoReplyAttempt.class))).thenAnswer(inv -> inv.getArgument(0));
        when(attemptRepository.save(any(YoutubeAutoReplyAttempt.class))).thenAnswer(inv -> inv.getArgument(0));
        doThrow(new RuntimeException("Quota"))
            .when(youtubePublishService).postYoutubeCommentReply(userId, "c-fail", "Reply");

        YoutubeAutoReplyService service = createService();
        service.processEnabledChannels();

        YoutubeAutoReplyController controller = new YoutubeAutoReplyController(service, historyService);
        CustomUserDetails principal = new CustomUserDetails(User.builder()
            .id(userId)
            .email("creator@example.com")
            .fullName("Creator")
            .passwordHash("hash")
            .build());
        when(settingsRepository.findByUserId(userId)).thenReturn(Optional.of(settings));
        when(settingsRepository.save(any(YoutubeAutoReplySettings.class))).thenAnswer(inv -> inv.getArgument(0));
        assertThat(controller.getSettings(principal).getBody().enabled()).isTrue();
        assertThat(controller.updateSettings(new UpdateSettingsRequest(false, "Custom"), principal).getBody().enabled())
            .isFalse();
        verify(historyService).record(userId, "SETTINGS", "YOUTUBE_AUTO_REPLY_DISABLED");
    }

    @Test
    void scanNowListRecentCommentsPreviewAndManualReplyWorkSafely() {
        UUID userId = UUID.randomUUID();
        when(youtubePublishService.getStatus(userId)).thenReturn(new YoutubeConnectionStatusResponse(
            true, true, false, null, "Channel", "http://localhost:8080/api/youtube/oauth/callback"
        ));
        when(settingsService.getApiKeyStatus(userId)).thenReturn(new ApiKeyStatusResponse(
            true, "AIza...1234", false, 0, 10, java.time.LocalDate.now()
        ));

        YoutubeAutoReplyService service = createService();
        when(settingsRepository.findByUserId(userId)).thenReturn(Optional.empty());
        assertThatThrownBy(() -> service.scanNow(userId))
            .isInstanceOf(BadRequestException.class)
            .hasMessageContaining("Enable Auto-Reply");

        YoutubeAutoReplySettings settings = YoutubeAutoReplySettings.builder()
            .userId(userId)
            .enabled(true)
            .instructions("Upbeat creator voice")
            .lastCheckedAt(Instant.parse("2026-12-12T10:00:00Z"))
            .build();
        when(settingsRepository.findByUserId(userId)).thenReturn(Optional.of(settings));
        when(settingsRepository.save(any(YoutubeAutoReplySettings.class))).thenAnswer(inv -> inv.getArgument(0));
        when(attemptRepository.saveAndFlush(any(YoutubeAutoReplyAttempt.class))).thenAnswer(inv -> inv.getArgument(0));
        when(attemptRepository.save(any(YoutubeAutoReplyAttempt.class))).thenAnswer(inv -> inv.getArgument(0));

        YoutubePublishService.YoutubeComment contextualComment = new YoutubePublishService.YoutubeComment(
            "c-ctx",
            "vid-1",
            "Desk Setup 2026",
            "Viewer One",
            4L,
            "What monitor is that?",
            Instant.parse("2026-12-12T10:05:00Z"),
            false
        );
        when(youtubePublishService.fetchNewPublicComments(eq(userId), any()))
            .thenReturn(List.of(contextualComment));
        when(attemptRepository.existsByUserIdAndCommentId(userId, "c-ctx")).thenReturn(false);
        when(aiOrchestratorService.generateYoutubeCommentReply(
            userId,
            "What monitor is that?",
            "Upbeat creator voice",
            "Desk Setup 2026"
        )).thenReturn(Optional.of("Thanks! It's linked in the description setup list."));

        var scanResult = service.scanNow(userId);
        assertThat(scanResult.checkedComments()).isEqualTo(1);
        assertThat(scanResult.repliedCount()).isEqualTo(1);
        assertThat(scanResult.skippedCount()).isZero();
        assertThat(scanResult.failedCount()).isZero();

        when(youtubePublishService.fetchRecentPublicComments(userId, 100))
            .thenReturn(List.of(contextualComment));
        when(attemptRepository.findAllByUserIdAndCommentIdIn(userId, List.of("c-ctx")))
            .thenReturn(List.of(YoutubeAutoReplyAttempt.builder()
                .userId(userId)
                .commentId("c-ctx")
                .status(YoutubeAutoReplyAttempt.REPLIED)
                .build()));

        var recent = service.listRecentPublicComments(userId);
        assertThat(recent).hasSize(1);
        assertThat(recent.getFirst().attemptStatus()).isEqualTo(YoutubeAutoReplyAttempt.REPLIED);
        assertThat(recent.getFirst().videoTitle()).isEqualTo("Desk Setup 2026");
        assertThat(recent.getFirst().likeCount()).isEqualTo(4L);

        when(aiOrchestratorService.generateYoutubeCommentReply(
            userId,
            "Nice lighting!",
            "Upbeat creator voice",
            "Desk Setup 2026"
        )).thenReturn(Optional.of("Appreciate it!"));
        var previewOk = service.previewReply(
            userId,
            new PreviewReplyRequest("Nice lighting!", "Desk Setup 2026", null)
        );
        assertThat(previewOk.skipped()).isFalse();
        assertThat(previewOk.replyText()).isEqualTo("Appreciate it!");

        when(aiOrchestratorService.generateYoutubeCommentReply(userId, "Spam link", "Short"))
            .thenReturn(Optional.empty());
        var previewSkipped = service.previewReply(
            userId,
            new PreviewReplyRequest("Spam link", null, "Short")
        );
        assertThat(previewSkipped.skipped()).isTrue();

        when(attemptRepository.findByUserIdAndCommentId(userId, "c-manual")).thenReturn(Optional.empty());
        YoutubeAutoReplyController controller = new YoutubeAutoReplyController(service, historyService);
        CustomUserDetails principal = new CustomUserDetails(User.builder()
            .id(userId)
            .email("creator@example.com")
            .fullName("Creator")
            .passwordHash("hash")
            .build());

        assertThat(controller.listRecentComments(principal).getBody()).hasSize(1);
        assertThat(controller.scanNow(principal).getBody().checkedComments()).isEqualTo(1);
        assertThat(controller.previewReply(
            new PreviewReplyRequest("Nice lighting!", "Desk Setup 2026", null),
            principal
        ).getBody().replyText()).isEqualTo("Appreciate it!");
        assertThat(controller.postManualReply(
            new PostManualReplyRequest("c-manual", "Thanks so much!"),
            principal
        ).getStatusCode().value()).isEqualTo(204);
        verify(youtubePublishService).postYoutubeCommentReply(userId, "c-manual", "Thanks so much!");
    }

    private YoutubeAutoReplyService createService() {
        return new YoutubeAutoReplyService(
            settingsRepository,
            attemptRepository,
            youtubePublishService,
            aiOrchestratorService,
            settingsService,
            historyService
        );
    }
}
