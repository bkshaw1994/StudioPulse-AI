package ai.studiopulse.backend.controller;

import ai.studiopulse.backend.dto.InstagramPublishDtos.ConnectInstagramTokenRequest;
import ai.studiopulse.backend.dto.InstagramPublishDtos.InstagramConnectionStatusResponse;
import ai.studiopulse.backend.dto.InstagramPublishDtos.InstagramOauthUrlResponse;
import ai.studiopulse.backend.dto.InstagramPublishDtos.InstagramOverviewResponse;
import ai.studiopulse.backend.dto.InstagramPublishDtos.PublishYoutubeShortInstagramRequest;
import ai.studiopulse.backend.dto.InstagramPublishDtos.SaveInstagramOauthCredentialsRequest;
import ai.studiopulse.backend.dto.InstagramPublishDtos.UploadedInstagramReelResult;
import ai.studiopulse.backend.security.CustomUserDetails;
import ai.studiopulse.backend.service.HistoryService;
import ai.studiopulse.backend.service.InstagramPublishService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import java.net.URI;

@RestController
@RequestMapping("/api/instagram")
@RequiredArgsConstructor
@Tag(
    name = "Instagram Reels Direct Publish",
    description = "Facebook Login for Business OAuth and Instagram Graph API Reels publishing"
)
public class InstagramPublishController {

    private final InstagramPublishService instagramPublishService;
    private final HistoryService historyService;

    @GetMapping("/status")
    @Operation(summary = "Get the signed-in user's Instagram Reels OAuth connection status")
    public ResponseEntity<InstagramConnectionStatusResponse> getStatus(
        @AuthenticationPrincipal CustomUserDetails principal
    ) {
        return ResponseEntity.ok(instagramPublishService.getStatus(principal.getId()));
    }

    @GetMapping("/overview")
    @Operation(summary = "Fetch live Instagram profile, recent Reels metrics, and play/like totals")
    public ResponseEntity<InstagramOverviewResponse> getOverview(
        @AuthenticationPrincipal CustomUserDetails principal
    ) {
        return ResponseEntity.ok(instagramPublishService.getOverview(principal.getId()));
    }

    @PutMapping("/oauth/credentials")
    @Operation(summary = "Save encrypted Meta App ID, App Secret, and Facebook Login Configuration ID")
    public ResponseEntity<InstagramConnectionStatusResponse> saveOauthCredentials(
        @Valid @RequestBody SaveInstagramOauthCredentialsRequest request,
        @AuthenticationPrincipal CustomUserDetails principal
    ) {
        InstagramConnectionStatusResponse status =
            instagramPublishService.saveOauthCredentials(principal.getId(), request);
        historyService.record(principal.getId(), "SETTINGS", "INSTAGRAM_CREDENTIALS_SAVED");
        return ResponseEntity.ok(status);
    }

    @PostMapping("/oauth/authorize-url")
    @Operation(summary = "Generate a Facebook Login for Business OAuth consent URL for Instagram Reels")
    public ResponseEntity<InstagramOauthUrlResponse> createAuthorizeUrl(
        @AuthenticationPrincipal CustomUserDetails principal
    ) {
        return ResponseEntity.ok(instagramPublishService.createAuthorizeUrl(principal.getId()));
    }

    @GetMapping("/oauth/callback")
    @Operation(summary = "Handle Meta OAuth callback, encrypt token, and redirect back to Shorts Queue")
    public ResponseEntity<Void> handleOauthCallback(
        @RequestParam(value = "code", required = false) String code,
        @RequestParam(value = "state", required = false) String state,
        @RequestParam(value = "error", required = false) String error
    ) {
        String redirectUrl = instagramPublishService.handleOauthCallback(code, state, error);
        return ResponseEntity.status(HttpStatus.FOUND)
            .location(URI.create(redirectUrl))
            .build();
    }

    @PostMapping("/oauth/token")
    @Operation(summary = "Connect Instagram Reels publishing using an existing Meta/Instagram Graph token")
    public ResponseEntity<InstagramConnectionStatusResponse> connectWithToken(
        @Valid @RequestBody ConnectInstagramTokenRequest request,
        @AuthenticationPrincipal CustomUserDetails principal
    ) {
        InstagramConnectionStatusResponse status =
            instagramPublishService.connectWithToken(principal.getId(), request);
        historyService.record(principal.getId(), "SETTINGS", "INSTAGRAM_OAUTH_TOKEN_CONNECTED");
        return ResponseEntity.ok(status);
    }

    @DeleteMapping("/oauth")
    @Operation(summary = "Disconnect Instagram OAuth and wipe stored credentials")
    public ResponseEntity<InstagramConnectionStatusResponse> disconnect(
        @AuthenticationPrincipal CustomUserDetails principal
    ) {
        InstagramConnectionStatusResponse status = instagramPublishService.disconnect(principal.getId());
        historyService.record(principal.getId(), "SETTINGS", "INSTAGRAM_DISCONNECTED");
        return ResponseEntity.ok(status);
    }

    @PostMapping(value = "/publish-youtube-short", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @Operation(summary = "Upload an existing YouTube Short to Instagram Reels with caption, YouTube URL, and tags")
    public ResponseEntity<UploadedInstagramReelResult> publishYoutubeShortMultipart(
        @RequestParam("videoId") String videoId,
        @RequestParam(value = "title", required = false) String title,
        @RequestParam(value = "youtubeUrl", required = false) String youtubeUrl,
        @RequestParam(value = "description", required = false) String description,
        @RequestParam(value = "caption", required = false) String caption,
        @RequestPart(value = "videoFile", required = false) MultipartFile videoFile,
        @AuthenticationPrincipal CustomUserDetails principal
    ) {
        UploadedInstagramReelResult result = instagramPublishService.publishYoutubeShortToReel(
            principal.getId(),
            videoId,
            title,
            youtubeUrl,
            description,
            caption,
            videoFile
        );
        historyService.record(principal.getId(), "SHORTS", "INSTAGRAM_REEL_POSTED");
        return ResponseEntity.ok(result);
    }

    @PostMapping("/publish-youtube-short")
    @Operation(summary = "Auto-download a YouTube Short and upload to Instagram Reels with caption, YouTube URL, and tags")
    public ResponseEntity<UploadedInstagramReelResult> publishYoutubeShortJson(
        @Valid @RequestBody PublishYoutubeShortInstagramRequest request,
        @AuthenticationPrincipal CustomUserDetails principal
    ) {
        UploadedInstagramReelResult result = instagramPublishService.publishYoutubeShortToReel(
            principal.getId(),
            request.videoId(),
            request.title(),
            request.youtubeUrl(),
            request.description(),
            request.caption(),
            null
        );
        historyService.record(principal.getId(), "SHORTS", "INSTAGRAM_REEL_POSTED");
        return ResponseEntity.ok(result);
    }
}
