package ai.studiopulse.backend.service;

import ai.studiopulse.backend.config.AppProperties;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Service;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Duration;
import java.util.HexFormat;
import java.util.Locale;
import java.util.Optional;
import java.util.UUID;

@Slf4j
@Service
@RequiredArgsConstructor
public class AiCacheService {

    private static final String KEY_PREFIX = "studiopulse:ai:cache:";

    private final StringRedisTemplate redisTemplate;
    private final AppProperties appProperties;

    public String computeHash(UUID userId, String rawInput, String mode, String model, String tone) {
        String normalizedInput = normalize(rawInput);
        String normalizedMode = normalize(mode).toUpperCase(Locale.ROOT);
        String normalizedModel = normalize(model).toLowerCase(Locale.ROOT);
        String normalizedTone = normalize(tone).toLowerCase(Locale.ROOT);

        String composite = userId + "|" + normalizedInput + "|" + normalizedMode + "|" + normalizedModel + "|" + normalizedTone;
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256")
                .digest(composite.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(digest);
        } catch (NoSuchAlgorithmException ex) {
            throw new IllegalStateException("SHA-256 not available", ex);
        }
    }

    public Optional<String> getCachedResponse(String sha256Key) {
        if (!appProperties.getCache().isEnabled() || sha256Key == null) {
            return Optional.empty();
        }
        try {
            String cached = redisTemplate.opsForValue().get(KEY_PREFIX + sha256Key);
            return Optional.ofNullable(cached);
        } catch (Exception ex) {
            log.warn("Redis cache read failed: {}", ex.getClass().getSimpleName());
            return Optional.empty();
        }
    }

    public void cacheResponse(String sha256Key, String jsonPayload) {
        if (!appProperties.getCache().isEnabled() || sha256Key == null || jsonPayload == null) {
            return;
        }
        long ttlHours = Math.max(1, appProperties.getCache().getTtlHours());
        try {
            redisTemplate.opsForValue().set(KEY_PREFIX + sha256Key, jsonPayload, Duration.ofHours(ttlHours));
        } catch (Exception ex) {
            log.warn("Redis cache write failed: {}", ex.getClass().getSimpleName());
        }
    }

    private static String normalize(String value) {
        if (value == null) {
            return "";
        }
        return value.trim().replaceAll("\\s+", " ");
    }
}
