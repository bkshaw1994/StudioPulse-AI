package ai.studiopulse.backend.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.time.Instant;

public final class YoutubeAutoReplyDtos {

    private YoutubeAutoReplyDtos() {}

    public record UpdateSettingsRequest(
        @NotNull(message = "Enabled state is required")
        Boolean enabled,

        @Size(max = 500, message = "Reply instructions must not exceed 500 characters")
        String instructions
    ) {}

    public record SettingsResponse(
        boolean enabled,
        String instructions,
        Instant lastCheckedAt,
        long totalReplies,
        long failedReplies
    ) {}

    public record ScanResultResponse(
        int checkedComments,
        int repliedCount,
        int skippedCount,
        int failedCount,
        Instant lastCheckedAt
    ) {}

    public record RecentCommentItem(
        String commentId,
        String videoId,
        String videoTitle,
        String authorDisplayName,
        long likeCount,
        String text,
        Instant publishedAt,
        boolean alreadyRepliedByOwner,
        String attemptStatus
    ) {}

    public record PreviewReplyRequest(
        @NotBlank(message = "Comment text is required")
        @Size(max = 2000, message = "Comment text must not exceed 2000 characters")
        String commentText,

        @Size(max = 140, message = "Video title must not exceed 140 characters")
        String videoTitle,

        @Size(max = 500, message = "Reply instructions must not exceed 500 characters")
        String instructions
    ) {}

    public record PreviewReplyResponse(
        String replyText,
        boolean skipped,
        String reason
    ) {}

    public record PostManualReplyRequest(
        @NotBlank(message = "Comment ID is required")
        @Size(max = 255, message = "Comment ID must not exceed 255 characters")
        String commentId,

        @NotBlank(message = "Reply text is required")
        @Size(max = 1000, message = "Reply text must not exceed 1000 characters")
        String replyText
    ) {}
}
