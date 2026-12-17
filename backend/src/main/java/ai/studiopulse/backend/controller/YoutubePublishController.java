package ai.studiopulse.backend.controller;

import ai.studiopulse.backend.dto.YoutubePublishDtos.ConnectYoutubeOauthTokenRequest;
import ai.studiopulse.backend.dto.YoutubePublishDtos.LiveYoutubeVideoResponse;
import ai.studiopulse.backend.dto.YoutubePublishDtos.OauthUrlResponse;
import ai.studiopulse.backend.dto.YoutubePublishDtos.SaveYoutubeOauthCredentialsRequest;
import ai.studiopulse.backend.dto.YoutubePublishDtos.ThumbnailUploadRequest;
import ai.studiopulse.backend.dto.YoutubePublishDtos.ThumbnailUploadResponse;
import ai.studiopulse.backend.dto.YoutubePublishDtos.UpdateYoutubeVideoRequest;
import ai.studiopulse.backend.dto.YoutubePublishDtos.UpdateYoutubeVideoResponse;
import ai.studiopulse.backend.dto.YoutubePublishDtos.VideoRevisionResponse;
import ai.studiopulse.backend.dto.YoutubePublishDtos.YoutubeConnectionStatusResponse;
import ai.studiopulse.backend.security.CustomUserDetails;
import ai.studiopulse.backend.service.HistoryService;
import ai.studiopulse.backend.service.YoutubePublishService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.net.URI;
import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/youtube")
@RequiredArgsConstructor
@Tag(
    name = "YouTube Direct Publish (Beta)",
    description = "Beta YouTube Data API v3 OAuth integration for pushing video title, description, chapters, and tags directly to YouTube"
)
public class YoutubePublishController {

    private final YoutubePublishService youtubePublishService;
    private final HistoryService historyService;

    @GetMapping("/status")
    @Operation(summary = "Get the signed-in user's YouTube Direct Publish (Beta) OAuth connection status")
    public ResponseEntity<YoutubeConnectionStatusResponse> getStatus(
        @AuthenticationPrincipal CustomUserDetails principal
    ) {
        return ResponseEntity.ok(youtubePublishService.getStatus(principal.getId()));
    }

    @PutMapping("/oauth/credentials")
    @Operation(summary = "Save encrypted custom Google Cloud OAuth Client ID and Secret for YouTube Direct Publish (Beta)")
    public ResponseEntity<YoutubeConnectionStatusResponse> saveOauthCredentials(
        @Valid @RequestBody SaveYoutubeOauthCredentialsRequest request,
        @AuthenticationPrincipal CustomUserDetails principal
    ) {
        YoutubeConnectionStatusResponse status =
            youtubePublishService.saveOauthCredentials(principal.getId(), request);
        historyService.record(principal.getId(), "SETTINGS", "YOUTUBE_CREDENTIALS_SAVED");
        return ResponseEntity.ok(status);
    }

    @PostMapping("/oauth/authorize-url")
    @Operation(summary = "Generate a Google OAuth 2.0 consent URL for YouTube Direct Publish (Beta)")
    public ResponseEntity<OauthUrlResponse> createAuthorizeUrl(
        @AuthenticationPrincipal CustomUserDetails principal
    ) {
        return ResponseEntity.ok(youtubePublishService.createAuthorizeUrl(principal.getId()));
    }

    @GetMapping("/oauth/callback")
    @Operation(summary = "Handle Google OAuth 2.0 callback, encrypt tokens, and redirect back to the Beta tab")
    public ResponseEntity<Void> handleOauthCallback(
        @RequestParam(value = "code", required = false) String code,
        @RequestParam(value = "state", required = false) String state,
        @RequestParam(value = "error", required = false) String error
    ) {
        String redirectUrl = youtubePublishService.handleOauthCallback(code, state, error);
        return ResponseEntity.status(HttpStatus.FOUND)
            .location(URI.create(redirectUrl))
            .build();
    }

    @PostMapping("/oauth/token")
    @Operation(summary = "Connect YouTube Direct Publish using a Google OAuth access or refresh token")
    public ResponseEntity<YoutubeConnectionStatusResponse> connectWithToken(
        @Valid @RequestBody ConnectYoutubeOauthTokenRequest request,
        @AuthenticationPrincipal CustomUserDetails principal
    ) {
        YoutubeConnectionStatusResponse status =
            youtubePublishService.connectWithOauthToken(principal.getId(), request);
        historyService.record(principal.getId(), "SETTINGS", "YOUTUBE_OAUTH_TOKEN_CONNECTED");
        return ResponseEntity.ok(status);
    }

    @DeleteMapping("/oauth")
    @Operation(summary = "Disconnect YouTube OAuth and wipe stored credentials")
    public ResponseEntity<YoutubeConnectionStatusResponse> disconnect(
        @AuthenticationPrincipal CustomUserDetails principal
    ) {
        YoutubeConnectionStatusResponse status = youtubePublishService.disconnect(principal.getId());
        historyService.record(principal.getId(), "SETTINGS", "YOUTUBE_DISCONNECTED");
        return ResponseEntity.ok(status);
    }

    @GetMapping("/videos/{videoId}/live")
    @Operation(summary = "Fetch live video snippet metadata directly from YouTube Data API v3 (Beta)")
    public ResponseEntity<LiveYoutubeVideoResponse> getLiveVideoSnippet(
        @PathVariable String videoId,
        @AuthenticationPrincipal CustomUserDetails principal
    ) {
        return ResponseEntity.ok(youtubePublishService.fetchLiveVideoSnippet(videoId, principal.getId()));
    }

    @PutMapping("/videos/{videoId}")
    @Operation(summary = "Directly update a YouTube video's title, description, and tags via YouTube Data API v3 (Beta)")
    public ResponseEntity<UpdateYoutubeVideoResponse> updateVideo(
        @PathVariable String videoId,
        @Valid @RequestBody UpdateYoutubeVideoRequest request,
        @AuthenticationPrincipal CustomUserDetails principal
    ) {
        UpdateYoutubeVideoResponse updated =
            youtubePublishService.updateYoutubeVideo(videoId, request, principal.getId());
        historyService.record(principal.getId(), "YOUTUBE", "VIDEO_UPDATED");
        return ResponseEntity.ok(updated);
    }

    @PostMapping("/videos/{videoId}/thumbnail")
    @Operation(summary = "Upload a 1280x720 PNG/JPEG thumbnail directly to YouTube via thumbnails.set (Beta)")
    public ResponseEntity<ThumbnailUploadResponse> uploadThumbnail(
        @PathVariable String videoId,
        @Valid @RequestBody ThumbnailUploadRequest request,
        @AuthenticationPrincipal CustomUserDetails principal
    ) {
        ThumbnailUploadResponse uploaded = youtubePublishService.uploadThumbnail(videoId, request, principal.getId());
        historyService.record(principal.getId(), "YOUTUBE", "THUMBNAIL_UPLOADED");
        return ResponseEntity.ok(uploaded);
    }

    @PostMapping("/videos/{videoId}/rollback/{revisionId}")
    @Operation(summary = "Rollback a video's title, description, and tags to the pre-update snapshot (Beta)")
    public ResponseEntity<UpdateYoutubeVideoResponse> rollbackRevision(
        @PathVariable String videoId,
        @PathVariable UUID revisionId,
        @AuthenticationPrincipal CustomUserDetails principal
    ) {
        UpdateYoutubeVideoResponse restored =
            youtubePublishService.rollbackRevision(videoId, revisionId, principal.getId());
        historyService.record(principal.getId(), "YOUTUBE", "REVISION_ROLLED_BACK");
        return ResponseEntity.ok(restored);
    }

    @GetMapping("/revisions")
    @Operation(summary = "List recent Direct Publish metadata/thumbnail revisions and view/like deltas")
    public ResponseEntity<List<VideoRevisionResponse>> listRevisions(
        @AuthenticationPrincipal CustomUserDetails principal
    ) {
        return ResponseEntity.ok(youtubePublishService.listRevisions(principal.getId()));
    }

    @PostMapping("/revisions/{revisionId}/refresh-impact")
    @Operation(summary = "Refresh live YouTube views and likes for a published revision to measure before/after impact")
    public ResponseEntity<VideoRevisionResponse> refreshRevisionImpact(
        @PathVariable UUID revisionId,
        @AuthenticationPrincipal CustomUserDetails principal
    ) {
        return ResponseEntity.ok(youtubePublishService.refreshRevisionImpact(revisionId, principal.getId()));
    }
}
