package ai.studiopulse.backend.service;

import ai.studiopulse.backend.config.AppProperties;
import ai.studiopulse.backend.dto.AuthDtos.AuthResponse;
import ai.studiopulse.backend.dto.AuthDtos.LoginRequest;
import ai.studiopulse.backend.dto.AuthDtos.RefreshTokenRequest;
import ai.studiopulse.backend.dto.AuthDtos.RegisterRequest;
import ai.studiopulse.backend.dto.AuthDtos.UserSummary;
import ai.studiopulse.backend.dto.ProjectDtos.ConnectChannelRequest;
import ai.studiopulse.backend.entity.RefreshToken;
import ai.studiopulse.backend.entity.User;
import ai.studiopulse.backend.exception.ApiException;
import ai.studiopulse.backend.exception.DuplicateResourceException;
import ai.studiopulse.backend.exception.ResourceNotFoundException;
import ai.studiopulse.backend.repository.RefreshTokenRepository;
import ai.studiopulse.backend.repository.UserRepository;
import ai.studiopulse.backend.security.CustomUserDetails;
import ai.studiopulse.backend.security.JwtService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Instant;
import java.util.Base64;
import java.util.HexFormat;
import java.util.Locale;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

@Slf4j
@Service
@RequiredArgsConstructor
public class AuthService {

    private static final SecureRandom SECURE_RANDOM = new SecureRandom();
    private static final Pattern HANDLE_PATTERN = Pattern.compile("(@[A-Za-z0-9_.-]+)");

    private final UserRepository userRepository;
    private final RefreshTokenRepository refreshTokenRepository;
    private final PasswordEncoder passwordEncoder;
    private final JwtService jwtService;
    private final AuthenticationManager authenticationManager;
    private final AppProperties appProperties;

    @Autowired(required = false)
    private YoutubeIngestionService youtubeIngestionService;
    @Autowired(required = false)
    private YoutubePublishService youtubePublishService;
    @Autowired(required = false)
    private ProjectService projectService;
    @Autowired(required = false)
    private SupabaseSyncService supabaseSyncService;

    @Transactional
    public AuthResponse register(RegisterRequest request) {
        String normalizedEmail = request.email().trim().toLowerCase(Locale.ROOT);
        if (userRepository.existsByEmailIgnoreCase(normalizedEmail)) {
            throw new DuplicateResourceException("An account with this email already exists");
        }

        String displayName = (request.fullName() != null && !request.fullName().isBlank())
            ? request.fullName().trim()
            : normalizedEmail.substring(0, normalizedEmail.indexOf('@'));

        String normalizedChannelUrl = null;
        if (request.youtubeChannelUrl() != null && !request.youtubeChannelUrl().isBlank()) {
            normalizedChannelUrl = youtubeIngestionService != null
                ? youtubeIngestionService.normalizeChannelUrl(request.youtubeChannelUrl())
                : request.youtubeChannelUrl().trim();
        }

        User user = User.builder()
            .email(normalizedEmail)
            .fullName(displayName)
            .passwordHash(passwordEncoder.encode(request.password()))
            .youtubeChannelUrl(normalizedChannelUrl)
            .onboardingCompleted(false)
            .build();

        User saved = userRepository.save(user);
        syncUser(saved);

        String projectChannelUrl = normalizedChannelUrl;
        String projectChannelTitle = normalizedChannelUrl != null ? deriveChannelTitle(normalizedChannelUrl) : null;

        if (request.googleOauthToken() != null && !request.googleOauthToken().isBlank() && youtubePublishService != null) {
            YoutubePublishService.ConnectedOauthChannel connected = youtubePublishService.connectWithOauthToken(
                saved.getId(),
                request.googleOauthToken(),
                request.googleOauthClientId(),
                request.googleOauthClientSecret()
            );
            if (projectChannelUrl == null && connected.channelUrl() != null && !connected.channelUrl().isBlank()) {
                projectChannelUrl = connected.channelUrl();
                saved.setYoutubeChannelUrl(projectChannelUrl);
                saved = userRepository.save(saved);
                syncUser(saved);
            }
            if (connected.channelTitle() != null && !connected.channelTitle().isBlank()) {
                projectChannelTitle = connected.channelTitle();
            }
        }

        if (projectChannelUrl != null && projectService != null) {
            projectService.connectOrUpdatePrimaryChannel(
                new ConnectChannelRequest(projectChannelUrl, null, null, null),
                projectChannelUrl,
                projectChannelTitle != null ? projectChannelTitle : deriveChannelTitle(projectChannelUrl),
                saved.getId()
            );
        }

        return issueAuthTokens(saved);
    }

    @Transactional
    public AuthResponse login(LoginRequest request) {
        String normalizedEmail = request.email().trim().toLowerCase(Locale.ROOT);
        Authentication authentication = authenticationManager.authenticate(
            new UsernamePasswordAuthenticationToken(normalizedEmail, request.password())
        );

        CustomUserDetails userDetails = (CustomUserDetails) authentication.getPrincipal();
        User user = userRepository.findById(userDetails.getId())
            .orElseThrow(() -> new ResourceNotFoundException("User account not found"));

        return issueAuthTokens(user);
    }

    @Transactional(noRollbackFor = ApiException.class)
    public AuthResponse refresh(RefreshTokenRequest request) {
        String rawRefreshToken = request.refreshToken() != null ? request.refreshToken().trim() : "";
        if (rawRefreshToken.isBlank()) {
            throw new ApiException(HttpStatus.UNAUTHORIZED, "Invalid Refresh Token", "Refresh token is missing.");
        }

        String hash = sha256Hex(rawRefreshToken);
        RefreshToken existing = refreshTokenRepository.findByTokenHash(hash)
            .orElseThrow(() -> new ApiException(
                HttpStatus.UNAUTHORIZED,
                "Invalid Refresh Token",
                "Session refresh token is invalid or unrecognized. Please sign in again."
            ));

        Instant now = Instant.now();
        if (existing.isRevoked()) {
            // Reuse detection: revoke all active sessions for the account.
            refreshTokenRepository.revokeAllActiveByUserId(existing.getUser().getId(), now);
            log.warn("Detected reuse of revoked refresh token; revoking active sessions");
            throw new ApiException(
                HttpStatus.UNAUTHORIZED,
                "Refresh Token Revoked",
                "This session was already logged out or rotated. Please sign in again."
            );
        }

        if (existing.isExpired(now)) {
            existing.setRevokedAt(now);
            refreshTokenRepository.save(existing);
            throw new ApiException(
                HttpStatus.UNAUTHORIZED,
                "Refresh Token Expired",
                "Your session expired due to timeout. Please sign in again."
            );
        }

        // Atomic single-use claim prevents concurrent refresh race conditions
        int claimed = refreshTokenRepository.revokeIfActive(existing.getId(), now);
        if (claimed == 0) {
            refreshTokenRepository.revokeAllActiveByUserId(existing.getUser().getId(), now);
            throw new ApiException(
                HttpStatus.UNAUTHORIZED,
                "Refresh Token Revoked",
                "This session was already logged out or rotated. Please sign in again."
            );
        }
        existing.setRevokedAt(now);
        syncRefreshToken(existing);

        return issueAuthTokens(existing.getUser());
    }

    @Transactional
    public void logout(String rawRefreshToken) {
        if (rawRefreshToken == null || rawRefreshToken.isBlank()) {
            return;
        }
        String hash = sha256Hex(rawRefreshToken.trim());
        refreshTokenRepository.findByTokenHash(hash).ifPresent(token -> {
            if (!token.isRevoked()) {
                token.setRevokedAt(Instant.now());
                refreshTokenRepository.save(token);
                syncRefreshToken(token);
            }
        });
    }

    @Transactional(readOnly = true)
    public UserSummary getCurrentUser(UUID userId) {
        User user = userRepository.findById(userId)
            .orElseThrow(() -> new ResourceNotFoundException("User account not found"));
        return toSummary(user);
    }

    @Transactional
    public UserSummary completeOnboarding(UUID userId) {
        User user = userRepository.findById(userId)
            .orElseThrow(() -> new ResourceNotFoundException("User account not found"));
        if (!Boolean.TRUE.equals(user.getOnboardingCompleted())) {
            user.setOnboardingCompleted(true);
            user = userRepository.save(user);
            syncUser(user);
        }
        return toSummary(user);
    }

    private AuthResponse issueAuthTokens(User user) {
        CustomUserDetails userDetails = new CustomUserDetails(user);
        String accessToken = jwtService.generateToken(userDetails);

        long refreshTtlMs = Math.max(60_000L, appProperties.getJwt().getRefreshExpirationMs());
        String rawRefreshToken = generateOpaqueRefreshToken();
        Instant now = Instant.now();

        RefreshToken refreshEntity = RefreshToken.builder()
            .user(user)
            .tokenHash(sha256Hex(rawRefreshToken))
            .expiresAt(now.plusMillis(refreshTtlMs))
            .build();
        RefreshToken savedRefresh = refreshTokenRepository.save(refreshEntity);
        syncRefreshToken(savedRefresh);

        return new AuthResponse(
            accessToken,
            rawRefreshToken,
            "Bearer",
            jwtService.getExpirationMs(),
            refreshTtlMs,
            toSummary(user)
        );
    }

    private static String generateOpaqueRefreshToken() {
        byte[] bytes = new byte[48];
        SECURE_RANDOM.nextBytes(bytes);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }

    private static String sha256Hex(String value) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(digest);
        } catch (NoSuchAlgorithmException ex) {
            throw new IllegalStateException("SHA-256 unavailable", ex);
        }
    }

    private void syncUser(User user) {
        if (supabaseSyncService != null) {
            supabaseSyncService.syncUser(user);
        }
    }

    private void syncRefreshToken(RefreshToken token) {
        if (supabaseSyncService != null) {
            supabaseSyncService.syncRefreshToken(token);
        }
    }

    private static String deriveChannelTitle(String normalizedUrl) {
        Matcher m = HANDLE_PATTERN.matcher(normalizedUrl);
        if (m.find()) {
            return m.group(1);
        }
        int lastSlash = normalizedUrl.lastIndexOf('/');
        if (lastSlash >= 0 && lastSlash < normalizedUrl.length() - 1) {
            return normalizedUrl.substring(lastSlash + 1);
        }
        return "My YouTube Channel";
    }

    private UserSummary toSummary(User user) {
        return new UserSummary(
            user.getId(),
            user.getEmail(),
            user.getFullName(),
            user.getYoutubeChannelUrl(),
            Boolean.TRUE.equals(user.getOnboardingCompleted()),
            user.getCreatedAt()
        );
    }
}
