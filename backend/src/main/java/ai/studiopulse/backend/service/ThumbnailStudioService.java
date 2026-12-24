package ai.studiopulse.backend.service;

import ai.studiopulse.backend.config.AppProperties;
import ai.studiopulse.backend.dto.GenerationDtos.ChannelVideoDto;
import ai.studiopulse.backend.dto.ProjectDtos.ProjectResponse;
import ai.studiopulse.backend.dto.ThumbnailStudioDtos.GenerateThumbnailImageRequest;
import ai.studiopulse.backend.dto.ThumbnailStudioDtos.GeneratedThumbnailImageResponse;
import ai.studiopulse.backend.dto.ThumbnailStudioDtos.ThumbnailAuditVideoContext;
import ai.studiopulse.backend.dto.ThumbnailStudioDtos.ThumbnailConceptDto;
import ai.studiopulse.backend.dto.ThumbnailStudioDtos.ThumbnailRecommendationRequest;
import ai.studiopulse.backend.dto.ThumbnailStudioDtos.ThumbnailRecommendationResponse;
import ai.studiopulse.backend.exception.AiServiceException;
import ai.studiopulse.backend.exception.BadRequestException;
import ai.studiopulse.backend.security.UploadSecurityValidator;
import ai.studiopulse.backend.service.SettingsService.ResolvedApiKey;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.google.genai.Client;
import com.google.genai.errors.ApiException;
import com.google.genai.errors.GenAiIOException;
import com.google.genai.types.Blob;
import com.google.genai.types.Content;
import com.google.genai.types.GenerateContentConfig;
import com.google.genai.types.GenerateContentResponse;
import com.google.genai.types.HttpOptions;
import com.google.genai.types.HttpRetryOptions;
import com.google.genai.types.ImageConfig;
import com.google.genai.types.Part;
import com.google.genai.types.Schema;
import com.google.genai.types.Type;
import jakarta.annotation.PreDestroy;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

import javax.imageio.ImageIO;
import java.awt.Color;
import java.awt.Font;
import java.awt.FontMetrics;
import java.awt.GradientPaint;
import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.awt.geom.RoundRectangle2D;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Base64;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.TimeUnit;

@Slf4j
@Service
public class ThumbnailStudioService {

    private static final List<String> GEMINI_IMAGE_MODELS = List.of(
        "gemini-2.5-flash-image",
        "gemini-2.0-flash-preview-image-generation"
    );

    private final AppProperties appProperties;
    private final SettingsService settingsService;
    private final ProjectService projectService;
    private final YoutubeIngestionService youtubeIngestionService;
    private final AiCacheService aiCacheService;
    private final ObjectMapper objectMapper;
    private final VisionCaller visionCaller;
    private final ImageGeneratorCaller imageGeneratorCaller;
    private final ThumbnailDownloader thumbnailDownloader;

    private final Map<String, Client> clientCache = new ConcurrentHashMap<>();

    public interface VisionCaller {
        String generateRecommendationJson(String apiKey, String model, Content content, GenerateContentConfig config);
    }

    public interface ImageGeneratorCaller {
        Optional<GeneratedImageBytes> generate(
            String apiKey,
            String prompt,
            byte[] referenceImageBytes,
            String referenceMimeType
        );
    }

    public interface ThumbnailDownloader {
        Optional<DownloadedThumbnail> download(String videoId);
    }

    public record DownloadedThumbnail(byte[] bytes, String mimeType, String sourceUrl) {}

    public record GeneratedImageBytes(byte[] bytes, String mimeType, String engine, String modelUsed) {}

    private record RecommendationPayload(
        int overallScore,
        int mobileLegibilityScore,
        int visualClutterScore,
        int focalContrastScore,
        int curiosityGapScore,
        List<String> redundantTextWarnings,
        List<String> updateRecommendations,
        List<String> engagementBoosters,
        String summary,
        List<ThumbnailConceptDto> concepts
    ) {}

    @Autowired
    public ThumbnailStudioService(
        AppProperties appProperties,
        SettingsService settingsService,
        ProjectService projectService,
        YoutubeIngestionService youtubeIngestionService,
        AiCacheService aiCacheService,
        ObjectMapper objectMapper
    ) {
        this(appProperties, settingsService, projectService, youtubeIngestionService, aiCacheService, objectMapper, null, null, null);
    }

    ThumbnailStudioService(
        AppProperties appProperties,
        SettingsService settingsService,
        ProjectService projectService,
        YoutubeIngestionService youtubeIngestionService,
        AiCacheService aiCacheService,
        ObjectMapper objectMapper,
        VisionCaller customVisionCaller,
        ImageGeneratorCaller customImageGeneratorCaller,
        ThumbnailDownloader customDownloader
    ) {
        this.appProperties = appProperties;
        this.settingsService = settingsService;
        this.projectService = projectService;
        this.youtubeIngestionService = youtubeIngestionService;
        this.aiCacheService = aiCacheService;
        this.objectMapper = objectMapper;
        this.visionCaller = customVisionCaller != null ? customVisionCaller : new SdkVisionCaller();
        this.imageGeneratorCaller = customImageGeneratorCaller != null ? customImageGeneratorCaller : new SdkImageGeneratorCaller();
        this.thumbnailDownloader = customDownloader != null ? customDownloader : new YoutubeThumbnailDownloader();
    }

    public ThumbnailRecommendationResponse recommendThumbnails(
        ThumbnailRecommendationRequest request,
        UUID userId
    ) {
        long startedAt = System.nanoTime();
        String videoId = validateVideoId(request.videoId());
        ProjectResponse channel = projectService.getPrimaryChannelWorkspace(userId);
        String channelUrl = channel != null ? channel.youtubeUrl() : null;
        if (request.projectId() != null) {
            var owned = projectService.requireOwnedProject(request.projectId(), userId);
            if (owned.getYoutubeUrl() != null && !owned.getYoutubeUrl().isBlank()) {
                channelUrl = owned.getYoutubeUrl();
            }
        }

        ChannelVideoDto video = request.videoContext() != null
            ? toChannelVideo(videoId, request.videoContext())
            : youtubeIngestionService.fetchVideoDetails(videoId, channelUrl);
        Optional<DownloadedThumbnail> downloaded = thumbnailDownloader.download(videoId);
        String currentThumbUrl = downloaded.map(DownloadedThumbnail::sourceUrl)
            .orElse("https://i.ytimg.com/vi/" + videoId + "/hqdefault.jpg");

        String thumbDigest = downloaded.map(d -> sha256Hex(d.bytes())).orElse("no-image");
        String tone = hasText(request.tone()) ? request.tone().trim()
            : (channel != null && hasText(channel.defaultTone()) ? channel.defaultTone() : "Hype, Entertaining & Gamer-Native");
        String model = hasText(request.model()) ? request.model().trim() : getReasoningModel();
        String focus = hasText(request.customFocus()) ? request.customFocus().trim() : "";

        String cacheKey = aiCacheService.computeHash(
            userId,
            videoId + "|" + thumbDigest + "|" + video.title() + "|" + focus,
            "THUMBNAIL_RECOMMENDATIONS_V1",
            model,
            tone
        );

        Optional<String> cached = aiCacheService.getCachedResponse(cacheKey);
        if (cached.isPresent()) {
            RecommendationPayload payload = parsePayload(cached.get());
            long latencyMs = TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - startedAt);
            return toResponse(videoId, video.title(), currentThumbUrl, downloaded.isPresent(), payload, model, latencyMs);
        }

        ResolvedApiKey resolvedKey = settingsService.resolveKeyForExecution(userId, true);

        String systemPrompt = """
            You are StudioPulse AI's YouTube Thumbnail Packaging Director and CTR Growth Strategist.
            Inspect the video's current thumbnail image (if attached) alongside the video title and description.
            Your goal is to tell the creator EXACTLY what to update on their thumbnail and propose 4 high-converting
            new thumbnail concepts engineered to maximize Click-Through Rate (CTR) and viewer engagement (likes/comments).
            Rules:
            - Never suggest putting the exact video title word-for-word onto the thumbnail! Keep overlayText to 2-4 high-impact words.
            - Flag any redundant text repeated verbatim between thumbnail and title inside redundantTextWarnings.
            - Give concrete, actionable visual edits in updateRecommendations (subject framing, brightness/contrast, color separation, facial/action focal point, removing clutter).
            - Give 3 engagementBoosters (psychological curiosity gap, visual before/after, stakes/challenge framing) tied to viewer comments/clicks.
            - Provide 4 distinct ThumbnailConceptDto items with vivid 16:9 imagePrompt descriptions suitable for AI image generation, hex accentColorHex (e.g. #F59E0B), colorPaletteHex, short overlayText, and short badgeText.
            Return ONLY valid JSON matching the schema.
            """;

        String userPrompt = """
            Video ID: %s
            Video Title: %s
            Target Tone: %s
            Current Views: %d | Format: %s
            Video Description Snippet: %s
            Creator Focus / Request: %s
            """.formatted(
            videoId,
            video.title(),
            tone,
            video.views(),
            video.shortVideo() ? "YouTube Short" : "Long-Form Video",
            hasText(video.descriptionSnippet()) ? video.descriptionSnippet() : "(No description)",
            hasText(focus) ? focus : "Maximize CTR, mobile legibility, and curiosity gap for higher views & engagement"
        );

        List<Part> parts = new ArrayList<>();
        downloaded.ifPresent(d -> parts.add(Part.fromBytes(d.bytes(), d.mimeType())));
        parts.add(Part.fromText(userPrompt));

        GenerateContentConfig config = GenerateContentConfig.builder()
            .systemInstruction(Content.fromParts(Part.fromText(systemPrompt)))
            .responseMimeType("application/json")
            .responseSchema(buildRecommendationSchema())
            .temperature(0.4f)
            .build();

        String jsonText;
        try {
            jsonText = visionCaller.generateRecommendationJson(
                resolvedKey.apiKey(),
                model,
                Content.fromParts(parts.toArray(Part[]::new)),
                config
            );
        } catch (ApiException ex) {
            log.warn("Gemini thumbnail audit failed with upstream status {} ({})", ex.code(), ex.status());
            throw mapGeminiApiException(ex);
        } catch (GenAiIOException ex) {
            log.warn("Gemini thumbnail audit request failed before receiving a response", ex);
            throw new AiServiceException(
                HttpStatus.BAD_GATEWAY,
                "Gemini Connection Error",
                "Could not connect to Gemini for the thumbnail audit. Check the connection and try again.",
                ex
            );
        }

        RecommendationPayload payload = parsePayload(jsonText);
        aiCacheService.cacheResponse(cacheKey, writeJson(payload));
        long latencyMs = TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - startedAt);

        return toResponse(videoId, video.title(), currentThumbUrl, downloaded.isPresent(), payload, model, latencyMs);
    }

    private static ChannelVideoDto toChannelVideo(String videoId, ThumbnailAuditVideoContext context) {
        String title = context.title().trim();
        return new ChannelVideoDto(
            videoId,
            title,
            "https://www.youtube.com/watch?v=" + videoId,
            "https://i.ytimg.com/vi/" + videoId + "/hqdefault.jpg",
            "",
            context.views(),
            0.0,
            0L,
            context.descriptionSnippet(),
            context.shortVideo(),
            title.length()
        );
    }

    private static AiServiceException mapGeminiApiException(ApiException ex) {
        if (ex.code() == 429) {
            return new AiServiceException(
                HttpStatus.TOO_MANY_REQUESTS,
                "Gemini Quota Exceeded",
                "Gemini's quota for the selected model is exhausted. Check the API key's quota and billing, or retry after the quota resets.",
                ex
            );
        }
        if (ex.code() >= 500 && ex.code() < 600) {
            return new AiServiceException(
                HttpStatus.SERVICE_UNAVAILABLE,
                "Gemini Temporarily Unavailable",
                "Gemini is temporarily unavailable or experiencing high demand. Please wait a moment and try again.",
                ex
            );
        }
        return new AiServiceException(
            HttpStatus.BAD_GATEWAY,
            "Gemini Request Failed",
            "Gemini could not process the thumbnail audit. Check the selected model and API key access, then try again.",
            ex
        );
    }

    public GeneratedThumbnailImageResponse generateThumbnailImage(
        GenerateThumbnailImageRequest request,
        UUID userId
    ) {
        String videoId = validateVideoId(request.videoId());
        ResolvedApiKey resolvedKey = settingsService.resolveKeyForExecution(userId, true);

        Optional<DownloadedThumbnail> referenceThumb = thumbnailDownloader.download(videoId);
        byte[] refBytes = request.useCurrentThumbnailReference()
            ? referenceThumb.map(DownloadedThumbnail::bytes).orElse(null)
            : null;
        String refMime = referenceThumb.map(DownloadedThumbnail::mimeType).orElse("image/jpeg");

        StringBuilder fullPrompt = new StringBuilder();
        fullPrompt.append("High-CTR 16:9 YouTube thumbnail artwork (1280x720), cinematic high-contrast lighting, sharp foreground subject, shallow depth of field, clean mobile-readable composition. ");
        if (hasText(request.videoTitle())) {
            fullPrompt.append("Video topic context: ").append(request.videoTitle().trim()).append(". ");
        }
        fullPrompt.append("Scene direction: ").append(request.prompt().trim());
        if (hasText(request.overlayText())) {
            fullPrompt.append(". Bold punchy 3D sans-serif text reading \"").append(request.overlayText().trim()).append("\" positioned cleanly with strong dark drop shadow and high contrast.");
        }
        if (hasText(request.badgeText())) {
            fullPrompt.append(" Small glowing corner tag reading \"").append(request.badgeText().trim()).append("\".");
        }

        Optional<GeneratedImageBytes> upstream = Optional.empty();
        try {
            upstream = imageGeneratorCaller.generate(
                resolvedKey.apiKey(),
                fullPrompt.toString(),
                refBytes,
                refMime
            );
        } catch (Exception ex) {
            log.warn("Upstream AI image generation fell back to HD Studio composite: {}", ex.getClass().getSimpleName());
        }

        if (upstream.isPresent()) {
            GeneratedImageBytes img = upstream.get();
            String dataUrl = "data:" + img.mimeType() + ";base64," + Base64.getEncoder().encodeToString(img.bytes());
            return new GeneratedThumbnailImageResponse(
                videoId,
                dataUrl,
                img.mimeType(),
                1280,
                720,
                img.engine(),
                img.modelUsed(),
                "Generated directly by " + img.modelUsed() + " in 16:9 widescreen format."
            );
        }

        byte[] compositePng = renderStudioCompositePng(
            referenceThumb.map(DownloadedThumbnail::bytes).orElse(null),
            hasText(request.overlayText()) ? request.overlayText().trim() : (hasText(request.videoTitle()) ? request.videoTitle().trim() : "WATCH THIS"),
            hasText(request.badgeText()) ? request.badgeText().trim() : "CTR UPGRADE",
            parseHexColor(request.accentColorHex(), new Color(245, 158, 11))
        );
        String dataUrl = "data:image/png;base64," + Base64.getEncoder().encodeToString(compositePng);
        return new GeneratedThumbnailImageResponse(
            videoId,
            dataUrl,
            "image/png",
            1280,
            720,
            "STUDIO_HD_COMPOSITE",
            "studiopulse-hd-1280x720",
            "Rendered as a 1280x720 HD Studio Composite from your video frame because your Gemini key did not return raw image bytes from Imagen/Flash-Image. You can download this PNG or customize text below."
        );
    }

    static byte[] renderStudioCompositePng(
        byte[] baseImageBytes,
        String overlayText,
        String badgeText,
        Color accentColor
    ) {
        final int width = 1280;
        final int height = 720;

        BufferedImage canvas = new BufferedImage(width, height, BufferedImage.TYPE_INT_ARGB);
        Graphics2D g = canvas.createGraphics();
        try {
            g.setRenderingHint(RenderingHints.KEY_ANTIALIASING, RenderingHints.VALUE_ANTIALIAS_ON);
            g.setRenderingHint(RenderingHints.KEY_TEXT_ANTIALIASING, RenderingHints.VALUE_TEXT_ANTIALIAS_ON);
            g.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BILINEAR);

            BufferedImage source = null;
            if (baseImageBytes != null && baseImageBytes.length > 0) {
                try {
                    source = ImageIO.read(new ByteArrayInputStream(baseImageBytes));
                } catch (Exception ignored) {
                    source = null;
                }
            }

            if (source != null) {
                drawCoverImage(g, source, width, height);
            } else {
                GradientPaint bg = new GradientPaint(0, 0, new Color(18, 25, 34), width, height, new Color(36, 48, 63));
                g.setPaint(bg);
                g.fillRect(0, 0, width, height);
            }

            // Left dark vignette so high-contrast overlay text pops on mobile & desktop
            GradientPaint vignette = new GradientPaint(
                0, 0, new Color(10, 14, 20, 220),
                (float) (width * 0.72), 0, new Color(10, 14, 20, 35)
            );
            g.setPaint(vignette);
            g.fillRect(0, 0, width, height);

            // Bottom subtle rim
            GradientPaint bottomShadow = new GradientPaint(
                0, (float) (height * 0.65), new Color(8, 12, 18, 0),
                0, height, new Color(8, 12, 18, 195)
            );
            g.setPaint(bottomShadow);
            g.fillRect(0, (int) (height * 0.65), width, height);

            // Outer glowing accent bar
            g.setColor(accentColor);
            g.fillRect(0, 0, 16, height);

            // Top-left Badge Pill
            if (hasText(badgeText)) {
                String upperBadge = badgeText.toUpperCase(Locale.ROOT);
                Font badgeFont = new Font("SansSerif", Font.BOLD, 34);
                g.setFont(badgeFont);
                FontMetrics fm = g.getFontMetrics();
                int padX = 28;
                int bw = Math.min(width - 140, fm.stringWidth(upperBadge) + padX * 2);
                int bh = 62;
                int bx = 64;
                int by = 64;

                g.setColor(new Color(0, 0, 0, 160));
                g.fill(new RoundRectangle2D.Float(bx + 4, by + 6, bw, bh, 22, 22));
                g.setColor(accentColor);
                g.fill(new RoundRectangle2D.Float(bx, by, bw, bh, 22, 22));

                g.setColor(new Color(16, 20, 26));
                g.drawString(upperBadge, bx + padX, by + 43);
            }

            // Main Bold Hook Headline (wrapped up to 3 lines)
            String upperHook = overlayText.toUpperCase(Locale.ROOT);
            Font headlineFont = new Font("SansSerif", Font.BOLD, 98);
            g.setFont(headlineFont);
            FontMetrics hfm = g.getFontMetrics();
            List<String> lines = wrapText(upperHook, hfm, 720, 3);

            int startY = height - 90 - ((lines.size() - 1) * 112);
            for (int i = 0; i < lines.size(); i++) {
                String line = lines.get(i);
                int y = startY + (i * 112);

                // Heavy drop shadow for crisp legibility at small mobile sizes
                g.setColor(new Color(0, 0, 0, 225));
                g.drawString(line, 70, y + 7);
                g.setColor(i == 0 ? Color.WHITE : accentColor);
                g.drawString(line, 64, y);
            }

            ByteArrayOutputStream baos = new ByteArrayOutputStream();
            ImageIO.write(canvas, "png", baos);
            return baos.toByteArray();
        } catch (Exception ex) {
            throw new AiServiceException(
                HttpStatus.INTERNAL_SERVER_ERROR,
                "Thumbnail Render Failed",
                "Failed to render 1280x720 thumbnail composite: " + ex.getMessage(),
                ex
            );
        } finally {
            g.dispose();
        }
    }

    private static void drawCoverImage(Graphics2D g, BufferedImage src, int targetW, int targetH) {
        double scale = Math.max((double) targetW / src.getWidth(), (double) targetH / src.getHeight());
        int drawW = (int) Math.round(src.getWidth() * scale);
        int drawH = (int) Math.round(src.getHeight() * scale);
        int x = (targetW - drawW) / 2;
        int y = (targetH - drawH) / 2;
        g.drawImage(src, x, y, drawW, drawH, null);
    }

    private static List<String> wrapText(String text, FontMetrics fm, int maxWidth, int maxLines) {
        List<String> lines = new ArrayList<>();
        StringBuilder current = new StringBuilder();
        for (String word : text.split("\\s+")) {
            if (word.isBlank()) continue;
            String candidate = current.isEmpty() ? word : current + " " + word;
            if (fm.stringWidth(candidate) <= maxWidth) {
                current.setLength(0);
                current.append(candidate);
            } else {
                if (!current.isEmpty()) {
                    lines.add(current.toString());
                    if (lines.size() >= maxLines) break;
                }
                current.setLength(0);
                current.append(word);
            }
        }
        if (!current.isEmpty() && lines.size() < maxLines) {
            lines.add(current.toString());
        }
        if (lines.isEmpty()) {
            lines.add("WATCH NOW");
        }
        return lines;
    }

    private static Color parseHexColor(String hex, Color fallback) {
        if (!hasText(hex)) return fallback;
        String clean = hex.trim().replace("#", "");
        if (clean.length() != 6) return fallback;
        try {
            return new Color(Integer.parseInt(clean, 16));
        } catch (NumberFormatException ex) {
            return fallback;
        }
    }

    private ThumbnailRecommendationResponse toResponse(
        String videoId,
        String videoTitle,
        String currentThumbnailUrl,
        boolean analyzedWithVision,
        RecommendationPayload p,
        String modelUsed,
        long latencyMs
    ) {
        return new ThumbnailRecommendationResponse(
            videoId,
            videoTitle,
            currentThumbnailUrl,
            analyzedWithVision,
            p.overallScore(),
            p.mobileLegibilityScore(),
            p.visualClutterScore(),
            p.focalContrastScore(),
            p.curiosityGapScore(),
            p.redundantTextWarnings() != null ? p.redundantTextWarnings() : List.of(),
            p.updateRecommendations() != null ? p.updateRecommendations() : List.of(),
            p.engagementBoosters() != null ? p.engagementBoosters() : List.of(),
            p.summary() != null ? p.summary() : "",
            p.concepts() != null ? p.concepts() : List.of(),
            modelUsed,
            latencyMs
        );
    }

    private Schema buildRecommendationSchema() {
        Schema conceptSchema = Schema.builder()
            .type(Type.Known.OBJECT)
            .properties(Map.of(
                "conceptName", Schema.builder().type(Type.Known.STRING).build(),
                "overlayText", Schema.builder().type(Type.Known.STRING).build(),
                "badgeText", Schema.builder().type(Type.Known.STRING).build(),
                "focalSubject", Schema.builder().type(Type.Known.STRING).build(),
                "colorPaletteHex", Schema.builder().type(Type.Known.STRING).build(),
                "accentColorHex", Schema.builder().type(Type.Known.STRING).build(),
                "compositionGuide", Schema.builder().type(Type.Known.STRING).build(),
                "engagementRationale", Schema.builder().type(Type.Known.STRING).build(),
                "imagePrompt", Schema.builder().type(Type.Known.STRING).build()
            ))
            .required(List.of(
                "conceptName", "overlayText", "badgeText", "focalSubject",
                "colorPaletteHex", "accentColorHex", "compositionGuide",
                "engagementRationale", "imagePrompt"
            ))
            .build();

        Map<String, Schema> props = new LinkedHashMap<>();
        props.put("overallScore", Schema.builder().type(Type.Known.INTEGER).build());
        props.put("mobileLegibilityScore", Schema.builder().type(Type.Known.INTEGER).build());
        props.put("visualClutterScore", Schema.builder().type(Type.Known.INTEGER).build());
        props.put("focalContrastScore", Schema.builder().type(Type.Known.INTEGER).build());
        props.put("curiosityGapScore", Schema.builder().type(Type.Known.INTEGER).build());
        props.put("redundantTextWarnings", Schema.builder().type(Type.Known.ARRAY).items(Schema.builder().type(Type.Known.STRING).build()).build());
        props.put("updateRecommendations", Schema.builder().type(Type.Known.ARRAY).items(Schema.builder().type(Type.Known.STRING).build()).build());
        props.put("engagementBoosters", Schema.builder().type(Type.Known.ARRAY).items(Schema.builder().type(Type.Known.STRING).build()).build());
        props.put("summary", Schema.builder().type(Type.Known.STRING).build());
        props.put("concepts", Schema.builder().type(Type.Known.ARRAY).items(conceptSchema).build());

        return Schema.builder()
            .type(Type.Known.OBJECT)
            .properties(props)
            .required(List.of(
                "overallScore", "mobileLegibilityScore", "visualClutterScore",
                "focalContrastScore", "curiosityGapScore", "redundantTextWarnings",
                "updateRecommendations", "engagementBoosters", "summary", "concepts"
            ))
            .build();
    }

    private Client getClient(String apiKey) {
        String keyHash = sha256Hex(apiKey.getBytes(StandardCharsets.UTF_8));
        return clientCache.computeIfAbsent(keyHash, ignored -> {
            HttpOptions httpOptions = HttpOptions.builder()
                .timeout(Math.max(appProperties.getGemini().getTimeoutMs(), 60_000))
                .retryOptions(HttpRetryOptions.builder().attempts(1).build())
                .build();
            return Client.builder()
                .apiKey(apiKey)
                .httpOptions(httpOptions)
                .build();
        });
    }

    private RecommendationPayload parsePayload(String json) {
        if (!hasText(json)) {
            throw new AiServiceException(
                HttpStatus.BAD_GATEWAY,
                "Empty Gemini Response",
                "Gemini returned an empty thumbnail recommendation response."
            );
        }
        try {
            return objectMapper.readValue(json, RecommendationPayload.class);
        } catch (JsonProcessingException ex) {
            throw new AiServiceException(
                HttpStatus.BAD_GATEWAY,
                "Invalid Thumbnail JSON Output",
                "Gemini returned malformed JSON for thumbnail recommendations.",
                ex
            );
        }
    }

    private String writeJson(Object val) {
        try {
            return objectMapper.writeValueAsString(val);
        } catch (JsonProcessingException ex) {
            throw new IllegalStateException("Failed to serialize thumbnail recommendations", ex);
        }
    }

    private String getReasoningModel() {
        return hasText(appProperties.getGemini().getPrimaryModel())
            ? appProperties.getGemini().getPrimaryModel().trim()
            : AiOrchestratorService.MODEL_PRIMARY;
    }

    private static String validateVideoId(String videoId) {
        if (videoId == null || !videoId.trim().matches("^[A-Za-z0-9_-]{6,15}$")) {
            throw new BadRequestException("Invalid YouTube video ID");
        }
        return videoId.trim();
    }

    private static String sha256Hex(byte[] bytes) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));
        } catch (Exception ex) {
            return Base64.getEncoder().encodeToString(bytes);
        }
    }

    private static boolean hasText(String s) {
        return s != null && !s.isBlank();
    }

    @PreDestroy
    void closeClients() {
        clientCache.values().forEach(client -> {
            try {
                client.close();
            } catch (Exception ex) {
                log.debug("Error closing thumbnail Gemini Client: {}", ex.getClass().getSimpleName());
            }
        });
        clientCache.clear();
    }

    private final class SdkVisionCaller implements VisionCaller {
        @Override
        public String generateRecommendationJson(
            String apiKey,
            String model,
            Content content,
            GenerateContentConfig config
        ) {
            Client client = getClient(apiKey);
            GenerateContentResponse response = client.models.generateContent(model, content, config);
            return response.text();
        }
    }

    private final class SdkImageGeneratorCaller implements ImageGeneratorCaller {
        @Override
        public Optional<GeneratedImageBytes> generate(
            String apiKey,
            String prompt,
            byte[] referenceImageBytes,
            String referenceMimeType
        ) {
            Client client = getClient(apiKey);

            // Try Gemini native image generation models via generateContent (IMAGE + TEXT)
            for (String imageModel : GEMINI_IMAGE_MODELS) {
                try {
                    List<Part> parts = new ArrayList<>();
                    if (referenceImageBytes != null && referenceImageBytes.length > 0) {
                        parts.add(Part.fromBytes(referenceImageBytes, referenceMimeType));
                        parts.add(Part.fromText("Use this video frame as visual inspiration and transform it into a dramatically higher-CTR 16:9 YouTube thumbnail: " + prompt));
                    } else {
                        parts.add(Part.fromText(prompt));
                    }

                    GenerateContentConfig contentConfig = GenerateContentConfig.builder()
                        .responseModalities("IMAGE", "TEXT")
                        .imageConfig(ImageConfig.builder().aspectRatio("16:9").build())
                        .build();

                    GenerateContentResponse res = client.models.generateContent(
                        imageModel,
                        Content.fromParts(parts.toArray(Part[]::new)),
                        contentConfig
                    );

                    for (Part part : res.parts()) {
                        Optional<Blob> inline = part.inlineData();
                        if (inline.isPresent() && inline.get().data().isPresent()) {
                            byte[] bytes = inline.get().data().get();
                            String mime = inline.get().mimeType().orElse("image/png");
                            if (bytes.length > 0) {
                                return Optional.of(new GeneratedImageBytes(bytes, mime, "GEMINI_IMAGE", imageModel));
                            }
                        }
                    }
                } catch (Exception ex) {
                    log.debug("Gemini image model {} skipped: {}", imageModel, ex.getClass().getSimpleName());
                }
            }

            return Optional.empty();
        }
    }

    private static final class YoutubeThumbnailDownloader implements ThumbnailDownloader {
        private final HttpClient httpClient = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(4))
            .followRedirects(HttpClient.Redirect.NEVER)
            .build();

        @Override
        public Optional<DownloadedThumbnail> download(String videoId) {
            if (videoId == null || !videoId.matches("^[A-Za-z0-9_-]{6,15}$")) {
                return Optional.empty();
            }
            List<String> candidates = List.of(
                "https://i.ytimg.com/vi/" + videoId + "/maxresdefault.jpg",
                "https://i.ytimg.com/vi/" + videoId + "/hqdefault.jpg"
            );
            for (String url : candidates) {
                try {
                    URI safeUri = UploadSecurityValidator.validateAllowedRemoteUri(url, java.util.Set.of("ytimg.com"), true);
                    HttpRequest req = HttpRequest.newBuilder()
                        .uri(safeUri)
                        .timeout(Duration.ofSeconds(5))
                        .GET()
                        .build();
                    HttpResponse<byte[]> res = httpClient.send(req, HttpResponse.BodyHandlers.ofByteArray());
                    if (res.statusCode() == 200 && res.body() != null && res.body().length > 1024
                        && res.body().length <= UploadSecurityValidator.MAX_CRITIQUE_IMAGE_BYTES) {
                        String mime = UploadSecurityValidator.validateImagePayload(
                            res.body(),
                            null,
                            UploadSecurityValidator.MAX_CRITIQUE_IMAGE_BYTES,
                            true
                        );
                        return Optional.of(new DownloadedThumbnail(res.body(), mime, url));
                    }
                } catch (Exception ignored) {
                    // Try fallback resolution
                }
            }
            return Optional.empty();
        }
    }
}
