package ai.studiopulse.backend.service;

import ai.studiopulse.backend.config.AppProperties;
import ai.studiopulse.backend.dto.GenerationDtos.GenerateRequest;
import ai.studiopulse.backend.dto.GenerationDtos.GenerationRunResponse;
import ai.studiopulse.backend.dto.GenerationDtos.ModifierType;
import ai.studiopulse.backend.dto.GenerationDtos.SectionRegenerateRequest;
import ai.studiopulse.backend.dto.GenerationDtos.SectionType;
import ai.studiopulse.backend.entity.GenerationRun;
import ai.studiopulse.backend.entity.GenerationRunType;
import ai.studiopulse.backend.entity.SourceType;
import ai.studiopulse.backend.entity.WorkspaceProject;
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

import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.Executor;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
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
        when(aiCacheService.computeHash(anyString(), anyString(), anyString(), anyString())).thenReturn("sha256-test");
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
}
