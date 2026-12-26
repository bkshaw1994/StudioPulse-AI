package ai.studiopulse.backend.controller;

import ai.studiopulse.backend.dto.ShortsQueueDtos.BatchEnhanceShortsResponse;
import ai.studiopulse.backend.dto.ShortsQueueDtos.CreateQueuedShortRequest;
import ai.studiopulse.backend.dto.ShortsQueueDtos.EnhanceShortRequest;
import ai.studiopulse.backend.dto.ShortsQueueDtos.QueuedShortResponse;
import ai.studiopulse.backend.dto.ShortsQueueDtos.PostProgressResponse;
import ai.studiopulse.backend.dto.ShortsQueueDtos.SyncNewLongUploadsRequest;
import ai.studiopulse.backend.dto.ShortsQueueDtos.SyncNewLongUploadsResponse;
import ai.studiopulse.backend.dto.ShortsQueueDtos.UpdateQueuedShortRequest;
import ai.studiopulse.backend.exception.GlobalExceptionHandler;
import ai.studiopulse.backend.security.CustomUserDetails;
import ai.studiopulse.backend.service.HistoryService;
import ai.studiopulse.backend.service.ShortsQueueService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.core.io.Resource;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ProblemDetail;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.ExceptionHandler;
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
    private final HistoryService historyService;

    @GetMapping
    @Operation(summary = "List queued ready-to-post Shorts created from the user's long videos")
    public ResponseEntity<List<QueuedShortResponse>> listQueuedShorts(
        @AuthenticationPrincipal CustomUserDetails principal
    ) {
        return ResponseEntity.ok(shortsQueueService.listShorts(principal.getId()));
    }

    @GetMapping("/{shortId}/post-progress")
    @Operation(summary = "Get the current YouTube upload progress for a queued Short")
    public ResponseEntity<PostProgressResponse> getPostProgress(
        @PathVariable UUID shortId,
        @AuthenticationPrincipal CustomUserDetails principal
    ) {
        return ResponseEntity.ok(shortsQueueService.getPostProgress(shortId, principal.getId()));
    }

    @PostMapping("/from-video")
    @Operation(summary = "Create or regenerate a crisp future YouTube Short from any long video")
    public ResponseEntity<QueuedShortResponse> createFromLongVideo(
        @Valid @RequestBody CreateQueuedShortRequest request,
        @AuthenticationPrincipal CustomUserDetails principal
    ) {
        QueuedShortResponse created = shortsQueueService.createFromLongVideo(request, principal.getId());
        historyService.record(principal.getId(), "SHORTS", "CREATED");
        return ResponseEntity.ok(created);
    }

    @PostMapping("/sync-uploads")
    @Operation(summary = "Auto-queue crisp Shorts for newly detected long-form uploads")
    public ResponseEntity<SyncNewLongUploadsResponse> syncNewUploads(
        @Valid @RequestBody SyncNewLongUploadsRequest request,
        @AuthenticationPrincipal CustomUserDetails principal
    ) {
        SyncNewLongUploadsResponse result = shortsQueueService.syncNewLongUploads(request, principal.getId());
        for (QueuedShortResponse created : result.createdShorts()) {
            historyService.record(principal.getId(), "SHORTS", "AUTO_CREATED");
        }
        return ResponseEntity.ok(result);
    }

    @PatchMapping("/{shortId}")
    @Operation(summary = "Update schedule, status, title, or clip range on a queued Short")
    public ResponseEntity<QueuedShortResponse> updateQueuedShort(
        @PathVariable UUID shortId,
        @Valid @RequestBody UpdateQueuedShortRequest request,
        @AuthenticationPrincipal CustomUserDetails principal
    ) {
        QueuedShortResponse updated = shortsQueueService.updateQueuedShort(shortId, request, principal.getId());
        historyService.record(principal.getId(), "SHORTS", "UPDATED");
        return ResponseEntity.ok(updated);
    }

    public ResponseEntity<QueuedShortResponse> cutQueuedShortClip(
        UUID shortId,
        CustomUserDetails principal
    ) {
        return cutQueuedShortClip(shortId, false, principal);
    }

    @PostMapping("/{shortId}/cut")
    @Operation(summary = "Automatically cut the real MP4 Short clip from the source YouTube video")
    public ResponseEntity<QueuedShortResponse> cutQueuedShortClip(
        @PathVariable UUID shortId,
        @RequestParam(value = "preserveOriginalFormat", defaultValue = "false") boolean preserveOriginalFormat,
        @AuthenticationPrincipal CustomUserDetails principal
    ) {
        QueuedShortResponse cut = shortsQueueService.cutClipNow(shortId, null, principal.getId(), preserveOriginalFormat);
        historyService.record(principal.getId(), "SHORTS", "CLIP_CREATED");
        return ResponseEntity.ok(cut);
    }

    public ResponseEntity<QueuedShortResponse> cutQueuedShortClipFromUpload(
        UUID shortId,
        MultipartFile videoFile,
        CustomUserDetails principal
    ) {
        return cutQueuedShortClipFromUpload(shortId, videoFile, false, principal);
    }

    @PostMapping(value = "/{shortId}/cut", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @Operation(summary = "Trim an uploaded long video file into a crisp MP4 Short clip")
    public ResponseEntity<QueuedShortResponse> cutQueuedShortClipFromUpload(
        @PathVariable UUID shortId,
        @RequestPart(value = "videoFile", required = false) MultipartFile videoFile,
        @RequestParam(value = "preserveOriginalFormat", defaultValue = "false") boolean preserveOriginalFormat,
        @AuthenticationPrincipal CustomUserDetails principal
    ) {
        QueuedShortResponse cut = shortsQueueService.cutClipNow(shortId, videoFile, principal.getId(), preserveOriginalFormat);
        historyService.record(principal.getId(), "SHORTS", "CLIP_CREATED");
        return ResponseEntity.ok(cut);
    }

    @GetMapping(value = "/{shortId}/clip.mp4", produces = "video/mp4")
    @Operation(summary = "Stream the automatically cut 9:16 MP4 Short clip inline for in-browser preview")
    public ResponseEntity<Resource> downloadCutClip(
        @PathVariable UUID shortId,
        @AuthenticationPrincipal CustomUserDetails principal
    ) {
        Resource clip = shortsQueueService.loadCutClipResource(shortId, principal.getId());
        return ResponseEntity.ok()
            .contentType(MediaType.valueOf("video/mp4"))
            .header("Content-Disposition", "inline; filename=\"short-preview.mp4\"")
            .cacheControl(org.springframework.http.CacheControl.noStore())
            .body(clip);
    }

    @PostMapping(value = "/{shortId}/post-now", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @Operation(summary = "Post a queued Short immediately (using auto-cut 9:16 MP4 or attached clip)")
    public ResponseEntity<QueuedShortResponse> postQueuedShortNow(
        @PathVariable UUID shortId,
        @RequestPart(value = "videoFile", required = false) MultipartFile videoFile,
        @RequestParam(value = "useAutoCut", required = false, defaultValue = "false") boolean useAutoCut,
        @RequestParam(value = "privacyStatus", required = false, defaultValue = "public") String privacyStatus,
        @AuthenticationPrincipal CustomUserDetails principal
    ) {
        QueuedShortResponse result =
            shortsQueueService.postImmediately(shortId, videoFile, useAutoCut, privacyStatus, principal.getId());
        recordPostResult(principal.getId(), result);
        return ResponseEntity.ok(result);
    }

    @PostMapping("/{shortId}/post-now")
    @Operation(summary = "Mark and post a queued Short immediately")
    public ResponseEntity<QueuedShortResponse> postQueuedShortNowImmediate(
        @PathVariable UUID shortId,
        @RequestParam(value = "useAutoCut", required = false, defaultValue = "false") boolean useAutoCut,
        @RequestParam(value = "privacyStatus", required = false, defaultValue = "public") String privacyStatus,
        @AuthenticationPrincipal CustomUserDetails principal
    ) {
        QueuedShortResponse result =
            shortsQueueService.postImmediately(shortId, null, useAutoCut, privacyStatus, principal.getId());
        recordPostResult(principal.getId(), result);
        return ResponseEntity.ok(result);
    }

    @PostMapping(value = "/{shortId}/post-instagram", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @Operation(summary = "Publish a queued Short directly to Instagram Reels")
    public ResponseEntity<QueuedShortResponse> postQueuedShortToInstagramMultipart(
        @PathVariable UUID shortId,
        @RequestPart(value = "videoFile", required = false) MultipartFile videoFile,
        @RequestParam(value = "useAutoCut", required = false, defaultValue = "false") boolean useAutoCut,
        @AuthenticationPrincipal CustomUserDetails principal
    ) {
        QueuedShortResponse result =
            shortsQueueService.postToInstagramReel(shortId, videoFile, useAutoCut, principal.getId());
        historyService.record(principal.getId(), "SHORTS", "INSTAGRAM_REEL_POSTED");
        return ResponseEntity.ok(result);
    }

    @PostMapping("/{shortId}/post-instagram")
    @Operation(summary = "Publish an auto-cut queued Short directly to Instagram Reels")
    public ResponseEntity<QueuedShortResponse> postQueuedShortToInstagramAutoCut(
        @PathVariable UUID shortId,
        @RequestParam(value = "useAutoCut", required = false, defaultValue = "false") boolean useAutoCut,
        @AuthenticationPrincipal CustomUserDetails principal
    ) {
        QueuedShortResponse result =
            shortsQueueService.postToInstagramReel(shortId, null, useAutoCut, principal.getId());
        historyService.record(principal.getId(), "SHORTS", "INSTAGRAM_REEL_POSTED");
        return ResponseEntity.ok(result);
    }

    @PostMapping("/{shortId}/ai-enhance")
    @Operation(summary = "Upgrade a queued Short with AI captions, dynamic motion, color grade, and mastered audio")
    public ResponseEntity<QueuedShortResponse> enhanceQueuedShort(
        @PathVariable UUID shortId,
        @RequestBody(required = false) @Valid EnhanceShortRequest request,
        @AuthenticationPrincipal CustomUserDetails principal
    ) {
        QueuedShortResponse enhanced = shortsQueueService.enhanceShortWithAi(shortId, request, principal.getId());
        historyService.record(principal.getId(), "SHORTS", "AI_ENHANCED");
        return ResponseEntity.ok(enhanced);
    }

    @PostMapping("/ai-enhance-all")
    @Operation(summary = "Upgrade all queued Shorts with engaging AI edits, synced captions, color pop, and mastered audio")
    public ResponseEntity<BatchEnhanceShortsResponse> enhanceAllQueuedShorts(
        @RequestBody(required = false) @Valid EnhanceShortRequest request,
        @AuthenticationPrincipal CustomUserDetails principal
    ) {
        BatchEnhanceShortsResponse res = shortsQueueService.enhanceAllShortsWithAi(request, principal.getId());
        historyService.record(principal.getId(), "SHORTS", "AI_ENHANCED_ALL");
        return ResponseEntity.ok(res);
    }

    @DeleteMapping("/{shortId}")
    @Operation(summary = "Delete a queued Short")
    public ResponseEntity<Void> deleteQueuedShort(
        @PathVariable UUID shortId,
        @AuthenticationPrincipal CustomUserDetails principal
    ) {
        shortsQueueService.deleteQueuedShort(shortId, principal.getId());
        historyService.record(principal.getId(), "SHORTS", "DELETED");
        return ResponseEntity.noContent().build();
    }

    private void recordPostResult(UUID userId, QueuedShortResponse result) {
        boolean published = result.publishedYoutubeUrl() != null && !result.publishedYoutubeUrl().isBlank();
        historyService.record(userId, "SHORTS", published ? "PUBLISHED" : "MARKED_POSTED");
    }

    @ExceptionHandler(IllegalStateException.class)
    public ProblemDetail handleCutExecutionFailure(IllegalStateException ex, HttpServletRequest request) {
        String raw = ex.getMessage() != null && !ex.getMessage().isBlank()
            ? ex.getMessage()
            : "Automatic video cutting failed";
        String detail = GlobalExceptionHandler.sanitizeDetail(raw);
        ProblemDetail problem = ProblemDetail.forStatusAndDetail(HttpStatus.UNPROCESSABLE_ENTITY, detail);
        problem.setTitle("Video Cut Unsuccessful");
        problem.setType(java.net.URI.create("https://studiopulse.ai/errors/422"));
        problem.setInstance(java.net.URI.create(request.getRequestURI()));
        problem.setProperty("timestamp", java.time.Instant.now());
        return problem;
    }
}
