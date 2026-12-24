package ai.studiopulse.backend.service;

import ai.studiopulse.backend.config.AppProperties;
import ai.studiopulse.backend.dto.GenerationDtos.AiStatusResponse;
import ai.studiopulse.backend.dto.GenerationDtos.ChannelSnapshotDto;
import ai.studiopulse.backend.dto.GenerationDtos.ChannelVideoDto;
import ai.studiopulse.backend.dto.GenerationDtos.GenerateRequest;
import ai.studiopulse.backend.dto.GenerationDtos.GenerationRunResponse;
import ai.studiopulse.backend.dto.GenerationDtos.ModifierType;
import ai.studiopulse.backend.dto.GenerationDtos.SectionRegenerateRequest;
import ai.studiopulse.backend.dto.GenerationDtos.SectionType;
import ai.studiopulse.backend.entity.GenerationRun;
import ai.studiopulse.backend.entity.GenerationRunType;
import ai.studiopulse.backend.entity.SourceType;
import ai.studiopulse.backend.entity.WorkspaceProject;
import ai.studiopulse.backend.exception.AiServiceException;
import ai.studiopulse.backend.exception.BadRequestException;
import ai.studiopulse.backend.repository.GenerationRunRepository;
import ai.studiopulse.backend.service.AiOrchestratorService.GenAiCaller;
import ai.studiopulse.backend.service.AiOrchestratorService.GenAiResult;
import ai.studiopulse.backend.service.AiOrchestratorService.GenerationOutcome;
import ai.studiopulse.backend.service.AiOrchestratorService.TokenUsage;
import ai.studiopulse.backend.service.SettingsService.ResolvedApiKey;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.io.IOException;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.Executor;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class AiOrchestratorServiceTest {

    @Mock
    private ProjectService projectService;

    @Mock
    private SettingsService settingsService;

    @Mock
    private AiCacheService aiCacheService;

    @Mock
    private YoutubeIngestionService youtubeIngestionService;

    @Mock
    private GenerationRunRepository generationRunRepository;

    private AppProperties appProperties;
    private ObjectMapper objectMapper;
    private YoutubeChapterValidator chapterValidator;
    private Executor directExecutor;

    @BeforeEach
    void setUp() {
        appProperties = new AppProperties();
        appProperties.getGemini().setTimeoutMs(5_000);
        objectMapper = new ObjectMapper().findAndRegisterModules();
        chapterValidator = new YoutubeChapterValidator();
        directExecutor = Runnable::run;
    }

    @Test
    void generatesShortYoutubeCommentRepliesAndSkipsUnsafeComments() {
        UUID userId = UUID.randomUUID();
        when(settingsService.resolveKeyForExecution(userId, true))
            .thenReturn(new ResolvedApiKey("byok-key", true));
        GenAiCaller caller = (apiKey, model, content, config) ->
            new GenAiResult("  Thanks for watching!  ", TokenUsage.ZERO);
        AiOrchestratorService service = new AiOrchestratorService(
            appProperties, projectService, settingsService, aiCacheService,
            youtubeIngestionService, chapterValidator, generationRunRepository,
            objectMapper, directExecutor, caller
        );

        assertThat(service.generateYoutubeCommentReply(
            userId,
            "This helped a lot.",
            "Friendly and concise."
        )).contains("Thanks for watching!");

        assertThat(service.generateYoutubeCommentReply(
            userId,
            "Loved the pacing!",
            "Friendly and concise.",
            "Studio Lighting Tour"
        )).contains("Thanks for watching!");

        AiOrchestratorService skipService = new AiOrchestratorService(
            appProperties, projectService, settingsService, aiCacheService,
            youtubeIngestionService, chapterValidator, generationRunRepository,
            objectMapper, directExecutor,
            (apiKey, model, content, config) -> new GenAiResult("SKIP", TokenUsage.ZERO)
        );
        assertThat(skipService.generateYoutubeCommentReply(
            userId,
            "Please share your phone number.",
            "Friendly and concise."
        )).isEmpty();
    }

    @Test
    void executesThreeStepChainedPipelineAndValidatesChapters() {
        UUID userId = UUID.randomUUID();
        UUID projectId = UUID.randomUUID();
        WorkspaceProject project = WorkspaceProject.builder()
            .id(projectId)
            .title("Creator Lab")
            .sourceType(SourceType.TEXT)
            .defaultTone("Analytical")
            .defaultAudience("Engineers")
            .build();

        when(projectService.requireOwnedProject(projectId, userId)).thenReturn(project);
        when(aiCacheService.computeHash(any(UUID.class), anyString(), anyString(), anyString(), anyString())).thenReturn("sha256-test");
        when(aiCacheService.getCachedResponse("sha256-test")).thenReturn(Optional.empty());
        when(settingsService.resolveKeyForExecution(userId, true)).thenReturn(new ResolvedApiKey("byok-key", true));
        when(generationRunRepository.save(any(GenerationRun.class))).thenAnswer(inv -> {
            GenerationRun r = inv.getArgument(0);
            r.setId(UUID.randomUUID());
            return r;
        });
        when(projectService.toRunResponse(any(GenerationRun.class))).thenAnswer(inv -> {
            GenerationRun r = inv.getArgument(0);
            var payload = objectMapper.readValue(r.getOutputJson(), ai.studiopulse.backend.dto.GenerationDtos.StoredRunPayload.class);
            return new GenerationRunResponse(
                r.getId(), projectId, r.getParentRunId(), r.getRunType(),
                r.getInputPayload(), r.getModelUsed(), r.getTone(),
                payload.extractedContext(), payload.publishingKit(), payload.channelAudit(), payload.channelSnapshot(),
                r.getPromptTokens(), r.getOutputTokens(), r.getPromptTokens() + r.getOutputTokens(),
                r.getLatencyMs(), r.getEstimatedCostUsd(), Boolean.TRUE.equals(r.getCacheHit()), null
            );
        });

        List<String> modelsUsed = new ArrayList<>();
        GenAiCaller caller = (apiKey, model, content, config) -> {
            modelsUsed.add(model);
            if (modelsUsed.size() == 1) {
                return new GenAiResult("""
                    {"coreTopic":"Spring Boot AI","keyFacts":["Fact 1"],"entities":["Gemini"],"rawTimestamps":["00:00","01:10"]}
                    """, new TokenUsage(100, 50));
            }
            String kitJson = """
                {
                  "seoTitles":[{"title":"Build AI Workspaces","retentionScore":91,"rationale":"Strong specificity"}],
                  "seoDescription":"Complete guide to building AI workspaces.",
                  "chapters":[
                    {"timestamp":"00:10","title":"Intro","summary":"Setup"},
                    {"timestamp":"00:15","title":"Body","summary":"Pipeline"}
                  ],
                  "shortsClips":[{"timeRange":"00:30 - 01:05","title":"Clip 1","hookLine":"Stop doing this","verticalCropNotes":"Center frame","onScreenText":"3-STEP PIPELINE"}],
                  "tags":["java","gemini"],
                  "socialHooks":[{"platform":"X/Twitter","hook":"Thread on 3-step AI pipelines","cta":"Read more"}],
                  "primaryCategory":"Software Engineering",
                  "targetKeywords":["spring boot ai"],
                  "criticSummary":"Sharpened title specificity and mobile hook."
                }
                """;
            return new GenAiResult(kitJson, new TokenUsage(200, 120));
        };

        AiOrchestratorService service = new AiOrchestratorService(
            appProperties, projectService, settingsService, aiCacheService,
            youtubeIngestionService, chapterValidator, generationRunRepository,
            objectMapper, directExecutor, caller
        );

        GenerationOutcome outcome = service.generatePublishingKit(
            new GenerateRequest(projectId, SourceType.TEXT, "Long transcript about Spring Boot 3.4, Redis caching, and Gemini 4.", null, null, null, null),
            userId
        );

        assertThat(outcome.cacheHit()).isFalse();
        assertThat(modelsUsed).containsExactly(
            AiOrchestratorService.MODEL_FAST,
            AiOrchestratorService.MODEL_PRIMARY,
            AiOrchestratorService.MODEL_PRIMARY
        );
        assertThat(outcome.run().publishingKit().chapters()).hasSizeGreaterThanOrEqualTo(3);
        assertThat(outcome.run().publishingKit().chapters().get(0).timestamp()).isEqualTo("00:00");
        assertThat(outcome.run().totalTokens()).isEqualTo(790);
    }

    @Test
    void surgicalSectionRegenerationCreatesChildRun() throws Exception {
        UUID userId = UUID.randomUUID();
        UUID projectId = UUID.randomUUID();
        UUID parentId = UUID.randomUUID();

        WorkspaceProject project = WorkspaceProject.builder()
            .id(projectId).title("Channel").defaultTone("Crisp").defaultAudience("Devs").build();

        String parentJson = """
            {
              "extractedContext":{"coreTopic":"Topic","keyFacts":["F1"],"entities":["Java"],"rawTimestamps":["00:00"]},
              "publishingKit":{
                "seoTitles":[{"title":"Old Title","retentionScore":70,"rationale":"Generic"}],
                "seoDescription":"Desc",
                "chapters":[{"timestamp":"00:00","title":"Intro","summary":"S1"},{"timestamp":"00:30","title":"Mid","summary":"S2"},{"timestamp":"01:00","title":"End","summary":"S3"}],
                "shortsClips":[],
                "tags":["java"],
                "socialHooks":[],
                "primaryCategory":"Tech",
                "targetKeywords":["java"],
                "criticSummary":"Initial"
              }
            }
            """;

        GenerationRun parent = GenerationRun.builder()
            .id(parentId)
            .project(project)
            .runType(GenerationRunType.PUBLISHING_KIT)
            .inputPayload("Source text")
            .modelUsed(AiOrchestratorService.MODEL_PRIMARY)
            .tone("Crisp")
            .outputJson(parentJson)
            .build();

        when(projectService.requireOwnedRun(parentId, userId)).thenReturn(parent);
        when(projectService.parseRunPayload(parentJson, parentId)).thenReturn(
            objectMapper.readValue(parentJson, ai.studiopulse.backend.dto.GenerationDtos.StoredRunPayload.class)
        );
        when(settingsService.resolveKeyForExecution(userId, true)).thenReturn(new ResolvedApiKey("byok-key", true));
        when(generationRunRepository.save(any(GenerationRun.class))).thenAnswer(inv -> {
            GenerationRun r = inv.getArgument(0);
            r.setId(UUID.randomUUID());
            return r;
        });
        when(projectService.toRunResponse(any(GenerationRun.class))).thenAnswer(inv -> {
            GenerationRun r = inv.getArgument(0);
            var payload = objectMapper.readValue(r.getOutputJson(), ai.studiopulse.backend.dto.GenerationDtos.StoredRunPayload.class);
            return new GenerationRunResponse(
                r.getId(), projectId, r.getParentRunId(), r.getRunType(),
                r.getInputPayload(), r.getModelUsed(), r.getTone(),
                payload.extractedContext(), payload.publishingKit(), payload.channelAudit(), payload.channelSnapshot(),
                r.getPromptTokens(), r.getOutputTokens(), r.getPromptTokens() + r.getOutputTokens(),
                r.getLatencyMs(), r.getEstimatedCostUsd(), false, null
            );
        });

        GenAiCaller caller = (apiKey, model, content, config) ->
            new GenAiResult("""
                {"seoTitles":[{"title":"Punchier High-CTR Title","retentionScore":96,"rationale":"Strong curiosity gap"}]}
                """, new TokenUsage(80, 40));

        AiOrchestratorService service = new AiOrchestratorService(
            appProperties, projectService, settingsService, aiCacheService,
            youtubeIngestionService, chapterValidator, generationRunRepository,
            objectMapper, directExecutor, caller
        );

        GenerationRunResponse child = service.regenerateSection(
            parentId,
            new SectionRegenerateRequest(SectionType.TITLES, ModifierType.PUNCHIER),
            userId
        );

        assertThat(child.parentRunId()).isEqualTo(parentId);
        assertThat(child.runType()).isEqualTo(GenerationRunType.SECTION_REGEN);
        assertThat(child.publishingKit().seoTitles().get(0).title()).isEqualTo("Punchier High-CTR Title");
    }

    @Test
    void executesChannelAuditYoutubeUrlMediaCritiqueAndStreaming() throws Exception {
        UUID userId = UUID.randomUUID();
        UUID projectId = UUID.randomUUID();
        WorkspaceProject project = WorkspaceProject.builder()
            .id(projectId)
            .title("BK Gaming")
            .sourceType(SourceType.YOUTUBE_URL)
            .youtubeUrl("https://www.youtube.com/@bkshaw1994")
            .defaultTone("Hype")
            .defaultAudience("Gamers")
            .build();

        when(projectService.requireOwnedProject(projectId, userId)).thenReturn(project);
        when(aiCacheService.computeHash(any(UUID.class), anyString(), anyString(), anyString(), anyString())).thenReturn("cache-key");
        when(settingsService.resolveKeyForExecution(userId, true)).thenReturn(new ResolvedApiKey("byok-key", true));
        when(settingsService.isServerFallbackAvailable()).thenReturn(true);
        when(generationRunRepository.save(any(GenerationRun.class))).thenAnswer(inv -> {
            GenerationRun r = inv.getArgument(0);
            if (r.getId() == null) r.setId(UUID.randomUUID());
            return r;
        });
        when(projectService.toRunResponse(any(GenerationRun.class))).thenAnswer(inv -> {
            GenerationRun r = inv.getArgument(0);
            var payload = objectMapper.readValue(r.getOutputJson(), ai.studiopulse.backend.dto.GenerationDtos.StoredRunPayload.class);
            return new GenerationRunResponse(
                r.getId(), projectId, r.getParentRunId(), r.getRunType(),
                r.getInputPayload(), r.getModelUsed(), r.getTone(),
                payload.extractedContext(), payload.publishingKit(), payload.channelAudit(), payload.channelSnapshot(),
                r.getPromptTokens(), r.getOutputTokens(), r.getPromptTokens() + r.getOutputTokens(),
                r.getLatencyMs(), r.getEstimatedCostUsd(), Boolean.TRUE.equals(r.getCacheHit()), null
            );
        });

        ChannelSnapshotDto snapshot = new ChannelSnapshotDto(
            "UCJ2a", "BK Gaming", "https://www.youtube.com/@bkshaw1994",
            null, "1.5K subscribers", "Gaming", 1, 500, 500.0, 500L, 500L, "Top", 2.0, 0, 1,
            List.of(new ChannelVideoDto("v1", "Boss Fight", "https://youtube.com/watch?v=v1", "", "2026-12-09T10:00:00Z", 500, 5.0, 10, "desc", false, 10))
        );
        when(youtubeIngestionService.isChannelInput("https://www.youtube.com/@bkshaw1994")).thenReturn(true);
        when(youtubeIngestionService.isChannelInput("https://www.youtube.com/watch?v=LvK_GMColPE")).thenReturn(false);
        when(youtubeIngestionService.fetchChannelSnapshot("https://www.youtube.com/@bkshaw1994")).thenReturn(snapshot);
        when(youtubeIngestionService.formatChannelAuditPayload(any(), any())).thenReturn("Channel Audit Payload with 500 views");
        when(youtubeIngestionService.buildIngestionPayload("https://www.youtube.com/watch?v=LvK_GMColPE", "clip notes"))
            .thenReturn("Video URL payload with transcript");

        String auditJson = """
            {
              "channelName":"BK Gaming",
              "detectedNiche":"Gaming",
              "overallHealthScore":78,
              "engagementScore":74,
              "packagingScore":72,
              "consistencyScore":80,
              "whatIsWorking":["Strong boss fights"],
              "criticalGaps":["Shorten titles"],
              "titleUpgrades":[{"currentTitle":"Boss Fight","upgradedTitle":"I Beat Shellsnapper With 1HP","reason":"Curiosity"}],
              "interactionBoosters":[{"tactic":"Pin poll","templateOrExample":"Vote next boss","expectedImpact":"+20% comments"}],
              "profileUpdates":{"suggestedBannerTagline":"Daily PS5 Boss Guides","updatedAboutBio":"New bio","channelKeywords":["ps5"],"recommendedCadence":"2/wk"},
              "nextVideoIdeas":[{"title":"Ultra Hard Run","hook":"No hit challenge","format":"Long-Form","whyItEngages":"High tension"}],
              "growthPlaybook":{"increaseViewsIdeas":["Clip shorts"],"increaseLikesIdeas":["Like challenge"],"increaseSubscribersIdeas":["Series finale"]},
              "executiveSummary":"Solid foundation"
            }
            """;
        String kitWithThumbJson = """
            {
              "seoTitles":[{"title":"I Beat Shellsnapper With 1HP","retentionScore":95,"rationale":"Strong"}],
              "seoDescription":"SEO description",
              "chapters":[{"timestamp":"00:00","title":"Intro","summary":"Start"},{"timestamp":"00:30","title":"Phase 1","summary":"Mid"},{"timestamp":"01:00","title":"Win","summary":"End"}],
              "shortsClips":[{"timeRange":"00:10 - 00:40","title":"Clutch","hookLine":"Wait for it","verticalCropNotes":"Center","onScreenText":"1 HP"}],
              "tags":["ps5"],
              "socialHooks":[{"platform":"X","hook":"Watch this clutch","cta":"Full video"}],
              "primaryCategory":"Gaming",
              "targetKeywords":["horizon"],
              "criticSummary":"Sharp contrast",
              "thumbnailCritique":{"mobileLegibilityScore":88,"visualClutterScore":84,"focalContrastScore":90,"curiosityGapScore":86,"overallScore":87,"redundantTextWarnings":[],"recommendations":["Zoom in"],"summary":"Great contrast"}
            }
            """;

        int[] callCount = {0};
        GenAiCaller multiCaller = (apiKey, model, content, config) -> {
            callCount[0]++;
            String txt = content.text();
            if (txt != null && (txt.contains("Extracted Channel Signals") || txt.contains("Drafted Channel Audit JSON"))) {
                return new GenAiResult(auditJson, new TokenUsage(100, 60));
            }
            if (txt != null && txt.contains("Title Candidates:")) {
                return new GenAiResult(kitWithThumbJson, new TokenUsage(120, 80));
            }
            if (callCount[0] % 3 == 1 && (txt == null || !txt.contains("Strategist Draft JSON:"))) {
                return new GenAiResult("""
                    {"coreTopic":"Gaming","keyFacts":["Fact"],"entities":["PS5"],"rawTimestamps":["00:00"]}
                    """, new TokenUsage(50, 20));
            }
            return new GenAiResult(kitWithThumbJson, new TokenUsage(120, 80));
        };

        AiOrchestratorService service = new AiOrchestratorService(
            appProperties, projectService, settingsService, aiCacheService,
            youtubeIngestionService, chapterValidator, generationRunRepository,
            objectMapper, directExecutor, multiCaller
        );

        AiStatusResponse status = service.getAiStatus();
        assertThat(status.configured()).isTrue();
        assertThat(status.models()).hasSize(3);

        // 1. Auto-routed Channel Audit (miss then cache hit)
        when(aiCacheService.getCachedResponse("cache-key")).thenReturn(Optional.empty());
        GenerationOutcome auditMiss = service.generatePublishingKit(
            new GenerateRequest(projectId, SourceType.YOUTUBE_URL, null, "https://www.youtube.com/@bkshaw1994", null, null, null),
            userId
        );
        assertThat(auditMiss.run().runType()).isEqualTo(GenerationRunType.CHANNEL_AUDIT);
        assertThat(auditMiss.run().channelAudit().channelName()).isEqualTo("BK Gaming");

        when(aiCacheService.getCachedResponse("cache-key"))
            .thenReturn(Optional.of(objectMapper.writeValueAsString(
                new ai.studiopulse.backend.dto.GenerationDtos.StoredRunPayload(null, null, auditMiss.run().channelAudit(), snapshot)
            )));
        GenerationOutcome auditHit = service.generatePublishingKit(
            new GenerateRequest(projectId, SourceType.CHANNEL_AUDIT, "notes", "https://www.youtube.com/@bkshaw1994", "Crisp", AiOrchestratorService.MODEL_PRIMARY, null),
            userId
        );
        assertThat(auditHit.cacheHit()).isTrue();

        // 2. YouTube URL + Uploaded media clip (miss)
        when(aiCacheService.getCachedResponse("cache-key")).thenReturn(Optional.empty());
        MockMultipartFile clip = new MockMultipartFile("mediaClip", "clip.mp3", "audio/mp3", new byte[] {0x49, 0x44, 0x33, 0x03});
        GenerationOutcome mediaOutcome = service.generatePublishingKitWithMedia(
            new GenerateRequest(projectId, SourceType.YOUTUBE_URL, "clip notes", "https://www.youtube.com/watch?v=LvK_GMColPE", "Bold", null, null),
            clip,
            userId
        );
        assertThat(mediaOutcome.run().runType()).isEqualTo(GenerationRunType.YOUTUBE_URL);

        // 3. Thumbnail Critique (miss + hit)
        MockMultipartFile thumb = new MockMultipartFile("image", "thumb.jpg", "image/jpg", new byte[] {(byte) 0xFF, (byte) 0xD8, (byte) 0xFF, (byte) 0xE0});
        GenerationOutcome thumbMiss = service.critiqueThumbnail(projectId, thumb, List.of("Candidate 1", "  "), "Hype", null, userId);
        assertThat(thumbMiss.run().runType()).isEqualTo(GenerationRunType.THUMBNAIL_CRITIQUE);
        assertThat(thumbMiss.run().publishingKit().thumbnailCritique().overallScore()).isEqualTo(87);

        when(aiCacheService.getCachedResponse("cache-key"))
            .thenReturn(Optional.of(objectMapper.writeValueAsString(
                new ai.studiopulse.backend.dto.GenerationDtos.StoredRunPayload(thumbMiss.run().extractedContext(), thumbMiss.run().publishingKit())
            )));
        GenerationOutcome thumbHit = service.critiqueThumbnail(projectId, thumb, List.of("Candidate 1"), null, null, userId);
        assertThat(thumbHit.cacheHit()).isTrue();

        // 4. SSE streaming (cache hit + error path)
        List<String> stages = new ArrayList<>();
        GenerationOutcome callbackOutcome = service.generatePublishingKitWithStageCallback(
            new GenerateRequest(projectId, SourceType.TEXT, "Transcript text longer than twenty chars.", null, null, null, null),
            userId,
            stages::add
        );
        assertThat(stages).containsExactly("STAGE:EXTRACTING", "STAGE:DRAFTING", "STAGE:SCORING");
        assertThat(callbackOutcome.cacheHit()).isTrue();

        SseEmitter emitter = service.streamPublishingKit(
            new GenerateRequest(projectId, SourceType.TEXT, "Transcript text longer than twenty chars.", null, null, null, null),
            userId
        );
        assertThat(emitter).isNotNull();

        SseEmitter errorEmitter = service.streamPublishingKit(
            new GenerateRequest(projectId, SourceType.TEXT, "short", null, null, null, null),
            userId
        );
        assertThat(errorEmitter).isNotNull();

        service.closeClients();
    }

    @Test
    void coversRemainingRegenerateSectionsAndValidationErrors() throws Exception {
        UUID userId = UUID.randomUUID();
        UUID projectId = UUID.randomUUID();
        UUID parentId = UUID.randomUUID();
        WorkspaceProject project = WorkspaceProject.builder()
            .id(projectId).title("Channel").sourceType(SourceType.TEXT).defaultTone("Crisp").defaultAudience("Devs").build();

        String parentJson = """
            {
              "extractedContext":{"coreTopic":"Topic","keyFacts":["F1"],"entities":["Java"],"rawTimestamps":["00:00"]},
              "publishingKit":{
                "seoTitles":[{"title":"Old Title","retentionScore":70,"rationale":"Generic"}],
                "seoDescription":"Desc",
                "chapters":[{"timestamp":"00:00","title":"Intro","summary":"S1"},{"timestamp":"00:30","title":"Mid","summary":"S2"},{"timestamp":"01:00","title":"End","summary":"S3"}],
                "shortsClips":[],
                "tags":["java"],
                "socialHooks":[],
                "primaryCategory":"Tech",
                "targetKeywords":["java"],
                "criticSummary":"Initial"
              }
            }
            """;
        GenerationRun parent = GenerationRun.builder()
            .id(parentId).project(project).runType(GenerationRunType.PUBLISHING_KIT)
            .inputPayload("Source text").modelUsed(AiOrchestratorService.MODEL_PRIMARY)
            .tone("Crisp").outputJson(parentJson).build();

        when(projectService.requireOwnedProject(projectId, userId)).thenReturn(project);
        when(projectService.requireOwnedRun(parentId, userId)).thenReturn(parent);
        when(projectService.parseRunPayload(parentJson, parentId)).thenReturn(
            objectMapper.readValue(parentJson, ai.studiopulse.backend.dto.GenerationDtos.StoredRunPayload.class)
        );
        when(settingsService.resolveKeyForExecution(userId, true)).thenReturn(new ResolvedApiKey("byok-key", true));
        when(generationRunRepository.save(any(GenerationRun.class))).thenAnswer(inv -> {
            GenerationRun r = inv.getArgument(0);
            r.setId(UUID.randomUUID());
            return r;
        });
        when(projectService.toRunResponse(any(GenerationRun.class))).thenAnswer(inv -> {
            GenerationRun r = inv.getArgument(0);
            var payload = objectMapper.readValue(r.getOutputJson(), ai.studiopulse.backend.dto.GenerationDtos.StoredRunPayload.class);
            return new GenerationRunResponse(
                r.getId(), projectId, r.getParentRunId(), r.getRunType(),
                r.getInputPayload(), r.getModelUsed(), r.getTone(),
                payload.extractedContext(), payload.publishingKit(), payload.channelAudit(), payload.channelSnapshot(),
                r.getPromptTokens(), r.getOutputTokens(), r.getPromptTokens() + r.getOutputTokens(),
                r.getLatencyMs(), r.getEstimatedCostUsd(), false, null
            );
        });

        String[] nextResponse = {"{\"seoDescription\":\"Updated shorter desc\"}"};
        GenAiCaller caller = (apiKey, model, content, config) -> new GenAiResult(nextResponse[0], new TokenUsage(10, 10));
        AiOrchestratorService service = new AiOrchestratorService(
            appProperties, projectService, settingsService, aiCacheService,
            youtubeIngestionService, chapterValidator, generationRunRepository,
            objectMapper, directExecutor, caller
        );

        var descChild = service.regenerateSection(parentId, new SectionRegenerateRequest(SectionType.DESCRIPTION, ModifierType.SHORTER), userId);
        assertThat(descChild.publishingKit().seoDescription()).isEqualTo("Updated shorter desc");

        nextResponse[0] = "{\"shortsClips\":[{\"timeRange\":\"00:10 - 00:40\",\"title\":\"Tight Clip\",\"hookLine\":\"Watch now\",\"verticalCropNotes\":\"Center\",\"onScreenText\":\"NEW\"}]}";
        var shortsChild = service.regenerateSection(parentId, new SectionRegenerateRequest(SectionType.SHORTS, ModifierType.MORE_TECHNICAL), userId);
        assertThat(shortsChild.publishingKit().shortsClips()).hasSize(1);

        nextResponse[0] = "{\"socialHooks\":[{\"platform\":\"LinkedIn\",\"hook\":\"Engineering breakdown\",\"cta\":\"Watch\"}]}";
        var hooksChild = service.regenerateSection(parentId, new SectionRegenerateRequest(SectionType.HOOKS, null), userId);
        assertThat(hooksChild.publishingKit().socialHooks()).hasSize(1);

        nextResponse[0] = "{not-json";
        assertThatThrownBy(() -> service.regenerateSection(parentId, new SectionRegenerateRequest(SectionType.TITLES, ModifierType.DEFAULT), userId))
            .isInstanceOf(AiServiceException.class);

        UUID emptyRunId = UUID.randomUUID();
        GenerationRun emptyRun = GenerationRun.builder().id(emptyRunId).project(project).outputJson("{}").build();
        when(projectService.requireOwnedRun(emptyRunId, userId)).thenReturn(emptyRun);
        when(projectService.parseRunPayload("{}", emptyRunId)).thenReturn(null);
        assertThatThrownBy(() -> service.regenerateSection(emptyRunId, new SectionRegenerateRequest(SectionType.TITLES, ModifierType.DEFAULT), userId))
            .isInstanceOf(BadRequestException.class);

        // Input, model, thumbnail validation checks
        assertThatThrownBy(() -> service.generatePublishingKit(
            new GenerateRequest(projectId, SourceType.TEXT, " ", null, null, null, null), userId
        )).isInstanceOf(BadRequestException.class);
        assertThatThrownBy(() -> service.generatePublishingKit(
            new GenerateRequest(projectId, SourceType.TEXT, "Transcript text that is long enough to pass min check", null, null, "unknown-model", null), userId
        )).isInstanceOf(BadRequestException.class);

        MockMultipartFile emptyImg = new MockMultipartFile("image", "empty.png", "image/png", new byte[0]);
        assertThatThrownBy(() -> service.critiqueThumbnail(projectId, emptyImg, List.of("Title"), null, null, userId))
            .isInstanceOf(BadRequestException.class);
        MockMultipartFile badMime = new MockMultipartFile("image", "bad.gif", "image/gif", new byte[] {1, 2});
        assertThatThrownBy(() -> service.critiqueThumbnail(projectId, badMime, List.of("Title"), null, null, userId))
            .isInstanceOf(BadRequestException.class);
        MockMultipartFile validImg = new MockMultipartFile("image", "ok.png", "image/png", new byte[] {(byte) 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A});
        assertThatThrownBy(() -> service.critiqueThumbnail(projectId, validImg, List.of(" "), null, null, userId))
            .isInstanceOf(BadRequestException.class);

        org.springframework.web.multipart.MultipartFile brokenClip = mock(org.springframework.web.multipart.MultipartFile.class);
        when(brokenClip.isEmpty()).thenReturn(false);
        when(brokenClip.getBytes()).thenThrow(new IOException("read err"));
        when(aiCacheService.computeHash(any(UUID.class), anyString(), anyString(), anyString(), anyString())).thenReturn("hash-media");
        when(aiCacheService.getCachedResponse("hash-media")).thenReturn(Optional.empty());
        assertThatThrownBy(() -> service.generatePublishingKitWithMedia(
            new GenerateRequest(projectId, SourceType.TEXT, "Valid twenty plus character transcript content.", null, null, null, null),
            brokenClip,
            userId
        )).isInstanceOf(BadRequestException.class);

        // Empty and malformed JSON responses from Gemini + RuntimeException wrapping
        GenAiCaller badJsonCaller = (apiKey, model, content, config) -> new GenAiResult("   ", TokenUsage.ZERO);
        AiOrchestratorService badJsonService = new AiOrchestratorService(
            appProperties, projectService, settingsService, aiCacheService,
            youtubeIngestionService, chapterValidator, generationRunRepository,
            objectMapper, directExecutor, badJsonCaller
        );
        assertThatThrownBy(() -> badJsonService.generatePublishingKit(
            new GenerateRequest(projectId, SourceType.TEXT, "Valid twenty plus character transcript content.", null, null, null, null),
            userId
        )).isInstanceOf(AiServiceException.class).hasMessageContaining("empty response");

        GenAiCaller malformedCaller = (apiKey, model, content, config) -> new GenAiResult("{not-json", TokenUsage.ZERO);
        AiOrchestratorService malformedService = new AiOrchestratorService(
            appProperties, projectService, settingsService, aiCacheService,
            youtubeIngestionService, chapterValidator, generationRunRepository,
            objectMapper, directExecutor, malformedCaller
        );
        assertThatThrownBy(() -> malformedService.generatePublishingKit(
            new GenerateRequest(projectId, SourceType.TEXT, "Valid twenty plus character transcript content.", null, null, null, null),
            userId
        )).isInstanceOf(AiServiceException.class).hasMessageContaining("malformed JSON");

        GenAiCaller throwingCaller = (apiKey, model, content, config) -> {
            throw new IllegalStateException("upstream socket timeout");
        };
        AiOrchestratorService throwingService = new AiOrchestratorService(
            appProperties, projectService, settingsService, aiCacheService,
            youtubeIngestionService, chapterValidator, generationRunRepository,
            objectMapper, directExecutor, throwingCaller
        );
        assertThatThrownBy(() -> throwingService.generatePublishingKit(
            new GenerateRequest(projectId, SourceType.TEXT, "Valid twenty plus character transcript content.", null, null, null, null),
            userId
        )).isInstanceOf(AiServiceException.class).hasMessageContaining("upstream socket timeout");

        // InterruptedException & custom Gemini model resolution
        when(aiCacheService.getCachedResponse("hash-media")).thenReturn(Optional.of("""
            {"extractedContext":{"coreTopic":"Fast","keyFacts":[],"entities":[],"rawTimestamps":[]},"publishingKit":{"seoTitles":[],"seoDescription":"d","chapters":[],"shortsClips":[],"tags":[],"socialHooks":[],"primaryCategory":"Tech","targetKeywords":[],"criticSummary":"c"}}
            """));
        GenerationOutcome flash31 = throwingService.generatePublishingKit(
            new GenerateRequest(projectId, SourceType.TEXT, "Valid twenty plus character transcript content.", null, "Crisp", AiOrchestratorService.MODEL_FLASH_31_LITE, null),
            userId
        );
        assertThat(flash31.cacheHit()).isTrue();
    }

    @Test
    void omitsChaptersAndClipTimestampsForYoutubeShorts() {
        UUID userId = UUID.randomUUID();
        UUID projectId = UUID.randomUUID();
        WorkspaceProject project = WorkspaceProject.builder()
            .id(projectId)
            .title("Gaming Shorts")
            .sourceType(SourceType.YOUTUBE_URL)
            .defaultTone("Hype")
            .defaultAudience("Gamers")
            .build();

        when(projectService.requireOwnedProject(projectId, userId)).thenReturn(project);
        when(youtubeIngestionService.isChannelInput("https://www.youtube.com/shorts/4OB80xxHKO0")).thenReturn(false);
        when(youtubeIngestionService.buildIngestionPayload("https://www.youtube.com/shorts/4OB80xxHKO0", "Format: YouTube Short"))
            .thenReturn("YouTube Video URL: https://www.youtube.com/shorts/4OB80xxHKO0\nFormat: YouTube Short");
        when(aiCacheService.computeHash(any(UUID.class), anyString(), anyString(), anyString(), anyString())).thenReturn("sha256-short");
        when(aiCacheService.getCachedResponse("sha256-short")).thenReturn(Optional.empty());
        when(settingsService.resolveKeyForExecution(userId, true)).thenReturn(new ResolvedApiKey("byok-key", true));
        when(generationRunRepository.save(any(GenerationRun.class))).thenAnswer(inv -> {
            GenerationRun r = inv.getArgument(0);
            r.setId(UUID.randomUUID());
            return r;
        });
        when(projectService.toRunResponse(any(GenerationRun.class))).thenAnswer(inv -> {
            GenerationRun r = inv.getArgument(0);
            var payload = objectMapper.readValue(r.getOutputJson(), ai.studiopulse.backend.dto.GenerationDtos.StoredRunPayload.class);
            return new GenerationRunResponse(
                r.getId(), projectId, r.getParentRunId(), r.getRunType(),
                r.getInputPayload(), r.getModelUsed(), r.getTone(),
                payload.extractedContext(), payload.publishingKit(), payload.channelAudit(), payload.channelSnapshot(),
                r.getPromptTokens(), r.getOutputTokens(), r.getPromptTokens() + r.getOutputTokens(),
                r.getLatencyMs(), r.getEstimatedCostUsd(), Boolean.TRUE.equals(r.getCacheHit()), null
            );
        });

        List<String> calls = new ArrayList<>();
        GenAiCaller shortCaller = (apiKey, model, content, config) -> {
            calls.add(model);
            if (calls.size() == 1) {
                return new GenAiResult("""
                    {"coreTopic":"Boss Clutch","keyFacts":["Quick parry"],"entities":["PS5"],"rawTimestamps":[]}
                    """, new TokenUsage(80, 40));
            }
            return new GenAiResult("""
                {
                  "seoTitles":[{"title":"Insane Last Second Boss Parry!","retentionScore":93,"rationale":"Fast hook"}],
                  "seoDescription":"Last second parry #shorts #gaming",
                  "chapters":[{"timestamp":"00:00","title":"Should Be Stripped","summary":"Ignore"}],
                  "shortsClips":[{"timeRange":"00:00 - 00:15","title":"Nested Short","hookLine":"Skip","verticalCropNotes":"9:16","onScreenText":"SKIP"}],
                  "tags":["shorts","gaming"],
                  "socialHooks":[{"platform":"YouTube Community","hook":"Drop a like if you survived this!","cta":"Subscribe"}],
                  "primaryCategory":"Gaming",
                  "targetKeywords":["boss parry"],
                  "criticSummary":"Tightened 50ch Short hook."
                }
                """, new TokenUsage(120, 80));
        };

        AiOrchestratorService service = new AiOrchestratorService(
            appProperties, projectService, settingsService, aiCacheService,
            youtubeIngestionService, chapterValidator, generationRunRepository,
            objectMapper, directExecutor, shortCaller
        );

        GenerationOutcome outcome = service.generatePublishingKit(
            new GenerateRequest(projectId, SourceType.YOUTUBE_URL, "Format: YouTube Short", "https://www.youtube.com/shorts/4OB80xxHKO0", null, null, null),
            userId
        );

        assertThat(outcome.run().publishingKit().chapters()).isEmpty();
        assertThat(outcome.run().publishingKit().shortsClips()).isEmpty();
        assertThat(outcome.run().publishingKit().seoTitles()).hasSize(1);
    }
}
