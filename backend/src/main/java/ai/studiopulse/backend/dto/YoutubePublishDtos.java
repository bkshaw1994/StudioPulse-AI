package ai.studiopulse.backend.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public final class YoutubePublishDtos {

    private YoutubePublishDtos() {}

    public record YoutubeConnectionStatusResponse(
        boolean connected,
        boolean oauthConfigured,
        boolean hasCustomClientCredentials,
        String customClientIdMasked,
        String connectedChannelTitle,
        String redirectUri
    ) {}

    public record SaveYoutubeOauthCredentialsRequest(
        @NotBlank(message = "Google OAuth Client ID is required")
        @Size(max = 255, message = "Client ID must not exceed 255 characters")
        String clientId,

        @NotBlank(message = "Google OAuth Client Secret is required")
        @Size(max = 255, message = "Client Secret must not exceed 255 characters")
        String clientSecret
    ) {}

    public record OauthUrlResponse(String authorizeUrl) {}

    public record ConnectYoutubeOauthTokenRequest(
        @NotBlank(message = "Google OAuth token is required")
        @Size(max = 4096, message = "Google OAuth token is too long")
        String oauthToken,

        @Size(max = 255, message = "Client ID must not exceed 255 characters")
        String clientId,

        @Size(max = 255, message = "Client Secret must not exceed 255 characters")
        String clientSecret
    ) {}

    public record LiveYoutubeVideoResponse(
        String videoId,
        String title,
        String description,
        List<String> tags,
        String categoryId,
        String defaultLanguage,
        String privacyStatus,
        long views,
        long likes
    ) {
        public LiveYoutubeVideoResponse(
            String videoId,
            String title,
            String description,
            List<String> tags,
            String categoryId,
            String defaultLanguage,
            String privacyStatus
        ) {
            this(videoId, title, description, tags, categoryId, defaultLanguage, privacyStatus, 0L, 0L);
        }
    }

    public record UpdateYoutubeVideoRequest(
        @NotBlank(message = "Video title is required")
        @Size(max = 100, message = "YouTube titles must be 100 characters or fewer")
        String title,

        @Size(max = 5000, message = "YouTube descriptions must be 5000 characters or fewer")
        String description,

        @Size(max = 40, message = "Too many tags supplied")
        List<@Size(max = 100) String> tags,

        @Size(max = 16, message = "Category ID is invalid")
        String categoryId
    ) {}

    public record UpdateYoutubeVideoResponse(
        String videoId,
        String title,
        String description,
        List<String> tags,
        String categoryId,
        Instant updatedAt,
        String youtubeStudioUrl,
        String watchUrl,
        UUID revisionId
    ) {}

    public record ThumbnailUploadRequest(
        @NotBlank(message = "Image data URL is required")
        @Size(max = 2_800_000, message = "Image payload exceeds 2 MB limit")
        String imageDataUrl
    ) {}

    public record ThumbnailUploadResponse(
        String videoId,
        Instant uploadedAt,
        String youtubeStudioUrl,
        UUID revisionId
    ) {}

    public record VideoRevisionResponse(
        UUID id,
        String videoId,
        String actionType,
        String previousTitle,
        String newTitle,
        long viewsBefore,
        long likesBefore,
        long viewsLatest,
        long likesLatest,
        long viewsDelta,
        long likesDelta,
        boolean rollbackAvailable,
        Instant createdAt,
        Instant metricsUpdatedAt
    ) {}
}
