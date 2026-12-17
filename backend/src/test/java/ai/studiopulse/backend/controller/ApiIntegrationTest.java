package ai.studiopulse.backend.controller;

import ai.studiopulse.backend.dto.GenerationDtos.AiStatusResponse;
import ai.studiopulse.backend.dto.GenerationDtos.ChannelSnapshotDto;
import ai.studiopulse.backend.dto.GenerationDtos.ChannelVideoDto;
import ai.studiopulse.backend.dto.GenerationDtos.ChapterItemDto;
import ai.studiopulse.backend.dto.GenerationDtos.ExtractedContextDto;
import ai.studiopulse.backend.dto.GenerationDtos.GenerationRunResponse;
import ai.studiopulse.backend.dto.GenerationDtos.ModelOption;
import ai.studiopulse.backend.dto.GenerationDtos.PublishingKitDto;
import ai.studiopulse.backend.dto.GenerationDtos.RankedTitleDto;
import ai.studiopulse.backend.dto.GenerationDtos.ShortsClipDto;
import ai.studiopulse.backend.dto.GenerationDtos.SocialHookDto;
import ai.studiopulse.backend.dto.GenerationDtos.ThumbnailCritiqueDto;
import ai.studiopulse.backend.dto.ThumbnailStudioDtos.GeneratedThumbnailImageResponse;
import ai.studiopulse.backend.dto.ThumbnailStudioDtos.ThumbnailRecommendationResponse;
import ai.studiopulse.backend.entity.GenerationRunType;
import ai.studiopulse.backend.service.AiOrchestratorService;
import ai.studiopulse.backend.service.AiOrchestratorService.GenerationOutcome;
import ai.studiopulse.backend.service.ThumbnailStudioService;
import ai.studiopulse.backend.service.YoutubeIngestionService;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.asyncDispatch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.request;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class ApiIntegrationTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @MockitoBean
    private AiOrchestratorService orchestratorService;

    @MockitoBean
    private YoutubeIngestionService youtubeIngestionService;

    @MockitoBean
    private ThumbnailStudioService thumbnailStudioService;

    @Test
    void healthAndSwaggerEndpointsArePublic() throws Exception {
        mockMvc.perform(get("/api/health"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("UP"));

        mockMvc.perform(get("/v3/api-docs"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.info.title").value("StudioPulse AI API"))
            .andExpect(jsonPath("$.components.securitySchemes.bearerAuth.type").value("http"));

        mockMvc.perform(get("/swagger-ui/index.html"))
            .andExpect(status().isOk());
    }

    @Test
    void youtubeAutoReplySettingsAreAuthenticatedAndDisabledByDefault() throws Exception {
        String token = registerAndGetToken("Auto Reply Creator", "auto-reply@studiopulse.ai", "password123");

        mockMvc.perform(get("/api/youtube/auto-reply")
                .header("Authorization", "Bearer " + token))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.enabled").value(false))
            .andExpect(jsonPath("$.instructions").value(
                "Friendly, concise, and professional. Match the channel's voice."
            ));

        mockMvc.perform(get("/api/youtube/auto-reply"))
            .andExpect(status().isUnauthorized());

        mockMvc.perform(put("/api/youtube/auto-reply")
                .header("Authorization", "Bearer " + token)
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"enabled":true,"instructions":"Friendly and brief."}
                    """))
            .andExpect(status().isBadRequest());
    }

    @Test
    void fullV2AuthByokProjectsAndPipelineWorkflow() throws Exception {
        String tokenA = registerAndGetToken("Alice Creator", "alice.v2@studiopulse.ai", "password123");
        String tokenB = registerAndGetToken("Bob Creator", "bob.v2@studiopulse.ai", "password123");

        // BYOK Settings PUT / GET / DELETE
        mockMvc.perform(put("/api/settings/api-key")
                .header("Authorization", "Bearer " + tokenA)
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"apiKey":"AIzaSyTestUserKeyEndsInX9Q2"}
                    """))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.hasByokKey").value(true))
            .andExpect(jsonPath("$.maskedKey").value("...X9Q2"));

        mockMvc.perform(get("/api/settings/api-key")
                .header("Authorization", "Bearer " + tokenA))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.maskedKey").value("...X9Q2"));

        // Create Project
        MvcResult projResult = mockMvc.perform(post("/api/projects")
                .header("Authorization", "Bearer " + tokenA)
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {
                      "title": "AI Architecture Deep Dives",
                      "description": "Production Java & Next.js series",
                      "sourceType": "TEXT",
                      "defaultTone": "Authoritative & Engaging",
                      "defaultAudience": "Senior Engineers"
                    }
                    """))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.title").value("AI Architecture Deep Dives"))
            .andReturn();

        UUID projectId = UUID.fromString(
            objectMapper.readTree(projResult.getResponse().getContentAsString()).get("id").asText()
        );

        // Ownership isolation
        mockMvc.perform(get("/api/projects/" + projectId)
                .header("Authorization", "Bearer " + tokenB))
            .andExpect(status().isNotFound());

        // Single channel per user (/api/channel)
        mockMvc.perform(get("/api/channel")
                .header("Authorization", "Bearer " + tokenB))
            .andExpect(status().isNoContent());

        when(youtubeIngestionService.normalizeChannelUrl("https://youtube.com/@bkshaw1994?si=6CnLuMES44XjSp_e"))
            .thenReturn("https://www.youtube.com/@bkshaw1994");

        mockMvc.perform(put("/api/channel")
                .header("Authorization", "Bearer " + tokenB)
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"channelUrl":"https://youtube.com/@bkshaw1994?si=6CnLuMES44XjSp_e"}
                    """))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.title").value("@bkshaw1994"))
            .andExpect(jsonPath("$.youtubeUrl").value("https://www.youtube.com/@bkshaw1994"));

        mockMvc.perform(get("/api/channel")
                .header("Authorization", "Bearer " + tokenB))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.title").value("@bkshaw1994"));

        // Chained AI Generate (Cache HIT simulation)
        UUID runId = UUID.randomUUID();
        PublishingKitDto kit = new PublishingKitDto(
            List.of(new RankedTitleDto("Stop Building Fragile LLM Wrappers", 94, "High curiosity gap")),
            "Learn how to build a 3-step chained Gemini pipeline.",
            List.of(
                new ChapterItemDto("00:00", "The Problem", "Why single-shot prompts fail"),
                new ChapterItemDto("01:20", "3-Step Pipeline", "Extractor, Strategist, Critic"),
                new ChapterItemDto("03:45", "Production Guards", "Redis cache & Bucket4j")
            ),
            List.of(new ShortsClipDto("01:20 - 01:55", "3-Agent Pattern", "Here is why 1 prompt isn't enough", "Center on code", "3 AGENTS > 1")),
            List.of("spring boot", "gemini", "redis"),
            List.of(new SocialHookDto("X/Twitter", "Single prompts fail in production. Chain 3 specialized agents instead.", "Full breakdown below")),
            "Software Engineering",
            List.of("spring boot gemini", "redis ai cache"),
            "Improved title hook specificity and chapter clarity.",
            null
        );

        GenerationRunResponse mockRun = new GenerationRunResponse(
            runId, projectId, null, GenerationRunType.PUBLISHING_KIT,
            "Transcript payload", AiOrchestratorService.MODEL_PRIMARY, "Authoritative & Engaging",
            new ExtractedContextDto("Chained Gemini Architecture", List.of("3 agents"), List.of("Spring Boot"), List.of("00:00")),
            kit, null, null, 300, 220, 520, 740L, new BigDecimal("0.001475"), true, Instant.now()
        );

        when(orchestratorService.generatePublishingKit(any(), any())).thenReturn(new GenerationOutcome(mockRun, true));

        mockMvc.perform(post("/api/ai/generate")
                .header("Authorization", "Bearer " + tokenA)
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {
                      "projectId": "%s",
                      "mode": "TEXT",
                      "rawContent": "Transcript about Spring Boot 3.4, Redis caching, and Gemini 4."
                    }
                    """.formatted(projectId)))
            .andExpect(status().isCreated())
            .andExpect(header().string("X-Cache", "HIT"))
            .andExpect(jsonPath("$.publishingKit.seoTitles[0].retentionScore").value(94));

        // Surgical Section Regen
        GenerationRunResponse childRun = new GenerationRunResponse(
            UUID.randomUUID(), projectId, runId, GenerationRunType.SECTION_REGEN,
            "[Section Regen: TITLES / PUNCHIER]", AiOrchestratorService.MODEL_PRIMARY, "Authoritative & Engaging",
            mockRun.extractedContext(), kit, null, null, 90, 60, 150, 310L, new BigDecimal("0.000413"), false, Instant.now()
        );
        when(orchestratorService.regenerateSection(any(), any(), any())).thenReturn(childRun);

        mockMvc.perform(post("/api/ai/runs/" + runId + "/regenerate-section")
                .header("Authorization", "Bearer " + tokenA)
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"section":"TITLES","modifier":"PUNCHIER"}
                    """))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.parentRunId").value(runId.toString()))
            .andExpect(jsonPath("$.runType").value("SECTION_REGEN"));

        // Vision Thumbnail Critique
        PublishingKitDto visionKit = new PublishingKitDto(
            kit.seoTitles(), kit.seoDescription(), kit.chapters(), kit.shortsClips(),
            kit.tags(), kit.socialHooks(), kit.primaryCategory(), kit.targetKeywords(),
            "Crisp focal contrast; avoid repeating '3 Steps' on both image and title.",
            new ThumbnailCritiqueDto(88, 84, 92, 86, 88, List.of("Redundant phrase: '3 Steps'"), List.of("Increase face contrast"), "Strong mobile legibility")
        );
        GenerationRunResponse visionRun = new GenerationRunResponse(
            UUID.randomUUID(), projectId, null, GenerationRunType.THUMBNAIL_CRITIQUE,
            "Thumbnail critique", AiOrchestratorService.MODEL_PRIMARY, "Authoritative & Engaging",
            mockRun.extractedContext(), visionKit, null, null, 400, 180, 580, 910L, new BigDecimal("0.001400"), false, Instant.now()
        );
        when(orchestratorService.critiqueThumbnail(any(), any(), any(), any(), any(), any()))
            .thenReturn(new GenerationOutcome(visionRun, false));

        MockMultipartFile image = new MockMultipartFile("image", "thumb.png", "image/png", new byte[]{(byte) 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A});
        mockMvc.perform(multipart("/api/ai/thumbnail-critique")
                .file(image)
                .param("projectId", projectId.toString())
                .param("titleCandidates", "3 Steps to Production AI")
                .header("Authorization", "Bearer " + tokenA))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.publishingKit.thumbnailCritique.overallScore").value(88));

        // SSE Live Pipeline
        SseEmitter emitter = new SseEmitter(5_000L);
        emitter.send(SseEmitter.event().name("stage").data("{\"stage\":\"STAGE:EXTRACTING\"}"));
        emitter.send(SseEmitter.event().name("stage").data("{\"stage\":\"STAGE:DRAFTING\"}"));
        emitter.send(SseEmitter.event().name("stage").data("{\"stage\":\"STAGE:SCORING\"}"));
        emitter.send(SseEmitter.event().name("done").data("{\"signal\":\"DONE:" + runId + "\"}"));
        emitter.complete();
        when(orchestratorService.streamPublishingKit(any(), any(), any())).thenReturn(emitter);

        MvcResult sseInit = mockMvc.perform(post("/api/ai/generate/stream")
                .header("Authorization", "Bearer " + tokenA)
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"projectId":"%s","mode":"TEXT","rawContent":"Transcript payload for SSE pipeline stream test."}
                    """.formatted(projectId)))
            .andExpect(request().asyncStarted())
            .andReturn();

        MvcResult sseDone = mockMvc.perform(asyncDispatch(sseInit))
            .andExpect(status().isOk())
            .andReturn();
        assertThat(sseDone.getResponse().getContentAsString()).contains("STAGE:EXTRACTING", "STAGE:SCORING", "DONE:");

        // Delete BYOK key
        mockMvc.perform(delete("/api/settings/api-key")
                .header("Authorization", "Bearer " + tokenA))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.hasByokKey").value(false));

        // Repeated requests succeed without rate limit throttling
        for (int i = 0; i < 18; i++) {
            mockMvc.perform(get("/api/projects")
                    .header("Authorization", "Bearer " + tokenB))
                .andExpect(status().isOk());
        }

    }

    @Test
    void historyListsRecentChangesOnlyForTheSignedInUser() throws Exception {
        String tokenA = registerAndGetToken("History Owner", "history.owner@studiopulse.ai", "password123");
        String tokenB = registerAndGetToken("Other User", "history.other@studiopulse.ai", "password123");

        mockMvc.perform(get("/api/history"))
            .andExpect(status().isUnauthorized());

        mockMvc.perform(post("/api/projects")
                .header("Authorization", "Bearer " + tokenA)
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"title":"History Test Project","sourceType":"TEXT"}
                    """))
            .andExpect(status().isCreated());

        mockMvc.perform(get("/api/history")
                .header("Authorization", "Bearer " + tokenA))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$[0].category").value("PROJECT"))
            .andExpect(jsonPath("$[0].action").value("CREATED"))
            .andExpect(jsonPath("$[0].summary").doesNotExist())
            .andExpect(jsonPath("$[0].referenceId").doesNotExist())
            .andExpect(jsonPath("$[0].createdAt").isNotEmpty());

        mockMvc.perform(get("/api/history")
                .header("Authorization", "Bearer " + tokenB))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$").isEmpty());
    }

    @Test
    void refreshTokenRotationReuseDetectionAndLogoutLifecycle() throws Exception {
        MvcResult registerRes = mockMvc.perform(post("/api/auth/register")
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"fullName":"Refresh Creator","email":"refresh.creator@studiopulse.ai","password":"password123"}
                    """))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.token").isNotEmpty())
            .andExpect(jsonPath("$.refreshToken").isNotEmpty())
            .andExpect(jsonPath("$.refreshExpiresInMs").isNumber())
            .andReturn();

        JsonNode registerJson = objectMapper.readTree(registerRes.getResponse().getContentAsString());
        String firstRefresh = registerJson.get("refreshToken").asText();

        // Rotate refresh token
        MvcResult rotateRes = mockMvc.perform(post("/api/auth/refresh")
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"refreshToken":"%s"}
                    """.formatted(firstRefresh)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.token").isNotEmpty())
            .andExpect(jsonPath("$.refreshToken").isNotEmpty())
            .andReturn();

        JsonNode rotateJson = objectMapper.readTree(rotateRes.getResponse().getContentAsString());
        String rotatedAccess = rotateJson.get("token").asText();
        String secondRefresh = rotateJson.get("refreshToken").asText();
        assertThat(secondRefresh).isNotEqualTo(firstRefresh);

        mockMvc.perform(get("/api/auth/me")
                .header("Authorization", "Bearer " + rotatedAccess))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.email").value("refresh.creator@studiopulse.ai"));

        // Reuse of rotated refresh token must fail (401) and revoke active tokens
        mockMvc.perform(post("/api/auth/refresh")
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"refreshToken":"%s"}
                    """.formatted(firstRefresh)))
            .andExpect(status().isUnauthorized());

        mockMvc.perform(post("/api/auth/refresh")
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"refreshToken":"%s"}
                    """.formatted(secondRefresh)))
            .andExpect(status().isUnauthorized());

        // Login again and revoke via /api/auth/logout
        MvcResult loginRes = mockMvc.perform(post("/api/auth/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"email":"refresh.creator@studiopulse.ai","password":"password123"}
                    """))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.refreshToken").isNotEmpty())
            .andReturn();

        String loginRefresh = objectMapper.readTree(loginRes.getResponse().getContentAsString())
            .get("refreshToken").asText();

        mockMvc.perform(post("/api/auth/logout")
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"refreshToken":"%s"}
                    """.formatted(loginRefresh)))
            .andExpect(status().isNoContent());

        mockMvc.perform(post("/api/auth/refresh")
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"refreshToken":"%s"}
                    """.formatted(loginRefresh)))
            .andExpect(status().isUnauthorized());
    }

    @Test
    void coversChannelProjectsAiThumbnailYoutubeAndGlobalExceptionHandlers() throws Exception {
        String token = registerAndGetToken("Full Stack Tester", "fullstack@studiopulse.ai", "password123");

        // Unauthenticated 401 & invalid JWT 401
        mockMvc.perform(get("/api/projects"))
            .andExpect(status().isUnauthorized())
            .andExpect(jsonPath("$.title").value("Unauthorized"));

        mockMvc.perform(get("/api/projects")
                .header("Authorization", "Bearer invalid.jwt.token"))
            .andExpect(status().isUnauthorized());

        // GlobalExceptionHandler: duplicate register (409), wrong password (401), validation error (400), invalid UUID (400)
        mockMvc.perform(post("/api/auth/register")
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"fullName":"Dup","email":"fullstack@studiopulse.ai","password":"password123"}
                    """))
            .andExpect(status().isConflict());

        mockMvc.perform(post("/api/auth/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"email":"fullstack@studiopulse.ai","password":"wrongpassword"}
                    """))
            .andExpect(status().isUnauthorized())
            .andExpect(jsonPath("$.title").value("Authentication Failed"));

        mockMvc.perform(post("/api/auth/register")
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"email":"not-an-email","password":"123"}
                    """))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.title").value("Validation Error"));

        mockMvc.perform(get("/api/projects/not-a-uuid")
                .header("Authorization", "Bearer " + token))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.title").value("Invalid Parameter"));

        // ChannelController: initially 204, then PUT /api/channel, then GET 200 and GET video details
        mockMvc.perform(get("/api/channel").header("Authorization", "Bearer " + token))
            .andExpect(status().isNoContent());

        when(youtubeIngestionService.normalizeChannelUrl("@bkshaw1994")).thenReturn("https://www.youtube.com/@bkshaw1994");
        ChannelVideoDto sampleVideo = new ChannelVideoDto(
            "4OB80xxHKO0", "Rockbreaker Takedown", "https://www.youtube.com/shorts/4OB80xxHKO0",
            "https://i.ytimg.com/vi/4OB80xxHKO0/hqdefault.jpg", "2026-12-10T01:48:45Z",
            120, 5.0, 5, "PS5 Short", true, 20
        );
        ChannelSnapshotDto snapshot = new ChannelSnapshotDto(
            "UCJ2a", "BK Gaming", "https://www.youtube.com/@bkshaw1994", null,
            "1.5K subscribers", "PS5 gaming", 1, 120, 120.0, 120L, 120L, "Rockbreaker Takedown",
            1.0, 1, 0, List.of(sampleVideo)
        );
        when(youtubeIngestionService.fetchChannelSnapshot("https://www.youtube.com/@bkshaw1994")).thenReturn(snapshot);
        when(youtubeIngestionService.fetchVideoDetails("4OB80xxHKO0", "https://www.youtube.com/@bkshaw1994"))
            .thenReturn(sampleVideo);

        MvcResult connectRes = mockMvc.perform(put("/api/channel")
                .header("Authorization", "Bearer " + token)
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"channelUrl":"@bkshaw1994","notes":"Grow PS5 views"}
                    """))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.title").value("@bkshaw1994"))
            .andReturn();
        String channelProjId = objectMapper.readTree(connectRes.getResponse().getContentAsString()).get("id").asText();

        mockMvc.perform(get("/api/channel").header("Authorization", "Bearer " + token))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.youtubeUrl").value("https://www.youtube.com/@bkshaw1994"));

        mockMvc.perform(get("/api/channel/videos/4OB80xxHKO0").header("Authorization", "Bearer " + token))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.shortVideo").value(true));

        // ProjectController GET/PUT/stats/runs/channel-analytics/DELETE
        mockMvc.perform(get("/api/projects").header("Authorization", "Bearer " + token))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$[0].id").value(channelProjId));

        mockMvc.perform(get("/api/projects/" + channelProjId).header("Authorization", "Bearer " + token))
            .andExpect(status().isOk());

        mockMvc.perform(put("/api/projects/" + channelProjId)
                .header("Authorization", "Bearer " + token)
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"title":"Updated Channel","description":"Updated","sourceType":"CHANNEL_AUDIT","youtubeUrl":"https://www.youtube.com/@bkshaw1994","defaultTone":"Hype","defaultAudience":"Gamers"}
                    """))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.title").value("Updated Channel"));

        mockMvc.perform(get("/api/projects/stats").header("Authorization", "Bearer " + token))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.totalProjects").value(1));

        mockMvc.perform(get("/api/projects/" + channelProjId + "/runs").header("Authorization", "Bearer " + token))
            .andExpect(status().isOk());

        mockMvc.perform(get("/api/projects/" + channelProjId + "/channel-analytics").header("Authorization", "Bearer " + token))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.shortsCount").value(1));

        // AiController endpoints (/models, /channel-audit, /generate-media, /generate/async, /jobs/{id})
        when(orchestratorService.getAiStatus()).thenReturn(new AiStatusResponse(
            true, AiOrchestratorService.MODEL_PRIMARY, AiOrchestratorService.MODEL_FAST,
            List.of(new ModelOption(AiOrchestratorService.MODEL_PRIMARY, "Gemini 4 Hydrogen", "Primary", "Reasoning"))
        ));
        mockMvc.perform(get("/api/ai/models").header("Authorization", "Bearer " + token))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.configured").value(true));

        UUID runId = UUID.randomUUID();
        GenerationRunResponse mockRun = new GenerationRunResponse(
            runId, UUID.fromString(channelProjId), null, GenerationRunType.CHANNEL_AUDIT,
            "Audit payload", AiOrchestratorService.MODEL_PRIMARY, "Hype",
            new ExtractedContextDto("Topic", List.of("F1"), List.of("PS5"), List.of("00:00")),
            null, null, snapshot, 100, 50, 150, 200L, new BigDecimal("0.001"), false, Instant.now()
        );
        when(orchestratorService.generatePublishingKit(any(), any())).thenReturn(new GenerationOutcome(mockRun, false));
        when(orchestratorService.generatePublishingKitWithMedia(any(), any(), any())).thenReturn(new GenerationOutcome(mockRun, false));
        when(orchestratorService.generatePublishingKitWithStageCallback(any(), any(), any())).thenReturn(new GenerationOutcome(mockRun, false));

        mockMvc.perform(post("/api/ai/channel-audit")
                .header("Authorization", "Bearer " + token)
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"projectId":"%s","youtubeUrl":"https://www.youtube.com/@bkshaw1994"}
                    """.formatted(channelProjId)))
            .andExpect(status().isCreated())
            .andExpect(header().string("X-Cache", "MISS"));

        MockMultipartFile clip = new MockMultipartFile("mediaClip", "clip.mp3", "audio/mp3", new byte[] {0x49, 0x44, 0x33, 0x03});
        mockMvc.perform(multipart("/api/ai/generate-media")
                .file(clip)
                .param("projectId", channelProjId)
                .param("rawContent", "Clip commentary")
                .header("Authorization", "Bearer " + token))
            .andExpect(status().isCreated());

        MvcResult asyncRes = mockMvc.perform(post("/api/ai/generate/async")
                .header("Authorization", "Bearer " + token)
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"projectId":"%s","mode":"TEXT","rawContent":"Transcript payload for async background job test."}
                    """.formatted(channelProjId)))
            .andExpect(status().isAccepted())
            .andReturn();
        String jobId = objectMapper.readTree(asyncRes.getResponse().getContentAsString()).get("jobId").asText();

        mockMvc.perform(get("/api/ai/jobs/" + jobId).header("Authorization", "Bearer " + token))
            .andExpect(status().isOk());

        MockMultipartFile thumbImg = new MockMultipartFile("image", "thumb.png", "image/png", new byte[] {(byte) 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A});
        when(orchestratorService.critiqueThumbnail(any(), any(), any(), any(), any(), any()))
            .thenReturn(new GenerationOutcome(mockRun, false));
        mockMvc.perform(multipart("/api/ai/thumbnail-critique")
                .file(thumbImg)
                .param("projectId", channelProjId)
                .param("titleCandidates", "Boss Title 1", "Boss Title 2")
                .header("Authorization", "Bearer " + token))
            .andExpect(status().isCreated());

        // Missing required servlet parameter -> 400 MissingServletRequestParameterException
        mockMvc.perform(multipart("/api/ai/generate-media")
                .file(clip)
                .header("Authorization", "Bearer " + token))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.title").value("Missing Parameter"));

        // Generic unhandled exception -> 500 Internal Server Error
        when(orchestratorService.getAiStatus()).thenThrow(new RuntimeException("unexpected crash"));
        mockMvc.perform(get("/api/ai/models").header("Authorization", "Bearer " + token))
            .andExpect(status().isInternalServerError())
            .andExpect(jsonPath("$.title").value("Internal Server Error"));

        // Unconnected YouTube direct-publish endpoints exercise controller + ProblemDetail handling
        mockMvc.perform(get("/api/youtube/videos/4OB80xxHKO0/live").header("Authorization", "Bearer " + token))
            .andExpect(status().isBadRequest());
        mockMvc.perform(put("/api/youtube/videos/4OB80xxHKO0")
                .header("Authorization", "Bearer " + token)
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"title":"Updated Title","description":"Desc","tags":["ps5"]}
                    """))
            .andExpect(status().isBadRequest());
        mockMvc.perform(post("/api/youtube/videos/4OB80xxHKO0/thumbnail")
                .header("Authorization", "Bearer " + token)
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"imageDataUrl":"data:image/png;base64,AA=="}
                    """))
            .andExpect(status().isBadRequest());
        mockMvc.perform(post("/api/youtube/videos/4OB80xxHKO0/rollback/" + UUID.randomUUID())
                .header("Authorization", "Bearer " + token))
            .andExpect(status().isNotFound());
        mockMvc.perform(post("/api/youtube/revisions/" + UUID.randomUUID() + "/refresh-impact")
                .header("Authorization", "Bearer " + token))
            .andExpect(status().isNotFound());

        // Run lookup & delete 404 check
        mockMvc.perform(get("/api/ai/runs/" + runId).header("Authorization", "Bearer " + token))
            .andExpect(status().isNotFound());
        mockMvc.perform(delete("/api/ai/runs/" + runId).header("Authorization", "Bearer " + token))
            .andExpect(status().isNotFound());

        // ThumbnailStudioController
        when(thumbnailStudioService.recommendThumbnails(any(), any())).thenReturn(new ThumbnailRecommendationResponse(
            "4OB80xxHKO0", "Rockbreaker Takedown", "", true, 84, 82, 80, 85, 86,
            List.of(), List.of("Zoom in"), List.of("Add ring"), "Solid", List.of(), "gemini-4-hydrogen", 120L
        ));
        mockMvc.perform(post("/api/thumbnails/recommend")
                .header("Authorization", "Bearer " + token)
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"videoId":"4OB80xxHKO0","customFocus":"Focus weak point"}
                    """))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.overallScore").value(84));

        when(thumbnailStudioService.generateThumbnailImage(any(), any())).thenReturn(new GeneratedThumbnailImageResponse(
            "4OB80xxHKO0", "data:image/png;base64,AA==", "image/png", 1280, 720, "STUDIO_HD_COMPOSITE", "composite", "HD 1280x720"
        ));
        mockMvc.perform(post("/api/thumbnails/generate")
                .header("Authorization", "Bearer " + token)
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"videoId":"4OB80xxHKO0","prompt":"Boss glow","overlayText":"ONE SHOT"}
                    """))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.width").value(1280));

        // YoutubePublishController
        mockMvc.perform(get("/api/youtube/status").header("Authorization", "Bearer " + token))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.connected").value(false));

        mockMvc.perform(put("/api/youtube/oauth/credentials")
                .header("Authorization", "Bearer " + token)
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"clientId":"123456-test.apps.googleusercontent.com","clientSecret":"GOCSPX-testsecret"}
                    """))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.hasCustomClientCredentials").value(true));

        mockMvc.perform(post("/api/youtube/oauth/authorize-url").header("Authorization", "Bearer " + token))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.authorizeUrl").isNotEmpty());

        mockMvc.perform(get("/api/youtube/oauth/callback").param("error", "access_denied"))
            .andExpect(status().isFound());

        mockMvc.perform(get("/api/youtube/revisions").header("Authorization", "Bearer " + token))
            .andExpect(status().isOk());

        mockMvc.perform(delete("/api/youtube/oauth").header("Authorization", "Bearer " + token))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.hasCustomClientCredentials").value(false));

        // Delete project cleanup & 404 check
        mockMvc.perform(delete("/api/projects/" + channelProjId).header("Authorization", "Bearer " + token))
            .andExpect(status().isNoContent());

        mockMvc.perform(get("/api/projects/" + channelProjId).header("Authorization", "Bearer " + token))
            .andExpect(status().isNotFound());
    }

    private String registerAndGetToken(String fullName, String email, String password) throws Exception {
        MvcResult result = mockMvc.perform(post("/api/auth/register")
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"fullName":"%s","email":"%s","password":"%s"}
                    """.formatted(fullName, email, password)))
            .andExpect(status().isCreated())
            .andReturn();

        JsonNode json = objectMapper.readTree(result.getResponse().getContentAsString());
        return json.get("token").asText();
    }
}
