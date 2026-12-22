package ai.studiopulse.backend.service;

import ai.studiopulse.backend.dto.GenerationDtos.ChannelSnapshotDto;
import ai.studiopulse.backend.dto.GenerationDtos.ChannelVideoDto;
import ai.studiopulse.backend.exception.BadRequestException;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;

import java.io.IOException;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.util.List;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;

class YoutubeIngestionServiceTest {

    private final YoutubeIngestionService service = new YoutubeIngestionService(new ObjectMapper());

    @Test
    void detectsAndNormalizesChannelUrlsAndHandles() {
        assertThat(service.isChannelInput("https://www.youtube.com/@Shroud")).isTrue();
        assertThat(service.isChannelInput("@tenz")).isTrue();
        assertThat(service.isChannelInput("https://www.youtube.com/channel/UC1234567890abcdef")).isTrue();
        assertThat(service.isChannelInput("https://www.youtube.com/c/CustomCreator")).isTrue();
        assertThat(service.isChannelInput("https://www.youtube.com/user/LegacyCreator")).isTrue();
        assertThat(service.isChannelInput("https://www.youtube.com/watch?v=dQw4w9WgXcQ")).isFalse();
        assertThat(service.isChannelInput(null)).isFalse();
        assertThat(service.isChannelInput("   ")).isFalse();

        assertThat(service.normalizeChannelUrl("@tenz")).isEqualTo("https://www.youtube.com/@tenz");
        assertThat(service.normalizeChannelUrl("https://youtube.com/@Shroud/videos"))
            .isEqualTo("https://www.youtube.com/@Shroud");
        assertThat(service.normalizeChannelUrl("https://youtube.com/channel/UC1234567890abcdef"))
            .isEqualTo("https://www.youtube.com/channel/UC1234567890abcdef");
        assertThat(service.normalizeChannelUrl("https://youtube.com/c/CustomCreator"))
            .isEqualTo("https://www.youtube.com/c/CustomCreator");
        assertThat(service.normalizeChannelUrl("https://youtube.com/user/LegacyCreator"))
            .isEqualTo("https://www.youtube.com/user/LegacyCreator");
    }

    @Test
    void rejectsInvalidInputsInUrlAndChannelNormalization() {
        assertThatThrownBy(() -> service.normalizeChannelUrl("https://www.youtube.com/watch?v=dQw4w9WgXcQ"))
            .isInstanceOf(BadRequestException.class)
            .hasMessageContaining("video URL");
        assertThatThrownBy(() -> service.normalizeChannelUrl(""))
            .isInstanceOf(BadRequestException.class);
        assertThatThrownBy(() -> service.normalizeChannelUrl("https://example.com/not-youtube"))
            .isInstanceOf(BadRequestException.class);

        assertThat(service.extractVideoId("https://www.youtube.com/shorts/4OB80xxHKO0")).isEqualTo("4OB80xxHKO0");
        assertThat(service.extractVideoId("https://youtu.be/LvK_GMColPE")).isEqualTo("LvK_GMColPE");
        assertThatThrownBy(() -> service.extractVideoId(""))
            .isInstanceOf(BadRequestException.class);
        assertThatThrownBy(() -> service.extractVideoId("https://example.com/nope"))
            .isInstanceOf(BadRequestException.class);
        assertThatThrownBy(() -> service.fetchVideoDetails("bad!", null))
            .isInstanceOf(BadRequestException.class);
    }

    @Test
    void computesChannelSnapshotMetricsAndCadence() {
        List<ChannelVideoDto> videos = List.of(
            new ChannelVideoDto("v1", "Radiant Clutch Highlights", "https://youtube.com/watch?v=v1", "", "2026-12-09T10:00:00Z", 1200, 4.9, 55, "desc", false, 25),
            new ChannelVideoDto("v2", "Insane Ace #shorts", "https://youtube.com/shorts/v2", "", "2026-12-06T10:00:00Z", 3600, 4.8, 120, "short", true, 18),
            new ChannelVideoDto("v3", "Best Sensitivity Guide for Ranked Players in Season 9 Extended Edition", "https://youtube.com/watch?v=v3", "", "2026-12-03T10:00:00Z", 600, 4.7, 25, "guide", false, 68),
            new ChannelVideoDto("v4", "Single Frame", "https://youtube.com/watch?v=v4", "", "bad-date", 200, 4.5, 5, "misc", false, 12)
        );

        ChannelSnapshotDto snapshot = service.buildSnapshotStats(
            "UC123", "BK Gaming", "https://www.youtube.com/@bkshaw1994",
            null, "1.2K subscribers", "Gaming channel", videos
        );

        assertThat(snapshot.videoCount()).isEqualTo(4);
        assertThat(snapshot.totalViews()).isEqualTo(5600L);
        assertThat(snapshot.averageViews()).isEqualTo(1400.0);
        assertThat(snapshot.medianViews()).isEqualTo(900L);
        assertThat(snapshot.maxViews()).isEqualTo(3600L);
        assertThat(snapshot.shortsCount()).isEqualTo(1);
        assertThat(snapshot.longFormCount()).isEqualTo(3);
        assertThat(snapshot.averageDaysBetweenUploads()).isEqualTo(3.0);
        assertThat(snapshot.channelTotalViews()).isEqualTo(5600L);
        assertThat(snapshot.totalComments()).isEqualTo(0L);
        assertThat(snapshot.revenueSynced()).isFalse();

        String auditPayload = service.formatChannelAuditPayload(snapshot, null);
        assertThat(auditPayload)
            .contains("Long-Form Metrics (3 videos)")
            .contains("Shorts Metrics (1 clips)");

        ChannelSnapshotDto emptySnapshot = service.buildSnapshotStats(
            "UC123", "BK Gaming", "https://www.youtube.com/@bkshaw1994",
            null, null, null, List.of()
        );
        assertThat(emptySnapshot.averageDaysBetweenUploads()).isEqualTo(0.0);
        assertThat(emptySnapshot.medianViews()).isEqualTo(0L);
    }

    @Test
    void parsesIsoDurationsAndTimedTextCaptions() {
        assertThat(YoutubeIngestionService.parseIsoDurationSeconds("PT42S")).isEqualTo(42);
        assertThat(YoutubeIngestionService.parseIsoDurationSeconds("PT12M34S")).isEqualTo(754);
        assertThat(YoutubeIngestionService.parseIsoDurationSeconds("PT1H2M3S")).isEqualTo(3723);
        assertThat(YoutubeIngestionService.parseIsoDurationSeconds("")).isEqualTo(0);
        assertThat(YoutubeIngestionService.parseIsoDurationSeconds("INVALID")).isEqualTo(0);

        String sampleXml = """
            <transcript>
              <text start="0.0" dur="3.5">Yo squad welcome back to Horizon &amp; Friends!</text>
              <text start="75.2" dur="4.1">At this boss fight aim at the glowing cryo sac.</text>
              <text start="120.0" dur="2.0">   </text>
            </transcript>
            """;
        var parsed = service.parseTimedTextXml(sampleXml, 2000);
        assertThat(parsed).isPresent();
        assertThat(parsed.get()).contains("[00:00] Yo squad welcome back to Horizon & Friends!");
        assertThat(parsed.get()).contains("[01:15] At this boss fight aim at the glowing cryo sac.");

        assertThat(service.parseTimedTextXml("<transcript></transcript>", 2000)).isEmpty();
        assertThat(service.parseTimedTextXml("not-xml", 2000)).isEmpty();
        assertThat(service.extractTranscriptFromWatchHtml("", 500)).isEmpty();
        assertThat(service.extractTranscriptFromWatchHtml("<html>no captions</html>", 500)).isEmpty();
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

    @Test
    @SuppressWarnings("unchecked")
    void fetchesChannelSnapshotIngestionPayloadAndVideoDetailsOverHttp() throws Exception {
        HttpClient mockHttp = Mockito.mock(HttpClient.class);
        YoutubeIngestionService httpService = new YoutubeIngestionService(new ObjectMapper(), mockHttp);

        String channelHtml = """
            <html>
              <meta property="og:title" content="Bishal Kumar Shaw &amp; Co">
              <meta property="og:image" content="https://yt3.ggpht.com/avatar.jpg">
              <meta property="og:description" content="PS5 walkthroughs &amp; gaming tips">
              <script>{"externalId":"UCJ2aOAXIj9Xd4wj5QukpEBg","subscriberCountText":{"simpleText":"1.5K subscribers"}}</script>
            </html>
            """;
        String shortsTabHtml = "<html><a href=\"/shorts/4OB80xxHKO0\">Short</a></html>";
        String mainRss = """
            <feed xmlns:yt="http://www.youtube.com/xml/schemas/2015" xmlns:media="http://search.yahoo.com/mrss/">
              <entry>
                <yt:videoId>CoHMn6F2cQk</yt:videoId>
                <title>Horizon Forbidden West Full Guide</title>
                <link rel="alternate" href="https://www.youtube.com/watch?v=CoHMn6F2cQk"/>
                <published>2026-12-09T16:37:48Z</published>
                <media:group>
                  <media:description>Full PS5 walkthrough with chapters and tips.</media:description>
                  <media:community>
                    <media:starRating count="12" average="4.9"/>
                    <media:statistics views="420"/>
                  </media:community>
                </media:group>
              </entry>
            </feed>
            """;
        String uushRss = """
            <feed xmlns:yt="http://www.youtube.com/xml/schemas/2015" xmlns:media="http://search.yahoo.com/mrss/">
              <entry>
                <yt:videoId>4OB80xxHKO0</yt:videoId>
                <title>Rockbreaker Takedown</title>
                <link rel="alternate" href="https://www.youtube.com/shorts/4OB80xxHKO0"/>
                <published>2026-12-10T01:48:45Z</published>
                <media:group>
                  <media:description></media:description>
                  <media:community>
                    <media:starRating count="4" average="5.0"/>
                    <media:statistics views="95"/>
                  </media:community>
                </media:group>
              </entry>
            </feed>
            """;
        String watchHtml = """
            <html>
              <meta name="description" content="Rich PS5 boss guide &amp; loadouts">
              <script>"captionTracks":[{"languageCode":"en","baseUrl":"https://www.youtube.com/api/timedtext?v=CoHMn6F2cQk"}]</script>
            </html>
            """;
        String timedTextXml = """
            <transcript>
              <text start="0.0" dur="4.0">Welcome back to the Horizon boss breakdown.</text>
              <text start="65.0" dur="3.5">Freeze the Shellsnapper first.</text>
            </transcript>
            """;
        String oembedJson = """
            {"title":"Horizon Forbidden West Full Guide","author_name":"Bishal Kumar Shaw"}
            """;

        when(mockHttp.send(any(HttpRequest.class), any(HttpResponse.BodyHandler.class))).thenAnswer(inv -> {
            HttpRequest req = inv.getArgument(0);
            String uri = req.uri().toString();
            HttpResponse<String> res = Mockito.mock(HttpResponse.class);
            when(res.statusCode()).thenReturn(200);
            if (uri.equals("https://www.youtube.com/@bkshaw1994")) {
                when(res.body()).thenReturn(channelHtml);
            } else if (uri.equals("https://www.youtube.com/@bkshaw1994/shorts")) {
                when(res.body()).thenReturn(shortsTabHtml);
            } else if (uri.contains("channel_id=UCJ2aOAXIj9Xd4wj5QukpEBg")) {
                when(res.body()).thenReturn(mainRss);
            } else if (uri.contains("playlist_id=UUSHJ2aOAXIj9Xd4wj5QukpEBg")) {
                when(res.body()).thenReturn(uushRss);
            } else if (uri.contains("oembed")) {
                when(res.body()).thenReturn(oembedJson);
            } else if (uri.contains("timedtext")) {
                when(res.body()).thenReturn(timedTextXml);
            } else if (uri.contains("watch?v=")) {
                when(res.body()).thenReturn(watchHtml);
            } else {
                when(res.statusCode()).thenReturn(404);
                when(res.body()).thenReturn("");
            }
            return res;
        });

        ChannelSnapshotDto snapshot = httpService.fetchChannelSnapshot("@bkshaw1994");
        assertThat(snapshot.channelId()).isEqualTo("UCJ2aOAXIj9Xd4wj5QukpEBg");
        assertThat(snapshot.channelTitle()).isEqualTo("Bishal Kumar Shaw & Co");
        assertThat(snapshot.subscriberText()).isEqualTo("1.5K subscribers");
        assertThat(snapshot.videoCount()).isEqualTo(2);
        assertThat(snapshot.shortsCount()).isEqualTo(1);
        assertThat(snapshot.longFormCount()).isEqualTo(1);

        String auditPayload = httpService.buildChannelAuditPayload("@bkshaw1994", "Focus on PS5 viewers");
        assertThat(auditPayload)
            .contains("Channel Title: Bishal Kumar Shaw & Co")
            .contains("Rockbreaker Takedown")
            .contains("Format: Short")
            .contains("Focus on PS5 viewers");

        String videoPayload = httpService.buildIngestionPayload("https://www.youtube.com/watch?v=CoHMn6F2cQk", "Extra outline");
        assertThat(videoPayload)
            .contains("Video Title: Horizon Forbidden West Full Guide")
            .contains("Video Metadata Description: Rich PS5 boss guide & loadouts")
            .contains("[00:00] Welcome back to the Horizon boss breakdown.")
            .contains("Extra outline");

        ChannelVideoDto matchedDetails = httpService.fetchVideoDetails("CoHMn6F2cQk", "https://www.youtube.com/@bkshaw1994");
        assertThat(matchedDetails.hasCaptions()).isTrue();
        assertThat(matchedDetails.transcriptPreview()).contains("Freeze the Shellsnapper first.");
        assertThat(matchedDetails.descriptionSnippet()).isEqualTo("Rich PS5 boss guide & loadouts");

        ChannelVideoDto directFallback = httpService.fetchVideoDetails("OTHERVID123", null);
        assertThat(directFallback.videoId()).isEqualTo("OTHERVID123");
        assertThat(directFallback.title()).isEqualTo("Horizon Forbidden West Full Guide");
        assertThat(directFallback.hasCaptions()).isTrue();
    }

    @Test
    @SuppressWarnings("unchecked")
    void handlesHttpErrorsGracefullyWhenFetchingChannelAndVideo() throws Exception {
        HttpClient failingHttp = Mockito.mock(HttpClient.class);
        when(failingHttp.send(any(HttpRequest.class), any(HttpResponse.BodyHandler.class)))
            .thenThrow(new IOException("network disabled"));
        YoutubeIngestionService httpService = new YoutubeIngestionService(new ObjectMapper(), failingHttp);

        ChannelSnapshotDto fallback = httpService.fetchChannelSnapshot("https://www.youtube.com/channel/UC1234567890abcdef");
        assertThat(fallback.channelId()).isEqualTo("UC1234567890abcdef");
        assertThat(fallback.videoCount()).isZero();

        ChannelVideoDto videoFallback = httpService.fetchVideoDetails("LvK_GMColPE", "https://www.youtube.com/@bkshaw1994");
        assertThat(videoFallback.title()).isEqualTo("YouTube Video (LvK_GMColPE)");
        assertThat(videoFallback.hasCaptions()).isFalse();
    }

    @Test
    @SuppressWarnings("unchecked")
    void parsesModernAboutSubscribersLifetimeViewsAndPublicComments() throws Exception {
        HttpClient mockHttp = Mockito.mock(HttpClient.class);
        YoutubeIngestionService httpService = new YoutubeIngestionService(new ObjectMapper(), mockHttp);

        String modernChannelHtml = """
            <html>
              <meta property="og:title" content="BK Gaming">
              <script>{"externalId":"UC_MODERN_CHANNEL_123456","text":{"content":"42 subscribers"}}</script>
            </html>
            """;
        String aboutHtml = """
            <html>
              <script>{"subscriberCountText":"42 subscribers","viewCountText":"1,741 views"}</script>
            </html>
            """;
        String rssXml = """
            <feed xmlns:yt="http://www.youtube.com/xml/schemas/2015" xmlns:media="http://search.yahoo.com/mrss/">
              <entry>
                <yt:videoId>VID_A</yt:videoId>
                <title>Guide Part 1</title>
                <link rel="alternate" href="https://www.youtube.com/watch?v=VID_A"/>
                <published>2026-12-09T10:00:00Z</published>
                <media:group><media:community><media:statistics views="300"/></media:community></media:group>
              </entry>
            </feed>
            """;
        String watchWithComments = """
            <html>
              <script>{"title":{"runs":[{"text":"Comments"}]},"contextualInfo":{"runs":[{"text":"1.2K"}]}}</script>
            </html>
            """;

        when(mockHttp.send(any(HttpRequest.class), any(HttpResponse.BodyHandler.class))).thenAnswer(inv -> {
            HttpRequest req = inv.getArgument(0);
            String uri = req.uri().toString();
            HttpResponse<String> res = Mockito.mock(HttpResponse.class);
            when(res.statusCode()).thenReturn(200);
            if (uri.endsWith("/about")) {
                when(res.body()).thenReturn(aboutHtml);
            } else if (uri.endsWith("/@modern")) {
                when(res.body()).thenReturn(modernChannelHtml);
            } else if (uri.contains("channel_id=UC_MODERN_CHANNEL_123456")) {
                when(res.body()).thenReturn(rssXml);
            } else if (uri.contains("watch?v=VID_A")) {
                when(res.body()).thenReturn(watchWithComments);
            } else {
                when(res.statusCode()).thenReturn(404);
                when(res.body()).thenReturn("");
            }
            return res;
        });

        ChannelSnapshotDto snapshot = httpService.fetchChannelSnapshot("https://www.youtube.com/@modern");
        assertThat(snapshot.subscriberText()).isEqualTo("42 subscribers");
        assertThat(snapshot.channelTotalViews()).isEqualTo(1741L);
        assertThat(snapshot.totalComments()).isEqualTo(1200L);
        assertThat(snapshot.revenueSynced()).isFalse();
        assertThat(YoutubeIngestionService.parseCompactNumber("3.4M views")).isEqualTo(3_400_000L);
        assertThat(YoutubeIngestionService.parseCompactNumber("bad")).isZero();
        assertThat(YoutubeIngestionService.extractCommentCountFromWatchHtml(
            "\\x22text\\x22:\\x22Comments\\x22,\\x22contextualInfo\\x22:\\x7b\\x22runs\\x22:\\x5b\\x7b\\x22text\\x22:\\x227\\x22"
        )).isEqualTo(7L);
    }

    @Test
    @SuppressWarnings("unchecked")
    void fallsBackToVideosAndShortsHtmlTabsWhenRssReturns503() throws Exception {
        HttpClient mockHttp = Mockito.mock(HttpClient.class);
        YoutubeIngestionService httpService = new YoutubeIngestionService(new ObjectMapper(), mockHttp);

        String channelHtml = """
            <html>
              <meta property="og:title" content="Bishal Kumar Shaw">
              <script>{"externalId":"UC_RSS_DOWN_1234567890AB","content":"42 subscribers"}</script>
            </html>
            """;
        String videosTabHtml = """
            <html><script>var ytInitialData = {
              "contents": {"twoColumnBrowseResultsRenderer": {"tabs": [{"tabRenderer": {"content": {"richGridRenderer": {"contents": [
                {"richItemRenderer": {"content": {"lockupViewModel": {
                  "contentId": "LongHtmlVid1",
                  "contentImage": {"thumbnailViewModel": {"overlays": [{"thumbnailBottomOverlayViewModel": {"badges": [{"thumbnailBadgeViewModel": {"text": "5:56"}}]}}]}},
                  "metadata": {"lockupMetadataViewModel": {
                    "title": {"content": "Keruf Salvage Camp Walkthrough"},
                    "metadata": {"contentMetadataViewModel": {"metadataRows": [{"metadataParts": [
                      {"text": {"content": "120"}, "accessibilityLabel": "120 views"},
                      {"text": {"content": "2 days ago"}}
                    ]}]}}
                  }}
                }}}},
                {"richItemRenderer": {"content": {"videoRenderer": {
                  "videoId": "ClassicVid2",
                  "title": {"runs": [{"text": "Classic Boss Guide"}]},
                  "viewCountText": {"simpleText": "450 views"},
                  "publishedTimeText": {"simpleText": "1 week ago"},
                  "lengthText": {"simpleText": "1:02:10"}
                }}}}
              ]}}}}]}}
            };</script></html>
            """;
        String shortsTabHtml = """
            <html><script>var ytInitialData = {
              "contents": {"richGridRenderer": {"contents": [
                {"richItemRenderer": {"content": {"shortsLockupViewModel": {
                  "entityId": "shorts-shelf-item-ShortHtml3",
                  "onTap": {"innertubeCommand": {"reelWatchEndpoint": {"videoId": "ShortHtml3"}}},
                  "overlayMetadata": {
                    "primaryText": {"content": "Quick Trophy Trick"},
                    "secondRow": {"metadataParts": [{"text": {"content": "65 views"}}]}
                  }
                }}}}
              ]}}
            };</script></html>
            """;
        String shortWatchHtml = """
            <html>
              <meta itemprop="uploadDate" content="2026-12-11T10:58:28-08:00">
              <script>{"lengthSeconds":"42","title":{"runs":[{"text":"Comments"}]},"contextualInfo":{"runs":[{"text":"4"}]}}</script>
            </html>
            """;

        when(mockHttp.send(any(HttpRequest.class), any(HttpResponse.BodyHandler.class))).thenAnswer(inv -> {
            String uri = ((HttpRequest) inv.getArgument(0)).uri().toString();
            HttpResponse<String> res = Mockito.mock(HttpResponse.class);
            if (uri.contains("feeds/videos.xml")) {
                when(res.statusCode()).thenReturn(503);
                when(res.body()).thenReturn("");
            } else if (uri.endsWith("/videos")) {
                when(res.statusCode()).thenReturn(200);
                when(res.body()).thenReturn(videosTabHtml);
            } else if (uri.endsWith("/shorts")) {
                when(res.statusCode()).thenReturn(200);
                when(res.body()).thenReturn(shortsTabHtml);
            } else if (uri.endsWith("/about")) {
                when(res.statusCode()).thenReturn(200);
                when(res.body()).thenReturn("{\"viewCountText\":\"1,854 views\"}");
            } else if (uri.contains("watch?v=ShortHtml3")) {
                when(res.statusCode()).thenReturn(200);
                when(res.body()).thenReturn(shortWatchHtml);
            } else if (uri.endsWith("/@rssdown")) {
                when(res.statusCode()).thenReturn(200);
                when(res.body()).thenReturn(channelHtml);
            } else {
                when(res.statusCode()).thenReturn(404);
                when(res.body()).thenReturn("");
            }
            return res;
        });

        ChannelSnapshotDto snapshot = httpService.fetchChannelSnapshot("https://www.youtube.com/@rssdown");
        assertThat(snapshot.videoCount()).isEqualTo(3);
        assertThat(snapshot.longFormCount()).isEqualTo(2);
        assertThat(snapshot.shortsCount()).isEqualTo(1);
        assertThat(snapshot.totalViews()).isEqualTo(635L);
        assertThat(snapshot.channelTotalViews()).isEqualTo(1854L);
        assertThat(snapshot.videos().stream().filter(v -> "LongHtmlVid1".equals(v.videoId())).findFirst().get().durationSeconds())
            .isEqualTo(356);
        assertThat(snapshot.videos().stream().filter(v -> "ShortHtml3".equals(v.videoId())).findFirst().get().publishedAt())
            .isEqualTo("2026-12-11T18:58:28Z");
        assertThat(YoutubeIngestionService.parseClockDurationSeconds("LIVE")).isZero();
        assertThat(YoutubeIngestionService.parseRelativePublishedIso("3 months ago")).isNotBlank();
    }

    @Test
    @SuppressWarnings("unchecked")
    void mergesRssWithVideosShortsStreamsAndFollowsContinuations() throws Exception {
        HttpClient mockHttp = Mockito.mock(HttpClient.class);
        YoutubeIngestionService httpService = new YoutubeIngestionService(new ObjectMapper(), mockHttp);

        String channelHtml = """
            <html>
              <meta property="og:title" content="Full Catalog Channel">
              <script>{"externalId":"UC_FULL_CAT_123456789012","content":"1.2K subscribers"}</script>
            </html>
            """;

        StringBuilder rssBuilder = new StringBuilder("<feed>");
        for (int i = 1; i <= 3; i++) {
            rssBuilder.append("""
                <entry>
                  <yt:videoId>VID_%02d</yt:videoId>
                  <title>Video %02d</title>
                  <published>2026-12-%02dT10:00:00Z</published>
                  <link rel="alternate" href="https://www.youtube.com/watch?v=VID_%02d"/>
                  <media:statistics views="%d"/>
                  <media:description>RSS description %d</media:description>
                </entry>
                """.formatted(i, i, 20 - i, i, 100 * i, i));
        }
        rssBuilder.append("</feed>");

        StringBuilder page1Items = new StringBuilder();
        for (int i = 1; i <= 18; i++) {
            if (i > 1) page1Items.append(",");
            page1Items.append("""
                {"richItemRenderer":{"content":{"videoRenderer":{
                  "videoId":"VID_%02d",
                  "title":{"runs":[{"text":"Video %02d"}]},
                  "viewCountText":{"simpleText":"%d views"},
                  "publishedTimeText":{"simpleText":"%d days ago"},
                  "lengthText":{"simpleText":"8:%02d"}
                }}}}
                """.formatted(i, i, 100 * i + 5, i, i));
        }
        page1Items.append("""
            ,{"continuationItemRenderer":{"continuationEndpoint":{"continuationCommand":{"token":"PAGE_2_TOKEN"}}}}
            """);

        String videosTabHtml = """
            <html><script>var ytcfg = {"INNERTUBE_API_KEY":"AIzaTestKey123456789012345","INNERTUBE_CLIENT_VERSION":"2.20250101.00.00"};</script>
            <script>var ytInitialData = {"contents":{"twoColumnBrowseResultsRenderer":{"tabs":[{"tabRenderer":{"content":{"richGridRenderer":{"contents":[%s]}}}}]}}};</script></html>
            """.formatted(page1Items);

        StringBuilder page2Items = new StringBuilder();
        for (int i = 19; i <= 32; i++) {
            if (i > 19) page2Items.append(",");
            page2Items.append("""
                {"richItemRenderer":{"content":{"videoRenderer":{
                  "videoId":"VID_%02d",
                  "title":{"runs":[{"text":"Video %02d"}]},
                  "viewCountText":{"simpleText":"%d views"},
                  "publishedTimeText":{"simpleText":"%d weeks ago"},
                  "lengthText":{"simpleText":"12:00"}
                }}}}
                """.formatted(i, i, 100 * i, i - 15));
        }
        String continuationJson = """
            {"onResponseReceivedActions":[{"appendContinuationItemsAction":{"continuationItems":[%s]}}]}
            """.formatted(page2Items);

        String shortsTabHtml = """
            <html><script>var ytInitialData = {"contents":{"richGridRenderer":{"contents":[
              {"richItemRenderer":{"content":{"shortsLockupViewModel":{
                "entityId":"shorts-shelf-item-SHORT_99",
                "onTap":{"innertubeCommand":{"reelWatchEndpoint":{"videoId":"SHORT_99"}}},
                "overlayMetadata":{"primaryText":{"content":"Quick Short 99"},"secondRow":{"metadataParts":[{"text":{"content":"500 views"}}]}}
              }}}}
            ]}}};</script></html>
            """;

        String streamsTabHtml = """
            <html><script>var ytInitialData = {"contents":{"richGridRenderer":{"contents":[
              {"richItemRenderer":{"content":{"videoRenderer":{
                "videoId":"STREAM_01",
                "title":{"runs":[{"text":"Live Stream Archive"}]},
                "viewCountText":{"simpleText":"900 views"},
                "publishedTimeText":{"simpleText":"2 months ago"},
                "lengthText":{"simpleText":"1:00:00"}
              }}}}
            ]}}};</script></html>
            """;

        when(mockHttp.send(any(HttpRequest.class), any(HttpResponse.BodyHandler.class))).thenAnswer(inv -> {
            HttpRequest req = inv.getArgument(0);
            String uri = req.uri().toString();
            HttpResponse<String> res = Mockito.mock(HttpResponse.class);
            if (uri.contains("channel_id=UC_FULL_CAT_123456789012")) {
                when(res.statusCode()).thenReturn(200);
                when(res.body()).thenReturn(rssBuilder.toString());
            } else if (uri.contains("youtubei/v1/browse")) {
                when(res.statusCode()).thenReturn(200);
                when(res.body()).thenReturn(continuationJson);
            } else if (uri.endsWith("/videos")) {
                when(res.statusCode()).thenReturn(200);
                when(res.body()).thenReturn(videosTabHtml);
            } else if (uri.endsWith("/shorts")) {
                when(res.statusCode()).thenReturn(200);
                when(res.body()).thenReturn(shortsTabHtml);
            } else if (uri.endsWith("/streams")) {
                when(res.statusCode()).thenReturn(200);
                when(res.body()).thenReturn(streamsTabHtml);
            } else if (uri.endsWith("/@fullcat")) {
                when(res.statusCode()).thenReturn(200);
                when(res.body()).thenReturn(channelHtml);
            } else {
                when(res.statusCode()).thenReturn(404);
                when(res.body()).thenReturn("");
            }
            return res;
        });

        ChannelSnapshotDto snapshot = httpService.fetchChannelSnapshot("https://www.youtube.com/@fullcat");
        assertThat(snapshot.videoCount()).isEqualTo(34);
        assertThat(snapshot.longFormCount()).isEqualTo(33);
        assertThat(snapshot.shortsCount()).isEqualTo(1);
        var vid01 = snapshot.videos().stream().filter(v -> "VID_01".equals(v.videoId())).findFirst().orElseThrow();
        assertThat(vid01.publishedAt()).isEqualTo("2026-12-19T10:00:00Z");
        assertThat(vid01.durationSeconds()).isEqualTo(481);
        assertThat(vid01.descriptionSnippet()).isEqualTo("RSS description 1");
        assertThat(snapshot.videos()).anyMatch(v -> "VID_32".equals(v.videoId()));
        assertThat(snapshot.videos()).anyMatch(v ->
            "STREAM_01".equals(v.videoId())
                && v.liveBroadcast()
                && "completed".equals(v.liveBroadcastStatus())
        );
        assertThat(snapshot.videos()).anyMatch(v -> "SHORT_99".equals(v.videoId()) && v.shortVideo());
    }

    @Test
    void extractsMostReplayedHighlightPeaksFromWatchHtml() {
        YoutubeIngestionService svc = new YoutubeIngestionService(new ObjectMapper());
        String watchWithHeatMarkers = """
            <html><script>var ytInitialData = {"frameworkUpdates":{"entityBatchUpdate":{"mutations":[{"payload":{"macroMarkersListEntity":{"markersList":{"markers":[
              {"heatMarkerRenderer":{"timeRangeStartMillis":15000,"markerDurationMillis":12000,"heatMarkerIntensityScoreNormalized":0.22}},
              {"heatMarkerRenderer":{"timeRangeStartMillis":95000,"markerDurationMillis":15000,"heatMarkerIntensityScoreNormalized":0.95}},
              {"heatMarkerRenderer":{"timeRangeStartMillis":280000,"markerDurationMillis":14000,"heatMarkerIntensityScoreNormalized":0.82}}
            ]}}}}]}}};</script></html>
            """;

        String peaks = svc.extractMostReplayedPeaks(watchWithHeatMarkers);
        assertThat(peaks)
            .contains("[MOST REPLAYED PEAKS]")
            .contains("01:35 - 01:50 (intensity 0.95)")
            .contains("04:40 - 04:54 (intensity 0.82)")
            .doesNotContain("00:15");

        // Sampling across full timeline when transcript exceeds character budget
        StringBuilder longXml = new StringBuilder("<transcript>");
        for (int i = 0; i < 60; i++) {
            longXml.append("<text start=\"").append(i * 15).append("\" dur=\"4.0\">Segment number ").append(i)
                .append(" highlighting boss fight tip.</text>");
        }
        longXml.append("</transcript>");
        var sampled = svc.parseTimedTextXml(longXml.toString(), 400);
        assertThat(sampled).isPresent();
        assertThat(sampled.get()).contains("[00:00]").contains("[06:45]").contains("[13:30]");

        assertThat(svc.extractRichHighlightContextFromWatchHtml(watchWithHeatMarkers, 4000))
            .isPresent()
            .get()
            .asString()
            .contains("[MOST REPLAYED PEAKS]");
    }
}
