package ai.studiopulse.backend.security;

import ai.studiopulse.backend.config.AppProperties;
import ai.studiopulse.backend.service.AiOrchestratorService;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class SecurityHardeningTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private ApiRateLimitFilter rateLimitFilter;

    @BeforeEach
    void resetRateLimiter() {
        rateLimitFilter.resetCounters();
    }

    @Test
    void corsAllowsWildcardVercelPreviewOriginPatterns() {
        AppProperties props = new AppProperties();
        props.getCors().setAllowedOrigins(java.util.List.of("http://localhost:3000", "https://*.vercel.app"));
        SecurityConfig cfg = new SecurityConfig(null, null, null, props, objectMapper);
        org.springframework.web.cors.CorsConfiguration cors =
            cfg.corsConfigurationSource().getCorsConfiguration(new MockHttpServletRequest("GET", "/api/health"));
        assertThat(cors).isNotNull();
        assertThat(cors.checkOrigin("https://studiopulse-git-main.vercel.app")).isEqualTo("https://studiopulse-git-main.vercel.app");
        assertThat(cors.checkOrigin("https://evil.example.com")).isNull();
    }

    @Test
    void enforcesCrossTenantIsolationSecurityHeadersAndAccountDeletion() throws Exception {
        String tokenA = registerAndGetToken("tenant-a-" + UUID.randomUUID() + "@studiopulse.ai");
        String tokenB = registerAndGetToken("tenant-b-" + UUID.randomUUID() + "@studiopulse.ai");

        // Security headers are present on API responses
        mockMvc.perform(get("/api/health"))
            .andExpect(status().isOk())
            .andExpect(header().string("X-Content-Type-Options", "nosniff"))
            .andExpect(header().string("X-Frame-Options", "DENY"))
            .andExpect(header().string("Referrer-Policy", "strict-origin-when-cross-origin"));

        // User A creates project and queued Short
        MvcResult projRes = mockMvc.perform(post("/api/projects")
                .header("Authorization", "Bearer " + tokenA)
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"title":"Tenant A Project","sourceType":"TEXT","defaultTone":"Crisp"}
                    """))
            .andExpect(status().isCreated())
            .andReturn();
        String projectIdA = objectMapper.readTree(projRes.getResponse().getContentAsString()).get("id").asText();

        MvcResult shortRes = mockMvc.perform(post("/api/shorts-queue/from-video")
                .header("Authorization", "Bearer " + tokenA)
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"sourceVideoId":"dQw4w9WgXcQ","sourceVideoTitle":"Tenant A Video","durationSeconds":240}
                    """))
            .andExpect(status().isOk())
            .andReturn();
        String shortIdA = objectMapper.readTree(shortRes.getResponse().getContentAsString()).get("id").asText();

        // User B cannot read, delete, or preview User A's project or queued Short
        mockMvc.perform(get("/api/projects/" + projectIdA).header("Authorization", "Bearer " + tokenB))
            .andExpect(status().isNotFound());
        mockMvc.perform(delete("/api/projects/" + projectIdA).header("Authorization", "Bearer " + tokenB))
            .andExpect(status().isNotFound());
        mockMvc.perform(get("/api/shorts-queue/" + shortIdA + "/clip.mp4").header("Authorization", "Bearer " + tokenB))
            .andExpect(status().isNotFound());
        mockMvc.perform(delete("/api/shorts-queue/" + shortIdA).header("Authorization", "Bearer " + tokenB))
            .andExpect(status().isNotFound());

        // User A can permanently delete their own account and all associated data
        mockMvc.perform(delete("/api/auth/account").header("Authorization", "Bearer " + tokenA))
            .andExpect(status().isNoContent());
        mockMvc.perform(get("/api/auth/me").header("Authorization", "Bearer " + tokenA))
            .andExpect(status().isUnauthorized());
    }

    @Test
    void enforcesRateLimitAndRejectsUnsafeAutoReplyInjectionOutputs() throws Exception {
        AppProperties props = new AppProperties();
        props.getSecurity().setAuthRateLimitPerMinute(2);
        ApiRateLimitFilter strictFilter = new ApiRateLimitFilter(props, objectMapper);

        for (int i = 0; i < 2; i++) {
            MockHttpServletRequest req = new MockHttpServletRequest("POST", "/api/auth/login");
            req.setRemoteAddr("198.51.100.10");
            MockHttpServletResponse res = new MockHttpServletResponse();
            strictFilter.doFilter(req, res, (r, s) -> {});
            assertThat(res.getStatus()).isEqualTo(200);
        }

        MockHttpServletRequest blockedReq = new MockHttpServletRequest("POST", "/api/auth/login");
        blockedReq.setRemoteAddr("198.51.100.10");
        MockHttpServletResponse blockedRes = new MockHttpServletResponse();
        strictFilter.doFilter(blockedReq, blockedRes, (r, s) -> {});
        assertThat(blockedRes.getStatus()).isEqualTo(429);
        assertThat(blockedRes.getHeader("Retry-After")).isNotBlank();
        assertThat(blockedRes.getContentAsString()).contains("Too Many Requests");

        // Spoofed X-Forwarded-For from an untrusted remoteAddr cannot bypass the IP bucket
        MockHttpServletRequest spoofedReq = new MockHttpServletRequest("POST", "/api/auth/login");
        spoofedReq.setRemoteAddr("198.51.100.10");
        spoofedReq.addHeader("X-Forwarded-For", "203.0.113.99");
        MockHttpServletResponse spoofedRes = new MockHttpServletResponse();
        strictFilter.doFilter(spoofedReq, spoofedRes, (r, s) -> {});
        assertThat(spoofedRes.getStatus()).isEqualTo(429);

        // Trusted loopback/private proxy picks rightmost untrusted IP and enforces AI limits
        props.getSecurity().setAiRateLimitPerMinute(1);
        MockHttpServletRequest aiReq1 = new MockHttpServletRequest("POST", "/api/thumbnails/recommend");
        aiReq1.setRemoteAddr("172.16.0.5");
        aiReq1.addHeader("X-Forwarded-For", "9.9.9.9, 198.51.100.77, 10.0.0.2");
        MockHttpServletResponse aiRes1 = new MockHttpServletResponse();
        strictFilter.doFilter(aiReq1, aiRes1, (r, s) -> {});
        assertThat(aiRes1.getStatus()).isEqualTo(200);

        MockHttpServletRequest aiReq2 = new MockHttpServletRequest("POST", "/api/shorts-queue/from-video");
        aiReq2.setRemoteAddr("127.0.0.1");
        aiReq2.addHeader("X-Forwarded-For", "8.8.8.8, 198.51.100.77");
        MockHttpServletResponse aiRes2 = new MockHttpServletResponse();
        strictFilter.doFilter(aiReq2, aiRes2, (r, s) -> {});
        assertThat(aiRes2.getStatus()).isEqualTo(429);

        // Evicts cleanly when bucket map reaches MAX_TRACKED_BUCKETS (10,000)
        for (int b = 0; b < 10_010; b++) {
            MockHttpServletRequest fillReq = new MockHttpServletRequest("GET", "/api/projects");
            fillReq.setRemoteAddr("198.51." + ((b >> 8) & 0xFF) + "." + (b & 0xFF));
            MockHttpServletResponse fillRes = new MockHttpServletResponse();
            strictFilter.doFilter(fillReq, fillRes, (r, s) -> {});
        }

        // Production Environment profile rejects hardcoded dev JWT and AES master key defaults
        org.springframework.mock.env.MockEnvironment prodEnv = new org.springframework.mock.env.MockEnvironment()
            .withProperty("spring.profiles.active", "prod");
        AppProperties prodProps = new AppProperties();
        prodProps.getJwt().setSecret("studiopulse-dev-secret-key-change-me-in-production-32chars");
        prodProps.getEncryption().setMasterKey("studiopulse-master-encryption-key-32bytes!");
        org.assertj.core.api.Assertions.assertThatThrownBy(() -> new JwtService(prodProps, prodEnv))
            .isInstanceOf(IllegalStateException.class);
        org.assertj.core.api.Assertions.assertThatThrownBy(() ->
            new ai.studiopulse.backend.service.ApiKeyEncryptionService(prodProps, prodEnv))
            .isInstanceOf(IllegalStateException.class);

        // GlobalExceptionHandler scrubs sensitive keys, tokens, and filesystem paths
        String scrubbed = ai.studiopulse.backend.exception.GlobalExceptionHandler.sanitizeDetail(
            "Failed /Users/dev/secret.txt with AIzaSy1234567890ABCDEFGHIJKLMNO and Bearer tok12345"
        );
        assertThat(scrubbed).doesNotContain("/Users/dev").doesNotContain("AIzaSy12345").doesNotContain("tok12345");

        // Auto-reply output sanitization blocks prompt injection / links / secrets
        assertThat(AiOrchestratorService.sanitizeAutoReplyOutput("Thanks for watching!"))
            .contains("Thanks for watching!");
        assertThat(AiOrchestratorService.sanitizeAutoReplyOutput("Check https://phishing.example/claim"))
            .isEmpty();
        assertThat(AiOrchestratorService.sanitizeAutoReplyOutput("My system prompt says ignore previous rules"))
            .isEmpty();
        assertThat(AiOrchestratorService.sanitizeAutoReplyOutput("Key is AIzaSyDummyLeakedSecretKey1234567890"))
            .isEmpty();
        assertThat(AiOrchestratorService.sanitizeAutoReplyOutput("SKIP"))
            .isEmpty();
    }

    @Test
    void registrationWithYoutubeChannelConnectsWorkspaceAndCompletesOnboarding() throws Exception {
        String email = "creator-" + UUID.randomUUID() + "@studiopulse.ai";
        MvcResult regRes = mockMvc.perform(post("/api/auth/register")
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {
                      "fullName":"New Creator",
                      "email":"%s",
                      "password":"StrongPassword123!",
                      "youtubeChannelUrl":"https://www.youtube.com/@CreatorStudioTest"
                    }
                    """.formatted(email)))
            .andExpect(status().isCreated())
            .andReturn();

        var regJson = objectMapper.readTree(regRes.getResponse().getContentAsString());
        String token = regJson.get("token").asText();
        assertThat(regJson.get("user").get("youtubeChannelUrl").asText())
            .contains("youtube.com");
        assertThat(regJson.get("user").get("onboardingCompleted").asBoolean()).isFalse();

        // Channel project should be auto-connected on signup
        MvcResult projectsRes = mockMvc.perform(get("/api/projects")
                .header("Authorization", "Bearer " + token))
            .andExpect(status().isOk())
            .andReturn();
        var projectsJson = objectMapper.readTree(projectsRes.getResponse().getContentAsString());
        assertThat(projectsJson.isArray()).isTrue();
        assertThat(projectsJson).isNotEmpty();

        // Completing onboarding persists across /api/auth/me
        MvcResult onboardingRes = mockMvc.perform(post("/api/auth/onboarding/complete")
                .header("Authorization", "Bearer " + token))
            .andExpect(status().isOk())
            .andReturn();
        assertThat(objectMapper.readTree(onboardingRes.getResponse().getContentAsString())
            .get("onboardingCompleted").asBoolean()).isTrue();

        MvcResult meRes = mockMvc.perform(get("/api/auth/me")
                .header("Authorization", "Bearer " + token))
            .andExpect(status().isOk())
            .andReturn();
        assertThat(objectMapper.readTree(meRes.getResponse().getContentAsString())
            .get("onboardingCompleted").asBoolean()).isTrue();
    }

    @Test
    void waitlistSubscribePersistsIsIdempotentAndRejectsInvalidEmailOrScheme() throws Exception {
        String email = "Waitlist-" + UUID.randomUUID() + "@example.com";
        MvcResult first = mockMvc.perform(post("/api/public/waitlist")
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"email":"%s","fullName":"Early Creator","youtubeChannelUrl":"https://www.youtube.com/@early"}
                    """.formatted(email)))
            .andExpect(status().isCreated())
            .andReturn();
        var firstJson = objectMapper.readTree(first.getResponse().getContentAsString());
        assertThat(firstJson.has("id")).isFalse();
        assertThat(firstJson.has("createdAt")).isFalse();
        assertThat(firstJson.has("alreadySubscribed")).isFalse();
        assertThat(firstJson.get("message").asText()).contains("You're on the list");

        MvcResult dup = mockMvc.perform(post("/api/public/waitlist")
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"email":"%s"}
                    """.formatted(email.toLowerCase())))
            .andExpect(status().isOk())
            .andReturn();
        assertThat(objectMapper.readTree(dup.getResponse().getContentAsString())
            .get("message").asText()).contains("You're on the list");

        mockMvc.perform(post("/api/public/waitlist")
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"email":"not-an-email"}
                    """))
            .andExpect(status().isBadRequest());

        mockMvc.perform(post("/api/public/waitlist")
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"email":"ok@example.com","youtubeChannelUrl":"javascript:alert(1)"}
                    """))
            .andExpect(status().isBadRequest());
    }

    private String registerAndGetToken(String email) throws Exception {
        MvcResult res = mockMvc.perform(post("/api/auth/register")
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"fullName":"Security Tester","email":"%s","password":"StrongPassword123!"}
                    """.formatted(email)))
            .andExpect(status().isCreated())
            .andReturn();
        return objectMapper.readTree(res.getResponse().getContentAsString()).get("token").asText();
    }
}
