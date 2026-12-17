package ai.studiopulse.backend.repository;

import ai.studiopulse.backend.entity.YoutubeAutoReplyAttempt;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.UUID;

public interface YoutubeAutoReplyAttemptRepository extends JpaRepository<YoutubeAutoReplyAttempt, UUID> {

    boolean existsByUserIdAndCommentId(UUID userId, String commentId);

    long countByUserIdAndStatus(UUID userId, String status);

    void deleteAllByUserId(UUID userId);
}
