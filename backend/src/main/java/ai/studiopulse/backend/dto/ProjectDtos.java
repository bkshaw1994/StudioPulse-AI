package ai.studiopulse.backend.dto;

import ai.studiopulse.backend.entity.SourceType;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

public final class ProjectDtos {

    private ProjectDtos() {}

    public record CreateProjectRequest(
        @NotBlank(message = "Project title is required")
        @Size(min = 2, max = 160, message = "Project title must be between 2 and 160 characters")
        String title,

        @Size(max = 500, message = "Description must not exceed 500 characters")
        String description,

        SourceType sourceType,

        @Size(max = 500, message = "YouTube URL must not exceed 500 characters")
        String youtubeUrl,

        @Size(max = 80, message = "Default tone must not exceed 80 characters")
        String defaultTone,

        @Size(max = 120, message = "Default audience must not exceed 120 characters")
        String defaultAudience
    ) {}

    public record UpdateProjectRequest(
        @NotBlank(message = "Project title is required")
        @Size(min = 2, max = 160, message = "Project title must be between 2 and 160 characters")
        String title,

        @Size(max = 500, message = "Description must not exceed 500 characters")
        String description,

        SourceType sourceType,

        @Size(max = 500, message = "YouTube URL must not exceed 500 characters")
        String youtubeUrl,

        @Size(max = 80, message = "Default tone must not exceed 80 characters")
        String defaultTone,

        @Size(max = 120, message = "Default audience must not exceed 120 characters")
        String defaultAudience
    ) {}

    public record ConnectChannelRequest(
        @NotBlank(message = "YouTube channel URL or @handle is required")
        @Size(max = 500, message = "Channel URL must not exceed 500 characters")
        String channelUrl,

        @Size(max = 500, message = "Notes must not exceed 500 characters")
        String notes,

        @Size(max = 80, message = "Tone must not exceed 80 characters")
        String tone,

        @Size(max = 120, message = "Audience must not exceed 120 characters")
        String audience
    ) {}

    public record ProjectResponse(
        UUID id,
        String title,
        String description,
        SourceType sourceType,
        String youtubeUrl,
        String defaultTone,
        String defaultAudience,
        long generationCount,
        long totalTokensUsed,
        BigDecimal totalEstimatedCostUsd,
        Instant createdAt,
        Instant updatedAt
    ) {}

    public record DashboardStatsResponse(
        long totalProjects,
        long totalGenerations,
        long totalTokensUsed,
        BigDecimal totalEstimatedCostUsd,
        long cacheHits,
        double cacheHitRatePercent
    ) {}
}
