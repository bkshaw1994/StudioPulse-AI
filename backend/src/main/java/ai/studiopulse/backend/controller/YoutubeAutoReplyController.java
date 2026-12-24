package ai.studiopulse.backend.controller;

import ai.studiopulse.backend.dto.YoutubeAutoReplyDtos.PostManualReplyRequest;
import ai.studiopulse.backend.dto.YoutubeAutoReplyDtos.PreviewReplyRequest;
import ai.studiopulse.backend.dto.YoutubeAutoReplyDtos.PreviewReplyResponse;
import ai.studiopulse.backend.dto.YoutubeAutoReplyDtos.RecentCommentItem;
import ai.studiopulse.backend.dto.YoutubeAutoReplyDtos.ScanResultResponse;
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
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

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

    @GetMapping("/comments")
    @Operation(summary = "Fetch recent public top-level YouTube comments live without persisting comment text")
    public ResponseEntity<List<RecentCommentItem>> listRecentComments(
        @AuthenticationPrincipal CustomUserDetails principal
    ) {
        return ResponseEntity.ok(autoReplyService.listRecentPublicComments(principal.getId()));
    }

    @PostMapping("/scan")
    @Operation(summary = "Run an immediate scan for new unanswered public comments and post auto-replies")
    public ResponseEntity<ScanResultResponse> scanNow(
        @AuthenticationPrincipal CustomUserDetails principal
    ) {
        return ResponseEntity.ok(autoReplyService.scanNow(principal.getId()));
    }

    @PostMapping("/preview")
    @Operation(summary = "Generate a sanitized AI reply preview for a comment without posting it")
    public ResponseEntity<PreviewReplyResponse> previewReply(
        @Valid @RequestBody PreviewReplyRequest request,
        @AuthenticationPrincipal CustomUserDetails principal
    ) {
        return ResponseEntity.ok(autoReplyService.previewReply(principal.getId(), request));
    }

    @PostMapping("/reply")
    @Operation(summary = "Post a creator-reviewed reply to a single YouTube comment")
    public ResponseEntity<Void> postManualReply(
        @Valid @RequestBody PostManualReplyRequest request,
        @AuthenticationPrincipal CustomUserDetails principal
    ) {
        autoReplyService.postManualReply(principal.getId(), request);
        return ResponseEntity.noContent().build();
    }
}
