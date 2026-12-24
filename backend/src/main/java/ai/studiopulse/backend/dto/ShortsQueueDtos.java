package ai.studiopulse.backend.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public final class ShortsQueueDtos {

    private ShortsQueueDtos() {}

    public record TimedCaptionBeatDto(
        double startSeconds,
        double endSeconds,
        String text,
        String highlightWord
    ) {}

    public record AiEditPlanDto(
        String presetName,
        String hookBannerText,
        String ctaBannerText,
        String accentColorHex,
        String motionCurve,
        String colorMood,
        String audioProfile,
        String transitionStyle,
        double pacingMultiplier,
        boolean trimSilence,
        boolean progressBar,
        String aiRationale,
        List<TimedCaptionBeatDto> captionBeats
    ) {}

    public record EnhanceShortRequest(
        @Size(max = 32) String editStyle,
        Boolean regenerateWithAi,
        @Size(max = 280) String customDirection
    ) {}

    public record BatchEnhanceShortsResponse(
        int totalShorts,
        int enhancedPlanCount,
        int reRenderedClipCount,
        int pendingVideoCutCount,
        List<QueuedShortResponse> shorts
    ) {}

    public record CreateQueuedShortRequest(
        @NotBlank @Size(max = 32) String sourceVideoId,
        @Size(max = 240) String sourceVideoTitle,
        @Size(max = 500) String sourceThumbnailUrl,
        Integer sourceDurationSeconds,
        @Size(max = 120) String tone,
        String scheduledForIso,
        Boolean autoCreated,
        Boolean regenerate,
        @Size(max = 16) String cutMode,
        @Size(max = 32) String editStyle
    ) {
        public CreateQueuedShortRequest(
            String sourceVideoId,
            String sourceVideoTitle,
            String sourceThumbnailUrl,
            Integer sourceDurationSeconds,
            String tone,
            String scheduledForIso,
            Boolean autoCreated,
            Boolean regenerate
        ) {
            this(
                sourceVideoId,
                sourceVideoTitle,
                sourceThumbnailUrl,
                sourceDurationSeconds,
                tone,
                scheduledForIso,
                autoCreated,
                regenerate,
                "SINGLE",
                "VIRAL_HYPE"
            );
        }

        public CreateQueuedShortRequest(
            String sourceVideoId,
            String sourceVideoTitle,
            String sourceThumbnailUrl,
            Integer sourceDurationSeconds,
            String tone,
            String scheduledForIso,
            Boolean autoCreated,
            Boolean regenerate,
            String cutMode
        ) {
            this(
                sourceVideoId,
                sourceVideoTitle,
                sourceThumbnailUrl,
                sourceDurationSeconds,
                tone,
                scheduledForIso,
                autoCreated,
                regenerate,
                cutMode,
                "VIRAL_HYPE"
            );
        }
    }

    public record LongVideoSeed(
        @NotBlank @Size(max = 32) String videoId,
        @Size(max = 240) String title,
        @Size(max = 500) String thumbnailUrl,
        Integer durationSeconds
    ) {}

    public record SyncNewLongUploadsRequest(
        @Valid @Size(max = 50) List<LongVideoSeed> videos,
        @Size(max = 120) String tone,
        String scheduledForIso,
        @Size(max = 16) String cutMode
    ) {
        public SyncNewLongUploadsRequest(
            List<LongVideoSeed> videos,
            String tone,
            String scheduledForIso
        ) {
            this(videos, tone, scheduledForIso, "SINGLE");
        }
    }

    public record UpdateQueuedShortRequest(
        @Size(max = 120) String shortTitle,
        @Size(max = 240) String hookLine,
        @Size(max = 240) String clipTimeRange,
        @Size(max = 160) String onScreenText,
        @Size(max = 260) String verticalCropNotes,
        @Size(max = 2000) String shortsCaption,
        @Size(max = 400) String hashtagsCsv,
        @Size(max = 24) String status,
        String scheduledForIso,
        @Size(max = 16) String cutMode,
        @Size(max = 32) String editStyle
    ) {
        public UpdateQueuedShortRequest(
            String shortTitle,
            String hookLine,
            String clipTimeRange,
            String onScreenText,
            String verticalCropNotes,
            String shortsCaption,
            String hashtagsCsv,
            String status,
            String scheduledForIso
        ) {
            this(
                shortTitle,
                hookLine,
                clipTimeRange,
                onScreenText,
                verticalCropNotes,
                shortsCaption,
                hashtagsCsv,
                status,
                scheduledForIso,
                null,
                null
            );
        }

        public UpdateQueuedShortRequest(
            String shortTitle,
            String hookLine,
            String clipTimeRange,
            String onScreenText,
            String verticalCropNotes,
            String shortsCaption,
            String hashtagsCsv,
            String status,
            String scheduledForIso,
            String cutMode
        ) {
            this(
                shortTitle,
                hookLine,
                clipTimeRange,
                onScreenText,
                verticalCropNotes,
                shortsCaption,
                hashtagsCsv,
                status,
                scheduledForIso,
                cutMode,
                null
            );
        }
    }

    public record QueuedShortResponse(
        UUID id,
        UUID projectId,
        String sourceVideoId,
        String sourceVideoTitle,
        String sourceVideoUrl,
        String sourceThumbnailUrl,
        int sourceDurationSeconds,
        String cutMode,
        String clipTimeRange,
        List<String> clipSegments,
        int clipDurationSeconds,
        String shortTitle,
        String hookLine,
        String onScreenText,
        String verticalCropNotes,
        String shortsCaption,
        List<String> hashtags,
        int crispScore,
        String scriptBeats,
        String status,
        Instant scheduledFor,
        boolean autoCreated,
        String publishedYoutubeVideoId,
        String publishedYoutubeUrl,
        String publishedInstagramMediaId,
        String publishedInstagramUrl,
        String cutClipStatus,
        boolean cutClipReady,
        String cutClipUrl,
        String cutClipError,
        Instant createdAt,
        Instant updatedAt,
        String editStyle,
        String aiEditNotes,
        AiEditPlanDto editPlan
    ) {
        public QueuedShortResponse(
            UUID id,
            UUID projectId,
            String sourceVideoId,
            String sourceVideoTitle,
            String sourceVideoUrl,
            String sourceThumbnailUrl,
            int sourceDurationSeconds,
            String cutMode,
            String clipTimeRange,
            List<String> clipSegments,
            int clipDurationSeconds,
            String shortTitle,
            String hookLine,
            String onScreenText,
            String verticalCropNotes,
            String shortsCaption,
            List<String> hashtags,
            int crispScore,
            String scriptBeats,
            String status,
            Instant scheduledFor,
            boolean autoCreated,
            String publishedYoutubeVideoId,
            String publishedYoutubeUrl,
            String cutClipStatus,
            boolean cutClipReady,
            String cutClipUrl,
            String cutClipError,
            Instant createdAt,
            Instant updatedAt
        ) {
            this(
                id, projectId, sourceVideoId, sourceVideoTitle, sourceVideoUrl, sourceThumbnailUrl,
                sourceDurationSeconds, cutMode, clipTimeRange, clipSegments, clipDurationSeconds,
                shortTitle, hookLine, onScreenText, verticalCropNotes, shortsCaption, hashtags,
                crispScore, scriptBeats, status, scheduledFor, autoCreated,
                publishedYoutubeVideoId, publishedYoutubeUrl, null, null,
                cutClipStatus, cutClipReady, cutClipUrl, cutClipError, createdAt, updatedAt,
                "VIRAL_HYPE", null, null
            );
        }

        public QueuedShortResponse(
            UUID id,
            UUID projectId,
            String sourceVideoId,
            String sourceVideoTitle,
            String sourceVideoUrl,
            String sourceThumbnailUrl,
            int sourceDurationSeconds,
            String cutMode,
            String clipTimeRange,
            List<String> clipSegments,
            int clipDurationSeconds,
            String shortTitle,
            String hookLine,
            String onScreenText,
            String verticalCropNotes,
            String shortsCaption,
            List<String> hashtags,
            int crispScore,
            String scriptBeats,
            String status,
            Instant scheduledFor,
            boolean autoCreated,
            String publishedYoutubeVideoId,
            String publishedYoutubeUrl,
            String publishedInstagramMediaId,
            String publishedInstagramUrl,
            String cutClipStatus,
            boolean cutClipReady,
            String cutClipUrl,
            String cutClipError,
            Instant createdAt,
            Instant updatedAt
        ) {
            this(
                id, projectId, sourceVideoId, sourceVideoTitle, sourceVideoUrl, sourceThumbnailUrl,
                sourceDurationSeconds, cutMode, clipTimeRange, clipSegments, clipDurationSeconds,
                shortTitle, hookLine, onScreenText, verticalCropNotes, shortsCaption, hashtags,
                crispScore, scriptBeats, status, scheduledFor, autoCreated,
                publishedYoutubeVideoId, publishedYoutubeUrl, publishedInstagramMediaId, publishedInstagramUrl,
                cutClipStatus, cutClipReady, cutClipUrl, cutClipError, createdAt, updatedAt,
                "VIRAL_HYPE", null, null
            );
        }
    }

    public record PostProgressResponse(String status, int percent) {}

    public record SyncNewLongUploadsResponse(
        int createdCount,
        int skippedExistingCount,
        List<QueuedShortResponse> createdShorts
    ) {}
}
