package ai.studiopulse.backend.repository;

import ai.studiopulse.backend.entity.YoutubeAutoReplyAttempt;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface YoutubeAutoReplyAttemptRepository extends JpaRepository<YoutubeAutoReplyAttempt, UUID> {

    boolean existsByUserIdAndCommentId(UUID userId, String commentId);

    Optional<YoutubeAutoReplyAttempt> findByUserIdAndCommentId(UUID userId, String commentId);

    List<YoutubeAutoReplyAttempt> findAllByUserIdAndCommentIdIn(UUID userId, Collection<String> commentIds);

    long countByUserIdAndStatus(UUID userId, String status);

    void deleteAllByUserId(UUID userId);
}
