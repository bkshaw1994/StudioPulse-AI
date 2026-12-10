package ai.studiopulse.backend.service;

import ai.studiopulse.backend.config.AppProperties;
import ai.studiopulse.backend.dto.GenerationDtos.ChannelVideoDto;
import ai.studiopulse.backend.dto.ProjectDtos.ProjectResponse;
import ai.studiopulse.backend.dto.ThumbnailStudioDtos.GenerateThumbnailImageRequest;
import ai.studiopulse.backend.dto.ThumbnailStudioDtos.GeneratedThumbnailImageResponse;
import ai.studiopulse.backend.dto.ThumbnailStudioDtos.ThumbnailRecommendationRequest;
import ai.studiopulse.backend.dto.ThumbnailStudioDtos.ThumbnailRecommendationResponse;
import ai.studiopulse.backend.entity.SourceType;
import ai.studiopulse.backend.service.SettingsService.ResolvedApiKey;
import ai.studiopulse.backend.service.ThumbnailStudioService.DownloadedThumbnail;
import ai.studiopulse.backend.service.ThumbnailStudioService.GeneratedImageBytes;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;

import javax.imageio.ImageIO;
import java.awt.Color;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.Base64;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.eq;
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
        when(aiCacheService.computeHash(any(), any(), any(), any())).thenReturn("hash123");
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
            new ThumbnailRecommendationRequest(null, "LvK_GMColPE", "Focus on boss weak point", null, null),
            userId
        );

        assertThat(res.analyzedWithVision()).isTrue();
        assertThat(res.overallScore()).isEqualTo(64);
        assertThat(res.updateRecommendations()).hasSize(2);
        assertThat(res.concepts()).hasSize(1);
        assertThat(res.concepts().get(0).overlayText()).isEqualTo("DON'T DO THIS");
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
}
