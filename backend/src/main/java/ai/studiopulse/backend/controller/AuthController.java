package ai.studiopulse.backend.controller;

import ai.studiopulse.backend.dto.AuthDtos.AuthResponse;
import ai.studiopulse.backend.dto.AuthDtos.LoginRequest;
import ai.studiopulse.backend.dto.AuthDtos.LogoutRequest;
import ai.studiopulse.backend.dto.AuthDtos.RefreshTokenRequest;
import ai.studiopulse.backend.dto.AuthDtos.RegisterRequest;
import ai.studiopulse.backend.dto.AuthDtos.UserSummary;
import ai.studiopulse.backend.security.CustomUserDetails;
import ai.studiopulse.backend.service.AccountDeletionService;
import ai.studiopulse.backend.service.AuthService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirements;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/auth")
@RequiredArgsConstructor
@Tag(name = "Authentication", description = "User registration, login, token refresh, logout, and profile endpoints")
public class AuthController {

    private final AuthService authService;
    private final AccountDeletionService accountDeletionService;

    @PostMapping("/register")
    @SecurityRequirements
    @Operation(summary = "Register a new creator account and issue access + refresh tokens")
    public ResponseEntity<AuthResponse> register(@Valid @RequestBody RegisterRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED).body(authService.register(request));
    }

    @PostMapping("/login")
    @SecurityRequirements
    @Operation(summary = "Sign in and obtain access + refresh tokens")
    public ResponseEntity<AuthResponse> login(@Valid @RequestBody LoginRequest request) {
        return ResponseEntity.ok(authService.login(request));
    }

    @PostMapping("/refresh")
    @SecurityRequirements
    @Operation(summary = "Rotate refresh token and issue a fresh JWT access token")
    public ResponseEntity<AuthResponse> refresh(@Valid @RequestBody RefreshTokenRequest request) {
        return ResponseEntity.ok(authService.refresh(request));
    }

    @PostMapping("/logout")
    @SecurityRequirements
    @Operation(summary = "Revoke the active refresh token session")
    public ResponseEntity<Void> logout(@RequestBody(required = false) LogoutRequest request) {
        authService.logout(request != null ? request.refreshToken() : null);
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/me")
    @Operation(summary = "Get the currently authenticated user")
    public ResponseEntity<UserSummary> currentUser(@AuthenticationPrincipal CustomUserDetails principal) {
        return ResponseEntity.ok(authService.getCurrentUser(principal.getId()));
    }

    @PostMapping("/onboarding/complete")
    @Operation(summary = "Mark the first-time user onboarding tutorial as completed")
    public ResponseEntity<UserSummary> completeOnboarding(@AuthenticationPrincipal CustomUserDetails principal) {
        return ResponseEntity.ok(authService.completeOnboarding(principal.getId()));
    }

    @DeleteMapping("/account")
    @Operation(summary = "Permanently delete the signed-in account, tokens, projects, and media artifacts")
    public ResponseEntity<Void> deleteAccount(@AuthenticationPrincipal CustomUserDetails principal) {
        accountDeletionService.deleteAccount(principal.getId());
        return ResponseEntity.noContent().build();
    }
}
