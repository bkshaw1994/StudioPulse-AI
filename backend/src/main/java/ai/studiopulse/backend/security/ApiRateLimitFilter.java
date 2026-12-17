package ai.studiopulse.backend.security;

import ai.studiopulse.backend.config.AppProperties;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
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
import java.time.Instant;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * Sliding-window per-user (and per-IP for unauthenticated/auth endpoints) API rate limiter.
 */
@Component
@RequiredArgsConstructor
public class ApiRateLimitFilter extends OncePerRequestFilter {

    private static final long WINDOW_MS = 60_000L;
    private static final int MAX_TRACKED_BUCKETS = 10_000;

    private final AppProperties appProperties;
    private final ObjectMapper objectMapper;
    private final Map<String, WindowCounter> counters = new ConcurrentHashMap<>();

    private static final class WindowCounter {
        private volatile long windowStartMs;
        private final AtomicInteger count = new AtomicInteger(0);

        WindowCounter(long windowStartMs) {
            this.windowStartMs = windowStartMs;
        }
    }

    @Override
    protected void doFilterInternal(
        @NonNull HttpServletRequest request,
        @NonNull HttpServletResponse response,
        @NonNull FilterChain filterChain
    ) throws ServletException, IOException {
        if (!appProperties.getSecurity().isRateLimitEnabled() || "OPTIONS".equalsIgnoreCase(request.getMethod())) {
            filterChain.doFilter(request, response);
            return;
        }

        String uri = request.getRequestURI();
        if (uri == null || !uri.startsWith("/api/") || "/api/health".equals(uri)) {
            filterChain.doFilter(request, response);
            return;
        }

        int limit = resolveLimit(uri);
        String bucketKey = resolveBucketKey(uri, request);
        long now = System.currentTimeMillis();

        if (counters.size() > MAX_TRACKED_BUCKETS) {
            counters.entrySet().removeIf(entry -> now - entry.getValue().windowStartMs >= WINDOW_MS);
        }

        WindowCounter counter = counters.computeIfAbsent(bucketKey, k -> new WindowCounter(now));
        int currentCount;
        long elapsed;
        synchronized (counter) {
            elapsed = now - counter.windowStartMs;
            if (elapsed >= WINDOW_MS) {
                counter.windowStartMs = now;
                counter.count.set(0);
                elapsed = 0;
            }
            currentCount = counter.count.incrementAndGet();
        }

        int remaining = Math.max(0, limit - currentCount);
        response.setHeader("X-RateLimit-Limit", String.valueOf(limit));
        response.setHeader("X-RateLimit-Remaining", String.valueOf(remaining));

        if (currentCount > limit) {
            long retryAfterSec = Math.max(1L, (WINDOW_MS - elapsed + 999L) / 1000L);
            response.setHeader("Retry-After", String.valueOf(retryAfterSec));
            writeTooManyRequests(request, response, retryAfterSec);
            return;
        }

        filterChain.doFilter(request, response);
    }

    private int resolveLimit(String uri) {
        AppProperties.Security sec = appProperties.getSecurity();
        if (uri.startsWith("/api/auth/login") || uri.startsWith("/api/auth/register") || uri.startsWith("/api/auth/refresh")) {
            return Math.max(1, sec.getAuthRateLimitPerMinute());
        }
        if (uri.startsWith("/api/ai/")) {
            return Math.max(1, sec.getAiRateLimitPerMinute());
        }
        return Math.max(1, sec.getUserRateLimitPerMinute());
    }

    private String resolveBucketKey(String uri, HttpServletRequest request) {
        String tier = uri.startsWith("/api/auth/") ? "auth" : (uri.startsWith("/api/ai/") ? "ai" : "api");
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth != null && auth.isAuthenticated() && auth.getPrincipal() instanceof CustomUserDetails principal) {
            return tier + ":user:" + principal.getId();
        }
        return tier + ":ip:" + extractClientIp(request);
    }

    private static String extractClientIp(HttpServletRequest request) {
        String forwarded = request.getHeader("X-Forwarded-For");
        if (forwarded != null && !forwarded.isBlank()) {
            return forwarded.split(",")[0].trim();
        }
        return request.getRemoteAddr() != null ? request.getRemoteAddr() : "unknown";
    }

    private void writeTooManyRequests(
        HttpServletRequest request,
        HttpServletResponse response,
        long retryAfterSec
    ) throws IOException {
        ProblemDetail problem = ProblemDetail.forStatusAndDetail(
            HttpStatus.TOO_MANY_REQUESTS,
            "Rate limit exceeded. Please wait " + retryAfterSec + " seconds before retrying."
        );
        problem.setTitle("Too Many Requests");
        problem.setType(URI.create("https://studiopulse.ai/errors/429"));
        problem.setInstance(URI.create(request.getRequestURI()));
        problem.setProperty("timestamp", Instant.now());
        problem.setProperty("retryAfterSeconds", retryAfterSec);

        response.setStatus(HttpStatus.TOO_MANY_REQUESTS.value());
        response.setContentType(MediaType.APPLICATION_PROBLEM_JSON_VALUE);
        objectMapper.writeValue(response.getOutputStream(), problem);
    }

    public void resetCounters() {
        counters.clear();
    }
}
