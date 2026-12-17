package ai.studiopulse.backend.service;

import ai.studiopulse.backend.controller.HistoryController;
import ai.studiopulse.backend.entity.HistoryEvent;
import ai.studiopulse.backend.entity.User;
import ai.studiopulse.backend.repository.HistoryEventRepository;
import ai.studiopulse.backend.security.CustomUserDetails;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class HistoryServiceTest {

    @Mock
    private HistoryEventRepository historyEventRepository;

    @Test
    void recordsAndListsRecentEventsViaServiceAndController() {
        UUID userId = UUID.randomUUID();
        HistoryService historyService = new HistoryService(historyEventRepository);
        historyService.record(userId, "YOUTUBE", "VIDEO_UPDATED");

        ArgumentCaptor<HistoryEvent> captor = ArgumentCaptor.forClass(HistoryEvent.class);
        verify(historyEventRepository).save(captor.capture());
        assertThat(captor.getValue().getCategory()).isEqualTo("YOUTUBE");
        assertThat(captor.getValue().getAction()).isEqualTo("VIDEO_UPDATED");

        HistoryEvent stored = HistoryEvent.builder()
            .id(UUID.randomUUID())
            .userId(userId)
            .category("SETTINGS")
            .action("YOUTUBE_CONNECTED")
            .createdAt(Instant.now())
            .build();
        when(historyEventRepository.findTop200ByUserIdOrderByCreatedAtDesc(userId))
            .thenReturn(List.of(stored));

        HistoryController controller = new HistoryController(historyService);
        CustomUserDetails principal = new CustomUserDetails(User.builder()
            .id(userId)
            .email("creator@example.com")
            .fullName("Creator")
            .passwordHash("hash")
            .build());

        var response = controller.listRecentEvents(principal);
        assertThat(response.getBody()).hasSize(1);
        assertThat(response.getBody().getFirst().action()).isEqualTo("YOUTUBE_CONNECTED");
    }
}
