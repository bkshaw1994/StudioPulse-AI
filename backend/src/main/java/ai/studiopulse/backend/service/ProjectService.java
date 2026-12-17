package ai.studiopulse.backend.service;

import ai.studiopulse.backend.dto.GenerationDtos.GenerationRunResponse;
import ai.studiopulse.backend.dto.GenerationDtos.StoredRunPayload;
import ai.studiopulse.backend.dto.ProjectDtos.ConnectChannelRequest;
import ai.studiopulse.backend.dto.ProjectDtos.CreateProjectRequest;
import ai.studiopulse.backend.dto.ProjectDtos.DashboardStatsResponse;
import ai.studiopulse.backend.dto.ProjectDtos.ProjectResponse;
import ai.studiopulse.backend.dto.ProjectDtos.UpdateProjectRequest;
import ai.studiopulse.backend.entity.GenerationRun;
import ai.studiopulse.backend.entity.SourceType;
import ai.studiopulse.backend.entity.User;
import ai.studiopulse.backend.entity.WorkspaceProject;
import ai.studiopulse.backend.exception.ResourceNotFoundException;
import ai.studiopulse.backend.repository.GenerationRunRepository;
import ai.studiopulse.backend.repository.UserRepository;
import ai.studiopulse.backend.repository.WorkspaceProjectRepository;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.util.List;
import java.util.UUID;

@Slf4j
@Service
@RequiredArgsConstructor
public class ProjectService {

    private static final String DEFAULT_TONE = "Hype, Entertaining & Gamer-Native";
    private static final String DEFAULT_AUDIENCE = "Gamers & Streaming Community";

    private final WorkspaceProjectRepository projectRepository;
    private final GenerationRunRepository generationRunRepository;
    private final UserRepository userRepository;
    private final ObjectMapper objectMapper;

    @Autowired(required = false)
    private SupabaseSyncService supabaseSyncService;

    @Transactional(readOnly = true)
    public ProjectResponse getPrimaryChannelWorkspace(UUID userId) {
        return projectRepository.findAllByUserIdOrderByUpdatedAtDesc(userId).stream()
            .findFirst()
            .map(project -> toResponse(project, userId))
            .orElse(null);
    }

    @Transactional
    public ProjectResponse connectOrUpdatePrimaryChannel(
        ConnectChannelRequest request,
        String normalizedChannelUrl,
        String derivedTitle,
        UUID userId
    ) {
        User owner = userRepository.findById(userId)
            .orElseThrow(() -> new ResourceNotFoundException("User account not found"));

        WorkspaceProject project = projectRepository.findAllByUserIdOrderByUpdatedAtDesc(userId)
            .stream()
            .findFirst()
            .orElseGet(() -> WorkspaceProject.builder()
                .user(owner)
                .defaultTone(DEFAULT_TONE)
                .defaultAudience(DEFAULT_AUDIENCE)
                .build());

        project.setTitle(derivedTitle);
        project.setSourceType(SourceType.CHANNEL_AUDIT);
        project.setYoutubeUrl(normalizedChannelUrl);
        if (request.notes() != null) {
            project.setDescription(trimOrNull(request.notes()));
        }
        if (hasText(request.tone())) {
            project.setDefaultTone(request.tone().trim());
        }
        if (hasText(request.audience())) {
            project.setDefaultAudience(request.audience().trim());
        }

        owner.setYoutubeChannelUrl(normalizedChannelUrl);
        User savedOwner = userRepository.save(owner);
        WorkspaceProject saved = projectRepository.save(project);
        if (supabaseSyncService != null) {
            supabaseSyncService.syncUser(savedOwner);
            supabaseSyncService.syncProject(saved);
        }
        return toResponse(saved, userId);
    }

    @Transactional(readOnly = true)
    public List<ProjectResponse> listProjects(UUID userId) {
        return projectRepository.findAllByUserIdOrderByUpdatedAtDesc(userId).stream()
            .map(project -> toResponse(project, userId))
            .toList();
    }

    @Transactional(readOnly = true)
    public ProjectResponse getProject(UUID projectId, UUID userId) {
        WorkspaceProject project = requireOwnedProject(projectId, userId);
        return toResponse(project, userId);
    }

    @Transactional
    public ProjectResponse createProject(CreateProjectRequest request, UUID userId) {
        User owner = userRepository.findById(userId)
            .orElseThrow(() -> new ResourceNotFoundException("User account not found"));

        WorkspaceProject project = WorkspaceProject.builder()
            .user(owner)
            .title(request.title().trim())
            .description(trimOrNull(request.description()))
            .sourceType(request.sourceType() != null ? request.sourceType() : SourceType.TEXT)
            .youtubeUrl(trimOrNull(request.youtubeUrl()))
            .defaultTone(hasText(request.defaultTone()) ? request.defaultTone().trim() : DEFAULT_TONE)
            .defaultAudience(hasText(request.defaultAudience()) ? request.defaultAudience().trim() : DEFAULT_AUDIENCE)
            .build();

        WorkspaceProject saved = projectRepository.save(project);
        if (supabaseSyncService != null) {
            supabaseSyncService.syncProject(saved);
        }
        return toResponse(saved, userId);
    }

    @Transactional
    public ProjectResponse updateProject(UUID projectId, UpdateProjectRequest request, UUID userId) {
        WorkspaceProject project = requireOwnedProject(projectId, userId);
        project.setTitle(request.title().trim());
        project.setDescription(trimOrNull(request.description()));
        if (request.sourceType() != null) {
            project.setSourceType(request.sourceType());
        }
        project.setYoutubeUrl(trimOrNull(request.youtubeUrl()));
        if (hasText(request.defaultTone())) {
            project.setDefaultTone(request.defaultTone().trim());
        }
        if (hasText(request.defaultAudience())) {
            project.setDefaultAudience(request.defaultAudience().trim());
        }

        WorkspaceProject saved = projectRepository.save(project);
        if (supabaseSyncService != null) {
            supabaseSyncService.syncProject(saved);
        }
        return toResponse(saved, userId);
    }

    @Transactional
    public void deleteProject(UUID projectId, UUID userId) {
        WorkspaceProject project = requireOwnedProject(projectId, userId);
        projectRepository.delete(project);
        if (supabaseSyncService != null) {
            supabaseSyncService.deleteRecord("workspace_projects", project.getId());
        }
    }

    @Transactional(readOnly = true)
    public DashboardStatsResponse getDashboardStats(UUID userId) {
        long totalProjects = projectRepository.countByUserId(userId);
        long totalGenerations = generationRunRepository.countByUserId(userId);
        long totalTokensUsed = generationRunRepository.sumTotalTokensByUserId(userId);
        BigDecimal totalCost = generationRunRepository.sumEstimatedCostByUserId(userId);
        long cacheHits = generationRunRepository.countByUserIdAndCacheHitTrue(userId);
        double hitRate = totalGenerations > 0
            ? Math.round((cacheHits * 1000.0) / totalGenerations) / 10.0
            : 0.0;

        return new DashboardStatsResponse(
            totalProjects,
            totalGenerations,
            totalTokensUsed,
            totalCost != null ? totalCost : BigDecimal.ZERO,
            cacheHits,
            hitRate
        );
    }

    @Transactional(readOnly = true)
    public List<GenerationRunResponse> listProjectRuns(UUID projectId, UUID userId) {
        requireOwnedProject(projectId, userId);
        return generationRunRepository.findAllByProjectIdAndUserIdOrderByCreatedAtDesc(projectId, userId)
            .stream()
            .map(this::toRunResponse)
            .toList();
    }

    @Transactional(readOnly = true)
    public GenerationRunResponse getRun(UUID runId, UUID userId) {
        GenerationRun run = requireOwnedRun(runId, userId);
        return toRunResponse(run);
    }

    @Transactional
    public void deleteRun(UUID runId, UUID userId) {
        GenerationRun run = requireOwnedRun(runId, userId);
        generationRunRepository.delete(run);
        if (supabaseSyncService != null) {
            supabaseSyncService.deleteRecord("generation_runs", run.getId());
        }
    }

    @Transactional(readOnly = true)
    public WorkspaceProject requireOwnedProject(UUID projectId, UUID userId) {
        return projectRepository.findByIdAndUserId(projectId, userId)
            .orElseThrow(() -> new ResourceNotFoundException("Workspace project not found"));
    }

    @Transactional(readOnly = true)
    public GenerationRun requireOwnedRun(UUID runId, UUID userId) {
        return generationRunRepository.findByIdAndUserId(runId, userId)
            .orElseThrow(() -> new ResourceNotFoundException("Generation run not found"));
    }

    public GenerationRunResponse toRunResponse(GenerationRun run) {
        StoredRunPayload payload = parseRunPayload(run.getOutputJson(), run.getId());
        int prompt = run.getPromptTokens() != null ? run.getPromptTokens() : 0;
        int output = run.getOutputTokens() != null ? run.getOutputTokens() : 0;

        return new GenerationRunResponse(
            run.getId(),
            run.getProject().getId(),
            run.getParentRunId(),
            run.getRunType(),
            run.getInputPayload(),
            run.getModelUsed(),
            run.getTone(),
            payload != null ? payload.extractedContext() : null,
            payload != null ? payload.publishingKit() : null,
            payload != null ? payload.channelAudit() : null,
            payload != null ? payload.channelSnapshot() : null,
            prompt,
            output,
            prompt + output,
            run.getLatencyMs() != null ? run.getLatencyMs() : 0L,
            run.getEstimatedCostUsd() != null ? run.getEstimatedCostUsd() : BigDecimal.ZERO,
            Boolean.TRUE.equals(run.getCacheHit()),
            run.getCreatedAt()
        );
    }

    public StoredRunPayload parseRunPayload(String json, UUID runId) {
        if (json == null || json.isBlank()) {
            return null;
        }
        try {
            return objectMapper.readValue(json, StoredRunPayload.class);
        } catch (JsonProcessingException ex) {
            log.warn("Failed to deserialize stored generation output");
            return null;
        }
    }

    private ProjectResponse toResponse(WorkspaceProject project, UUID userId) {
        long generationCount = generationRunRepository.countByProjectIdAndUserId(project.getId(), userId);
        long totalTokens = generationRunRepository.sumTotalTokensByProjectIdAndUserId(project.getId(), userId);
        BigDecimal totalCost = generationRunRepository.sumEstimatedCostByProjectIdAndUserId(project.getId(), userId);

        return new ProjectResponse(
            project.getId(),
            project.getTitle(),
            project.getDescription(),
            project.getSourceType(),
            project.getYoutubeUrl(),
            project.getDefaultTone(),
            project.getDefaultAudience(),
            generationCount,
            totalTokens,
            totalCost != null ? totalCost : BigDecimal.ZERO,
            project.getCreatedAt(),
            project.getUpdatedAt()
        );
    }

    private static boolean hasText(String value) {
        return value != null && !value.isBlank();
    }

    private static String trimOrNull(String value) {
        if (value == null || value.isBlank()) {
            return null;
        }
        return value.trim();
    }
}
