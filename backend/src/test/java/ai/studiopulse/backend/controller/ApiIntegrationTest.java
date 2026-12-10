package ai.studiopulse.backend.controller;

import ai.studiopulse.backend.dto.GenerationDtos.ChapterItemDto;
import ai.studiopulse.backend.dto.GenerationDtos.ExtractedContextDto;
import ai.studiopulse.backend.dto.GenerationDtos.GenerationRunResponse;
import ai.studiopulse.backend.dto.GenerationDtos.PublishingKitDto;
import ai.studiopulse.backend.dto.GenerationDtos.RankedTitleDto;
import ai.studiopulse.backend.dto.GenerationDtos.ShortsClipDto;
import ai.studiopulse.backend.dto.GenerationDtos.SocialHookDto;
import ai.studiopulse.backend.dto.GenerationDtos.ThumbnailCritiqueDto;
import ai.studiopulse.backend.entity.GenerationRunType;
import ai.studiopulse.backend.service.AiOrchestratorService;
import ai.studiopulse.backend.service.AiOrchestratorService.GenerationOutcome;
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

        MockMultipartFile image = new MockMultipartFile("image", "thumb.png", "image/png", new byte[]{1, 2, 3, 4});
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
        when(orchestratorService.streamPublishingKit(any(), any())).thenReturn(emitter);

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
