package ai.studiopulse.backend.repository;

import ai.studiopulse.backend.entity.WorkspaceProject;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface WorkspaceProjectRepository extends JpaRepository<WorkspaceProject, UUID> {
    List<WorkspaceProject> findAllByUserIdOrderByUpdatedAtDesc(UUID userId);
    Optional<WorkspaceProject> findByIdAndUserId(UUID id, UUID userId);
    long countByUserId(UUID userId);
    void deleteAllByUserId(UUID userId);
}
