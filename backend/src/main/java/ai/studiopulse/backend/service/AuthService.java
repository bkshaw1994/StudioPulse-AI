package ai.studiopulse.backend.service;

import ai.studiopulse.backend.config.AppProperties;
import ai.studiopulse.backend.dto.AuthDtos.AuthResponse;
import ai.studiopulse.backend.dto.AuthDtos.LoginRequest;
import ai.studiopulse.backend.dto.AuthDtos.RefreshTokenRequest;
import ai.studiopulse.backend.dto.AuthDtos.RegisterRequest;
import ai.studiopulse.backend.dto.AuthDtos.UserSummary;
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

@Slf4j
@Service
@RequiredArgsConstructor
public class AuthService {

    private static final SecureRandom SECURE_RANDOM = new SecureRandom();

    private final UserRepository userRepository;
    private final RefreshTokenRepository refreshTokenRepository;
    private final PasswordEncoder passwordEncoder;
    private final JwtService jwtService;
    private final AuthenticationManager authenticationManager;
    private final AppProperties appProperties;

    @Transactional
    public AuthResponse register(RegisterRequest request) {
        String normalizedEmail = request.email().trim().toLowerCase(Locale.ROOT);
        if (userRepository.existsByEmailIgnoreCase(normalizedEmail)) {
            throw new DuplicateResourceException("An account with this email already exists");
        }

        String displayName = (request.fullName() != null && !request.fullName().isBlank())
            ? request.fullName().trim()
            : normalizedEmail.substring(0, normalizedEmail.indexOf('@'));

        User user = User.builder()
            .email(normalizedEmail)
            .fullName(displayName)
            .passwordHash(passwordEncoder.encode(request.password()))
            .build();

        User saved = userRepository.save(user);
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
            log.warn("Detected reuse of revoked refresh token for user {}; revoking active sessions", existing.getUser().getId());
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

        existing.setRevokedAt(now);
        refreshTokenRepository.save(existing);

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
            }
        });
    }

    @Transactional(readOnly = true)
    public UserSummary getCurrentUser(UUID userId) {
        User user = userRepository.findById(userId)
            .orElseThrow(() -> new ResourceNotFoundException("User account not found"));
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
        refreshTokenRepository.save(refreshEntity);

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

    private UserSummary toSummary(User user) {
        return new UserSummary(
            user.getId(),
            user.getEmail(),
            user.getFullName(),
            user.getCreatedAt()
        );
    }
}
