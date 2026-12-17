package ai.studiopulse.backend.repository;

import ai.studiopulse.backend.entity.YoutubeAutoReplySettings;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface YoutubeAutoReplySettingsRepository extends JpaRepository<YoutubeAutoReplySettings, UUID> {

    Optional<YoutubeAutoReplySettings> findByUserId(UUID userId);

    List<YoutubeAutoReplySettings> findAllByEnabledTrue();

    void deleteAllByUserId(UUID userId);
}
