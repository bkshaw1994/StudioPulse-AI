package ai.studiopulse.backend.controller;

import ai.studiopulse.backend.dto.ShortsQueueDtos.CreateQueuedShortRequest;
import ai.studiopulse.backend.dto.ShortsQueueDtos.QueuedShortResponse;
import ai.studiopulse.backend.dto.ShortsQueueDtos.SyncNewLongUploadsRequest;
import ai.studiopulse.backend.dto.ShortsQueueDtos.SyncNewLongUploadsResponse;
import ai.studiopulse.backend.dto.ShortsQueueDtos.UpdateQueuedShortRequest;
import ai.studiopulse.backend.security.CustomUserDetails;
import ai.studiopulse.backend.service.ShortsQueueService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/shorts-queue")
@RequiredArgsConstructor
@Tag(
    name = "Shorts Queue",
    description = "Auto-generate and queue crisp ready-to-post YouTube Shorts from long-form uploads"
)
public class ShortsQueueController {

    private final ShortsQueueService shortsQueueService;

    @GetMapping
    @Operation(summary = "List queued ready-to-post Shorts created from the user's long videos")
    public ResponseEntity<List<QueuedShortResponse>> listQueuedShorts(
        @AuthenticationPrincipal CustomUserDetails principal
    ) {
        return ResponseEntity.ok(shortsQueueService.listShorts(principal.getId()));
    }

    @PostMapping("/from-video")
    @Operation(summary = "Create or regenerate a crisp future YouTube Short from any long video")
    public ResponseEntity<QueuedShortResponse> createFromLongVideo(
        @Valid @RequestBody CreateQueuedShortRequest request,
        @AuthenticationPrincipal CustomUserDetails principal
    ) {
        return ResponseEntity.ok(shortsQueueService.createFromLongVideo(request, principal.getId()));
    }

    @PostMapping("/sync-uploads")
    @Operation(summary = "Auto-queue crisp Shorts for newly detected long-form uploads")
    public ResponseEntity<SyncNewLongUploadsResponse> syncNewUploads(
        @Valid @RequestBody SyncNewLongUploadsRequest request,
        @AuthenticationPrincipal CustomUserDetails principal
    ) {
        return ResponseEntity.ok(shortsQueueService.syncNewLongUploads(request, principal.getId()));
    }

    @PatchMapping("/{shortId}")
    @Operation(summary = "Update schedule, status, title, or clip range on a queued Short")
    public ResponseEntity<QueuedShortResponse> updateQueuedShort(
        @PathVariable UUID shortId,
        @Valid @RequestBody UpdateQueuedShortRequest request,
        @AuthenticationPrincipal CustomUserDetails principal
    ) {
        return ResponseEntity.ok(shortsQueueService.updateQueuedShort(shortId, request, principal.getId()));
    }

    @PostMapping(value = "/{shortId}/post-now", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @Operation(summary = "Post a queued Short immediately (optionally uploading an MP4/MOV clip directly to YouTube)")
    public ResponseEntity<QueuedShortResponse> postQueuedShortNow(
        @PathVariable UUID shortId,
        @RequestPart(value = "videoFile", required = false) MultipartFile videoFile,
        @RequestParam(value = "privacyStatus", required = false, defaultValue = "public") String privacyStatus,
        @AuthenticationPrincipal CustomUserDetails principal
    ) {
        return ResponseEntity.ok(shortsQueueService.postImmediately(shortId, videoFile, privacyStatus, principal.getId()));
    }

    @PostMapping("/{shortId}/post-now")
    @Operation(summary = "Mark and post a queued Short immediately")
    public ResponseEntity<QueuedShortResponse> postQueuedShortNowImmediate(
        @PathVariable UUID shortId,
        @RequestParam(value = "privacyStatus", required = false, defaultValue = "public") String privacyStatus,
        @AuthenticationPrincipal CustomUserDetails principal
    ) {
        return ResponseEntity.ok(shortsQueueService.postImmediately(shortId, null, privacyStatus, principal.getId()));
    }

    @DeleteMapping("/{shortId}")
    @Operation(summary = "Delete a queued Short")
    public ResponseEntity<Void> deleteQueuedShort(
        @PathVariable UUID shortId,
        @AuthenticationPrincipal CustomUserDetails principal
    ) {
        shortsQueueService.deleteQueuedShort(shortId, principal.getId());
        return ResponseEntity.noContent().build();
    }
}
