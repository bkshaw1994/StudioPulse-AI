package ai.studiopulse.backend.service;

import ai.studiopulse.backend.entity.QueuedShort;
import ai.studiopulse.backend.entity.User;
import ai.studiopulse.backend.exception.ResourceNotFoundException;
import ai.studiopulse.backend.repository.GenerationRunRepository;
import ai.studiopulse.backend.repository.HistoryEventRepository;
import ai.studiopulse.backend.repository.QueuedShortRepository;
import ai.studiopulse.backend.repository.RefreshTokenRepository;
import ai.studiopulse.backend.repository.UserRepository;
import ai.studiopulse.backend.repository.VideoPublishRevisionRepository;
import ai.studiopulse.backend.repository.WorkspaceProjectRepository;
import ai.studiopulse.backend.repository.YoutubeAutoReplyAttemptRepository;
import ai.studiopulse.backend.repository.YoutubeAutoReplySettingsRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.UUID;

@Slf4j
@Service
@RequiredArgsConstructor
public class AccountDeletionService {

    private final UserRepository userRepository;
    private final WorkspaceProjectRepository projectRepository;
    private final GenerationRunRepository generationRunRepository;
    private final QueuedShortRepository queuedShortRepository;
    private final VideoPublishRevisionRepository revisionRepository;
    private final HistoryEventRepository historyEventRepository;
    private final YoutubeAutoReplySettingsRepository autoReplySettingsRepository;
    private final YoutubeAutoReplyAttemptRepository autoReplyAttemptRepository;
    private final RefreshTokenRepository refreshTokenRepository;
    private final YoutubePublishService youtubePublishService;
    private final VideoCutService videoCutService;

    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private SupabaseSyncService supabaseSyncService;

    @Transactional
    public void deleteAccount(UUID userId) {
        User user = userRepository.findById(userId)
            .orElseThrow(() -> new ResourceNotFoundException("User account not found"));

        // Best-effort revocation of stored Google OAuth tokens before wiping user data
        try {
            youtubePublishService.disconnect(userId);
        } catch (Exception ex) {
            log.debug("Skipped YouTube OAuth revocation during account deletion: {}", ex.getClass().getSimpleName());
        }

        List<QueuedShort> shorts = queuedShortRepository.findAllByUserIdOrderByCreatedAtDesc(userId);
        for (QueuedShort s : shorts) {
            videoCutService.deleteClipIfExists(s.getCutClipPath());
        }

        queuedShortRepository.deleteAllByUserId(userId);
        generationRunRepository.deleteAllByUserId(userId);
        projectRepository.deleteAllByUserId(userId);
        revisionRepository.deleteAllByUserId(userId);
        historyEventRepository.deleteAllByUserId(userId);
        autoReplyAttemptRepository.deleteAllByUserId(userId);
        autoReplySettingsRepository.deleteAllByUserId(userId);
        refreshTokenRepository.deleteAllByUserId(userId);

        userRepository.delete(user);
        if (supabaseSyncService != null) {
            supabaseSyncService.deleteUserCascade(userId);
        }
        log.info("Deleted user account and associated workspace/token data");
    }
}
