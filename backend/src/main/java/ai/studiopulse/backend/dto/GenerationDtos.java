package ai.studiopulse.backend.dto;

import ai.studiopulse.backend.entity.GenerationRunType;
import ai.studiopulse.backend.entity.SourceType;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

public final class GenerationDtos {

    private GenerationDtos() {}

    public enum SectionType {
        TITLES,
        DESCRIPTION,
        SHORTS,
        HOOKS
    }

    public enum ModifierType {
        DEFAULT,
        PUNCHIER,
        SHORTER,
        MORE_TECHNICAL
    }

    public record GenerateRequest(
        @NotNull(message = "Project ID is required")
        UUID projectId,

        SourceType mode,

        @Size(max = 60000, message = "Content must not exceed 60,000 characters")
        String rawContent,

        @Size(max = 500, message = "YouTube URL must not exceed 500 characters")
        String youtubeUrl,

        @Size(max = 80, message = "Tone must not exceed 80 characters")
        String tone,

        @Size(max = 64, message = "Model identifier must not exceed 64 characters")
        String model,

        List<@Size(max = 160) String> titleCandidates
    ) {}

    public record SectionRegenerateRequest(
        @NotNull(message = "Section is required")
        SectionType section,

        ModifierType modifier
    ) {}

    public record ExtractedContextDto(
        String coreTopic,
        List<String> keyFacts,
        List<String> entities,
        List<String> rawTimestamps
    ) {}

    public record RankedTitleDto(
        String title,
        int retentionScore,
        String rationale
    ) {}

    public record ChapterItemDto(
        String timestamp,
        String title,
        String summary
    ) {}

    public record ShortsClipDto(
        String timeRange,
        String title,
        String hookLine,
        String verticalCropNotes,
        String onScreenText
    ) {}

    public record SocialHookDto(
        String platform,
        String hook,
        String cta
    ) {}

    public record ThumbnailCritiqueDto(
        int mobileLegibilityScore,
        int visualClutterScore,
        int focalContrastScore,
        int curiosityGapScore,
        int overallScore,
        List<String> redundantTextWarnings,
        List<String> recommendations,
        String summary
    ) {}

    public record TitleUpgradeDto(
        String currentTitle,
        String upgradedTitle,
        String reason
    ) {}

    public record InteractionBoosterDto(
        String tactic,
        String templateOrExample,
        String expectedImpact
    ) {}

    public record ChannelProfileUpdatesDto(
        String suggestedBannerTagline,
        String updatedAboutBio,
        List<String> channelKeywords,
        String recommendedCadence
    ) {}

    public record VideoIdeaDto(
        String title,
        String hook,
        String format,
        String whyItEngages
    ) {}

    public record GrowthPlaybookDto(
        List<String> increaseViewsIdeas,
        List<String> increaseLikesIdeas,
        List<String> increaseSubscribersIdeas
    ) {}

    public record ChannelVideoDto(
        String videoId,
        String title,
        String url,
        String thumbnailUrl,
        String publishedAt,
        long views,
        double ratingAverage,
        long ratingCount,
        String descriptionSnippet,
        boolean shortVideo,
        int titleLength,
        int durationSeconds,
        long commentsCount,
        double watchTimeMinutes,
        double avgViewDurationSeconds,
        long subscribersGained,
        boolean hasCaptions,
        String transcriptPreview,
        boolean liveBroadcast,
        String liveBroadcastStatus,
        String actualStartTime,
        String actualEndTime,
        String scheduledStartTime,
        long concurrentViewers
    ) {
        public ChannelVideoDto(
            String videoId,
            String title,
            String url,
            String thumbnailUrl,
            String publishedAt,
            long views,
            double ratingAverage,
            long ratingCount,
            String descriptionSnippet,
            boolean shortVideo,
            int titleLength
        ) {
            this(
                videoId, title, url, thumbnailUrl, publishedAt, views,
                ratingAverage, ratingCount, descriptionSnippet, shortVideo, titleLength,
                0, 0L, 0.0, 0.0, 0L, false, "",
                false, "", "", "", "", 0L
            );
        }

        public ChannelVideoDto(
            String videoId,
            String title,
            String url,
            String thumbnailUrl,
            String publishedAt,
            long views,
            double ratingAverage,
            long ratingCount,
            String descriptionSnippet,
            boolean shortVideo,
            int titleLength,
            int durationSeconds,
            long commentsCount,
            double watchTimeMinutes,
            double avgViewDurationSeconds,
            long subscribersGained,
            boolean hasCaptions,
            String transcriptPreview
        ) {
            this(
                videoId, title, url, thumbnailUrl, publishedAt, views,
                ratingAverage, ratingCount, descriptionSnippet, shortVideo, titleLength,
                durationSeconds, commentsCount, watchTimeMinutes, avgViewDurationSeconds,
                subscribersGained, hasCaptions, transcriptPreview,
                false, "", "", "", "", 0L
            );
        }
    }

    public record ChannelSnapshotDto(
        String channelId,
        String channelTitle,
        String channelUrl,
        String avatarUrl,
        String subscriberText,
        String channelDescription,
        int videoCount,
        long totalViews,
        double averageViews,
        long medianViews,
        long maxViews,
        String topVideoTitle,
        double averageDaysBetweenUploads,
        int shortsCount,
        int longFormCount,
        List<ChannelVideoDto> videos,
        boolean oauthAnalyticsSynced,
        double totalWatchTimeHours,
        double avgViewDurationSeconds,
        long totalSubscribersGained,
        long channelTotalViews,
        long totalComments,
        double estimatedRevenueUsd,
        boolean revenueSynced
    ) {
        public ChannelSnapshotDto(
            String channelId,
            String channelTitle,
            String channelUrl,
            String avatarUrl,
            String subscriberText,
            String channelDescription,
            int videoCount,
            long totalViews,
            double averageViews,
            long medianViews,
            long maxViews,
            String topVideoTitle,
            double averageDaysBetweenUploads,
            int shortsCount,
            int longFormCount,
            List<ChannelVideoDto> videos
        ) {
            this(
                channelId, channelTitle, channelUrl, avatarUrl, subscriberText, channelDescription,
                videoCount, totalViews, averageViews, medianViews, maxViews, topVideoTitle,
                averageDaysBetweenUploads, shortsCount, longFormCount, videos,
                false, 0.0, 0.0, 0L, totalViews, 0L, 0.0, false
            );
        }

        public ChannelSnapshotDto(
            String channelId,
            String channelTitle,
            String channelUrl,
            String avatarUrl,
            String subscriberText,
            String channelDescription,
            int videoCount,
            long totalViews,
            double averageViews,
            long medianViews,
            long maxViews,
            String topVideoTitle,
            double averageDaysBetweenUploads,
            int shortsCount,
            int longFormCount,
            List<ChannelVideoDto> videos,
            boolean oauthAnalyticsSynced,
            double totalWatchTimeHours,
            double avgViewDurationSeconds,
            long totalSubscribersGained
        ) {
            this(
                channelId, channelTitle, channelUrl, avatarUrl, subscriberText, channelDescription,
                videoCount, totalViews, averageViews, medianViews, maxViews, topVideoTitle,
                averageDaysBetweenUploads, shortsCount, longFormCount, videos,
                oauthAnalyticsSynced, totalWatchTimeHours, avgViewDurationSeconds, totalSubscribersGained,
                totalViews,
                videos != null ? videos.stream().mapToLong(ChannelVideoDto::commentsCount).sum() : 0L,
                0.0,
                false
            );
        }
    }

    public record ChannelAuditDto(
        String channelName,
        String detectedNiche,
        int overallHealthScore,
        int engagementScore,
        int packagingScore,
        int consistencyScore,
        List<String> whatIsWorking,
        List<String> criticalGaps,
        List<TitleUpgradeDto> titleUpgrades,
        List<InteractionBoosterDto> interactionBoosters,
        ChannelProfileUpdatesDto profileUpdates,
        List<VideoIdeaDto> nextVideoIdeas,
        GrowthPlaybookDto growthPlaybook,
        String executiveSummary
    ) {}

    public record PublishingKitDto(
        List<RankedTitleDto> seoTitles,
        String seoDescription,
        List<ChapterItemDto> chapters,
        List<ShortsClipDto> shortsClips,
        List<String> tags,
        List<SocialHookDto> socialHooks,
        String primaryCategory,
        List<String> targetKeywords,
        String criticSummary,
        ThumbnailCritiqueDto thumbnailCritique
    ) {}

    public record StoredRunPayload(
        ExtractedContextDto extractedContext,
        PublishingKitDto publishingKit,
        ChannelAuditDto channelAudit,
        ChannelSnapshotDto channelSnapshot
    ) {
        public StoredRunPayload(ExtractedContextDto extractedContext, PublishingKitDto publishingKit) {
            this(extractedContext, publishingKit, null, null);
        }

        public StoredRunPayload(
            ExtractedContextDto extractedContext,
            PublishingKitDto publishingKit,
            ChannelAuditDto channelAudit
        ) {
            this(extractedContext, publishingKit, channelAudit, null);
        }
    }

    public record GenerationRunResponse(
        UUID id,
        UUID projectId,
        UUID parentRunId,
        GenerationRunType runType,
        String inputPayload,
        String modelUsed,
        String tone,
        ExtractedContextDto extractedContext,
        PublishingKitDto publishingKit,
        ChannelAuditDto channelAudit,
        ChannelSnapshotDto channelSnapshot,
        int promptTokens,
        int outputTokens,
        int totalTokens,
        long latencyMs,
        BigDecimal estimatedCostUsd,
        boolean cacheHit,
        Instant createdAt
    ) {}

    public record ModelOption(
        String id,
        String label,
        String tier,
        String description
    ) {}

    public record AiStatusResponse(
        boolean configured,
        String primaryModel,
        String fastModel,
        List<ModelOption> models
    ) {}
}
