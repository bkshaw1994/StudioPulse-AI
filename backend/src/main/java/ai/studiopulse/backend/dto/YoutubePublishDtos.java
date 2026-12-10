package ai.studiopulse.backend.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

import java.time.Instant;
import java.util.List;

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

    public record LiveYoutubeVideoResponse(
        String videoId,
        String title,
        String description,
        List<String> tags,
        String categoryId,
        String defaultLanguage,
        String privacyStatus
    ) {}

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
        String watchUrl
    ) {}
}
