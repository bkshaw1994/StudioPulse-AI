package ai.studiopulse.backend.controller;

import ai.studiopulse.backend.dto.ThumbnailStudioDtos.GenerateThumbnailImageRequest;
import ai.studiopulse.backend.dto.ThumbnailStudioDtos.GeneratedThumbnailImageResponse;
import ai.studiopulse.backend.dto.ThumbnailStudioDtos.ThumbnailRecommendationRequest;
import ai.studiopulse.backend.dto.ThumbnailStudioDtos.ThumbnailRecommendationResponse;
import ai.studiopulse.backend.security.CustomUserDetails;
import ai.studiopulse.backend.service.ThumbnailStudioService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/thumbnails")
@RequiredArgsConstructor
@Tag(
    name = "Thumbnail Studio",
    description = "Separate AI Thumbnail Audit, Update Recommendations, and 16:9 Thumbnail Generation endpoints"
)
public class ThumbnailStudioController {

    private final ThumbnailStudioService thumbnailStudioService;

    @PostMapping("/recommend")
    @Operation(summary = "Analyze a video's current thumbnail and recommend CTR/engagement upgrades + 4 new thumbnail concepts")
    public ResponseEntity<ThumbnailRecommendationResponse> recommendThumbnails(
        @Valid @RequestBody ThumbnailRecommendationRequest request,
        @AuthenticationPrincipal CustomUserDetails principal
    ) {
        return ResponseEntity.ok(thumbnailStudioService.recommendThumbnails(request, principal.getId()));
    }

    @PostMapping("/generate")
    @Operation(summary = "Generate a 1280x720 (16:9) high-CTR YouTube thumbnail image for a concept or custom prompt")
    public ResponseEntity<GeneratedThumbnailImageResponse> generateThumbnail(
        @Valid @RequestBody GenerateThumbnailImageRequest request,
        @AuthenticationPrincipal CustomUserDetails principal
    ) {
        return ResponseEntity.ok(thumbnailStudioService.generateThumbnailImage(request, principal.getId()));
    }
}
