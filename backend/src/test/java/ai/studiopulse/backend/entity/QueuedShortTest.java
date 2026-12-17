package ai.studiopulse.backend.entity;

import org.junit.jupiter.api.Test;

import java.time.Instant;

import static org.assertj.core.api.Assertions.assertThat;

class QueuedShortTest {

    @Test
    void lifecycleCallbacksPopulateAndUpdateTimestamps() {
        QueuedShort fresh = QueuedShort.builder().sourceVideoId("abc").build();
        fresh.onCreate();
        assertThat(fresh.getCreatedAt()).isNotNull();
        assertThat(fresh.getUpdatedAt()).isNotNull();

        Instant fixed = Instant.parse("2026-01-01T00:00:00Z");
        fresh.setCreatedAt(fixed);
        fresh.onCreate();
        assertThat(fresh.getCreatedAt()).isEqualTo(fixed);

        fresh.onUpdate();
        assertThat(fresh.getUpdatedAt()).isAfter(fixed);
    }
}
