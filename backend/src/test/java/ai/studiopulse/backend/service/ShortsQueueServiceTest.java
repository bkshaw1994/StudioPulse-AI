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
import ai.studiopulse.backend.service.HistoryService;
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
import org.junit.jupiter.api.io.TempDir;
import org.mockito.Mockito;

import java.math.BigDecimal;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.IntConsumer;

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
        when(repository.findById(any(UUID.class))).thenAnswer(inv -> Optional.ofNullable(db.get(inv.getArgument(0))));
        when(repository.findByIdAndUserId(any(UUID.class), any(UUID.class))).thenAnswer(inv -> {
            QueuedShort qs = db.get(inv.getArgument(0));
            return (qs != null && inv.getArgument(1).equals(qs.getUserId())) ? Optional.of(qs) : Optional.empty();
        });
        when(repository.findFirstByUserIdAndSourceVideoIdOrderByCreatedAtDesc(any(UUID.class), any(String.class)))
            .thenAnswer(inv -> db.values().stream()
                .filter(q -> inv.getArgument(0).equals(q.getUserId()) && inv.getArgument(1).equals(q.getSourceVideoId()))
                .findFirst());
        when(repository.findFirstByUserIdAndSourceVideoIdAndCutModeOrderByCreatedAtDesc(
            any(UUID.class), any(String.class), any(String.class)
        )).thenAnswer(inv -> db.values().stream()
            .filter(q -> inv.getArgument(0).equals(q.getUserId())
                && inv.getArgument(1).equals(q.getSourceVideoId())
                && inv.getArgument(2).equals(q.getCutMode() != null ? q.getCutMode() : "SINGLE"))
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
        ShortsQueueController controller = new ShortsQueueController(service, Mockito.mock(HistoryService.class));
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
            any(UUID.class), any(String.class), any(String.class), any(), any(String.class), any(byte[].class),
            any(String.class), any(IntConsumer.class)
        )).thenAnswer(invocation -> {
            IntConsumer progress = invocation.getArgument(7);
            progress.accept(45);
            return new UploadedYoutubeVideoResult(
                "NEW_SHORT_99",
                "https://www.youtube.com/shorts/NEW_SHORT_99",
                "https://studio.youtube.com/video/NEW_SHORT_99/edit"
            );
        });

        ShortsQueueService service = new ShortsQueueService(
            repository, projectService, settingsService, youtubeIngestionService, publishService, appProperties, objectMapper, null
        );
        ShortsQueueController controller = new ShortsQueueController(service, Mockito.mock(HistoryService.class));
        CustomUserDetails principal = new CustomUserDetails(
            User.builder().id(userId).email("u@studiopulse.ai").passwordHash("x").fullName("U").build()
        );

        QueuedShortResponse queued = service.createFromLongVideo(
            new CreateQueuedShortRequest("LongVid12345", "Full Boss Guide", null, 300, null, null, false, false),
            userId
        );

        // 1. Immediate post without binary clip marks status POSTED immediately
        QueuedShortResponse postedManual = controller.postQueuedShortNowImmediate(queued.id(), false, "public", principal).getBody();
        assertThat(postedManual).isNotNull();
        assertThat(postedManual.status()).isEqualTo("POSTED");
        assertThat(postedManual.publishedYoutubeVideoId()).isNull();

        // 2. Direct MP4 upload marks POSTED and saves live YouTube Shorts URL (with source long video URL in description)
        MockMultipartFile mp4 = new MockMultipartFile("videoFile", "short.mp4", "video/mp4", new byte[] {0, 0, 0, 24, 'f', 't', 'y', 'p', 'i', 's', 'o', 'm'});
        QueuedShortResponse postedDirect = controller.postQueuedShortNow(queued.id(), mp4, false, "unlisted", principal).getBody();
        assertThat(postedDirect).isNotNull();
        assertThat(postedDirect.status()).isEqualTo("POSTED");
        assertThat(postedDirect.publishedYoutubeVideoId()).isEqualTo("NEW_SHORT_99");
        assertThat(postedDirect.publishedYoutubeUrl()).isEqualTo("https://www.youtube.com/shorts/NEW_SHORT_99");
        assertThat(postedDirect.shortsCaption())
            .contains("https://www.youtube.com/watch?v=LongVid12345")
            .contains("#shorts");
        Mockito.verify(publishService).uploadShortVideo(
            Mockito.eq(userId),
            any(String.class),
            Mockito.argThat(desc -> desc.contains("https://www.youtube.com/watch?v=LongVid12345") && desc.contains("#shorts")),
            any(),
            Mockito.eq("unlisted"),
            any(byte[].class),
            any(String.class),
            any(IntConsumer.class)
        );
        assertThat(service.getPostProgress(queued.id(), userId).status()).isEqualTo("COMPLETE");
        assertThat(service.getPostProgress(queued.id(), userId).percent()).isEqualTo(100);
    }

    @Test
    void automaticallyCuts9x16ClipServesResourceAndPublishesAutoCutShort(@TempDir Path tempDir) throws Exception {
        YoutubePublishService publishService = Mockito.mock(YoutubePublishService.class);
        when(settingsService.resolveKeyForExecution(userId, false))
            .thenThrow(new BadRequestException("No Gemini key"));
        when(youtubeIngestionService.fetchVideoDetails(any(String.class), any()))
            .thenThrow(new RuntimeException("Offline HTML"));
        when(publishService.uploadShortVideo(
            any(UUID.class), any(String.class), any(String.class), any(), any(String.class), any(byte[].class),
            any(String.class), any(IntConsumer.class)
        )).thenReturn(new UploadedYoutubeVideoResult(
            "AUTOCUT_SHORT_1",
            "https://www.youtube.com/shorts/AUTOCUT_SHORT_1",
            "https://studio.youtube.com/video/AUTOCUT_SHORT_1/edit"
        ));

        VideoCutService cutService = new VideoCutService(
            tempDir,
            (cmd, timeout) -> {
                String joined = String.join(" ", cmd);
                if (joined.contains("yt-dlp")) {
                    for (int i = 0; i < cmd.size() - 1; i++) {
                        if ("-o".equals(cmd.get(i))) {
                            Path out = Path.of(cmd.get(i + 1).replace("%(ext)s", "mp4"));
                            Files.write(out, new byte[] {1, 2, 3});
                            break;
                        }
                    }
                    return new VideoCutService.CommandResult(0, "ok");
                }
                Path out = Path.of(cmd.getLast());
                Files.write(out, new byte[] {7, 8, 9, 10});
                return new VideoCutService.CommandResult(0, "encoded");
            },
            "/usr/bin/ffmpeg",
            "/usr/bin/yt-dlp"
        );

        ShortsQueueService service = new ShortsQueueService(
            repository, projectService, settingsService, youtubeIngestionService, publishService, cutService, appProperties, objectMapper, null
        );
        ShortsQueueController controller = new ShortsQueueController(service, Mockito.mock(HistoryService.class));
        CustomUserDetails principal = new CustomUserDetails(
            User.builder().id(userId).email("u@studiopulse.ai").passwordHash("x").fullName("U").build()
        );

        QueuedShortResponse created = service.createFromLongVideo(
            new CreateQueuedShortRequest("LongVid99887", "Boss Guide", null, 360, null, null, false, false),
            userId
        );
        QueuedShortResponse cut = controller.cutQueuedShortClip(created.id(), principal).getBody();
        assertThat(cut).isNotNull();
        assertThat(cut.cutClipReady()).isTrue();
        assertThat(cut.cutClipStatus()).isEqualTo("READY");
        assertThat(cut.cutClipUrl()).contains("/clip.mp4");

        var downloaded = controller.downloadCutClip(created.id(), principal);
        assertThat(downloaded.getBody()).isNotNull();
        assertThat(downloaded.getBody().contentLength()).isEqualTo(4L);
        assertThat(downloaded.getHeaders().getFirst("Content-Disposition")).contains("inline");

        QueuedShortResponse published = controller.postQueuedShortNowImmediate(created.id(), true, "public", principal).getBody();
        assertThat(published).isNotNull();
        assertThat(published.publishedYoutubeVideoId()).isEqualTo("AUTOCUT_SHORT_1");
        assertThat(published.status()).isEqualTo("POSTED");

        // Also test local file trim cut endpoint
        MockMultipartFile longFile = new MockMultipartFile("videoFile", "long.mp4", "video/mp4", new byte[] {0, 0, 0, 24, 'f', 't', 'y', 'p', 'i', 's', 'o', 'm'});
        QueuedShortResponse localTrim = controller.cutQueuedShortClipFromUpload(created.id(), longFile, principal).getBody();
        assertThat(localTrim).isNotNull();
        assertThat(localTrim.cutClipReady()).isTrue();

        // Missing file / failed cut error handling
        Files.deleteIfExists(tempDir.resolve(created.id() + ".mp4"));
        assertThatThrownBy(() -> service.loadCutClipResource(created.id(), userId))
            .isInstanceOf(ResourceNotFoundException.class);
        assertThatThrownBy(() -> service.postImmediately(created.id(), null, true, "public", userId))
            .isInstanceOf(BadRequestException.class);

        VideoCutService brokenCut = new VideoCutService(
            tempDir,
            (cmd, timeout) -> new VideoCutService.CommandResult(1, "failed"),
            "/usr/bin/ffmpeg",
            "/usr/bin/yt-dlp"
        );
        ShortsQueueService failingCutSvc = new ShortsQueueService(
            repository, projectService, settingsService, youtubeIngestionService, publishService, brokenCut, appProperties, objectMapper, null
        );
        assertThatThrownBy(() -> failingCutSvc.cutClipNow(created.id(), null, userId))
            .isInstanceOf(IllegalStateException.class);

        org.springframework.mock.web.MockHttpServletRequest req =
            new org.springframework.mock.web.MockHttpServletRequest("POST", "/api/shorts-queue/" + created.id() + "/cut");
        var problem = controller.handleCutExecutionFailure(new IllegalStateException("YouTube requires viewer verification"), req);
        assertThat(problem.getStatus()).isEqualTo(422);
        assertThat(problem.getDetail()).contains("YouTube requires viewer verification");

        // Async auto-cut afterCommit path (both success and failure)
        db.clear();
        QueuedShortResponse asyncRes;
        org.springframework.transaction.support.TransactionSynchronizationManager.initSynchronization();
        try {
            asyncRes = service.createFromLongVideo(
                new CreateQueuedShortRequest("LongVidAsync1", "Async Guide", null, 360, null, null, false, true),
                userId
            );
            for (var sync : org.springframework.transaction.support.TransactionSynchronizationManager.getSynchronizations()) {
                sync.afterCommit();
            }
        } finally {
            org.springframework.transaction.support.TransactionSynchronizationManager.clearSynchronization();
        }
        for (int i = 0; i < 40 && !"READY".equals(db.get(asyncRes.id()).getCutClipStatus()); i++) {
            Thread.sleep(50);
        }
        assertThat(db.get(asyncRes.id()).getCutClipStatus()).isEqualTo("READY");

        db.clear();
        QueuedShortResponse failRes = failingCutSvc.createFromLongVideo(
            new CreateQueuedShortRequest("LongVidFail1", "Fail Guide", null, 360, null, null, false, true),
            userId
        );
        for (int i = 0; i < 40 && !"FAILED".equals(db.get(failRes.id()).getCutClipStatus()); i++) {
            Thread.sleep(50);
        }
        assertThat(db.get(failRes.id()).getCutClipStatus()).isEqualTo("FAILED");
        assertThat(db.get(failRes.id()).getCutClipError()).isNotBlank();

        service.shutdownClients();
    }

    @Test
    void createsMixShortSummarizingFullVideoIntoMultiplePartsAndValidatesMode() throws Exception {
        when(settingsService.resolveKeyForExecution(userId, false)).thenReturn(new ResolvedApiKey("byok", true));
        when(youtubeIngestionService.fetchVideoDetails("MixVid12345", "https://www.youtube.com/@bkshaw1994"))
            .thenReturn(new ChannelVideoDto(
                "MixVid12345",
                "Complete 15-Minute Elden Ring Boss & Build Guide",
                "https://www.youtube.com/watch?v=MixVid12345",
                "https://i.ytimg.com/vi/MixVid12345/hqdefault.jpg",
                "2026-12-09T10:00:00Z",
                5000,
                5.0,
                120,
                "Full guide",
                false,
                48,
                900,
                30,
                0.0,
                0.0,
                0L,
                true,
                """
                [MOST REPLAYED PEAKS]
                01:15 - 01:30 (intensity 0.96)
                04:10 - 04:25 (intensity 0.91)
                07:45 - 08:00 (intensity 0.89)
                10:30 - 10:45 (intensity 0.88)
                13:20 - 13:35 (intensity 0.94)
                """
            ));

        java.util.concurrent.atomic.AtomicInteger calls = new java.util.concurrent.atomic.AtomicInteger(0);
        ShortsQueueService.ShortDraftCaller mixCaller = (key, model, prompt, cfg) -> {
            calls.incrementAndGet();
            assertThat(prompt).contains("MIX_HIGHLIGHT_REEL_60_TO_90S");
            return """
                {
                  "clipTimeRange": "01:15 - 01:30, 04:10 - 04:25, 07:45 - 08:00, 10:30 - 10:45, 13:20 - 13:35",
                  "clipDurationSeconds": 75,
                  "shortTitle": "Top Elden Ring Boss Highlights",
                  "hookLine": "Watch the craziest boss moments from this 15-minute run!",
                  "onScreenText": "TOP HIGHLIGHTS",
                  "verticalCropNotes": "Mix Highlight Short with dynamic audio leveling across 5 peak plays",
                  "shortsCaption": "Only the best highlights from the full boss run! #shorts #eldenring",
                  "hashtags": ["shorts", "highlights"],
                  "crispScore": 95,
                  "scriptBeats": "Part 1: Phase 1 clutch\\nPart 2: Secret stun\\nPart 3: Final blow"
                }
                """;
        };
        ShortsQueueService mixSvc = new ShortsQueueService(
            repository, projectService, settingsService, youtubeIngestionService, appProperties, objectMapper, mixCaller
        );

        QueuedShortResponse aiMix = mixSvc.createFromLongVideo(
            new CreateQueuedShortRequest("MixVid12345", null, null, 900, "Energetic", null, false, false, "MIX"),
            userId
        );
        assertThat(calls.get()).isEqualTo(1);
        assertThat(aiMix.cutMode()).isEqualTo("MIX");
        assertThat(aiMix.clipSegments()).hasSize(5);
        assertThat(aiMix.clipDurationSeconds()).isBetween(60, 90);

        // Short AI output on a 10-minute video is supplemented cleanly into the 60-90s highlight window
        ShortsQueueService.ShortDraftCaller shortAiCaller = (key, model, prompt, cfg) -> """
            {
              "clipTimeRange": "01:15 - 01:25, 04:10 - 04:20",
              "clipDurationSeconds": 20,
              "shortTitle": "Short AI Mix Upgraded",
              "hookLine": "Best boss highlights!",
              "onScreenText": "BEST CLIPS",
              "verticalCropNotes": "9:16 crop",
              "shortsCaption": "Highlights #shorts",
              "hashtags": ["shorts", "highlights"],
              "crispScore": 92,
              "scriptBeats": "Part 1\\nPart 2"
            }
            """;
        ShortsQueueService supplementedSvc = new ShortsQueueService(
            repository, projectService, settingsService, youtubeIngestionService, appProperties, objectMapper, shortAiCaller
        );
        QueuedShortResponse supplementedMix = supplementedSvc.createFromLongVideo(
            new CreateQueuedShortRequest("MixVidExpand1", "Long Guide", null, 600, "Hype", null, false, false, "MIX"),
            userId
        );
        assertThat(supplementedMix.clipDurationSeconds()).isBetween(60, 90);
        assertThat(supplementedMix.clipSegments().size()).isGreaterThanOrEqualTo(4);

        // Offline fallback Mix Short picks 5-6 highlight clips from good areas totaling 60-90s
        when(settingsService.resolveKeyForExecution(userId, false))
            .thenThrow(new BadRequestException("No key"));
        QueuedShortResponse fallbackMix = mixSvc.createFromLongVideo(
            new CreateQueuedShortRequest("MixFallback1", "10 Minute Story", null, 600, null, null, false, false, "MIX"),
            userId
        );
        assertThat(fallbackMix.cutMode()).isEqualTo("MIX");
        assertThat(fallbackMix.clipSegments().size()).isBetween(4, 6);
        assertThat(fallbackMix.clipDurationSeconds()).isBetween(60, 90);
        assertThat(fallbackMix.shortTitle()).startsWith("Highlights:");

        QueuedShortResponse updated = mixSvc.updateQueuedShort(
            fallbackMix.id(),
            new UpdateQueuedShortRequest(null, null, "00:10 - 00:25, 02:00 - 02:15, 04:00 - 04:15, 06:00 - 06:15", null, null, null, null, null, null, "MIX"),
            userId
        );
        assertThat(updated.clipSegments()).containsExactly("00:10 - 00:25", "02:00 - 02:15", "04:00 - 04:15", "06:00 - 06:15");
        assertThat(updated.clipDurationSeconds()).isEqualTo(60);

        SyncNewLongUploadsResponse syncedMix = mixSvc.syncNewLongUploads(
            new SyncNewLongUploadsRequest(List.of(new LongVideoSeed("MixBatch01", "Batch Mix", null, 480)), "Hype", null, "MIX"),
            userId
        );
        assertThat(syncedMix.createdCount()).isEqualTo(1);
        assertThat(syncedMix.createdShorts().getFirst().cutMode()).isEqualTo("MIX");

        // Transcript + Most Replayed peak scoring skips intro/outro/sponsor fluff and respects 60-90s bounds
        String richTranscript = """
            [MOST REPLAYED PEAKS]
            02:10 - 02:25 (intensity 0.96)
            05:40 - 05:56 (intensity 0.92)

            [00:05] Welcome back to the channel and subscribe for more!
            [01:15] Here is the secret boss clutch trick you cannot miss!
            [03:30] Huge mistake everyone makes on the final phase!
            [07:10] Watch how insane this winning combo is!
            [08:50] Best way to unlock the key reward fast!
            [09:50] Thanks for watching, see you next time!
            """;
        List<int[]> selected = ShortsQueueService.selectHighlightMixWindows(
            600,
            richTranscript,
            List.of(new int[] {75, 90}, new int[] {78, 92})
        );
        int selectedTotal = selected.stream().mapToInt(w -> w[1] - w[0]).sum();
        assertThat(selectedTotal).isBetween(60, 90);
        assertThat(selected.getFirst()[0]).isGreaterThanOrEqualTo(20);
        assertThat(selected.getLast()[1]).isLessThanOrEqualTo(564);

        // Short source video (<90s) scales cleanly without failing
        List<int[]> shortVideoWindows = ShortsQueueService.selectHighlightMixWindows(65, "", List.of());
        assertThat(shortVideoWindows.stream().mapToInt(w -> w[1] - w[0]).sum()).isBetween(15, 65);

        // Instagram Reels publishing path via ShortsQueueService + ShortsQueueController
        InstagramPublishService igService = Mockito.mock(InstagramPublishService.class);
        org.springframework.test.util.ReflectionTestUtils.setField(mixSvc, "instagramPublishService", igService);
        when(igService.uploadReelVideo(
            any(UUID.class), any(String.class), any(byte[].class), any(String.class), any(IntConsumer.class)
        )).thenReturn(new ai.studiopulse.backend.dto.InstagramPublishDtos.UploadedInstagramReelResult(
            "IG_REEL_777",
            "https://www.instagram.com/reel/IG777/"
        ));
        MockMultipartFile igFile = new MockMultipartFile(
            "videoFile", "reel.mp4", "video/mp4", new byte[] {0, 0, 0, 24, 'f', 't', 'y', 'p', 'm', 'p', '4', '2'}
        );
        ShortsQueueController igController = new ShortsQueueController(mixSvc, Mockito.mock(HistoryService.class));
        CustomUserDetails igPrincipal = new CustomUserDetails(
            User.builder().id(userId).email("u@studiopulse.ai").passwordHash("x").fullName("U").build()
        );
        QueuedShortResponse igPosted =
            igController.postQueuedShortToInstagramMultipart(fallbackMix.id(), igFile, false, igPrincipal).getBody();
        assertThat(igPosted).isNotNull();
        assertThat(igPosted.publishedInstagramMediaId()).isEqualTo("IG_REEL_777");
        assertThat(igPosted.publishedInstagramUrl()).isEqualTo("https://www.instagram.com/reel/IG777/");

        assertThatThrownBy(() -> igController.postQueuedShortToInstagramAutoCut(fallbackMix.id(), false, igPrincipal))
            .isInstanceOf(ai.studiopulse.backend.exception.BadRequestException.class);

        // AI Enhance Single + Batch Shorts across presets + local MP4 clip re-render
        Path enhanceTempDir = Files.createTempDirectory("shorts-enhance-test");
        VideoCutService enhanceCutSvc = new VideoCutService(
            enhanceTempDir,
            (cmd, timeout) -> {
                Files.write(Path.of(cmd.getLast()), new byte[] {0, 0, 0, 24, 'f', 't', 'y', 'p'});
                return new VideoCutService.CommandResult(0, "ok");
            },
            "/usr/bin/ffmpeg",
            "/usr/bin/yt-dlp"
        );
        ShortsQueueService.ShortDraftCaller editDirectorCaller = (apiKey, model, prompt, cfg) -> """
            {
              "presetName": "GAMING_ADRENALINE",
              "hookBannerText": "INSANE CLUTCH WIN",
              "ctaBannerText": "FULL FIGHT IN CAPTION",
              "accentColorHex": "#FF3D71",
              "motionCurve": "HEARTBEAT_PULSE",
              "colorMood": "NEON_PUNCH",
              "audioProfile": "HYPE_BASS",
              "transitionStyle": "ZOOM_FLASH",
              "pacingMultiplier": 1.05,
              "trimSilence": true,
              "progressBar": true,
              "aiRationale": "Heartbeat zoom with neon punch and bass boost for maximum gaming retention.",
              "captionBeats": [
                {"startSeconds": 0.3, "endSeconds": 3.0, "text": "Watch this unreal comeback", "highlightWord": "unreal"},
                {"startSeconds": 3.2, "endSeconds": 6.5, "text": "Zero health clutch parry!", "highlightWord": "clutch"}
              ]
            }
            """;
        Mockito.doReturn(new ResolvedApiKey("test-key", false))
            .when(settingsService).resolveKeyForExecution(userId, false);
        when(youtubeIngestionService.fetchVideoDetails("MixFallback1", null))
            .thenReturn(new ChannelVideoDto(
                "MixFallback1", "Epic Boss Clutch PS5", "https://www.youtube.com/watch?v=MixFallback1",
                null, "2026-12-01T10:00:00Z", 1200L, 4.9, 90L, "Boss fight",
                false, 20, 600, 10L, 120.0, 240.0, 12L, true,
                "[00:12] Watch this clutch boss parry combo\n[02:15] Huge win on the final phase"
            ));

        ShortsQueueService aiEnhanceSvc = new ShortsQueueService(
            repository, projectService, settingsService, youtubeIngestionService, null, enhanceCutSvc, appProperties, objectMapper, editDirectorCaller
        );
        // Simulate existing ready clip on disk for fallbackMix
        Path existingClip = enhanceTempDir.resolve(fallbackMix.id() + ".mp4");
        Files.write(existingClip, new byte[] {1, 2, 3, 4});
        QueuedShort storedFallback = db.get(fallbackMix.id());
        storedFallback.setCutClipStatus("READY");
        storedFallback.setCutClipPath(existingClip.toString());

        ShortsQueueController enhanceController = new ShortsQueueController(aiEnhanceSvc, Mockito.mock(HistoryService.class));
        QueuedShortResponse singleEnhanced = enhanceController.enhanceQueuedShort(
            fallbackMix.id(),
            new ai.studiopulse.backend.dto.ShortsQueueDtos.EnhanceShortRequest("GAMING_ADRENALINE", true, "Faster zoom punch"),
            igPrincipal
        ).getBody();
        assertThat(singleEnhanced).isNotNull();
        assertThat(singleEnhanced.editStyle()).isEqualTo("GAMING_ADRENALINE");
        assertThat(singleEnhanced.onScreenText()).isEqualTo("INSANE CLUTCH WIN");
        assertThat(singleEnhanced.editPlan()).isNotNull();
        assertThat(singleEnhanced.editPlan().captionBeats()).hasSize(2);
        assertThat(singleEnhanced.cutClipReady()).isTrue();

        // Update editStyle via PATCH switches deterministic preset cleanly
        QueuedShortResponse patchedStyle = aiEnhanceSvc.updateQueuedShort(
            fallbackMix.id(),
            new UpdateQueuedShortRequest(null, null, null, null, null, null, null, null, null, null, "CINEMATIC_EPIC"),
            userId
        );
        assertThat(patchedStyle.editStyle()).isEqualTo("CINEMATIC_EPIC");
        assertThat(patchedStyle.editPlan().colorMood()).isEqualTo("HIGH_CONTRAST_EPIC");

        // Batch enhance all user Shorts
        var batchRes = enhanceController.enhanceAllQueuedShorts(
            new ai.studiopulse.backend.dto.ShortsQueueDtos.EnhanceShortRequest("AUTO", false, "Bright pop"),
            igPrincipal
        ).getBody();
        assertThat(batchRes).isNotNull();
        assertThat(batchRes.enhancedPlanCount()).isEqualTo(batchRes.totalShorts());
        assertThat(batchRes.reRenderedClipCount()).isEqualTo(1);
    }
}
