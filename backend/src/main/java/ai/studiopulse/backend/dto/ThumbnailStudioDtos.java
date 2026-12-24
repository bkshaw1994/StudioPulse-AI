package ai.studiopulse.backend.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.PositiveOrZero;
import jakarta.validation.constraints.Size;

import java.util.List;
import java.util.UUID;

public final class ThumbnailStudioDtos {

    private ThumbnailStudioDtos() {}

    public record ThumbnailRecommendationRequest(
        UUID projectId,

        @NotBlank(message = "YouTube video ID is required")
        @Size(max = 32, message = "Video ID is invalid")
        String videoId,

        @Size(max = 500, message = "Custom focus must not exceed 500 characters")
        String customFocus,

        @Size(max = 80, message = "Tone must not exceed 80 characters")
        String tone,

        @Size(max = 64, message = "Model identifier must not exceed 64 characters")
        String model,

        @Valid ThumbnailAuditVideoContext videoContext
    ) {}

    public record ThumbnailAuditVideoContext(
        @NotBlank(message = "Video title is required")
        @Size(max = 500, message = "Video title must not exceed 500 characters")
        String title,

        @PositiveOrZero(message = "Video views must not be negative")
        long views,

        @Size(max = 2000, message = "Video description must not exceed 2000 characters")
        String descriptionSnippet,

        boolean shortVideo
    ) {}

    public record ThumbnailConceptDto(
        String conceptName,
        String overlayText,
        String badgeText,
        String focalSubject,
        String colorPaletteHex,
        String accentColorHex,
        String compositionGuide,
        String engagementRationale,
        String imagePrompt
    ) {}

    public record ThumbnailRecommendationResponse(
        String videoId,
        String videoTitle,
        String currentThumbnailUrl,
        boolean analyzedWithVision,
        int overallScore,
        int mobileLegibilityScore,
        int visualClutterScore,
        int focalContrastScore,
        int curiosityGapScore,
        List<String> redundantTextWarnings,
        List<String> updateRecommendations,
        List<String> engagementBoosters,
        String summary,
        List<ThumbnailConceptDto> concepts,
        String modelUsed,
        long latencyMs
    ) {}

    public record GenerateThumbnailImageRequest(
        @NotBlank(message = "YouTube video ID is required")
        @Size(max = 32, message = "Video ID is invalid")
        String videoId,

        @Size(max = 160)
        String videoTitle,

        @NotBlank(message = "Image generation prompt is required")
        @Size(max = 2000, message = "Prompt must not exceed 2000 characters")
        String prompt,

        @Size(max = 48, message = "Overlay text should be concise (<= 48 chars)")
        String overlayText,

        @Size(max = 32)
        String badgeText,

        @Size(max = 16)
        String accentColorHex,

        boolean useCurrentThumbnailReference
    ) {}

    public record GeneratedThumbnailImageResponse(
        String videoId,
        String imageDataUrl,
        String mimeType,
        int width,
        int height,
        String generatorEngine,
        String modelUsed,
        String note
    ) {}
}
