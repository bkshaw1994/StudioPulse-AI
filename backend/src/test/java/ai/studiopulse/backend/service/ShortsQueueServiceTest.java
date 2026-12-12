package ai.studiopulse.backend.service;

import ai.studiopulse.backend.config.AppProperties;
import ai.studiopulse.backend.dto.GenerationDtos.ChannelVideoDto;
import ai.studiopulse.backend.dto.ProjectDtos.ProjectResponse;
import ai.studiopulse.backend.dto.ShortsQueueDtos.CreateQueuedShortRequest;
import ai.studiopulse.backend.dto.ShortsQueueDtos.LongVideoSeed;
import ai.studiopulse.backend.dto.ShortsQueueDtos.QueuedShortResponse;
import ai.studiopulse.backend.dto.ShortsQueueDtos.SyncNewLongUploadsRequest;
import ai.studiopulse.backend.controller.ShortsQueueController;
import ai.studiopulse.backend.security.CustomUserDetails;
import ai.studiopulse.backend.service.YoutubePublishService.UploadedYoutubeVideoResult;
import ai.studiopulse.backend.entity.User;
import ai.studiopulse.backend.dto.ShortsQueueDtos.SyncNewLongUploadsResponse;
import org.springframework.mock.web.MockMultipartFile;
import ai.studiopulse.backend.dto.ShortsQueueDtos.UpdateQueuedShortRequest;
import ai.studiopulse.backend.entity.QueuedShort;
import ai.studiopulse.backend.entity.SourceType;
import ai.studiopulse.backend.exception.BadRequestException;
import ai.studiopulse.backend.exception.ResourceNotFoundException;
import ai.studiopulse.backend.repository.QueuedShortRepository;
import ai.studiopulse.backend.service.SettingsService.ResolvedApiKey;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;

class ShortsQueueServiceTest {

    private QueuedShortRepository repository;
    private ProjectService projectService;
    private SettingsService settingsService;
    private YoutubeIngestionService youtubeIngestionService;
    private ObjectMapper objectMapper;
    private AppProperties appProperties;
    private UUID userId;
    private UUID projectId;
    private Map<UUID, QueuedShort> db;

    @BeforeEach
    void setUp() {
        repository = Mockito.mock(QueuedShortRepository.class);
        projectService = Mockito.mock(ProjectService.class);
        settingsService = Mockito.mock(SettingsService.class);
        youtubeIngestionService = Mockito.mock(YoutubeIngestionService.class);
        objectMapper = new ObjectMapper().findAndRegisterModules();
        appProperties = new AppProperties();
        userId = UUID.randomUUID();
        projectId = UUID.randomUUID();
        db = new ConcurrentHashMap<>();

        when(projectService.getPrimaryChannelWorkspace(userId)).thenReturn(new ProjectResponse(
            projectId, "@bkshaw1994", "Channel", SourceType.CHANNEL_AUDIT,
            "https://www.youtube.com/@bkshaw1994", "Hype", "Gamers", 0, 0, BigDecimal.ZERO,
            Instant.now(), Instant.now()
        ));
        when(repository.save(any(QueuedShort.class))).thenAnswer(inv -> {
            QueuedShort qs = inv.getArgument(0);
            if (qs.getId() == null) qs.setId(UUID.randomUUID());
            if (qs.getCreatedAt() == null) qs.setCreatedAt(Instant.now());
            qs.setUpdatedAt(Instant.now());
            db.put(qs.getId(), qs);
            return qs;
        });
        when(repository.findAllByUserIdOrderByCreatedAtDesc(userId))
            .thenAnswer(inv -> db.values().stream().toList());
        when(repository.findByIdAndUserId(any(UUID.class), any(UUID.class))).thenAnswer(inv -> {
            QueuedShort qs = db.get(inv.getArgument(0));
            return (qs != null && inv.getArgument(1).equals(qs.getUserId())) ? Optional.of(qs) : Optional.empty();
        });
        when(repository.findFirstByUserIdAndSourceVideoIdOrderByCreatedAtDesc(any(UUID.class), any(String.class)))
            .thenAnswer(inv -> db.values().stream()
                .filter(q -> inv.getArgument(0).equals(q.getUserId()) && inv.getArgument(1).equals(q.getSourceVideoId()))
                .findFirst());
        when(repository.existsByUserIdAndSourceVideoId(any(UUID.class), any(String.class)))
            .thenAnswer(inv -> db.values().stream()
                .anyMatch(q -> inv.getArgument(0).equals(q.getUserId()) && inv.getArgument(1).equals(q.getSourceVideoId())));
        Mockito.doAnswer(inv -> {
            QueuedShort qs = inv.getArgument(0);
            db.remove(qs.getId());
            return null;
        }).when(repository).delete(any(QueuedShort.class));
    }

    @Test
    void createsCrispFutureShortWithGeminiAndHandlesRegenerateUpdateDelete() {
        when(settingsService.resolveKeyForExecution(userId, false)).thenReturn(new ResolvedApiKey("byok", true));
        when(youtubeIngestionService.fetchVideoDetails("LvK_GMColPE", "https://www.youtube.com/@bkshaw1994"))
            .thenReturn(new ChannelVideoDto(
                "LvK_GMColPE",
                "Horizon Forbidden West Ultimate Boss Fight Walkthrough Part 12",
                "https://www.youtube.com/watch?v=LvK_GMColPE",
                "https://i.ytimg.com/vi/LvK_GMColPE/hqdefault.jpg",
                "2026-12-09T10:00:00Z",
                1200,
                4.9,
                55,
                "Full boss breakdown",
                false,
                62,
                720,
                14,
                0.0,
                0.0,
                0L,
                true,
                "[02:10] Watch the thunderjaw tail swipe here!"
            ));

        ShortsQueueService service = new ShortsQueueService(
            repository, projectService, settingsService, youtubeIngestionService, appProperties, objectMapper,
            (key, model, prompt, config) -> """
                {
                  "clipTimeRange": "02:10 - 02:42",
                  "clipDurationSeconds": 32,
                  "shortTitle": "1-Shot Thunderjaw Tail Counter! (Must Try)",
                  "hookLine": "Stop dodging backwards against Thunderjaw — do this!",
                  "onScreenText": "INSTANT TAIL BREAK",
                  "verticalCropNotes": "Center frame on bow aim; 120% zoom on weakpoint.",
                  "shortsCaption": "Cleanest Thunderjaw counter in Forbidden West #shorts #gaming",
                  "hashtags": ["shorts", "horizon", "ps5"],
                  "crispScore": 95,
                  "scriptBeats": "0-3s Hook\\n3-24s Payoff\\n24-32s Loop"
                }
                """
        );

        QueuedShortResponse created = service.createFromLongVideo(
            new CreateQueuedShortRequest("LvK_GMColPE", null, null, null, "Hype", "2026-12-15T20:00:00Z", false, false),
            userId
        );

        assertThat(created.shortTitle().length()).isLessThanOrEqualTo(50);
        assertThat(created.clipTimeRange()).isEqualTo("02:10 - 02:42");
        assertThat(created.clipDurationSeconds()).isEqualTo(32);
        assertThat(created.shortsCaption()).contains("#shorts");
        assertThat(created.status()).isEqualTo("SCHEDULED");
        assertThat(created.crispScore()).isEqualTo(95);
        assertThat(service.listShorts(userId)).hasSize(1);

        // Idempotent when regenerate=false
        QueuedShortResponse existing = service.createFromLongVideo(
            new CreateQueuedShortRequest("LvK_GMColPE", null, null, null, null, null, false, false),
            userId
        );
        assertThat(existing.id()).isEqualTo(created.id());

        // Update schedule & mark posted
        QueuedShortResponse updated = service.updateQueuedShort(
            created.id(),
            new UpdateQueuedShortRequest(
                "Thunderjaw Instant Break",
                "Watch this weakpoint shot!",
                "02:15 - 02:45",
                "WEAKPOINT LOCK",
                "Tighter crop",
                "Updated caption",
                "shorts,horizon",
                "POSTED",
                "2026-12-16T20:00:00Z"
            ),
            userId
        );
        assertThat(updated.status()).isEqualTo("POSTED");
        assertThat(updated.clipTimeRange()).isEqualTo("02:15 - 02:45");
        assertThat(updated.shortsCaption()).contains("#shorts");

        // Invalid status throws BadRequestException
        assertThatThrownBy(() -> service.updateQueuedShort(
            created.id(),
            new UpdateQueuedShortRequest(null, null, null, null, null, null, null, "INVALID", null),
            userId
        )).isInstanceOf(BadRequestException.class);

        service.deleteQueuedShort(created.id(), userId);
        assertThat(service.listShorts(userId)).isEmpty();
        assertThatThrownBy(() -> service.deleteQueuedShort(created.id(), userId))
            .isInstanceOf(ResourceNotFoundException.class);
    }

    @Test
    void syncsNewLongUploadsWithFallbackWhenAiKeyIsUnavailable() {
        when(settingsService.resolveKeyForExecution(userId, false))
            .thenThrow(new BadRequestException("No Gemini key"));
        when(youtubeIngestionService.fetchVideoDetails(any(String.class), any()))
            .thenThrow(new RuntimeException("Offline HTML skipped"));

        ShortsQueueService service = new ShortsQueueService(
            repository, projectService, settingsService, youtubeIngestionService, appProperties, objectMapper,
            (key, model, prompt, config) -> ""
        );

        SyncNewLongUploadsResponse firstSync = service.syncNewLongUploads(
            new SyncNewLongUploadsRequest(
                List.of(
                    new LongVideoSeed("CoHMn6F2cQk", "Full Horizon PS5 Boss Guide | Chapter 1", "https://i.ytimg.com/vi/CoHMn6F2cQk/hqdefault.jpg", 640),
                    new LongVideoSeed("zdDCSxZk3NQ", "Insane Machine Arena Battle Walkthrough", null, 480)
                ),
                "Hype",
                "2026-12-15T18:00:00Z"
            ),
            userId
        );
        assertThat(firstSync.createdCount()).isEqualTo(2);
        assertThat(firstSync.skippedExistingCount()).isZero();
        assertThat(firstSync.createdShorts()).allSatisfy(s -> {
            assertThat(s.autoCreated()).isTrue();
            assertThat(s.shortTitle().length()).isLessThanOrEqualTo(50);
            assertThat(s.shortsCaption()).contains("#shorts");
            assertThat(s.clipDurationSeconds()).isBetween(10, 55);
        });

        // Second sync skips already queued long videos
        SyncNewLongUploadsResponse secondSync = service.syncNewLongUploads(
            new SyncNewLongUploadsRequest(
                List.of(new LongVideoSeed("CoHMn6F2cQk", "Full Horizon PS5 Boss Guide", null, 640)),
                null,
                null
            ),
            userId
        );
        assertThat(secondSync.createdCount()).isZero();
        assertThat(secondSync.skippedExistingCount()).isEqualTo(1);
    }

    @Test
    void coversEdgeCasesRegenerateValidationAndControllerDelegation() {
        when(settingsService.resolveKeyForExecution(userId, false)).thenReturn(new ResolvedApiKey("byok", true));
        when(youtubeIngestionService.fetchVideoDetails("AbCdEf12345", "https://www.youtube.com/@bkshaw1994"))
            .thenReturn(new ChannelVideoDto(
                "AbCdEf12345",
                "Very Long Walkthrough Episode Title That Needs Trimming Down cleanly",
                "https://www.youtube.com/watch?v=AbCdEf12345",
                "",
                "2026-12-10T10:00:00Z",
                900,
                4.8,
                40,
                "Desc",
                false,
                66,
                0,
                0,
                0.0,
                0.0,
                0L,
                false,
                ""
            ));

        ShortsQueueService service = new ShortsQueueService(
            repository, projectService, settingsService, youtubeIngestionService, appProperties, objectMapper,
            (key, model, prompt, config) -> """
                {
                  "clipTimeRange": "01:00 - 03:30",
                  "clipDurationSeconds": 150,
                  "shortTitle": "An Ultra Extremely Verbose YouTube Short Hook Title Exceeding Fifty Characters Easily",
                  "hookLine": "Check out this huge boss parry!",
                  "onScreenText": "UNREAL PARRY",
                  "verticalCropNotes": "Center 9:16 crop",
                  "shortsCaption": "Clean boss fight clip without hashtag",
                  "hashtags": ["#gaming", "boss"],
                  "crispScore": 0,
                  "scriptBeats": "0-3s Hook"
                }
                """
        );

        QueuedShortResponse first = service.createFromLongVideo(
            new CreateQueuedShortRequest("AbCdEf12345", "Fallback", null, 180, null, "bad-iso", true, false),
            userId
        );
        assertThat(first.clipDurationSeconds()).isLessThanOrEqualTo(55);
        assertThat(first.shortTitle().length()).isLessThanOrEqualTo(50);
        assertThat(first.shortsCaption()).endsWith("#shorts");
        assertThat(first.crispScore()).isEqualTo(91);

        QueuedShortResponse regen = service.createFromLongVideo(
            new CreateQueuedShortRequest("AbCdEf12345", null, null, null, null, null, false, true),
            userId
        );
        assertThat(regen.id()).isEqualTo(first.id());

        // Clear scheduledForIso and test invalid range/timestamp normalization
        QueuedShortResponse cleared = service.updateQueuedShort(
            regen.id(),
            new UpdateQueuedShortRequest("Crisp Title", "New Hook", "05:00 - 05:05", "TEXT", "Crop", "Cap #shorts", "", "READY", ""),
            userId
        );
        assertThat(cleared.scheduledFor()).isNull();
        assertThat(cleared.status()).isEqualTo("READY");

        assertThatThrownBy(() -> service.updateQueuedShort(
            regen.id(),
            new UpdateQueuedShortRequest(null, null, null, null, null, null, null, null, "invalid-time"),
            userId
        )).isInstanceOf(BadRequestException.class);

        assertThatThrownBy(() -> service.createFromLongVideo(
            new CreateQueuedShortRequest("bad!", null, null, null, null, null, false, false),
            userId
        )).isInstanceOf(BadRequestException.class);

        // Controller delegation coverage
        ShortsQueueController controller = new ShortsQueueController(service);
        CustomUserDetails principal = new CustomUserDetails(
            User.builder().id(userId).email("u@studiopulse.ai").passwordHash("x").fullName("U").build()
        );
        assertThat(controller.listQueuedShorts(principal).getBody()).hasSize(1);
        assertThat(controller.createFromLongVideo(
            new CreateQueuedShortRequest("AbCdEf12345", null, null, null, null, null, false, false),
            principal
        ).getBody()).isNotNull();
        assertThat(controller.updateQueuedShort(
            regen.id(),
            new UpdateQueuedShortRequest(null, null, null, null, null, null, null, "SCHEDULED", null),
            principal
        ).getBody().status()).isEqualTo("SCHEDULED");
        assertThat(controller.syncNewUploads(
            new SyncNewLongUploadsRequest(List.of(new LongVideoSeed("AbCdEf12345", "T", null, 120)), null, null),
            principal
        ).getBody().skippedExistingCount()).isEqualTo(1);
        assertThat(controller.deleteQueuedShort(regen.id(), principal).getStatusCode().value()).isEqualTo(204);

        // No channel workspace edge cases
        when(projectService.getPrimaryChannelWorkspace(userId)).thenReturn(null);
        assertThat(service.syncNewLongUploads(new SyncNewLongUploadsRequest(List.of(), null, null), userId).createdCount()).isZero();
        assertThatThrownBy(() -> service.createFromLongVideo(
            new CreateQueuedShortRequest("AbCdEf12345", null, null, null, null, null, false, false),
            userId
        )).isInstanceOf(BadRequestException.class);

        service.shutdownClients();
    }

    @Test
    void postsQueuedShortImmediatelyWithAndWithoutYoutubeVideoUpload() {
        YoutubePublishService publishService = Mockito.mock(YoutubePublishService.class);
        when(settingsService.resolveKeyForExecution(userId, false))
            .thenThrow(new BadRequestException("No Gemini key"));
        when(youtubeIngestionService.fetchVideoDetails(any(String.class), any()))
            .thenThrow(new RuntimeException("Offline HTML"));
        when(publishService.uploadShortVideo(
            any(UUID.class), any(String.class), any(String.class), any(), any(String.class), any(byte[].class), any()
        )).thenReturn(new UploadedYoutubeVideoResult(
            "NEW_SHORT_99",
            "https://www.youtube.com/shorts/NEW_SHORT_99",
            "https://studio.youtube.com/video/NEW_SHORT_99/edit"
        ));

        ShortsQueueService service = new ShortsQueueService(
            repository, projectService, settingsService, youtubeIngestionService, publishService, appProperties, objectMapper, null
        );
        ShortsQueueController controller = new ShortsQueueController(service);
        CustomUserDetails principal = new CustomUserDetails(
            User.builder().id(userId).email("u@studiopulse.ai").passwordHash("x").fullName("U").build()
        );

        QueuedShortResponse queued = service.createFromLongVideo(
            new CreateQueuedShortRequest("LongVid12345", "Full Boss Guide", null, 300, null, null, false, false),
            userId
        );

        // 1. Immediate post without binary clip marks status POSTED immediately
        QueuedShortResponse postedManual = controller.postQueuedShortNowImmediate(queued.id(), "public", principal).getBody();
        assertThat(postedManual).isNotNull();
        assertThat(postedManual.status()).isEqualTo("POSTED");
        assertThat(postedManual.publishedYoutubeVideoId()).isNull();

        // 2. Direct MP4 upload marks POSTED and saves live YouTube Shorts URL
        MockMultipartFile mp4 = new MockMultipartFile("videoFile", "short.mp4", "video/mp4", new byte[] {1, 2, 3, 4});
        QueuedShortResponse postedDirect = controller.postQueuedShortNow(queued.id(), mp4, "unlisted", principal).getBody();
        assertThat(postedDirect).isNotNull();
        assertThat(postedDirect.status()).isEqualTo("POSTED");
        assertThat(postedDirect.publishedYoutubeVideoId()).isEqualTo("NEW_SHORT_99");
        assertThat(postedDirect.publishedYoutubeUrl()).isEqualTo("https://www.youtube.com/shorts/NEW_SHORT_99");
    }
}
