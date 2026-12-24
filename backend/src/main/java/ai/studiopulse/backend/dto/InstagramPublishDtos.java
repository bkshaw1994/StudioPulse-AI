package ai.studiopulse.backend.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public final class InstagramPublishDtos {

    private InstagramPublishDtos() {}

    public record InstagramConnectionStatusResponse(
        boolean connected,
        boolean oauthConfigured,
        boolean serverDefaultAvailable,
        String appIdMasked,
        String configId,
        String connectedUsername,
        String igUserId,
        String redirectUri
    ) {}

    public record SaveInstagramOauthCredentialsRequest(
        @NotBlank(message = "Meta App ID is required")
        @Size(min = 6, max = 128, message = "Meta App ID length looks invalid")
        String appId,

        @NotBlank(message = "Meta App Secret is required")
        @Size(min = 8, max = 256, message = "Meta App Secret length looks invalid")
        String appSecret,

        @Size(max = 64, message = "Configuration ID must not exceed 64 characters")
        String configId,

        @Size(max = 512, message = "Redirect URI must not exceed 512 characters")
        String redirectUri
    ) {
        public SaveInstagramOauthCredentialsRequest(String appId, String appSecret, String configId) {
            this(appId, appSecret, configId, null);
        }
    }

    public record ConnectInstagramTokenRequest(
        @NotBlank(message = "Instagram Graph access token is required")
        @Size(min = 16, max = 4096, message = "Token length is invalid")
        String accessToken,

        @Size(max = 64, message = "Instagram Business Account ID must not exceed 64 characters")
        String igUserId,

        @Size(max = 160, message = "Username must not exceed 160 characters")
        String username
    ) {}

    public record InstagramOauthUrlResponse(String authorizeUrl) {}

    public record UploadedInstagramReelResult(String mediaId, String permalink) {}

    public record PublishYoutubeShortInstagramRequest(
        @NotBlank(message = "YouTube video ID is required")
        @Size(min = 6, max = 32)
        String videoId,

        @Size(max = 200)
        String title,

        @Size(max = 512)
        String youtubeUrl,

        @Size(max = 4000)
        String description,

        @Size(max = 2200)
        String caption
    ) {}

    public record InstagramMediaItemDto(
        String id,
        String caption,
        String mediaType,
        String mediaProductType,
        String permalink,
        String thumbnailUrl,
        String timestamp,
        Long likeCount,
        Long commentsCount,
        Long playsCount
    ) {}

    public record InstagramOverviewResponse(
        boolean connected,
        String igUserId,
        String username,
        String profileName,
        String profilePictureUrl,
        Long followersCount,
        Long followsCount,
        Long mediaCount,
        long totalReelsPublishedFromStudio,
        long totalRecentLikes,
        long totalRecentComments,
        long totalRecentPlays,
        java.util.List<InstagramMediaItemDto> recentMedia,
        String note
    ) {}
}
