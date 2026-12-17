package ai.studiopulse.backend.dto;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

import java.time.Instant;
import java.util.UUID;

public final class AuthDtos {

    private AuthDtos() {}

    public record RegisterRequest(
        @Size(max = 120, message = "Full name must not exceed 120 characters")
        String fullName,

        @NotBlank(message = "Email is required")
        @Email(message = "Please provide a valid email address")
        @Size(max = 255, message = "Email must not exceed 255 characters")
        String email,

        @NotBlank(message = "Password is required")
        @Size(min = 8, max = 100, message = "Password must be between 8 and 100 characters")
        String password,

        @Size(max = 500, message = "YouTube channel URL must not exceed 500 characters")
        String youtubeChannelUrl,

        @Size(max = 4096, message = "Google OAuth token must not exceed 4096 characters")
        String googleOauthToken,

        @Size(max = 255, message = "Google OAuth Client ID must not exceed 255 characters")
        String googleOauthClientId,

        @Size(max = 255, message = "Google OAuth Client Secret must not exceed 255 characters")
        String googleOauthClientSecret
    ) {
        public RegisterRequest(String fullName, String email, String password) {
            this(fullName, email, password, null, null, null, null);
        }

        public RegisterRequest(String fullName, String email, String password, String youtubeChannelUrl) {
            this(fullName, email, password, youtubeChannelUrl, null, null, null);
        }
    }

    public record LoginRequest(
        @NotBlank(message = "Email is required")
        @Email(message = "Please provide a valid email address")
        String email,

        @NotBlank(message = "Password is required")
        String password
    ) {}

    public record RefreshTokenRequest(
        @NotBlank(message = "Refresh token is required")
        String refreshToken
    ) {}

    public record LogoutRequest(
        String refreshToken
    ) {}

    public record UserSummary(
        UUID id,
        String email,
        String fullName,
        String youtubeChannelUrl,
        boolean onboardingCompleted,
        Instant createdAt
    ) {
        public UserSummary(UUID id, String email, String fullName, Instant createdAt) {
            this(id, email, fullName, null, false, createdAt);
        }
    }

    public record AuthResponse(
        String token,
        String refreshToken,
        String tokenType,
        long expiresInMs,
        long refreshExpiresInMs,
        UserSummary user
    ) {}
}
