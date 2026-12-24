package ai.studiopulse.backend.service;

import ai.studiopulse.backend.config.AppProperties;
import ai.studiopulse.backend.dto.SettingsDtos.ApiKeyStatusResponse;
import ai.studiopulse.backend.dto.SettingsDtos.SaveApiKeyRequest;
import ai.studiopulse.backend.entity.User;
import ai.studiopulse.backend.exception.AiServiceException;
import ai.studiopulse.backend.exception.ResourceNotFoundException;
import ai.studiopulse.backend.repository.UserRepository;
import ai.studiopulse.backend.service.ApiKeyEncryptionService.EncryptedPayload;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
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

    @Autowired(required = false)
    private SupabaseSyncService supabaseSyncService;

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
        if (supabaseSyncService != null) {
            supabaseSyncService.syncUser(saved);
        }
        log.info("Stored encrypted BYOK Gemini key");
        return buildStatus(saved);
    }

    @Transactional
    public ApiKeyStatusResponse deleteApiKey(UUID userId) {
        User user = requireUser(userId);
        user.setEncryptedGeminiKey(null);
        user.setKeyIv(null);
        user.setKeyLast4(null);
        User saved = userRepository.save(user);
        if (supabaseSyncService != null) {
            supabaseSyncService.syncUser(saved);
        }
        log.info("Removed BYOK Gemini key");
        return buildStatus(saved);
    }

    @Transactional
    public ResolvedApiKey resolveKeyForExecution(UUID userId, boolean consumeFreeQuota) {
        User user = requireUser(userId);
        if (hasText(user.getEncryptedGeminiKey()) && hasText(user.getKeyIv())) {
            String decrypted = encryptionService.decrypt(user.getEncryptedGeminiKey(), user.getKeyIv());
            return new ResolvedApiKey(decrypted, true);
        }

        throw new AiServiceException(
            HttpStatus.BAD_REQUEST,
            "Personal Gemini API Key Required",
            "Please add your own unique Gemini API key in Settings to use AI features."
        );
    }

    public boolean isServerFallbackAvailable() {
        return false;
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
