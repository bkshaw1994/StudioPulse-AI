package ai.studiopulse.backend.service;

import ai.studiopulse.backend.config.AppProperties;
import ai.studiopulse.backend.dto.GenerationDtos.ChannelVideoDto;
import ai.studiopulse.backend.dto.ProjectDtos.ProjectResponse;
import ai.studiopulse.backend.dto.ThumbnailStudioDtos.GenerateThumbnailImageRequest;
import ai.studiopulse.backend.dto.ThumbnailStudioDtos.GeneratedThumbnailImageResponse;
import ai.studiopulse.backend.dto.ThumbnailStudioDtos.ThumbnailAuditVideoContext;
import ai.studiopulse.backend.dto.ThumbnailStudioDtos.ThumbnailRecommendationRequest;
import ai.studiopulse.backend.dto.ThumbnailStudioDtos.ThumbnailRecommendationResponse;
import ai.studiopulse.backend.entity.SourceType;
import ai.studiopulse.backend.exception.AiServiceException;
import ai.studiopulse.backend.exception.BadRequestException;
import ai.studiopulse.backend.service.SettingsService.ResolvedApiKey;
import ai.studiopulse.backend.service.ThumbnailStudioService.DownloadedThumbnail;
import ai.studiopulse.backend.service.ThumbnailStudioService.GeneratedImageBytes;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.google.genai.errors.ClientException;
import com.google.genai.errors.GenAiIOException;
import com.google.genai.errors.ServerException;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.http.HttpStatus;

import javax.imageio.ImageIO;
import java.awt.Color;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.Base64;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class ThumbnailStudioServiceTest {

    private AppProperties props;
    private SettingsService settingsService;
    private ProjectService projectService;
    private YoutubeIngestionService youtubeIngestionService;
    private AiCacheService aiCacheService;
    private ObjectMapper objectMapper;
    private UUID userId;

    @BeforeEach
    void setUp() {
        props = new AppProperties();
        props.getGemini().setPrimaryModel("gemini-3.1-flash-lite");

        settingsService = Mockito.mock(SettingsService.class);
        projectService = Mockito.mock(ProjectService.class);
        youtubeIngestionService = Mockito.mock(YoutubeIngestionService.class);
        aiCacheService = Mockito.mock(AiCacheService.class);
        objectMapper = new ObjectMapper();
        userId = UUID.randomUUID();

        when(settingsService.resolveKeyForExecution(eq(userId), anyBoolean()))
            .thenReturn(new ResolvedApiKey("dummy-key", false));
        when(aiCacheService.computeHash(any(UUID.class), any(), any(), any(), any())).thenReturn("hash123");
        when(aiCacheService.getCachedResponse("hash123")).thenReturn(Optional.empty());
        when(projectService.getPrimaryChannelWorkspace(userId)).thenReturn(
            new ProjectResponse(
                UUID.randomUUID(), "@bkshaw1994", "Gaming channel", SourceType.CHANNEL_AUDIT,
                "https://www.youtube.com/@bkshaw1994", "Hype, Entertaining & Gamer-Native",
                "Gamers", 1, 100, BigDecimal.ZERO, Instant.now(), Instant.now()
            )
        );
        when(youtubeIngestionService.fetchVideoDetails(eq("LvK_GMColPE"), any())).thenReturn(
            new ChannelVideoDto(
                "LvK_GMColPE",
                "Shellsnapper Boss Fight Walkthrough",
                "https://www.youtube.com/watch?v=LvK_GMColPE",
                "https://i.ytimg.com/vi/LvK_GMColPE/hqdefault.jpg",
                "2026-12-01T10:00:00Z",
                1250,
                4.9,
                40,
                "Boss fight tips",
                false,
                35
            )
        );
    }

    @Test
    void recommendsThumbnailUpdatesAndConceptsFromVisionAndTitle() {
        byte[] sampleFrame = ThumbnailStudioService.renderStudioCompositePng(
            null, "BASE", "RAW", new Color(40, 120, 200)
        );

        ThumbnailStudioService service = new ThumbnailStudioService(
            props,
            settingsService,
            projectService,
            youtubeIngestionService,
            aiCacheService,
            objectMapper,
            (key, model, content, config) -> """
                {
                  "overallScore": 64,
                  "mobileLegibilityScore": 58,
                  "visualClutterScore": 62,
                  "focalContrastScore": 65,
                  "curiosityGapScore": 60,
                  "redundantTextWarnings": ["Avoid repeating 'Shellsnapper Boss Fight' verbatim"],
                  "updateRecommendations": [
                    "Boost orange rim light around Aloy and zoom 25% closer on the Shellsnapper.",
                    "Darken the left third for bold 3-word hook typography."
                  ],
                  "engagementBoosters": [
                    "Add a glowing weak-point target ring to trigger viewer curiosity."
                  ],
                  "summary": "Good action frame but text contrast is too subtle for mobile feeds.",
                  "concepts": [
                    {
                      "conceptName": "Weak-Point Zoom Shock",
                      "overlayText": "DON'T DO THIS",
                      "badgeText": "BOSS TRAP",
                      "focalSubject": "Shellsnapper weak-point glow",
                      "colorPaletteHex": "#F59E0B / #0F172A",
                      "accentColorHex": "#F59E0B",
                      "compositionGuide": "Subject right, bold diagonal text left",
                      "engagementRationale": "Creates instant curiosity about common player mistake",
                      "imagePrompt": "Dramatic Horizon boss battle close up glowing weak point"
                    }
                  ]
                }
                """,
            (key, prompt, ref, mime) -> Optional.empty(),
            vid -> Optional.of(new DownloadedThumbnail(sampleFrame, "image/png", "https://i.ytimg.com/vi/" + vid + "/hqdefault.jpg"))
        );

        ThumbnailRecommendationResponse res = service.recommendThumbnails(
            new ThumbnailRecommendationRequest(
                null,
                "LvK_GMColPE",
                "Focus on boss weak point",
                null,
                null,
                new ThumbnailAuditVideoContext(
                    "Shellsnapper Boss Fight Walkthrough",
                    1250,
                    "Boss fight tips",
                    false
                )
            ),
            userId
        );

        verify(youtubeIngestionService, never()).fetchVideoDetails(any(), any());
        assertThat(res.videoTitle()).isEqualTo("Shellsnapper Boss Fight Walkthrough");
        assertThat(res.analyzedWithVision()).isTrue();
        assertThat(res.overallScore()).isEqualTo(64);
        assertThat(res.updateRecommendations()).hasSize(2);
        assertThat(res.concepts()).hasSize(1);
        assertThat(res.concepts().get(0).overlayText()).isEqualTo("DON'T DO THIS");
    }

    @Test
    void mapsGeminiQuotaAndAvailabilityErrorsToActionableResponses() {
        assertGeminiFailure(
            new ClientException(429, "RESOURCE_EXHAUSTED", "daily quota exceeded"),
            HttpStatus.TOO_MANY_REQUESTS,
            "quota"
        );
        assertGeminiFailure(
            new ServerException(503, "UNAVAILABLE", "model is experiencing high demand"),
            HttpStatus.SERVICE_UNAVAILABLE,
            "temporarily unavailable"
        );
        assertGeminiFailure(
            new GenAiIOException("Failed to execute HTTP request", new IOException("Connection reset")),
            HttpStatus.BAD_GATEWAY,
            "connect"
        );
    }

    private void assertGeminiFailure(
        RuntimeException upstreamFailure,
        HttpStatus expectedStatus,
        String expectedMessage
    ) {
        ThumbnailStudioService service = new ThumbnailStudioService(
            props,
            settingsService,
            projectService,
            youtubeIngestionService,
            aiCacheService,
            objectMapper,
            (key, model, content, config) -> {
                throw upstreamFailure;
            },
            (key, prompt, ref, mime) -> Optional.empty(),
            vid -> Optional.empty()
        );

        assertThatThrownBy(() -> service.recommendThumbnails(
            new ThumbnailRecommendationRequest(
                null,
                "LvK_GMColPE",
                null,
                null,
                null,
                new ThumbnailAuditVideoContext("Shellsnapper Boss Fight", 1250, "Boss fight tips", false)
            ),
            userId
        )).isInstanceOfSatisfying(AiServiceException.class, ex -> {
            assertThat(ex.getStatus()).isEqualTo(expectedStatus);
            assertThat(ex.getMessage()).containsIgnoringCase(expectedMessage);
        });
    }

    @Test
    void generates1280x720PngCompositeFallbackWhenUpstreamImageModelUnavailable() throws Exception {
        ThumbnailStudioService service = new ThumbnailStudioService(
            props,
            settingsService,
            projectService,
            youtubeIngestionService,
            aiCacheService,
            objectMapper,
            (key, model, content, config) -> "{}",
            (key, prompt, ref, mime) -> Optional.empty(),
            vid -> Optional.empty()
        );

        GeneratedThumbnailImageResponse res = service.generateThumbnailImage(
            new GenerateThumbnailImageRequest(
                "LvK_GMColPE",
                "Shellsnapper Boss Fight",
                "High contrast boss arena glow",
                "ONE SHOT",
                "BOSS GUIDE",
                "#F59E0B",
                false
            ),
            userId
        );

        assertThat(res.width()).isEqualTo(1280);
        assertThat(res.height()).isEqualTo(720);
        assertThat(res.generatorEngine()).isEqualTo("STUDIO_HD_COMPOSITE");
        assertThat(res.imageDataUrl()).startsWith("data:image/png;base64,");

        byte[] pngBytes = Base64.getDecoder().decode(res.imageDataUrl().substring("data:image/png;base64,".length()));
        BufferedImage decoded = ImageIO.read(new ByteArrayInputStream(pngBytes));
        assertThat(decoded.getWidth()).isEqualTo(1280);
        assertThat(decoded.getHeight()).isEqualTo(720);
    }

    @Test
    void usesUpstreamGeminiImageBytesWhenAvailable() {
        byte[] fakePng = new byte[] {1, 2, 3, 4};
        ThumbnailStudioService service = new ThumbnailStudioService(
            props,
            settingsService,
            projectService,
            youtubeIngestionService,
            aiCacheService,
            objectMapper,
            (key, model, content, config) -> "{}",
            (key, prompt, ref, mime) -> Optional.of(new GeneratedImageBytes(fakePng, "image/png", "GEMINI_IMAGE", "gemini-2.5-flash-image")),
            vid -> Optional.empty()
        );

        GeneratedThumbnailImageResponse res = service.generateThumbnailImage(
            new GenerateThumbnailImageRequest(
                "LvK_GMColPE",
                "Shellsnapper Boss Fight",
                "Dramatic boss portrait",
                "BOSS TRAP",
                "NEW",
                "#F59E0B",
                false
            ),
            userId
        );

        assertThat(res.generatorEngine()).isEqualTo("GEMINI_IMAGE");
        assertThat(res.modelUsed()).isEqualTo("gemini-2.5-flash-image");
        assertThat(res.imageDataUrl()).isEqualTo("data:image/png;base64," + Base64.getEncoder().encodeToString(fakePng));
    }

    @Test
    void coversCacheHitReferenceCompositeAndValidationErrors() throws Exception {
        byte[] sampleFrame = ThumbnailStudioService.renderStudioCompositePng(
            null, "BASE", "RAW", new Color(20, 80, 140)
        );
        ThumbnailStudioService service = new ThumbnailStudioService(
            props,
            settingsService,
            projectService,
            youtubeIngestionService,
            aiCacheService,
            objectMapper,
            (key, model, content, config) -> "{not-valid-json",
            (key, prompt, ref, mime) -> Optional.empty(),
            vid -> Optional.of(new DownloadedThumbnail(sampleFrame, "image/png", "https://i.ytimg.com/vi/" + vid + "/hqdefault.jpg"))
        );

        String cachedPayload = """
            {
              "overallScore":82,
              "mobileLegibilityScore":85,
              "visualClutterScore":80,
              "focalContrastScore":84,
              "curiosityGapScore":79,
              "redundantTextWarnings":[],
              "updateRecommendations":["Keep punchy font"],
              "engagementBoosters":["Add arrow"],
              "summary":"Cached recommendation",
              "concepts":[]
            }
            """;
        when(aiCacheService.getCachedResponse("hash123")).thenReturn(Optional.of(cachedPayload));
        ThumbnailRecommendationResponse cached = service.recommendThumbnails(
            new ThumbnailRecommendationRequest(null, "LvK_GMColPE", "Focus", "Bold", null, null),
            userId
        );
        assertThat(cached.summary()).isEqualTo("Cached recommendation");

        // Cache miss with invalid JSON -> AiServiceException
        when(aiCacheService.getCachedResponse("hash123")).thenReturn(Optional.empty());
        assertThatThrownBy(() -> service.recommendThumbnails(
            new ThumbnailRecommendationRequest(null, "LvK_GMColPE", null, null, null, null),
            userId
        )).isInstanceOf(AiServiceException.class);

        // Composite generation using reference thumbnail bytes & invalid accent color fallback
        GeneratedThumbnailImageResponse composite = service.generateThumbnailImage(
            new GenerateThumbnailImageRequest(
                "LvK_GMColPE",
                "Very Long Boss Title That Wraps Cleanly Across Two Lines On Studio Canvas",
                "Dramatic boss portrait",
                "WOW",
                "LIVE",
                "not-hex",
                true
            ),
            userId
        );
        assertThat(composite.generatorEngine()).isEqualTo("STUDIO_HD_COMPOSITE");

        assertThatThrownBy(() -> service.generateThumbnailImage(
            new GenerateThumbnailImageRequest("bad!", "Title", "Prompt", null, null, null, false),
            userId
        )).isInstanceOf(BadRequestException.class);
        assertThatThrownBy(() -> service.generateThumbnailImage(
            new GenerateThumbnailImageRequest(null, "Title", "Prompt", null, null, null, false),
            userId
        )).isInstanceOf(BadRequestException.class);

        // Text-only recommendation fallback when thumbnail download is empty & channel is null, plus exception fallback in image gen
        when(projectService.getPrimaryChannelWorkspace(userId)).thenReturn(null);
        ThumbnailStudioService fallbackService = new ThumbnailStudioService(
            props,
            settingsService,
            projectService,
            youtubeIngestionService,
            aiCacheService,
            objectMapper,
            (key, model, content, config) -> cachedPayload,
            (key, prompt, ref, mime) -> {
                throw new RuntimeException("image model overloaded");
            },
            vid -> Optional.empty()
        );
        ThumbnailRecommendationResponse textOnly = fallbackService.recommendThumbnails(
            new ThumbnailRecommendationRequest(null, "LvK_GMColPE", null, "Crisp", "gemini-4-hydrogen", null),
            userId
        );
        assertThat(textOnly.analyzedWithVision()).isFalse();

        GeneratedThumbnailImageResponse fallbackImg = fallbackService.generateThumbnailImage(
            new GenerateThumbnailImageRequest("LvK_GMColPE", "Title", "Hero frame", null, null, "#10B981", true),
            userId
        );
        assertThat(fallbackImg.generatorEngine()).isEqualTo("STUDIO_HD_COMPOSITE");

        // Portrait 360x640 image covers tall-source branch of drawCoverImage + 3-line wrapping
        BufferedImage portrait = new BufferedImage(360, 640, BufferedImage.TYPE_INT_RGB);
        java.io.ByteArrayOutputStream pOut = new java.io.ByteArrayOutputStream();
        ImageIO.write(portrait, "png", pOut);
        byte[] portraitComposite = ThumbnailStudioService.renderStudioCompositePng(
            pOut.toByteArray(),
            "EXTREMELY DRAMATIC MULTI LINE HEADLINE FOR MOBILE THUMBNAIL CLICKTHROUGH",
            "",
            new Color(239, 68, 68)
        );
        assertThat(portraitComposite.length).isGreaterThan(1000);
    }
}
