package ai.studiopulse.backend.service;

import ai.studiopulse.backend.dto.AuthDtos.AuthResponse;
import ai.studiopulse.backend.dto.AuthDtos.LoginRequest;
import ai.studiopulse.backend.dto.AuthDtos.RegisterRequest;
import ai.studiopulse.backend.dto.AuthDtos.UserSummary;
import ai.studiopulse.backend.entity.User;
import ai.studiopulse.backend.exception.DuplicateResourceException;
import ai.studiopulse.backend.exception.ResourceNotFoundException;
import ai.studiopulse.backend.repository.UserRepository;
import ai.studiopulse.backend.security.CustomUserDetails;
import ai.studiopulse.backend.security.JwtService;
import lombok.RequiredArgsConstructor;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.Locale;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class AuthService {

    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;
    private final JwtService jwtService;
    private final AuthenticationManager authenticationManager;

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
        CustomUserDetails userDetails = new CustomUserDetails(saved);
        String token = jwtService.generateToken(userDetails);

        return new AuthResponse(
            token,
            "Bearer",
            jwtService.getExpirationMs(),
            toSummary(saved)
        );
    }

    @Transactional(readOnly = true)
    public AuthResponse login(LoginRequest request) {
        String normalizedEmail = request.email().trim().toLowerCase(Locale.ROOT);
        Authentication authentication = authenticationManager.authenticate(
            new UsernamePasswordAuthenticationToken(normalizedEmail, request.password())
        );

        CustomUserDetails userDetails = (CustomUserDetails) authentication.getPrincipal();
        User user = userRepository.findById(userDetails.getId())
            .orElseThrow(() -> new ResourceNotFoundException("User account not found"));

        String token = jwtService.generateToken(userDetails);
        return new AuthResponse(
            token,
            "Bearer",
            jwtService.getExpirationMs(),
            toSummary(user)
        );
    }

    @Transactional(readOnly = true)
    public UserSummary getCurrentUser(UUID userId) {
        User user = userRepository.findById(userId)
            .orElseThrow(() -> new ResourceNotFoundException("User account not found"));
        return toSummary(user);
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
