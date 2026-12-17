package ai.studiopulse.backend.repository;

import ai.studiopulse.backend.entity.QueuedShort;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface QueuedShortRepository extends JpaRepository<QueuedShort, UUID> {

    List<QueuedShort> findAllByUserIdOrderByCreatedAtDesc(UUID userId);

    Optional<QueuedShort> findByIdAndUserId(UUID id, UUID userId);

    Optional<QueuedShort> findFirstByUserIdAndSourceVideoIdOrderByCreatedAtDesc(UUID userId, String sourceVideoId);

    Optional<QueuedShort> findFirstByUserIdAndSourceVideoIdAndCutModeOrderByCreatedAtDesc(
        UUID userId,
        String sourceVideoId,
        String cutMode
    );

    boolean existsByUserIdAndSourceVideoId(UUID userId, String sourceVideoId);

    void deleteAllByUserId(UUID userId);
}
