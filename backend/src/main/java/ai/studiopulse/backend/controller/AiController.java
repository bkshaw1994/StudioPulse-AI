package ai.studiopulse.backend.controller;

import ai.studiopulse.backend.dto.GenerationDtos.AiStatusResponse;
import ai.studiopulse.backend.dto.GenerationDtos.GenerateRequest;
import ai.studiopulse.backend.dto.GenerationDtos.GenerationRunResponse;
import ai.studiopulse.backend.dto.GenerationDtos.SectionRegenerateRequest;
import ai.studiopulse.backend.security.CustomUserDetails;
import ai.studiopulse.backend.service.AiJobService;
import ai.studiopulse.backend.service.AiJobService.AiJobStatusResponse;
import ai.studiopulse.backend.service.AiOrchestratorService;
import ai.studiopulse.backend.service.AiOrchestratorService.GenerationOutcome;
import ai.studiopulse.backend.service.HistoryService;
import ai.studiopulse.backend.service.ProjectService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.time.Instant;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.Executor;

@RestController
@RequestMapping("/api/ai")
@Tag(name = "AI Studio Pipeline", description = "3-step chained Gemini pipeline, vision thumbnail critic, SSE streaming, resumable async jobs, and surgical section regeneration")
public class AiController {

    private final AiOrchestratorService orchestratorService;
    private final ProjectService projectService;
    private final AiJobService aiJobService;
    private final HistoryService historyService;
    private final Executor aiTaskExecutor;

    public AiController(
        AiOrchestratorService orchestratorService,
        ProjectService projectService,
        AiJobService aiJobService,
        HistoryService historyService,
        @Qualifier("aiTaskExecutor") Executor aiTaskExecutor
    ) {
        this.orchestratorService = orchestratorService;
        this.projectService = projectService;
        this.aiJobService = aiJobService;
        this.historyService = historyService;
        this.aiTaskExecutor = aiTaskExecutor;
    }

    @GetMapping("/models")
    @Operation(summary = "Get routed Gemini models and server fallback readiness")
    public ResponseEntity<AiStatusResponse> getAiStatus() {
        return ResponseEntity.ok(orchestratorService.getAiStatus());
    }

    @PostMapping("/generate")
    @Operation(summary = "Run the 3-step chained Gemini pipeline (with Redis SHA-256 cache)")
    public ResponseEntity<GenerationRunResponse> generate(
        @Valid @RequestBody GenerateRequest request,
        @AuthenticationPrincipal CustomUserDetails principal
    ) {
        GenerationOutcome outcome = orchestratorService.generatePublishingKit(request, principal.getId());
        recordGeneratedRun(principal.getId(), outcome.run());
        return ResponseEntity.status(HttpStatus.CREATED)
            .header("X-Cache", outcome.cacheHit() ? "HIT" : "MISS")
            .header("X-Run-Id", outcome.run().id().toString())
            .body(outcome.run());
    }

    @PostMapping("/channel-audit")
    @Operation(summary = "Analyze a YouTube channel URL or @handle and generate interaction & engagement upgrades")
    public ResponseEntity<GenerationRunResponse> auditChannel(
        @Valid @RequestBody GenerateRequest request,
        @AuthenticationPrincipal CustomUserDetails principal
    ) {
        GenerateRequest channelReq = new GenerateRequest(
            request.projectId(),
            ai.studiopulse.backend.entity.SourceType.CHANNEL_AUDIT,
            request.rawContent(),
            request.youtubeUrl(),
            request.tone(),
            request.model(),
            request.titleCandidates()
        );
        GenerationOutcome outcome = orchestratorService.generatePublishingKit(channelReq, principal.getId());
        recordGeneratedRun(principal.getId(), outcome.run());
        return ResponseEntity.status(HttpStatus.CREATED)
            .header("X-Cache", outcome.cacheHit() ? "HIT" : "MISS")
            .header("X-Run-Id", outcome.run().id().toString())
            .body(outcome.run());
    }

    @PostMapping(value = "/generate-media", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @Operation(summary = "Run the 3-step chained Gemini pipeline with an uploaded audio/video clip")
    public ResponseEntity<GenerationRunResponse> generateWithMedia(
        @RequestParam("projectId") UUID projectId,
        @RequestParam(value = "youtubeUrl", required = false) @jakarta.validation.constraints.Size(max = 500) String youtubeUrl,
        @RequestParam(value = "rawContent", required = false) @jakarta.validation.constraints.Size(max = 60000) String rawContent,
        @RequestParam(value = "tone", required = false) @jakarta.validation.constraints.Size(max = 120) String tone,
        @RequestParam(value = "model", required = false) @jakarta.validation.constraints.Size(max = 80) String model,
        @RequestPart(value = "mediaClip", required = false) MultipartFile mediaClip,
        @AuthenticationPrincipal CustomUserDetails principal
    ) {
        GenerateRequest request = new GenerateRequest(
            projectId,
            ai.studiopulse.backend.entity.SourceType.YOUTUBE_URL,
            rawContent,
            youtubeUrl,
            tone,
            model,
            null
        );
        GenerationOutcome outcome = orchestratorService.generatePublishingKitWithMedia(request, mediaClip, principal.getId());
        recordGeneratedRun(principal.getId(), outcome.run());
        return ResponseEntity.status(HttpStatus.CREATED)
            .header("X-Cache", outcome.cacheHit() ? "HIT" : "MISS")
            .header("X-Run-Id", outcome.run().id().toString())
            .body(outcome.run());
    }

    @PostMapping(value = "/generate/stream", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    @Operation(summary = "Stream live 3-step agent pipeline progress via Server-Sent Events")
    public SseEmitter streamGenerate(
        @Valid @RequestBody GenerateRequest request,
        @AuthenticationPrincipal CustomUserDetails principal
    ) {
        UUID userId = principal.getId();
        return orchestratorService.streamPublishingKit(request, userId, run -> recordGeneratedRun(userId, run));
    }

    @PostMapping("/generate/async")
    @Operation(summary = "Start a resumable background 3-step AI pipeline job and return jobId")
    public ResponseEntity<AiJobStatusResponse> startAsyncGenerate(
        @Valid @RequestBody GenerateRequest request,
        @AuthenticationPrincipal CustomUserDetails principal
    ) {
        UUID userId = principal.getId();
        projectService.requireOwnedProject(request.projectId(), userId);

        String jobId = UUID.randomUUID().toString();
        AiJobStatusResponse initial = new AiJobStatusResponse(
            jobId, userId, request.projectId(), "QUEUED", "STAGE:EXTRACTING", null, null, Instant.now()
        );
        aiJobService.save(initial);

        try {
            aiTaskExecutor.execute(() -> {
                try {
                    GenerationOutcome outcome = orchestratorService.generatePublishingKitWithStageCallback(
                        request,
                        userId,
                        stage -> aiJobService.save(new AiJobStatusResponse(
                            jobId, userId, request.projectId(), "RUNNING", stage, null, null, Instant.now()
                        ))
                    );
                    recordGeneratedRun(userId, outcome.run());
                    aiJobService.save(new AiJobStatusResponse(
                        jobId, userId, request.projectId(), "DONE", "DONE", outcome.run(), null, Instant.now()
                    ));
                } catch (Exception ex) {
                    String safeError = ex instanceof ai.studiopulse.backend.exception.ApiException
                        ? sanitizeJobError(ex.getMessage())
                        : "AI generation failed. Please retry.";
                    aiJobService.save(new AiJobStatusResponse(
                        jobId, userId, request.projectId(), "FAILED", "IDLE", null, safeError, Instant.now()
                    ));
                }
            });
        } catch (RuntimeException rejected) {
            aiJobService.save(new AiJobStatusResponse(
                jobId, userId, request.projectId(), "FAILED", "IDLE", null, "AI worker queue is busy. Please retry.", Instant.now()
            ));
            throw rejected;
        }

        return ResponseEntity.status(HttpStatus.ACCEPTED).body(initial);
    }

    @GetMapping("/jobs/{jobId}")
    @Operation(summary = "Poll/resume an async AI generation job status")
    public ResponseEntity<AiJobStatusResponse> getAsyncJobStatus(
        @PathVariable String jobId,
        @AuthenticationPrincipal CustomUserDetails principal
    ) {
        return ResponseEntity.ok(aiJobService.getOwnedJob(jobId, principal.getId()));
    }

    @PostMapping(value = "/thumbnail-critique", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @Operation(summary = "Analyze a thumbnail image (PNG/JPG/WEBP) and up to 3 title candidates with Gemini Vision")
    public ResponseEntity<GenerationRunResponse> critiqueThumbnail(
        @RequestParam("projectId") UUID projectId,
        @RequestPart("image") MultipartFile image,
        @RequestParam("titleCandidates") @jakarta.validation.constraints.Size(max = 5) List<String> titleCandidates,
        @RequestParam(value = "tone", required = false) @jakarta.validation.constraints.Size(max = 120) String tone,
        @RequestParam(value = "model", required = false) @jakarta.validation.constraints.Size(max = 80) String model,
        @AuthenticationPrincipal CustomUserDetails principal
    ) {
        GenerationOutcome outcome = orchestratorService.critiqueThumbnail(
            projectId, image, titleCandidates, tone, model, principal.getId()
        );
        recordGeneratedRun(principal.getId(), outcome.run());
        return ResponseEntity.status(HttpStatus.CREATED)
            .header("X-Cache", outcome.cacheHit() ? "HIT" : "MISS")
            .header("X-Run-Id", outcome.run().id().toString())
            .body(outcome.run());
    }

    @PostMapping("/runs/{runId}/regenerate-section")
    @Operation(summary = "Surgically regenerate a single section (TITLES, DESCRIPTION, SHORTS, HOOKS) as a child run")
    public ResponseEntity<GenerationRunResponse> regenerateSection(
        @PathVariable UUID runId,
        @Valid @RequestBody SectionRegenerateRequest request,
        @AuthenticationPrincipal CustomUserDetails principal
    ) {
        GenerationRunResponse child = orchestratorService.regenerateSection(runId, request, principal.getId());
        recordGeneratedRun(principal.getId(), child);
        return ResponseEntity.status(HttpStatus.CREATED).body(child);
    }

    @GetMapping("/runs/{runId}")
    @Operation(summary = "Fetch a single generation run by ID")
    public ResponseEntity<GenerationRunResponse> getRun(
        @PathVariable UUID runId,
        @AuthenticationPrincipal CustomUserDetails principal
    ) {
        return ResponseEntity.ok(projectService.getRun(runId, principal.getId()));
    }

    @DeleteMapping("/runs/{runId}")
    @Operation(summary = "Delete a generation run")
    public ResponseEntity<Void> deleteRun(
        @PathVariable UUID runId,
        @AuthenticationPrincipal CustomUserDetails principal
    ) {
        projectService.deleteRun(runId, principal.getId());
        historyService.record(principal.getId(), "AI", "RUN_DELETED");
        return ResponseEntity.noContent().build();
    }

    private void recordGeneratedRun(UUID userId, GenerationRunResponse run) {
        historyService.record(userId, "AI", "GENERATED");
    }

    private static String sanitizeJobError(String raw) {
        if (raw == null || raw.isBlank()) {
            return "AI generation failed.";
        }
        String redacted = raw.replaceAll("https?://[^\\s\"'<>]+", "[URL redacted]")
            .replaceAll("(?i)(AIza[0-9A-Za-z_-]{10,}|Bearer\\s+[A-Za-z0-9._-]+)", "[redacted]");
        return redacted.length() > 300 ? redacted.substring(0, 300) : redacted;
    }
}
