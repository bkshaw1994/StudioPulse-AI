package ai.studiopulse.backend.controller;

import ai.studiopulse.backend.dto.GenerationDtos.ChannelSnapshotDto;
import ai.studiopulse.backend.dto.GenerationDtos.GenerationRunResponse;
import ai.studiopulse.backend.dto.ProjectDtos.CreateProjectRequest;
import ai.studiopulse.backend.dto.ProjectDtos.DashboardStatsResponse;
import ai.studiopulse.backend.dto.ProjectDtos.ProjectResponse;
import ai.studiopulse.backend.dto.ProjectDtos.UpdateProjectRequest;
import ai.studiopulse.backend.security.CustomUserDetails;
import ai.studiopulse.backend.service.HistoryService;
import ai.studiopulse.backend.service.ProjectService;
import ai.studiopulse.backend.service.YoutubeIngestionService;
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

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/projects")
@RequiredArgsConstructor
@Tag(name = "Projects", description = "Workspace project CRUD, telemetry stats, and generation history")
public class ProjectController {

    private final ProjectService projectService;
    private final YoutubeIngestionService youtubeIngestionService;
    private final YoutubePublishService youtubePublishService;
    private final HistoryService historyService;

    @GetMapping
    @Operation(summary = "List all workspace projects for the signed-in user")
    public ResponseEntity<List<ProjectResponse>> listProjects(
        @AuthenticationPrincipal CustomUserDetails principal
    ) {
        return ResponseEntity.ok(projectService.listProjects(principal.getId()));
    }

    @GetMapping("/stats")
    @Operation(summary = "Get workspace dashboard KPIs (projects, tokens, cost, cache hit rate)")
    public ResponseEntity<DashboardStatsResponse> getDashboardStats(
        @AuthenticationPrincipal CustomUserDetails principal
    ) {
        return ResponseEntity.ok(projectService.getDashboardStats(principal.getId()));
    }

    @PostMapping
    @Operation(summary = "Create a new workspace project")
    public ResponseEntity<ProjectResponse> createProject(
        @Valid @RequestBody CreateProjectRequest request,
        @AuthenticationPrincipal CustomUserDetails principal
    ) {
        ProjectResponse created = projectService.createProject(request, principal.getId());
        historyService.record(principal.getId(), "PROJECT", "CREATED");
        return ResponseEntity.status(HttpStatus.CREATED).body(created);
    }

    @GetMapping("/{projectId}")
    @Operation(summary = "Get a workspace project by ID")
    public ResponseEntity<ProjectResponse> getProject(
        @PathVariable UUID projectId,
        @AuthenticationPrincipal CustomUserDetails principal
    ) {
        return ResponseEntity.ok(projectService.getProject(projectId, principal.getId()));
    }

    @PutMapping("/{projectId}")
    @Operation(summary = "Update a workspace project")
    public ResponseEntity<ProjectResponse> updateProject(
        @PathVariable UUID projectId,
        @Valid @RequestBody UpdateProjectRequest request,
        @AuthenticationPrincipal CustomUserDetails principal
    ) {
        ProjectResponse updated = projectService.updateProject(projectId, request, principal.getId());
        historyService.record(principal.getId(), "PROJECT", "UPDATED");
        return ResponseEntity.ok(updated);
    }

    @DeleteMapping("/{projectId}")
    @Operation(summary = "Delete a workspace project and all its runs")
    public ResponseEntity<Void> deleteProject(
        @PathVariable UUID projectId,
        @AuthenticationPrincipal CustomUserDetails principal
    ) {
        ProjectResponse project = projectService.getProject(projectId, principal.getId());
        projectService.deleteProject(projectId, principal.getId());
        historyService.record(principal.getId(), "PROJECT", "DELETED");
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/{projectId}/runs")
    @Operation(summary = "List AI generation runs for a project")
    public ResponseEntity<List<GenerationRunResponse>> listProjectRuns(
        @PathVariable UUID projectId,
        @AuthenticationPrincipal CustomUserDetails principal
    ) {
        return ResponseEntity.ok(projectService.listProjectRuns(projectId, principal.getId()));
    }

    @GetMapping("/{projectId}/channel-analytics")
    @Operation(summary = "Fetch live YouTube channel metadata, video list, and performance metrics")
    public ResponseEntity<ChannelSnapshotDto> getChannelAnalytics(
        @PathVariable UUID projectId,
        @RequestParam(value = "channelUrl", required = false) String channelUrl,
        @AuthenticationPrincipal CustomUserDetails principal
    ) {
        var project = projectService.requireOwnedProject(projectId, principal.getId());
        String targetUrl = (channelUrl != null && !channelUrl.isBlank())
            ? channelUrl.trim()
            : project.getYoutubeUrl();
        ChannelSnapshotDto base = youtubeIngestionService.fetchChannelSnapshot(targetUrl);
        return ResponseEntity.ok(youtubePublishService.enrichSnapshotWithOauthData(principal.getId(), base));
    }
}
