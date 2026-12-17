package ai.studiopulse.backend.repository;

import ai.studiopulse.backend.entity.GenerationRun;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.math.BigDecimal;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface GenerationRunRepository extends JpaRepository<GenerationRun, UUID> {

    List<GenerationRun> findAllByProjectIdAndUserIdOrderByCreatedAtDesc(UUID projectId, UUID userId);

    Optional<GenerationRun> findByIdAndUserId(UUID id, UUID userId);

    Optional<GenerationRun> findByIdAndProjectIdAndUserId(UUID id, UUID projectId, UUID userId);

    long countByProjectIdAndUserId(UUID projectId, UUID userId);

    long countByUserId(UUID userId);

    long countByUserIdAndCacheHitTrue(UUID userId);

    @Query("SELECT COALESCE(SUM(g.promptTokens + g.outputTokens), 0) FROM GenerationRun g WHERE g.user.id = :userId")
    long sumTotalTokensByUserId(@Param("userId") UUID userId);

    @Query("SELECT COALESCE(SUM(g.promptTokens + g.outputTokens), 0) FROM GenerationRun g WHERE g.project.id = :projectId AND g.user.id = :userId")
    long sumTotalTokensByProjectIdAndUserId(@Param("projectId") UUID projectId, @Param("userId") UUID userId);

    @Query("SELECT COALESCE(SUM(g.estimatedCostUsd), 0) FROM GenerationRun g WHERE g.user.id = :userId")
    BigDecimal sumEstimatedCostByUserId(@Param("userId") UUID userId);

    @Query("SELECT COALESCE(SUM(g.estimatedCostUsd), 0) FROM GenerationRun g WHERE g.project.id = :projectId AND g.user.id = :userId")
    BigDecimal sumEstimatedCostByProjectIdAndUserId(@Param("projectId") UUID projectId, @Param("userId") UUID userId);

    void deleteAllByUserId(UUID userId);
}
