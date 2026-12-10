package ai.studiopulse.backend.service;

import ai.studiopulse.backend.config.AppProperties;
import ai.studiopulse.backend.dto.GenerationDtos.ChannelSnapshotDto;
import ai.studiopulse.backend.dto.YoutubePublishDtos.OauthUrlResponse;
import ai.studiopulse.backend.dto.YoutubePublishDtos.SaveYoutubeOauthCredentialsRequest;
import ai.studiopulse.backend.dto.YoutubePublishDtos.ThumbnailUploadRequest;
import ai.studiopulse.backend.dto.YoutubePublishDtos.ThumbnailUploadResponse;
import ai.studiopulse.backend.dto.YoutubePublishDtos.UpdateYoutubeVideoRequest;
import ai.studiopulse.backend.dto.YoutubePublishDtos.UpdateYoutubeVideoResponse;
import ai.studiopulse.backend.dto.YoutubePublishDtos.VideoRevisionResponse;
import ai.studiopulse.backend.dto.YoutubePublishDtos.YoutubeConnectionStatusResponse;
import ai.studiopulse.backend.entity.User;
import ai.studiopulse.backend.entity.VideoPublishRevision;
import ai.studiopulse.backend.repository.UserRepository;
import ai.studiopulse.backend.repository.VideoPublishRevisionRepository;
import ai.studiopulse.backend.service.YoutubePublishService.HttpTransport;
import ai.studiopulse.backend.service.YoutubePublishService.TransportResponse;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.SerializationFeature;
import com.fasterxml.jackson.datatype.jsr310.JavaTimeModule;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;

import java.net.URI;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Base64;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;

class YoutubePublishServiceTest {

    private UserRepository userRepository;
    private VideoPublishRevisionRepository revisionRepository;
    private YoutubeIngestionService youtubeIngestionService;
    private ApiKeyEncryptionService encryptionService;
    private ObjectMapper objectMapper;
    private User user;
    private Map<UUID, VideoPublishRevision> savedRevisions;

    @BeforeEach
    void setUp() {
        userRepository = Mockito.mock(UserRepository.class);
        revisionRepository = Mockito.mock(VideoPublishRevisionRepository.class);
        savedRevisions = new ConcurrentHashMap<>();

        AppProperties props = new AppProperties();
        props.getEncryption().setMasterKey("test-master-encryption-key-32bytes!");
        encryptionService = new ApiKeyEncryptionService(props);

        objectMapper = new ObjectMapper();
        objectMapper.registerModule(new JavaTimeModule());
        objectMapper.disable(SerializationFeature.WRITE_DATES_AS_TIMESTAMPS);

        youtubeIngestionService = new YoutubeIngestionService(objectMapper);

        user = User.builder()
            .id(UUID.randomUUID())
            .email("creator@studiopulse.ai")
            .fullName("Creator")
            .passwordHash("hashed")
            .build();

        when(userRepository.findById(user.getId())).thenReturn(Optional.of(user));
        when(userRepository.save(any(User.class))).thenAnswer(inv -> inv.getArgument(0));
        when(revisionRepository.save(any(VideoPublishRevision.class))).thenAnswer(inv -> {
            VideoPublishRevision rev = inv.getArgument(0);
            if (rev.getId() == null) rev.setId(UUID.randomUUID());
            if (rev.getCreatedAt() == null) rev.setCreatedAt(Instant.now());
            if (rev.getMetricsUpdatedAt() == null) rev.setMetricsUpdatedAt(Instant.now());
            savedRevisions.put(rev.getId(), rev);
            return rev;
        });
        when(revisionRepository.findByIdAndUserId(any(UUID.class), any(UUID.class))).thenAnswer(inv -> {
            UUID id = inv.getArgument(0);
            UUID uid = inv.getArgument(1);
            VideoPublishRevision r = savedRevisions.get(id);
            return (r != null && uid.equals(r.getUserId())) ? Optional.of(r) : Optional.empty();
        });
        when(revisionRepository.findTop25ByUserIdOrderByCreatedAtDesc(user.getId()))
            .thenAnswer(inv -> savedRevisions.values().stream().toList());
    }

    @Test
    void handlesOauthUpdateThumbnailUploadRollbackAndAnalyticsEnrichment() {
        AppProperties props = new AppProperties();
        props.getEncryption().setMasterKey("test-master-encryption-key-32bytes!");
        props.getYoutubeOauth().setFrontendUrl("http://localhost:3000");
        props.getYoutubeOauth().setRedirectUri("http://localhost:8080/api/youtube/oauth/callback");

        AtomicInteger videoGetCalls = new AtomicInteger(0);

        HttpTransport fakeTransport = request -> {
            String url = request.uri().toString();
            String method = request.method();
            if (url.contains("oauth2.googleapis.com/token")) {
                return new TransportResponse(200, """
                    {"access_token":"ya29.test-access","refresh_token":"1//test-refresh","expires_in":3600}
                    """);
            }
            if (url.contains("youtube/v3/channels")) {
                return new TransportResponse(200, """
                    {"items":[{"id":"UC_TEST_123","snippet":{"title":"BK Gaming","description":"Gaming Channel","thumbnails":{"high":{"url":"https://img/a.jpg"}}},"statistics":{"subscriberCount":"1500"},"contentDetails":{"relatedPlaylists":{"uploads":"UU_TEST_123"}}}]}
                    """);
            }
            if (url.contains("youtube/v3/playlistItems")) {
                if (url.contains("UUSH_TEST_123")) {
                    return new TransportResponse(200, """
                        {"items":[{"contentDetails":{"videoId":"SHORT_12345"}},{"contentDetails":{"videoId":"SHORT_84SEC"}}]}
                        """);
                }
                return new TransportResponse(200, """
                    {"items":[{"contentDetails":{"videoId":"LvK_GMColPE"}},{"contentDetails":{"videoId":"SHORT_12345"}},{"contentDetails":{"videoId":"SHORT_84SEC"}}]}
                    """);
            }
            if (url.contains("youtubeanalytics.googleapis.com/v2/reports")) {
                return new TransportResponse(200, """
                    {"rows":[["LvK_GMColPE",2500,320.5,185.0,42],["SHORT_12345",1900,45.0,32.0,15],["SHORT_84SEC",900,25.0,20.0,8]]}
                    """);
            }
            if (url.contains("youtube/v3/videos") && "GET".equals(method)) {
                if (url.contains("SHORT_12345")) {
                    return new TransportResponse(200, """
                        {"items":[
                          {"id":"LvK_GMColPE","snippet":{"title":"Boss Walkthrough","description":"Full guide","categoryId":"20","publishedAt":"2026-12-01T10:00:00Z"},"statistics":{"viewCount":"2500","likeCount":"120","commentCount":"18"},"contentDetails":{"duration":"PT12M30S","caption":"true"}},
                          {"id":"SHORT_12345","snippet":{"title":"Quick Clutch","description":"Short clip","categoryId":"20","publishedAt":"2026-12-02T10:00:00Z"},"statistics":{"viewCount":"1900","likeCount":"95","commentCount":"9"},"contentDetails":{"duration":"PT42S","caption":"false"}},
                          {"id":"SHORT_84SEC","snippet":{"title":"Rockbreaker Takedown","description":"PS5 clip","categoryId":"20","publishedAt":"2026-12-03T10:00:00Z"},"statistics":{"viewCount":"900","likeCount":"45","commentCount":"4"},"contentDetails":{"duration":"PT1M24S","caption":"false"}}
                        ]}
                        """);
                }
                int callNum = videoGetCalls.incrementAndGet();
                long liveViews = callNum >= 3 ? 2850L : 2500L;
                long liveLikes = callNum >= 3 ? 148L : 120L;
                return new TransportResponse(200, """
                    {"items":[{"id":"LvK_GMColPE","snippet":{"title":"Old Title","description":"Old Desc","categoryId":"20","defaultLanguage":"en","tags":["old"]},"status":{"privacyStatus":"public"},"statistics":{"viewCount":"%d","likeCount":"%d"}}]}
                    """.formatted(liveViews, liveLikes));
            }
            if (url.contains("youtube/v3/videos") && "PUT".equals(method)) {
                return new TransportResponse(200, """
                    {"id":"LvK_GMColPE","snippet":{"title":"Upgraded Boss Guide","description":"New SEO Desc\\n00:00 Intro","categoryId":"20","tags":["horizon","ps5","boss guide"]}}
                    """);
            }
            if (url.contains("upload/youtube/v3/thumbnails/set") && "POST".equals(method)) {
                return new TransportResponse(200, """
                    {"items":[{"default":{"url":"https://i.ytimg.com/vi/LvK_GMColPE/default.jpg"}}]}
                    """);
            }
            return new TransportResponse(404, "{}");
        };

        YoutubePublishService service = new YoutubePublishService(
            userRepository,
            revisionRepository,
            youtubeIngestionService,
            encryptionService,
            props,
            objectMapper,
            null,
            fakeTransport
        );

        YoutubeConnectionStatusResponse afterSave = service.saveOauthCredentials(
            user.getId(),
            new SaveYoutubeOauthCredentialsRequest("1234567890-testclient.apps.googleusercontent.com", "GOCSPX-secret")
        );
        assertThat(afterSave.oauthConfigured()).isTrue();

        OauthUrlResponse authUrlRes = service.createAuthorizeUrl(user.getId());
        assertThat(authUrlRes.authorizeUrl()).contains("yt-analytics.readonly");

        String state = extractQueryParam(authUrlRes.authorizeUrl(), "state");
        service.handleOauthCallback("sample-auth-code", state, null);

        // 1. Metadata update creates revision
        UpdateYoutubeVideoResponse updateRes = service.updateYoutubeVideo(
            "LvK_GMColPE",
            new UpdateYoutubeVideoRequest(
                "Upgraded Boss Guide",
                "New SEO Desc\n00:00 Intro",
                List.of("#horizon", "ps5", "Horizon", "boss guide"),
                null
            ),
            user.getId()
        );
        assertThat(updateRes.revisionId()).isNotNull();

        // 2. Direct thumbnail upload (thumbnails.set)
        String dataUrl = "data:image/png;base64," + Base64.getEncoder().encodeToString(new byte[] {1, 2, 3, 4});
        ThumbnailUploadResponse thumbRes = service.uploadThumbnail(
            "LvK_GMColPE",
            new ThumbnailUploadRequest(dataUrl),
            user.getId()
        );
        assertThat(thumbRes.revisionId()).isNotNull();

        // 3. Refresh impact measures live delta
        VideoRevisionResponse impact = service.refreshRevisionImpact(updateRes.revisionId(), user.getId());
        assertThat(impact.viewsDelta()).isEqualTo(350L);
        assertThat(impact.likesDelta()).isEqualTo(28L);

        // 4. Rollback restores previous title
        UpdateYoutubeVideoResponse rollbackRes = service.rollbackRevision(
            "LvK_GMColPE",
            updateRes.revisionId(),
            user.getId()
        );
        assertThat(rollbackRes.revisionId()).isNotNull();

        // 5. OAuth Analytics API & 50-video playlist enrichment
        ChannelSnapshotDto base = new ChannelSnapshotDto(
            "UC_TEST_123", "BK Gaming", "https://youtube.com/@bkshaw1994",
            null, null, null, 0, 0, 0, 0, 0, "", 0, 0, 0, List.of()
        );
        ChannelSnapshotDto enriched = service.enrichSnapshotWithOauthData(user.getId(), base);
        assertThat(enriched.oauthAnalyticsSynced()).isTrue();
        assertThat(enriched.videoCount()).isEqualTo(3);
        assertThat(enriched.shortsCount()).isEqualTo(2);
        assertThat(enriched.longFormCount()).isEqualTo(1);
        assertThat(enriched.totalSubscribersGained()).isEqualTo(65L);
    }

    @Test
    void sanitizesAndDeduplicatesYoutubeTagsWithinBudget() {
        List<String> tags = YoutubePublishService.sanitizeTags(List.of(
            "#Horizon", "horizon", "PS5 Gameplay", "  ", "<invalid>", "Boss Fight Guide"
        ));
        assertThat(tags).containsExactly("Horizon", "PS5 Gameplay", "invalid", "Boss Fight Guide");
    }

    private static String extractQueryParam(String url, String key) {
        String query = URI.create(url).getRawQuery();
        for (String pair : query.split("&")) {
            int idx = pair.indexOf('=');
            if (idx > 0 && pair.substring(0, idx).equals(key)) {
                return URLDecoder.decode(pair.substring(idx + 1), StandardCharsets.UTF_8);
            }
        }
        return "";
    }
}
