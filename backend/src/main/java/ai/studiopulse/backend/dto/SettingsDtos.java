package ai.studiopulse.backend.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

import java.time.LocalDate;

public final class SettingsDtos {

    private SettingsDtos() {}

    public record SaveApiKeyRequest(
        @NotBlank(message = "Gemini API key is required")
        @Size(min = 12, max = 256, message = "API key length must be between 12 and 256 characters")
        String apiKey
    ) {}

    public record ApiKeyStatusResponse(
        boolean hasByokKey,
        String maskedKey,
        boolean serverFallbackAvailable,
        int dailyFreeRunsUsed,
        int dailyFreeRunsLimit,
        LocalDate quotaResetDate
    ) {}
}
