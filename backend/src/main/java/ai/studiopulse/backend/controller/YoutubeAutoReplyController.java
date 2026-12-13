package ai.studiopulse.backend.controller;

import ai.studiopulse.backend.dto.YoutubeAutoReplyDtos.SettingsResponse;
import ai.studiopulse.backend.dto.YoutubeAutoReplyDtos.UpdateSettingsRequest;
import ai.studiopulse.backend.security.CustomUserDetails;
import ai.studiopulse.backend.service.HistoryService;
import ai.studiopulse.backend.service.YoutubeAutoReplyService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/youtube/auto-reply")
@RequiredArgsConstructor
@Tag(name = "YouTube Comment Auto-Reply", description = "AI-generated replies to new public YouTube comments")
public class YoutubeAutoReplyController {

    private final YoutubeAutoReplyService autoReplyService;
    private final HistoryService historyService;

    @GetMapping
    @Operation(summary = "Get the signed-in user's YouTube comment auto-reply settings")
    public ResponseEntity<SettingsResponse> getSettings(
        @AuthenticationPrincipal CustomUserDetails principal
    ) {
        return ResponseEntity.ok(autoReplyService.getSettings(principal.getId()));
    }

    @PutMapping
    @Operation(summary = "Update the signed-in user's YouTube comment auto-reply settings")
    public ResponseEntity<SettingsResponse> updateSettings(
        @Valid @RequestBody UpdateSettingsRequest request,
        @AuthenticationPrincipal CustomUserDetails principal
    ) {
        SettingsResponse updated = autoReplyService.saveSettings(principal.getId(), request);
        historyService.record(
            principal.getId(),
            "SETTINGS",
            updated.enabled() ? "YOUTUBE_AUTO_REPLY_ENABLED" : "YOUTUBE_AUTO_REPLY_DISABLED"
        );
        return ResponseEntity.ok(updated);
    }
}
