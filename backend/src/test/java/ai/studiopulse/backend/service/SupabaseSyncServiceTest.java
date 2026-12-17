package ai.studiopulse.backend.service;

import ai.studiopulse.backend.config.AppProperties;
import ai.studiopulse.backend.entity.GenerationRun;
import ai.studiopulse.backend.entity.GenerationRunType;
import ai.studiopulse.backend.entity.HistoryEvent;
import ai.studiopulse.backend.entity.LaunchSubscriber;
import ai.studiopulse.backend.entity.QueuedShort;
import ai.studiopulse.backend.entity.RefreshToken;
import ai.studiopulse.backend.entity.SourceType;
import ai.studiopulse.backend.entity.User;
import ai.studiopulse.backend.entity.VideoPublishRevision;
import ai.studiopulse.backend.entity.WorkspaceProject;
import ai.studiopulse.backend.entity.YoutubeAutoReplyAttempt;
import ai.studiopulse.backend.entity.YoutubeAutoReplySettings;
import ai.studiopulse.backend.repository.GenerationRunRepository;
import ai.studiopulse.backend.repository.HistoryEventRepository;
import ai.studiopulse.backend.repository.LaunchSubscriberRepository;
import ai.studiopulse.backend.repository.QueuedShortRepository;
import ai.studiopulse.backend.repository.RefreshTokenRepository;
import ai.studiopulse.backend.repository.UserRepository;
import ai.studiopulse.backend.repository.VideoPublishRevisionRepository;
import ai.studiopulse.backend.repository.WorkspaceProjectRepository;
import ai.studiopulse.backend.repository.YoutubeAutoReplyAttemptRepository;
import ai.studiopulse.backend.repository.YoutubeAutoReplySettingsRepository;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.datatype.jsr310.JavaTimeModule;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.test.util.ReflectionTestUtils;

import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.AbstractExecutorService;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class SupabaseSyncServiceTest {

    private static ExecutorService directExecutor() {
        return new AbstractExecutorService() {
            private boolean terminated;

            @Override
            public void shutdown() {
                terminated = true;
            }

            @Override
            public List<Runnable> shutdownNow() {
                terminated = true;
                return List.of();
            }

            @Override
            public boolean isShutdown() {
                return terminated;
            }

            @Override
            public boolean isTerminated() {
                return terminated;
            }

            @Override
            public boolean awaitTermination(long timeout, TimeUnit unit) {
                return true;
            }

            @Override
            public void execute(Runnable command) {
                command.run();
            }
        };
    }

    @Test
    void isActiveChecksConfigurationAndDatasourceHost() {
        ObjectMapper mapper = new ObjectMapper().registerModule(new JavaTimeModule());
        HttpClient httpClient = mock(HttpClient.class);

        AppProperties disabled = new AppProperties();
        assertThat(new SupabaseSyncService(disabled, mapper, "jdbc:postgresql://localhost/sp", httpClient, directExecutor()).isActive())
            .isFalse();

        AppProperties activeProps = new AppProperties();
        activeProps.getSupabase().setEnabled(true);
        activeProps.getSupabase().setUrl("https://demo.supabase.co");
        activeProps.getSupabase().setSecretKey("sb_secret_test");

        assertThat(new SupabaseSyncService(activeProps, mapper, "jdbc:postgresql://db.demo.supabase.co:5432/postgres", httpClient, directExecutor()).isActive())
            .isFalse();
        assertThat(new SupabaseSyncService(activeProps, mapper, "jdbc:postgresql://localhost:5432/studiopulse", httpClient, directExecutor()).isActive())
            .isTrue();
    }

    @SuppressWarnings("unchecked")
    @Test
    void syncAndDeleteMethodsMirrorAllEntitiesViaPostgrest() throws Exception {
        AppProperties props = new AppProperties();
        props.getSupabase().setEnabled(true);
        props.getSupabase().setUrl("https://demo.supabase.co/");
        props.getSupabase().setSecretKey("sb_secret_test_key");

        ObjectMapper mapper = new ObjectMapper().registerModule(new JavaTimeModule());
        HttpClient httpClient = mock(HttpClient.class);
        HttpResponse<String> okResponse = mock(HttpResponse.class);
        when(okResponse.statusCode()).thenReturn(201);
        when(httpClient.send(any(HttpRequest.class), any(HttpResponse.BodyHandler.class))).thenReturn(okResponse);

        SupabaseSyncService sync = new SupabaseSyncService(
            props,
            mapper,
            "jdbc:postgresql://localhost:5432/studiopulse",
            httpClient,
            directExecutor()
        );

        UUID userId = UUID.randomUUID();
        User user = User.builder()
            .id(userId)
            .email("creator@example.com")
            .fullName("Creator One")
            .passwordHash("hash")
            .youtubeChannelUrl("https://www.youtube.com/@creator")
            .onboardingCompleted(true)
            .dailyFreeRunsUsed(1)
            .quotaResetDate(LocalDate.now())
            .createdAt(Instant.now())
            .build();

        WorkspaceProject project = WorkspaceProject.builder()
            .id(UUID.randomUUID())
            .user(user)
            .title("Creator Channel")
            .sourceType(SourceType.CHANNEL_AUDIT)
            .youtubeUrl("https://www.youtube.com/@creator")
            .createdAt(Instant.now())
            .updatedAt(Instant.now())
            .build();

        GenerationRun run = GenerationRun.builder()
            .id(UUID.randomUUID())
            .project(project)
            .user(user)
            .runType(GenerationRunType.PUBLISHING_KIT)
            .inputPayload("raw notes")
            .modelUsed("gemini-4-hydrogen")
            .tone("Crisp")
            .outputJson("{\"seoTitles\":[\"One\"]}")
            .promptTokens(10)
            .outputTokens(20)
            .latencyMs(100L)
            .createdAt(Instant.now())
            .build();

        QueuedShort queuedShort = QueuedShort.builder()
            .id(UUID.randomUUID())
            .userId(userId)
            .projectId(project.getId())
            .sourceVideoId("dQw4w9WgXcQ")
            .sourceVideoTitle("Video")
            .sourceVideoUrl("https://www.youtube.com/watch?v=dQw4w9WgXcQ")
            .clipTimeRange("00:10-00:45")
            .clipDurationSeconds(35)
            .shortTitle("Short 1")
            .hookLine("Hook!")
            .onScreenText("Wait for it")
            .verticalCropNotes("Center subject")
            .shortsCaption("Caption")
            .status("READY")
            .createdAt(Instant.now())
            .updatedAt(Instant.now())
            .build();

        VideoPublishRevision revision = VideoPublishRevision.builder()
            .id(UUID.randomUUID())
            .userId(userId)
            .videoId("dQw4w9WgXcQ")
            .actionType("METADATA_UPDATE")
            .newTitle("New Title")
            .createdAt(Instant.now())
            .build();

        HistoryEvent history = HistoryEvent.builder()
            .id(UUID.randomUUID())
            .userId(userId)
            .category("AI")
            .action("GENERATED_KIT")
            .createdAt(Instant.now())
            .build();

        YoutubeAutoReplySettings settings = YoutubeAutoReplySettings.builder()
            .id(UUID.randomUUID())
            .userId(userId)
            .enabled(true)
            .instructions("Friendly")
            .createdAt(Instant.now())
            .updatedAt(Instant.now())
            .build();

        YoutubeAutoReplyAttempt attempt = YoutubeAutoReplyAttempt.builder()
            .id(UUID.randomUUID())
            .userId(userId)
            .commentId("cmt-1")
            .status(YoutubeAutoReplyAttempt.REPLIED)
            .createdAt(Instant.now())
            .build();

        RefreshToken refreshToken = RefreshToken.builder()
            .id(UUID.randomUUID())
            .user(user)
            .tokenHash("sha256hash")
            .expiresAt(Instant.now().plusSeconds(3600))
            .createdAt(Instant.now())
            .build();

        LaunchSubscriber launchSubscriber = LaunchSubscriber.builder()
            .id(UUID.randomUUID())
            .email("waitlist@example.com")
            .fullName("Early Creator")
            .youtubeChannelUrl("https://www.youtube.com/@early")
            .source("hero-waitlist")
            .createdAt(Instant.now())
            .build();

        sync.syncUser(user);
        sync.syncProject(project);
        sync.syncGenerationRun(run);
        sync.syncQueuedShort(queuedShort);
        sync.syncRevision(revision);
        sync.syncHistoryEvent(history);
        sync.syncAutoReplySettings(settings);
        sync.syncAutoReplyAttempt(attempt);
        sync.syncRefreshToken(refreshToken);
        sync.syncLaunchSubscriber(launchSubscriber);
        sync.deleteRecord("generation_runs", run.getId());
        sync.deleteUserCascade(userId);

        ArgumentCaptor<HttpRequest> captor = ArgumentCaptor.forClass(HttpRequest.class);
        verify(httpClient, times(12)).send(captor.capture(), any(HttpResponse.BodyHandler.class));

        List<HttpRequest> requests = captor.getAllValues();
        assertThat(requests.get(0).uri().toString()).isEqualTo("https://demo.supabase.co/rest/v1/users?on_conflict=id");
        assertThat(requests.get(0).method()).isEqualTo("POST");
        assertThat(requests.get(0).headers().firstValue("apikey")).contains("sb_secret_test_key");
        assertThat(requests.get(1).uri().toString()).isEqualTo("https://demo.supabase.co/rest/v1/workspace_projects?on_conflict=id");
        assertThat(requests.get(10).method()).isEqualTo("DELETE");
        assertThat(requests.get(10).uri().toString()).contains("/rest/v1/generation_runs?id=eq." + run.getId());
        assertThat(requests.get(11).method()).isEqualTo("DELETE");
        assertThat(requests.get(11).uri().toString()).contains("/rest/v1/users?id=eq." + userId);

        // Null and inactive checks
        sync.syncUser(null);
        sync.syncProject(null);
        sync.syncGenerationRun(null);
        sync.syncQueuedShort(null);
        sync.syncRevision(null);
        sync.syncHistoryEvent(null);
        sync.syncAutoReplySettings(null);
        sync.syncAutoReplyAttempt(null);
        sync.syncRefreshToken(null);
        sync.syncLaunchSubscriber(null);
        sync.deleteRecord("users", null);
        sync.deleteUserCascade(null);

        // Backfill on startup mirrors all repositories
        UserRepository userRepo = mock(UserRepository.class);
        WorkspaceProjectRepository projectRepo = mock(WorkspaceProjectRepository.class);
        GenerationRunRepository runRepo = mock(GenerationRunRepository.class);
        QueuedShortRepository shortRepo = mock(QueuedShortRepository.class);
        VideoPublishRevisionRepository revRepo = mock(VideoPublishRevisionRepository.class);
        HistoryEventRepository historyRepo = mock(HistoryEventRepository.class);
        YoutubeAutoReplySettingsRepository settingsRepo = mock(YoutubeAutoReplySettingsRepository.class);
        YoutubeAutoReplyAttemptRepository attemptRepo = mock(YoutubeAutoReplyAttemptRepository.class);
        RefreshTokenRepository refreshRepo = mock(RefreshTokenRepository.class);
        LaunchSubscriberRepository launchRepo = mock(LaunchSubscriberRepository.class);

        when(userRepo.findAll()).thenReturn(List.of(user));
        when(projectRepo.findAll()).thenReturn(List.of(project));
        when(runRepo.findAll()).thenReturn(List.of(run));
        when(shortRepo.findAll()).thenReturn(List.of(queuedShort));
        when(revRepo.findAll()).thenReturn(List.of(revision));
        when(historyRepo.findAll()).thenReturn(List.of(history));
        when(settingsRepo.findAll()).thenReturn(List.of(settings));
        when(attemptRepo.findAll()).thenReturn(List.of(attempt));
        when(refreshRepo.findAll()).thenReturn(List.of(refreshToken));
        when(launchRepo.findAll()).thenReturn(List.of(launchSubscriber));

        ReflectionTestUtils.setField(sync, "userRepository", userRepo);
        ReflectionTestUtils.setField(sync, "projectRepository", projectRepo);
        ReflectionTestUtils.setField(sync, "generationRunRepository", runRepo);
        ReflectionTestUtils.setField(sync, "queuedShortRepository", shortRepo);
        ReflectionTestUtils.setField(sync, "revisionRepository", revRepo);
        ReflectionTestUtils.setField(sync, "historyEventRepository", historyRepo);
        ReflectionTestUtils.setField(sync, "autoReplySettingsRepository", settingsRepo);
        ReflectionTestUtils.setField(sync, "autoReplyAttemptRepository", attemptRepo);
        ReflectionTestUtils.setField(sync, "refreshTokenRepository", refreshRepo);
        ReflectionTestUtils.setField(sync, "launchSubscriberRepository", launchRepo);

        sync.backfillOnStartup();
        verify(httpClient, times(22)).send(any(HttpRequest.class), any(HttpResponse.BodyHandler.class));

        // Handles HTTP 500 and network exceptions gracefully without throwing
        HttpResponse<String> errResponse = mock(HttpResponse.class);
        when(errResponse.statusCode()).thenReturn(500);
        when(httpClient.send(any(HttpRequest.class), any(HttpResponse.BodyHandler.class))).thenReturn(errResponse);
        sync.syncUser(user);
        sync.deleteRecord("users", userId);

        when(httpClient.send(any(HttpRequest.class), any(HttpResponse.BodyHandler.class)))
            .thenThrow(new java.io.IOException("network error"));
        sync.syncUser(user);
        sync.deleteRecord("users", userId);

        sync.shutdown();
    }
}
