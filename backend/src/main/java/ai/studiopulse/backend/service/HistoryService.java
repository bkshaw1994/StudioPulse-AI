package ai.studiopulse.backend.service;

import ai.studiopulse.backend.dto.HistoryDtos.HistoryEventResponse;
import ai.studiopulse.backend.entity.HistoryEvent;
import ai.studiopulse.backend.repository.HistoryEventRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class HistoryService {

    private final HistoryEventRepository historyEventRepository;

    @Autowired(required = false)
    private SupabaseSyncService supabaseSyncService;

    @Transactional
    public void record(UUID userId, String category, String action) {
        HistoryEvent saved = historyEventRepository.save(HistoryEvent.builder()
            .userId(userId)
            .category(category)
            .action(action)
            .build());
        if (supabaseSyncService != null) {
            supabaseSyncService.syncHistoryEvent(saved);
        }
    }

    @Transactional(readOnly = true)
    public List<HistoryEventResponse> listRecentEvents(UUID userId) {
        return historyEventRepository.findTop200ByUserIdOrderByCreatedAtDesc(userId).stream()
            .map(event -> new HistoryEventResponse(
                event.getId(),
                event.getCategory(),
                event.getAction(),
                event.getCreatedAt()
            ))
            .toList();
    }
}
