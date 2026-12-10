package ai.studiopulse.backend.service;

import ai.studiopulse.backend.dto.GenerationDtos.ChannelSnapshotDto;
import ai.studiopulse.backend.dto.GenerationDtos.ChannelVideoDto;
import ai.studiopulse.backend.exception.BadRequestException;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class YoutubeIngestionServiceTest {

    private final YoutubeIngestionService service = new YoutubeIngestionService(new ObjectMapper());

    @Test
    void detectsAndNormalizesChannelUrlsAndHandles() {
        assertThat(service.isChannelInput("https://www.youtube.com/@Shroud")).isTrue();
        assertThat(service.isChannelInput("@tenz")).isTrue();
        assertThat(service.isChannelInput("https://www.youtube.com/channel/UC1234567890abcdef")).isTrue();
        assertThat(service.isChannelInput("https://www.youtube.com/watch?v=dQw4w9WgXcQ")).isFalse();

        assertThat(service.normalizeChannelUrl("@tenz")).isEqualTo("https://www.youtube.com/@tenz");
        assertThat(service.normalizeChannelUrl("https://youtube.com/@Shroud/videos"))
            .isEqualTo("https://www.youtube.com/@Shroud");
    }

    @Test
    void rejectsVideoUrlInChannelAuditNormalization() {
        assertThatThrownBy(() -> service.normalizeChannelUrl("https://www.youtube.com/watch?v=dQw4w9WgXcQ"))
            .isInstanceOf(BadRequestException.class)
            .hasMessageContaining("video URL");
    }

    @Test
    void computesChannelSnapshotMetricsAndCadence() {
        List<ChannelVideoDto> videos = List.of(
            new ChannelVideoDto("v1", "Radiant Clutch Highlights", "https://youtube.com/watch?v=v1", "", "2026-12-09T10:00:00Z", 1200, 4.9, 55, "desc", false, 25),
            new ChannelVideoDto("v2", "Insane Ace #shorts", "https://youtube.com/shorts/v2", "", "2026-12-06T10:00:00Z", 3600, 4.8, 120, "short", true, 18),
            new ChannelVideoDto("v3", "Best Sensitivity Guide for Ranked Players in Season 9 Extended Edition", "https://youtube.com/watch?v=v3", "", "2026-12-03T10:00:00Z", 600, 4.7, 25, "guide", false, 68)
        );

        ChannelSnapshotDto snapshot = service.buildSnapshotStats(
            "UC123", "BK Gaming", "https://www.youtube.com/@bkshaw1994",
            null, "1.2K subscribers", "Gaming channel", videos
        );

        assertThat(snapshot.videoCount()).isEqualTo(3);
        assertThat(snapshot.totalViews()).isEqualTo(5400L);
        assertThat(snapshot.averageViews()).isEqualTo(1800.0);
        assertThat(snapshot.medianViews()).isEqualTo(1200L);
        assertThat(snapshot.maxViews()).isEqualTo(3600L);
        assertThat(snapshot.shortsCount()).isEqualTo(1);
        assertThat(snapshot.longFormCount()).isEqualTo(2);
        assertThat(snapshot.averageDaysBetweenUploads()).isEqualTo(3.0);
    }
}
