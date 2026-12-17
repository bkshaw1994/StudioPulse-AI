package ai.studiopulse.backend.repository;

import ai.studiopulse.backend.entity.VideoPublishRevision;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface VideoPublishRevisionRepository extends JpaRepository<VideoPublishRevision, UUID> {

    List<VideoPublishRevision> findTop25ByUserIdOrderByCreatedAtDesc(UUID userId);

    Optional<VideoPublishRevision> findByIdAndUserId(UUID id, UUID userId);

    void deleteAllByUserId(UUID userId);
}
