package ai.studiopulse.backend.dto;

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
}
