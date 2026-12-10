package ai.studiopulse.backend.service;

import ai.studiopulse.backend.dto.GenerationDtos.ChannelSnapshotDto;
import ai.studiopulse.backend.dto.GenerationDtos.ChannelVideoDto;
import ai.studiopulse.backend.exception.BadRequestException;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Set;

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

    @Test
    void parsesIsoDurationsAndTimedTextCaptions() {
        assertThat(YoutubeIngestionService.parseIsoDurationSeconds("PT42S")).isEqualTo(42);
        assertThat(YoutubeIngestionService.parseIsoDurationSeconds("PT12M34S")).isEqualTo(754);
        assertThat(YoutubeIngestionService.parseIsoDurationSeconds("PT1H2M3S")).isEqualTo(3723);

        String sampleXml = """
            <transcript>
              <text start="0.0" dur="3.5">Yo squad welcome back to Horizon!</text>
              <text start="75.2" dur="4.1">At this boss fight aim at the glowing cryo sac.</text>
            </transcript>
            """;
        var parsed = service.parseTimedTextXml(sampleXml, 2000);
        assertThat(parsed).isPresent();
        assertThat(parsed.get()).contains("[00:00] Yo squad welcome back to Horizon!");
        assertThat(parsed.get()).contains("[01:15] At this boss fight aim at the glowing cryo sac.");
    }

    @Test
    void mergesUushShortsFeedAndDetectsUnlabelledShorts() {
        String primaryXml = """
            <feed xmlns:yt="http://www.youtube.com/xml/schemas/2015" xmlns:media="http://search.yahoo.com/mrss/">
              <entry>
                <yt:videoId>LONG_001</yt:videoId>
                <title>Full Boss Walkthrough</title>
                <link rel="alternate" href="https://www.youtube.com/watch?v=LONG_001"/>
                <published>2026-12-10T02:00:00Z</published>
                <media:group>
                  <media:description>Complete guide</media:description>
                  <media:community><media:statistics views="500"/></media:community>
                </media:group>
              </entry>
            </feed>
            """;
        String shortsXml = """
            <feed xmlns:yt="http://www.youtube.com/xml/schemas/2015" xmlns:media="http://search.yahoo.com/mrss/">
              <entry>
                <yt:videoId>SHORT_084</yt:videoId>
                <title>Rockbreaker Takedown</title>
                <link rel="alternate" href="https://www.youtube.com/watch?v=SHORT_084"/>
                <published>2026-12-10T01:48:45Z</published>
                <media:group>
                  <media:description>Gameplay clip</media:description>
                  <media:community><media:statistics views="120"/></media:community>
                </media:group>
              </entry>
            </feed>
            """;

        List<ChannelVideoDto> primary = service.parseRssXml(primaryXml, false, Set.of());
        List<ChannelVideoDto> shorts = service.parseRssXml(shortsXml, true, Set.of());
        List<ChannelVideoDto> merged = service.mergeChannelFeeds(primary, shorts, Set.of());

        assertThat(merged).hasSize(2);
        assertThat(merged.get(0).videoId()).isEqualTo("LONG_001");
        assertThat(merged.get(0).shortVideo()).isFalse();
        assertThat(merged.get(1).videoId()).isEqualTo("SHORT_084");
        assertThat(merged.get(1).shortVideo()).isTrue();
        assertThat(merged.get(1).url()).isEqualTo("https://www.youtube.com/shorts/SHORT_084");
    }
}
