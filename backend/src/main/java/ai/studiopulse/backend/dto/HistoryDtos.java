package ai.studiopulse.backend.dto;

import java.time.Instant;
import java.util.UUID;

public final class HistoryDtos {

    private HistoryDtos() {}

    public record HistoryEventResponse(
        UUID id,
        String category,
        String action,
        Instant createdAt
    ) {}
}
