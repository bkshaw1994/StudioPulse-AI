package ai.studiopulse.backend.security;

import ai.studiopulse.backend.config.AppProperties;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.bucket4j.Bandwidth;
import io.github.bucket4j.Bucket;
import io.github.bucket4j.BucketConfiguration;
import io.github.bucket4j.ConsumptionProbe;
import io.github.bucket4j.distributed.ExpirationAfterWriteStrategy;
import io.github.bucket4j.distributed.proxy.ProxyManager;
import io.github.bucket4j.redis.lettuce.cas.LettuceBasedProxyManager;
import io.lettuce.core.RedisClient;
import io.lettuce.core.RedisURI;
import jakarta.annotation.PreDestroy;
import jakarta.servlet.DispatcherType;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ProblemDetail;
import org.springframework.lang.NonNull;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.TimeUnit;

@Slf4j
@Component
public class RateLimitFilter extends OncePerRequestFilter {

    private final AppProperties appProperties;
    private final ObjectMapper objectMapper;
    private final String redisHost;
    private final int redisPort;

    private final Map<String, Bucket> localFallbackBuckets = new ConcurrentHashMap<>();
    private volatile RedisClient redisClient;
    private volatile ProxyManager<byte[]> proxyManager;
    private volatile boolean redisUnavailableLogged = false;

    public RateLimitFilter(
        AppProperties appProperties,
        ObjectMapper objectMapper,
        @Value("${spring.data.redis.host:localhost}") String redisHost,
        @Value("${spring.data.redis.port:6379}") int redisPort
    ) {
        this.appProperties = appProperties;
        this.objectMapper = objectMapper;
        this.redisHost = redisHost;
        this.redisPort = redisPort;
    }

    @Override
    protected boolean shouldNotFilter(@NonNull HttpServletRequest request) {
        if (!appProperties.getRateLimit().isEnabled()) {
            return true;
        }
        if (request.getDispatcherType() == DispatcherType.ASYNC || "OPTIONS".equalsIgnoreCase(request.getMethod())) {
            return true;
        }
        String path = request.getRequestURI();
        return path.startsWith("/api/health")
            || path.startsWith("/actuator")
            || path.startsWith("/v3/api-docs")
            || path.startsWith("/swagger-ui");
    }

    @Override
    protected void doFilterInternal(
        @NonNull HttpServletRequest request,
        @NonNull HttpServletResponse response,
        @NonNull FilterChain filterChain
    ) throws ServletException, IOException {
        RateLimitTarget target = resolveTarget(request);
        ConsumptionProbe probe = consumeToken(target.key(), target.limitPerMinute());

        if (probe.isConsumed()) {
            response.setHeader("X-RateLimit-Remaining", String.valueOf(probe.getRemainingTokens()));
            filterChain.doFilter(request, response);
            return;
        }

        long waitSeconds = Math.max(1L, TimeUnit.NANOSECONDS.toSeconds(probe.getNanosToWaitForRefill()));
        response.setStatus(HttpStatus.TOO_MANY_REQUESTS.value());
        response.setHeader(HttpHeaders.RETRY_AFTER, String.valueOf(waitSeconds));
        response.setContentType(MediaType.APPLICATION_PROBLEM_JSON_VALUE);

        ProblemDetail problem = ProblemDetail.forStatusAndDetail(
            HttpStatus.TOO_MANY_REQUESTS,
            "Rate limit exceeded (" + target.limitPerMinute() + " requests/minute). Please retry after " + waitSeconds + " seconds."
        );
        problem.setTitle("Too Many Requests");
        problem.setType(URI.create("https://studiopulse.ai/errors/429"));
        problem.setInstance(URI.create(request.getRequestURI()));
        problem.setProperty("retryAfterSeconds", waitSeconds);
        problem.setProperty("timestamp", Instant.now());

        objectMapper.writeValue(response.getOutputStream(), problem);
    }

    private ConsumptionProbe consumeToken(String key, long limitPerMinute) {
        ProxyManager<byte[]> manager = getOrCreateProxyManager();
        if (manager != null) {
            try {
                BucketConfiguration config = buildConfig(limitPerMinute);
                return manager.builder()
                    .build(key.getBytes(StandardCharsets.UTF_8), () -> config)
                    .tryConsumeAndReturnRemaining(1);
            } catch (Exception ex) {
                if (!redisUnavailableLogged) {
                    log.warn("Redis Bucket4j unavailable ({}); falling back to in-memory rate limits", ex.getMessage());
                    redisUnavailableLogged = true;
                }
            }
        }

        Bucket localBucket = localFallbackBuckets.computeIfAbsent(key, ignored ->
            Bucket.builder()
                .addLimit(Bandwidth.builder()
                    .capacity(limitPerMinute)
                    .refillGreedy(limitPerMinute, Duration.ofMinutes(1))
                    .build())
                .build()
        );
        return localBucket.tryConsumeAndReturnRemaining(1);
    }

    private ProxyManager<byte[]> getOrCreateProxyManager() {
        if (proxyManager != null) {
            return proxyManager;
        }
        synchronized (this) {
            if (proxyManager == null) {
                try {
                    RedisURI uri = RedisURI.builder()
                        .withHost(redisHost)
                        .withPort(redisPort)
                        .withTimeout(Duration.ofSeconds(2))
                        .build();
                    RedisClient client = RedisClient.create(uri);
                    this.redisClient = client;
                    this.proxyManager = LettuceBasedProxyManager.builderFor(client)
                        .withExpirationStrategy(
                            ExpirationAfterWriteStrategy.basedOnTimeForRefillingBucketUpToMax(Duration.ofMinutes(5))
                        )
                        .build();
                } catch (Exception ex) {
                    if (!redisUnavailableLogged) {
                        log.warn("Could not initialize Lettuce Bucket4j client ({}); using in-memory fallback", ex.getMessage());
                        redisUnavailableLogged = true;
                    }
                    return null;
                }
            }
            return proxyManager;
        }
    }

    private static BucketConfiguration buildConfig(long limitPerMinute) {
        return BucketConfiguration.builder()
            .addLimit(Bandwidth.builder()
                .capacity(limitPerMinute)
                .refillGreedy(limitPerMinute, Duration.ofMinutes(1))
                .build())
            .build();
    }

    private RateLimitTarget resolveTarget(HttpServletRequest request) {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth != null && auth.isAuthenticated() && auth.getPrincipal() instanceof CustomUserDetails user) {
            long userRpm = Math.max(1L, appProperties.getRateLimit().getAuthenticatedRpm());
            return new RateLimitTarget("ratelimit:user:" + user.getId(), userRpm);
        }
        String clientIp = extractClientIp(request);
        long ipRpm = Math.max(1L, appProperties.getRateLimit().getIpRpm());
        return new RateLimitTarget("ratelimit:ip:" + clientIp, ipRpm);
    }

    private static String extractClientIp(HttpServletRequest request) {
        String forwarded = request.getHeader("X-Forwarded-For");
        if (forwarded != null && !forwarded.isBlank()) {
            return forwarded.split(",")[0].trim();
        }
        return request.getRemoteAddr() != null ? request.getRemoteAddr() : "unknown";
    }

    @PreDestroy
    void shutdown() {
        if (redisClient != null) {
            try {
                redisClient.shutdown();
            } catch (Exception ex) {
                log.debug("Error shutting down rate limit RedisClient: {}", ex.getMessage());
            }
        }
    }

    private record RateLimitTarget(String key, long limitPerMinute) {}
}
