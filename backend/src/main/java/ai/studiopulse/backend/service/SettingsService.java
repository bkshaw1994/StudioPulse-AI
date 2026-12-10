package ai.studiopulse.backend.service;

import ai.studiopulse.backend.config.AppProperties;
import ai.studiopulse.backend.dto.SettingsDtos.ApiKeyStatusResponse;
import ai.studiopulse.backend.dto.SettingsDtos.SaveApiKeyRequest;
import ai.studiopulse.backend.entity.User;
import ai.studiopulse.backend.exception.AiServiceException;
import ai.studiopulse.backend.exception.ApiException;
import ai.studiopulse.backend.exception.ResourceNotFoundException;
import ai.studiopulse.backend.repository.UserRepository;
import ai.studiopulse.backend.service.ApiKeyEncryptionService.EncryptedPayload;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.UUID;

@Slf4j
@Service
@RequiredArgsConstructor
public class SettingsService {

    private final UserRepository userRepository;
    private final ApiKeyEncryptionService encryptionService;
    private final AppProperties appProperties;

    public record ResolvedApiKey(String apiKey, boolean usingByok) {}

    @Transactional(readOnly = true)
    public ApiKeyStatusResponse getApiKeyStatus(UUID userId) {
        User user = requireUser(userId);
        return buildStatus(user);
    }

    @Transactional
    public ApiKeyStatusResponse saveApiKey(UUID userId, SaveApiKeyRequest request) {
        User user = requireUser(userId);
        EncryptedPayload encrypted = encryptionService.encrypt(request.apiKey());
        user.setEncryptedGeminiKey(encrypted.cipherText());
        user.setKeyIv(encrypted.iv());
        user.setKeyLast4(encrypted.last4());
        User saved = userRepository.save(user);
        log.info("Stored encrypted BYOK Gemini key ending in ...{} for user {}", encrypted.last4(), userId);
        return buildStatus(saved);
    }

    @Transactional
    public ApiKeyStatusResponse deleteApiKey(UUID userId) {
        User user = requireUser(userId);
        user.setEncryptedGeminiKey(null);
        user.setKeyIv(null);
        user.setKeyLast4(null);
        User saved = userRepository.save(user);
        log.info("Removed BYOK Gemini key for user {}", userId);
        return buildStatus(saved);
    }

    @Transactional
    public ResolvedApiKey resolveKeyForExecution(UUID userId, boolean consumeFreeQuota) {
        User user = requireUser(userId);
        if (hasText(user.getEncryptedGeminiKey()) && hasText(user.getKeyIv())) {
            String decrypted = encryptionService.decrypt(user.getEncryptedGeminiKey(), user.getKeyIv());
            return new ResolvedApiKey(decrypted, true);
        }

        String serverKey = resolveServerFallbackKey();
        if (!hasText(serverKey)) {
            throw new AiServiceException(
                HttpStatus.SERVICE_UNAVAILABLE,
                "Gemini API Key Not Configured",
                "No personal BYOK key is saved and no server GEMINI_API_KEY fallback is configured. Add your key in Settings."
            );
        }

        LocalDate today = LocalDate.now(ZoneOffset.UTC);
        if (user.getQuotaResetDate() == null || user.getQuotaResetDate().isBefore(today)) {
            user.setDailyFreeRunsUsed(0);
            user.setQuotaResetDate(today);
        }

        int limit = Math.max(1, appProperties.getQuota().getDailyFreeRuns());
        int used = user.getDailyFreeRunsUsed() != null ? user.getDailyFreeRunsUsed() : 0;

        if (used >= limit) {
            throw new ApiException(
                HttpStatus.TOO_MANY_REQUESTS,
                "Daily Free Quota Exceeded",
                "You have used all " + limit + " daily free AI runs. Save your own Gemini API key in Settings (BYOK) for unlimited runs."
            );
        }

        if (consumeFreeQuota) {
            user.setDailyFreeRunsUsed(used + 1);
            userRepository.save(user);
        }

        return new ResolvedApiKey(serverKey, false);
    }

    public boolean isServerFallbackAvailable() {
        return hasText(resolveServerFallbackKey());
    }

    private ApiKeyStatusResponse buildStatus(User user) {
        LocalDate today = LocalDate.now(ZoneOffset.UTC);
        int used = (user.getQuotaResetDate() != null && user.getQuotaResetDate().isBefore(today))
            ? 0
            : (user.getDailyFreeRunsUsed() != null ? user.getDailyFreeRunsUsed() : 0);

        boolean hasByok = hasText(user.getEncryptedGeminiKey()) && hasText(user.getKeyLast4());
        String masked = hasByok ? "..." + user.getKeyLast4() : null;

        return new ApiKeyStatusResponse(
            hasByok,
            masked,
            isServerFallbackAvailable(),
            used,
            Math.max(1, appProperties.getQuota().getDailyFreeRuns()),
            user.getQuotaResetDate() != null ? user.getQuotaResetDate() : today
        );
    }

    private String resolveServerFallbackKey() {
        String configured = appProperties.getGemini().getApiKey();
        if (hasText(configured) && !configured.equals("your-gemini-api-key-here")) {
            return configured.trim();
        }
        String envKey = System.getenv("GEMINI_API_KEY");
        if (hasText(envKey) && !envKey.equals("your-gemini-api-key-here")) {
            return envKey.trim();
        }
        return null;
    }

    private User requireUser(UUID userId) {
        return userRepository.findById(userId)
            .orElseThrow(() -> new ResourceNotFoundException("User account not found"));
    }

    private static boolean hasText(String value) {
        return value != null && !value.isBlank();
    }
}
