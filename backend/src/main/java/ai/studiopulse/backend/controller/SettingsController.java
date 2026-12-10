package ai.studiopulse.backend.controller;

import ai.studiopulse.backend.dto.SettingsDtos.ApiKeyStatusResponse;
import ai.studiopulse.backend.dto.SettingsDtos.SaveApiKeyRequest;
import ai.studiopulse.backend.security.CustomUserDetails;
import ai.studiopulse.backend.service.SettingsService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/settings")
@RequiredArgsConstructor
@Tag(name = "Settings & BYOK", description = "AES-256-GCM encrypted Gemini API key management and daily free-tier quota")
public class SettingsController {

    private final SettingsService settingsService;

    @GetMapping("/api-key")
    @Operation(summary = "Get BYOK Gemini key mask status and daily quota usage")
    public ResponseEntity<ApiKeyStatusResponse> getApiKeyStatus(
        @AuthenticationPrincipal CustomUserDetails principal
    ) {
        return ResponseEntity.ok(settingsService.getApiKeyStatus(principal.getId()));
    }

    @PutMapping("/api-key")
    @Operation(summary = "Encrypt and store user's personal Gemini API key")
    public ResponseEntity<ApiKeyStatusResponse> saveApiKey(
        @Valid @RequestBody SaveApiKeyRequest request,
        @AuthenticationPrincipal CustomUserDetails principal
    ) {
        return ResponseEntity.ok(settingsService.saveApiKey(principal.getId(), request));
    }

    @DeleteMapping("/api-key")
    @Operation(summary = "Delete user's stored BYOK Gemini API key")
    public ResponseEntity<ApiKeyStatusResponse> deleteApiKey(
        @AuthenticationPrincipal CustomUserDetails principal
    ) {
        return ResponseEntity.ok(settingsService.deleteApiKey(principal.getId()));
    }
}
