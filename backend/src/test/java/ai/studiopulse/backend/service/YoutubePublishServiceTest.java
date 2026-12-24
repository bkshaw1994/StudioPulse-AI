package ai.studiopulse.backend.service;

import ai.studiopulse.backend.config.AppProperties;
import ai.studiopulse.backend.dto.GenerationDtos.ChannelSnapshotDto;
import ai.studiopulse.backend.dto.GenerationDtos.ChannelVideoDto;
import ai.studiopulse.backend.dto.YoutubePublishDtos.ConnectYoutubeOauthTokenRequest;
import ai.studiopulse.backend.dto.YoutubePublishDtos.LiveYoutubeVideoResponse;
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
import ai.studiopulse.backend.exception.AiServiceException;
import ai.studiopulse.backend.exception.BadRequestException;
import ai.studiopulse.backend.exception.ResourceNotFoundException;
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
import java.net.http.HttpRequest;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Base64;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.Flow;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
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
    void uploadBodyPublisherReportsProgressButCapsBeforeYoutubeConfirmsSuccess() {
        List<Integer> percentages = new java.util.ArrayList<>();
        HttpRequest.BodyPublisher publisher =
            YoutubePublishService.progressTrackingPublisher(new byte[1024], percentages::add);

        publisher.subscribe(new Flow.Subscriber<>() {
            @Override
            public void onSubscribe(Flow.Subscription subscription) {
                subscription.request(Long.MAX_VALUE);
            }

            @Override
            public void onNext(ByteBuffer buffer) {}

            @Override
            public void onError(Throwable error) {
                throw new AssertionError(error);
            }

            @Override
            public void onComplete() {}
        });

        assertThat(publisher.contentLength()).isEqualTo(1024);
        assertThat(percentages).isNotEmpty();
        assertThat(percentages.getLast()).isEqualTo(99);
    }

    @Test
    void handlesOauthUpdateThumbnailUploadRollbackAndAnalyticsEnrichment() {
        AppProperties props = new AppProperties();
        props.getEncryption().setMasterKey("test-master-encryption-key-32bytes!");
        props.getYoutubeOauth().setFrontendUrl("http://localhost:3000");
        props.getYoutubeOauth().setRedirectUri("http://localhost:8080/api/youtube/oauth/callback");

        AtomicInteger videoGetCalls = new AtomicInteger(0);
        AtomicReference<String> requestedPrivacyCheck = new AtomicReference<>();
        AtomicReference<String> requestedVideoBatch = new AtomicReference<>();
        AtomicReference<String> requestedAnalytics = new AtomicReference<>();
        AtomicReference<HttpRequest> postedCommentReply = new AtomicReference<>();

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
                    {"items":[{"id":"UC_TEST_123","snippet":{"title":"BK Gaming","description":"Gaming Channel","thumbnails":{"high":{"url":"https://img/a.jpg"}}},"statistics":{"subscriberCount":"1500","viewCount":"12500"},"contentDetails":{"relatedPlaylists":{"uploads":"UU_TEST_123"}}}]}
                    """);
            }
            if (url.contains("youtubeanalytics.googleapis.com/v2/reports")) {
                if (url.contains("metrics=estimatedRevenue")) {
                    return new TransportResponse(200, """
                        {"columnHeaders":[{"name":"estimatedRevenue"}],"rows":[[142.85]]}
                        """);
                }
                requestedAnalytics.set(url);
                return new TransportResponse(200, """
                    {"rows":[["LvK_GMColPE",2500,320.5,185.0,42],["SHORT_12345",1900,45.0,32.0,15],["SHORT_84SEC",900,25.0,20.0,8],["PRIVATE_VID01",9000,900.0,500.0,999]]}
                    """);
            }
            if (url.contains("/youtube/v3/commentThreads")) {
                return new TransportResponse(200, """
                    {"items":[
                      {"snippet":{"videoId":"LvK_GMColPE","canReply":true,"topLevelComment":{"id":"COMMENT_PUBLIC_01","snippet":{"publishedAt":"2026-12-12T10:00:00Z","authorDisplayName":"Alex Viewer","authorChannelId":{"value":"UC_VIEWER"},"likeCount":5,"textOriginal":"Loved this video!"}}}},
                      {"snippet":{"videoId":"LvK_GMColPE","canReply":true,"topLevelComment":{"id":"COMMENT_OWNER_REPLIED_01","snippet":{"publishedAt":"2026-12-12T09:30:00Z","authorDisplayName":"Sam Fan","authorChannelId":{"value":"UC_VIEWER_2"},"textOriginal":"Great guide!"}}},"replies":{"comments":[{"id":"REP_1","snippet":{"authorChannelId":{"value":"UC_TEST_123"}}}]}},
                      {"snippet":{"videoId":"PRIVATE_VID01","canReply":true,"topLevelComment":{"id":"COMMENT_PRIVATE_01","snippet":{"publishedAt":"2026-12-12T09:00:00Z","authorChannelId":{"value":"UC_VIEWER"},"textOriginal":"Private video comment"}}}},
                      {"snippet":{"videoId":"LvK_GMColPE","canReply":true,"topLevelComment":{"id":"COMMENT_SELF_01","snippet":{"publishedAt":"2026-12-12T08:00:00Z","authorChannelId":{"value":"UC_TEST_123"},"textOriginal":"Creator's own comment"}}}},
                      {"snippet":{"videoId":"LvK_GMColPE","canReply":true,"topLevelComment":{"id":"COMMENT_OLD_01","snippet":{"publishedAt":"2026-12-10T08:00:00Z","authorChannelId":{"value":"UC_VIEWER"},"textOriginal":"Old comment"}}}}
                    ]}
                    """);
            }
            if (url.contains("/youtube/v3/comments") && "POST".equals(method)) {
                postedCommentReply.set(request);
                return new TransportResponse(200, "{\"id\":\"REPLY_ID_01\"}");
            }
            if (url.contains("youtube/v3/videos") && "GET".equals(method)) {
                if (url.contains("part=status") && url.contains("&id=")) {
                    requestedPrivacyCheck.set(url);
                    return new TransportResponse(200, """
                        {"items":[
                          {"id":"LvK_GMColPE","snippet":{"title":"Boss Guide 2026"},"status":{"privacyStatus":"public"}},
                          {"id":"SHORT_12345","snippet":{"title":"Quick Clutch"},"status":{"privacyStatus":"public"}},
                          {"id":"SHORT_84SEC","snippet":{"title":"Rockbreaker Takedown"},"status":{"privacyStatus":"public"}},
                          {"id":"STALE_PRIV001","status":{"privacyStatus":"private"}},
                          {"id":"STALE_UNLST01","status":{"privacyStatus":"unlisted"}},
                          {"id":"PRIVATE_VID01","status":{"privacyStatus":"private"}}
                        ]}
                        """);
                }
                if (url.contains("contentDetails")) {
                    requestedVideoBatch.set(url);
                    return new TransportResponse(200, """
                        {"items":[
                          {"id":"LvK_GMColPE","snippet":{"title":"Boss Walkthrough","description":"Full guide","categoryId":"20","publishedAt":"2026-12-01T10:00:00Z","liveBroadcastContent":"none"},"statistics":{"viewCount":"2500","likeCount":"120","commentCount":"18"},"contentDetails":{"duration":"PT12M30S","caption":"true"},"liveStreamingDetails":{"actualStartTime":"2026-12-01T10:00:00Z","actualEndTime":"2026-12-01T11:15:00Z","scheduledStartTime":"2026-12-01T09:55:00Z"}},
                          {"id":"SHORT_12345","snippet":{"title":"Quick Clutch","description":"Short clip","categoryId":"20","publishedAt":"2026-12-02T10:00:00Z"},"statistics":{"viewCount":"1900","likeCount":"95","commentCount":"9"},"contentDetails":{"duration":"PT42S","caption":"false"}},
                          {"id":"SHORT_84SEC","snippet":{"title":"Rockbreaker Takedown","description":"PS5 clip","categoryId":"20","publishedAt":"2026-12-03T10:00:00Z"},"statistics":{"viewCount":"900","likeCount":"45","commentCount":"4"},"contentDetails":{"duration":"PT1M24S","caption":"false"}},
                          {"id":"PRIVATE_VID01","snippet":{"title":"Private Video Must Not Appear"},"statistics":{"viewCount":"9000"},"contentDetails":{"duration":"PT2M"}}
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
            if (url.contains("upload/youtube/v3/videos") && "POST".equals(method)) {
                return new TransportResponse(200, """
                    {"id":"UPLOADED_SHORT_1"}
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

        List<YoutubePublishService.YoutubeComment> comments = service.fetchNewPublicComments(
            user.getId(),
            Instant.parse("2026-12-11T00:00:00Z")
        );
        assertThat(comments).extracting(YoutubePublishService.YoutubeComment::id)
            .containsExactly("COMMENT_PUBLIC_01");
        assertThat(comments).extracting(YoutubePublishService.YoutubeComment::text)
            .containsExactly("Loved this video!");
        assertThat(comments).extracting(YoutubePublishService.YoutubeComment::videoTitle)
            .containsExactly("Boss Guide 2026");
        List<YoutubePublishService.YoutubeComment> recentComments =
            service.fetchRecentPublicComments(user.getId(), 10);
        assertThat(recentComments).extracting(YoutubePublishService.YoutubeComment::id)
            .containsExactly("COMMENT_PUBLIC_01", "COMMENT_OWNER_REPLIED_01", "COMMENT_OLD_01");
        assertThat(recentComments.getFirst().likeCount()).isEqualTo(5L);
        assertThat(recentComments.get(1).alreadyRepliedByOwner()).isTrue();
        service.postYoutubeCommentReply(user.getId(), comments.getFirst().id(), "Thanks for watching!");
        assertThat(postedCommentReply.get()).isNotNull();
        assertThat(postedCommentReply.get().method()).isEqualTo("POST");
        assertThat(postedCommentReply.get().uri().toString()).contains("/youtube/v3/comments?part=snippet");
        assertThat(postedCommentReply.get().headers().firstValue("Authorization"))
            .contains("Bearer ya29.test-access");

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
        String dataUrl = "data:image/png;base64," + Base64.getEncoder().encodeToString(new byte[] {(byte) 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A});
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

        // 5. OAuth Analytics API enrichment for publicly discoverable videos
        ChannelSnapshotDto base = new ChannelSnapshotDto(
            "UC_TEST_123", "BK Gaming", "https://youtube.com/@bkshaw1994",
            null, null, null, 0, 0, 0, 0, 0, "", 0, 0, 0, List.of(
                new ChannelVideoDto("LvK_GMColPE", "Boss Walkthrough", "https://youtube.com/watch?v=LvK_GMColPE", "", "2026-12-01T10:00:00Z", 0, 0.0, 0, "", false, 16),
                new ChannelVideoDto("SHORT_12345", "Quick Clutch", "https://youtube.com/shorts/SHORT_12345", "", "2026-12-02T10:00:00Z", 0, 0.0, 0, "", true, 12),
                new ChannelVideoDto("SHORT_84SEC", "Rockbreaker Takedown", "https://youtube.com/shorts/SHORT_84SEC", "", "2026-12-03T10:00:00Z", 0, 0.0, 0, "", true, 20),
                new ChannelVideoDto("STALE_PRIV001", "Previously Public", "https://youtube.com/watch?v=STALE_PRIV001", "", "2026-12-04T10:00:00Z", 0, 0.0, 0, "", false, 15),
                new ChannelVideoDto("STALE_UNLST01", "Previously Public", "https://youtube.com/watch?v=STALE_UNLST01", "", "2026-12-05T10:00:00Z", 0, 0.0, 0, "", false, 15)
            )
        );
        ChannelSnapshotDto enriched = service.enrichSnapshotWithOauthData(user.getId(), base);
        assertThat(enriched.oauthAnalyticsSynced()).isTrue();
        assertThat(enriched.videoCount()).isEqualTo(3);
        assertThat(enriched.shortsCount()).isEqualTo(2);
        assertThat(enriched.longFormCount()).isEqualTo(1);
        assertThat(enriched.totalSubscribersGained()).isEqualTo(65L);
        assertThat(enriched.channelTotalViews()).isEqualTo(12500L);
        assertThat(enriched.totalComments()).isEqualTo(31L);
        assertThat(enriched.estimatedRevenueUsd()).isEqualTo(142.85);
        assertThat(enriched.revenueSynced()).isTrue();
        assertThat(enriched.videos()).extracting(ChannelVideoDto::videoId)
            .containsExactlyInAnyOrder("LvK_GMColPE", "SHORT_12345", "SHORT_84SEC");
        var enrichedBroadcast = enriched.videos().stream()
            .filter(v -> "LvK_GMColPE".equals(v.videoId()))
            .findFirst()
            .orElseThrow();
        assertThat(enrichedBroadcast.liveBroadcast()).isTrue();
        assertThat(enrichedBroadcast.liveBroadcastStatus()).isEqualTo("completed");
        assertThat(enrichedBroadcast.actualStartTime()).isEqualTo("2026-12-01T10:00:00Z");
        assertThat(enrichedBroadcast.actualEndTime()).isEqualTo("2026-12-01T11:15:00Z");
        assertThat(URLDecoder.decode(requestedVideoBatch.get(), StandardCharsets.UTF_8))
            .contains("liveStreamingDetails");
        assertThat(URLDecoder.decode(requestedPrivacyCheck.get(), StandardCharsets.UTF_8))
            .contains("id=LvK_GMColPE,SHORT_12345,SHORT_84SEC,STALE_PRIV001,STALE_UNLST01")
            .doesNotContain("PRIVATE_VID01");
        assertThat(URLDecoder.decode(requestedVideoBatch.get(), StandardCharsets.UTF_8))
            .contains("id=LvK_GMColPE,SHORT_12345,SHORT_84SEC")
            .doesNotContain("STALE_PRIV001", "STALE_UNLST01", "PRIVATE_VID01");
        assertThat(URLDecoder.decode(requestedAnalytics.get(), StandardCharsets.UTF_8))
            .contains("filters=video==LvK_GMColPE,SHORT_12345,SHORT_84SEC")
            .doesNotContain("STALE_PRIV001", "STALE_UNLST01", "PRIVATE_VID01");

        ChannelSnapshotDto privateOnlySnapshot = new ChannelSnapshotDto(
            "UC_TEST_123", "BK Gaming", "https://youtube.com/@bkshaw1994",
            null, null, null, 0, 0, 0, 0, 0, "", 0, 0, 0, List.of(
                new ChannelVideoDto("STALE_PRIV001", "Previously Public", "https://youtube.com/watch?v=STALE_PRIV001", "", "2026-12-04T10:00:00Z", 50, 0.0, 0, "", false, 15),
                new ChannelVideoDto("STALE_UNLST01", "Previously Public", "https://youtube.com/watch?v=STALE_UNLST01", "", "2026-12-05T10:00:00Z", 75, 0.0, 0, "", false, 15)
            )
        );
        ChannelSnapshotDto filteredPrivateSnapshot = service.enrichSnapshotWithOauthData(user.getId(), privateOnlySnapshot);
        assertThat(filteredPrivateSnapshot.videos()).isEmpty();
        assertThat(filteredPrivateSnapshot.videoCount()).isZero();

        LiveYoutubeVideoResponse live = service.fetchLiveVideoSnippet("LvK_GMColPE", user.getId());
        assertThat(live.videoId()).isEqualTo("LvK_GMColPE");

        var uploadedShort = service.uploadShortVideo(
            user.getId(),
            "Crisp Clutch Short",
            "Clean parry!",
            List.of("shorts", "gaming"),
            "public",
            new byte[] {10, 20, 30},
            "video/mp4"
        );
        assertThat(uploadedShort.videoId()).isEqualTo("UPLOADED_SHORT_1");
        assertThat(uploadedShort.shortsUrl()).isEqualTo("https://www.youtube.com/shorts/UPLOADED_SHORT_1");
        assertThat(service.listRevisions(user.getId())).isNotEmpty();
        assertThat(service.getStatus(user.getId()).connected()).isTrue();

        YoutubeConnectionStatusResponse disconnected = service.disconnect(user.getId());
        assertThat(disconnected.connected()).isFalse();
        assertThat(disconnected.hasCustomClientCredentials()).isFalse();
    }

    @Test
    void oauthStateIsSingleUseAndDisconnectRevokesGoogleToken() {
        AppProperties props = new AppProperties();
        props.getEncryption().setMasterKey("test-master-encryption-key-32bytes!");
        props.getYoutubeOauth().setFrontendUrl("http://localhost:3000");

        List<String> calledUrls = new java.util.ArrayList<>();
        YoutubePublishService service = new YoutubePublishService(
            userRepository, revisionRepository, youtubeIngestionService, encryptionService,
            props, objectMapper, null, req -> {
                String uri = req.uri().toString();
                calledUrls.add(uri);
                if (uri.contains("oauth2.googleapis.com/token")) {
                    return new TransportResponse(200, """
                        {"access_token":"ya29.sec","refresh_token":"1//sec","expires_in":3600}
                        """);
                }
                if (uri.contains("youtube/v3/channels")) {
                    return new TransportResponse(200, """
                        {"items":[{"id":"UC_SEC","snippet":{"title":"Sec Channel"}}]}
                        """);
                }
                return new TransportResponse(200, "{}");
            }
        );

        service.saveOauthCredentials(user.getId(), new SaveYoutubeOauthCredentialsRequest("cid", "csec"));
        String authUrl = service.createAuthorizeUrl(user.getId()).authorizeUrl();
        String state = extractQueryParam(authUrl, "state");

        String firstCallback = service.handleOauthCallback("auth-code", state, null);
        assertThat(firstCallback).contains("connected=1");

        String replayCallback = service.handleOauthCallback("auth-code", state, null);
        assertThat(replayCallback).contains("oauthError=");

        service.disconnect(user.getId());
        assertThat(calledUrls).anyMatch(u -> u.contains("oauth2.googleapis.com/revoke"));
        assertThat(service.getStatus(user.getId()).connected()).isFalse();
    }

    @Test
    void handlesUnconfiguredErrorsAndOauthCallbackDenial() {
        AppProperties props = new AppProperties();
        props.getYoutubeOauth().setFrontendUrl("http://localhost:3000");

        YoutubePublishService service = new YoutubePublishService(
            userRepository, revisionRepository, youtubeIngestionService, encryptionService,
            props, objectMapper, null, req -> new TransportResponse(500, "{}")
        );

        assertThatThrownBy(() -> service.createAuthorizeUrl(user.getId()))
            .isInstanceOf(BadRequestException.class);
        assertThatThrownBy(() -> service.updateYoutubeVideo("LvK_GMColPE", new UpdateYoutubeVideoRequest("T", "D", List.of(), null), user.getId()))
            .isInstanceOf(BadRequestException.class);
        assertThatThrownBy(() -> service.fetchLiveVideoSnippet("invalid!", user.getId()))
            .isInstanceOf(BadRequestException.class);

        String deniedRedirect = service.handleOauthCallback(null, null, "access_denied");
        assertThat(deniedRedirect).contains("oauthError=");
        String invalidStateRedirect = service.handleOauthCallback("code", "missing-state", null);
        assertThat(invalidStateRedirect).contains("oauthError=");
    }

    @Test
    void coversTokenRefreshUpstreamErrorsRollbackGuardsAndDataUrlValidation() {
        AppProperties props = new AppProperties();
        props.getEncryption().setMasterKey("test-master-encryption-key-32bytes!");
        props.getYoutubeOauth().setClientId("global-client-id.apps.googleusercontent.com");
        props.getYoutubeOauth().setClientSecret("global-secret");
        props.getYoutubeOauth().setFrontendUrl("http://localhost:3000");

        int[] refreshCalls = {0};
        boolean[] failPut = {false};
        boolean[] failThumb = {false};
        HttpTransport transport = request -> {
            String url = request.uri().toString();
            String method = request.method();
            if (url.contains("oauth2.googleapis.com/token")) {
                refreshCalls[0]++;
                return new TransportResponse(200, """
                    {"access_token":"ya29.refreshed","refresh_token":"1//refreshed","expires_in":3600}
                    """);
            }
            if (url.contains("youtube/v3/channels")) {
                return new TransportResponse(200, """
                    {"items":[{"id":"UC_MINE","snippet":{"title":"BK Gaming"},"contentDetails":{"relatedPlaylists":{"uploads":"UU_MINE"}}}]}
                    """);
            }
            if (url.contains("youtube/v3/videos") && "GET".equals(method)) {
                return new TransportResponse(200, """
                    {"items":[{"id":"LvK_GMColPE","snippet":{"title":"Old Title","description":"Old","categoryId":"20","tags":[]},"status":{"privacyStatus":"public"},"statistics":{"viewCount":"100","likeCount":"5"}}]}
                    """);
            }
            if (url.contains("youtube/v3/videos") && "PUT".equals(method)) {
                if (failPut[0]) {
                    return new TransportResponse(403, """
                        {"error":{"message":"Quota exceeded on update"}}
                        """);
                }
                return new TransportResponse(200, """
                    {"id":"LvK_GMColPE","snippet":{"title":"New","description":"","categoryId":"20"}}
                    """);
            }
            if (url.contains("thumbnails/set") && "POST".equals(method)) {
                if (failThumb[0]) {
                    return new TransportResponse(400, """
                        {"error":{"message":"Invalid image frame"}}
                        """);
                }
                return new TransportResponse(200, "{}");
            }
            return new TransportResponse(500, "unexpected upstream error");
        };

        YoutubePublishService service = new YoutubePublishService(
            userRepository, revisionRepository, youtubeIngestionService, encryptionService,
            props, objectMapper, null, transport
        );

        assertThat(service.getStatus(user.getId()).oauthConfigured()).isTrue();
        OauthUrlResponse authUrl = service.createAuthorizeUrl(user.getId());
        service.handleOauthCallback("code", extractQueryParam(authUrl.authorizeUrl(), "state"), null);

        // Force token expiration so next call triggers refresh_token grant
        String staleJson = encryptionService.encrypt("""
            {"accessToken":"expired","refreshToken":"1//old","expiresAt":"2020-01-01T00:00:00Z","channelId":"UC_MINE","channelTitle":"BK"}
            """).cipherText();
        var enc = encryptionService.encrypt("""
            {"accessToken":"expired","refreshToken":"1//old","expiresAt":"2020-01-01T00:00:00Z","channelId":"UC_MINE","channelTitle":"BK"}
            """);
        user.setEncryptedYoutubeOauth(enc.cipherText());
        user.setYoutubeOauthIv(enc.iv());

        LiveYoutubeVideoResponse live = service.fetchLiveVideoSnippet("LvK_GMColPE", user.getId());
        assertThat(live.title()).isEqualTo("Old Title");
        assertThat(refreshCalls[0]).isGreaterThanOrEqualTo(2);

        // Upstream PUT and thumbnail errors raise AiServiceException
        failPut[0] = true;
        assertThatThrownBy(() -> service.updateYoutubeVideo("LvK_GMColPE", new UpdateYoutubeVideoRequest("New", "Desc", List.of("tag"), null), user.getId()))
            .isInstanceOf(AiServiceException.class)
            .hasMessageContaining("Quota exceeded");

        failThumb[0] = true;
        String pngUrl = "data:image/jpeg;base64," + Base64.getEncoder().encodeToString(new byte[] {(byte) 0xFF, (byte) 0xD8, (byte) 0xFF, (byte) 0xE0});
        assertThatThrownBy(() -> service.uploadThumbnail("LvK_GMColPE", new ThumbnailUploadRequest(pngUrl), user.getId()))
            .isInstanceOf(AiServiceException.class)
            .hasMessageContaining("Invalid image frame");

        // Invalid data URL guards
        assertThatThrownBy(() -> service.uploadThumbnail("LvK_GMColPE", new ThumbnailUploadRequest(" "), user.getId()))
            .isInstanceOf(BadRequestException.class);
        assertThatThrownBy(() -> service.uploadThumbnail("LvK_GMColPE", new ThumbnailUploadRequest("http://bad"), user.getId()))
            .isInstanceOf(BadRequestException.class);
        assertThatThrownBy(() -> service.uploadThumbnail("LvK_GMColPE", new ThumbnailUploadRequest("data:image/png"), user.getId()))
            .isInstanceOf(BadRequestException.class);
        assertThatThrownBy(() -> service.uploadThumbnail("LvK_GMColPE", new ThumbnailUploadRequest("data:image/png;base64,!!!"), user.getId()))
            .isInstanceOf(BadRequestException.class);

        // Rollback guards (missing revision, mismatched video, thumbnail revision)
        assertThatThrownBy(() -> service.rollbackRevision("LvK_GMColPE", UUID.randomUUID(), user.getId()))
            .isInstanceOf(ResourceNotFoundException.class);

        failThumb[0] = false;
        ThumbnailUploadResponse thumbOk = service.uploadThumbnail("LvK_GMColPE", new ThumbnailUploadRequest(pngUrl), user.getId());
        assertThatThrownBy(() -> service.rollbackRevision("OTHERVID123", thumbOk.revisionId(), user.getId()))
            .isInstanceOf(BadRequestException.class);
        assertThatThrownBy(() -> service.rollbackRevision("LvK_GMColPE", thumbOk.revisionId(), user.getId()))
            .isInstanceOf(AiServiceException.class);

        // OAuth channel mismatch returns base publicSnapshot
        ChannelSnapshotDto differentChannel = new ChannelSnapshotDto(
            "UC_OTHER", "Other", "https://youtube.com/@other", null, null, null,
            0, 0, 0, 0, 0, "", 0, 0, 0, List.of()
        );
        assertThat(service.enrichSnapshotWithOauthData(user.getId(), differentChannel).channelId()).isEqualTo("UC_OTHER");
        assertThat(staleJson).isNotEmpty();

        // Tag budget trimming (>30 tags & >500 total chars)
        List<String> noisyTags = new java.util.ArrayList<>();
        for (int i = 0; i < 40; i++) {
            noisyTags.add("#longtagnameexample" + i + "_extra_padding_chars");
        }
        List<String> sanitized = YoutubePublishService.sanitizeTags(noisyTags);
        assertThat(sanitized.size()).isLessThanOrEqualTo(30);
        assertThat(YoutubePublishService.sanitizeTags(null)).isEmpty();

        // Missing revision refresh -> ResourceNotFoundException
        assertThatThrownBy(() -> service.refreshRevisionImpact(UUID.randomUUID(), user.getId()))
            .isInstanceOf(ResourceNotFoundException.class);

        // Local JavaHttpTransport coverage via embedded HttpServer
        com.sun.net.httpserver.HttpServer server = null;
        try {
            server = com.sun.net.httpserver.HttpServer.create(new java.net.InetSocketAddress(0), 0);
            server.createContext("/ping", ex -> {
                byte[] body = "{\"ok\":true}".getBytes(StandardCharsets.UTF_8);
                ex.sendResponseHeaders(200, body.length);
                ex.getResponseBody().write(body);
                ex.close();
            });
            server.start();
            YoutubePublishService.JavaHttpTransport realTransport = new YoutubePublishService.JavaHttpTransport();
            var req = java.net.http.HttpRequest.newBuilder()
                .uri(URI.create("http://127.0.0.1:" + server.getAddress().getPort() + "/ping"))
                .GET()
                .build();
            TransportResponse pong = realTransport.execute(req);
            assertThat(pong.statusCode()).isEqualTo(200);
            assertThat(pong.body()).contains("ok");

            var failReq = java.net.http.HttpRequest.newBuilder()
                .uri(URI.create("http://127.0.0.1:1/unreachable"))
                .GET()
                .build();
            assertThatThrownBy(() -> realTransport.execute(failReq)).isInstanceOf(AiServiceException.class);
        } catch (Exception ignored) {
            // Skip if port binding disabled
        } finally {
            if (server != null) server.stop(0);
        }

        // Query video not found -> ResourceNotFoundException
        YoutubePublishService emptyVideosService = new YoutubePublishService(
            userRepository, revisionRepository, youtubeIngestionService, encryptionService,
            props, objectMapper, null,
            req -> {
                String u = req.uri().toString();
                if (u.contains("oauth2.googleapis.com/token")) {
                    return new TransportResponse(200, "{\"access_token\":\"ya29.ok\",\"expires_in\":3600}");
                }
                if (u.contains("youtube/v3/channels")) {
                    return new TransportResponse(200, "{\"items\":[]}");
                }
                return new TransportResponse(200, "{\"items\":[]}");
            }
        );
        assertThatThrownBy(() -> emptyVideosService.fetchLiveVideoSnippet("LvK_GMColPE", user.getId()))
            .isInstanceOf(ResourceNotFoundException.class);
        ChannelSnapshotDto unchanged = emptyVideosService.enrichSnapshotWithOauthData(user.getId(), differentChannel);
        assertThat(unchanged.channelId()).isEqualTo("UC_OTHER");
    }

    @Test
    void sanitizesAndDeduplicatesYoutubeTagsWithinBudget() {
        List<String> tags = YoutubePublishService.sanitizeTags(List.of(
            "#Horizon", "horizon", "PS5 Gameplay", "  ", "<invalid>", "Boss Fight Guide"
        ));
        assertThat(tags).containsExactly("Horizon", "PS5 Gameplay", "invalid", "Boss Fight Guide");
    }

    @Test
    void connectsViaPastedAccessTokenRefreshTokenOrJsonBundle() {
        AppProperties props = new AppProperties();
        HttpTransport transport = req -> {
            String url = req.uri().toString();
            if (url.contains("oauth2.googleapis.com/token")) {
                return new TransportResponse(200, "{\"access_token\":\"ya29.exchanged\",\"expires_in\":3600}");
            }
            if (url.contains("youtube/v3/channels")) {
                String auth = req.headers().firstValue("Authorization").orElse("");
                if (auth.contains("ya29.bad")) {
                    return new TransportResponse(401, "{\"error\":{\"message\":\"Invalid Credentials\"}}");
                }
                return new TransportResponse(200, """
                    {
                      "items": [{
                        "id": "UC_TEST_999",
                        "snippet": {"title": "Studio Test Channel", "customUrl": "@studiotest"}
                      }]
                    }
                    """);
            }
            if (url.contains("youtube/v3/videos")) {
                return new TransportResponse(200, """
                    {
                      "items": [{
                        "id": "LvK_GMColPE",
                        "snippet": {"title": "Live Title", "description": "Desc", "tags": ["tag1"], "categoryId": "20", "defaultLanguage": "en"},
                        "status": {"privacyStatus": "public"},
                        "statistics": {"viewCount": "100", "likeCount": "12"}
                      }]
                    }
                    """);
            }
            return new TransportResponse(200, "{}");
        };

        YoutubePublishService service = new YoutubePublishService(
            userRepository, revisionRepository, youtubeIngestionService, encryptionService,
            props, objectMapper, null, transport
        );

        // 1) Direct Bearer access token
        YoutubePublishService.ConnectedOauthChannel direct = service.connectWithOauthToken(
            user.getId(), "Bearer ya29.directAccessToken", null, null
        );
        assertThat(direct.channelId()).isEqualTo("UC_TEST_999");
        assertThat(direct.channelTitle()).isEqualTo("Studio Test Channel");
        assertThat(direct.channelUrl()).isEqualTo("https://www.youtube.com/@studiotest");
        assertThat(user.getYoutubeChannelUrl()).isEqualTo("https://www.youtube.com/@studiotest");

        YoutubeConnectionStatusResponse status = service.getStatus(user.getId());
        assertThat(status.connected()).isTrue();
        assertThat(status.connectedChannelTitle()).isEqualTo("Studio Test Channel");

        // Can read live video with pasted access token even without refresh token
        LiveYoutubeVideoResponse live = service.fetchLiveVideoSnippet("LvK_GMColPE", user.getId());
        assertThat(live.title()).isEqualTo("Live Title");

        // 2) Refresh token (1//...) + client credentials
        YoutubeConnectionStatusResponse viaRefresh = service.connectWithOauthToken(
            user.getId(),
            new ConnectYoutubeOauthTokenRequest("1//refreshToken123", "cid-1.apps.googleusercontent.com", "GOCSPX-sec")
        );
        assertThat(viaRefresh.connected()).isTrue();
        assertThat(viaRefresh.hasCustomClientCredentials()).isTrue();

        // 3) JSON token payload
        YoutubePublishService.ConnectedOauthChannel viaJson = service.connectWithOauthToken(
            user.getId(),
            "{\"access_token\":\"ya29.jsonToken\",\"refresh_token\":\"1//jsonRefresh\"}",
            null,
            null
        );
        assertThat(viaJson.channelTitle()).isEqualTo("Studio Test Channel");

        // 4) Validation errors
        assertThatThrownBy(() -> service.connectWithOauthToken(user.getId(), "   ", null, null))
            .isInstanceOf(BadRequestException.class);
        assertThatThrownBy(() -> service.connectWithOauthToken(user.getId(), "ya29.bad", null, null))
            .isInstanceOf(BadRequestException.class);
    }

    @Test
    void enrichSnapshotPaginatesAllUploadsBeyond50AndBatchesVideoAndAnalyticsCalls() {
        AppProperties props = new AppProperties();
        props.getEncryption().setMasterKey("test-master-encryption-key-32bytes!");

        AtomicInteger statusBatches = new AtomicInteger(0);
        AtomicInteger detailsBatches = new AtomicInteger(0);
        AtomicInteger analyticsBatches = new AtomicInteger(0);

        HttpTransport transport = request -> {
            String url = request.uri().toString();
            if (url.contains("youtube/v3/channels")) {
                return new TransportResponse(200, """
                    {"items":[{"id":"UC_PAGINATED","snippet":{"title":"Big Channel"},"statistics":{"subscriberCount":"9000","viewCount":"99000"},"contentDetails":{"relatedPlaylists":{"uploads":"UU_PAGINATED"}}}]}
                    """);
            }
            if (url.contains("youtube/v3/playlistItems")) {
                if (url.contains("pageToken=PAGE_2")) {
                    StringBuilder page2 = new StringBuilder("{\"items\":[");
                    for (int i = 51; i <= 55; i++) {
                        if (i > 51) page2.append(",");
                        page2.append("{\"contentDetails\":{\"videoId\":\"UPL_%03d\"},\"status\":{\"privacyStatus\":\"public\"}}".formatted(i));
                    }
                    page2.append(",{\"contentDetails\":{\"videoId\":\"PRIV_999\"},\"status\":{\"privacyStatus\":\"private\"}}");
                    page2.append("]}");
                    return new TransportResponse(200, page2.toString());
                }
                StringBuilder page1 = new StringBuilder("{\"nextPageToken\":\"PAGE_2\",\"items\":[");
                for (int i = 1; i <= 50; i++) {
                    if (i > 1) page1.append(",");
                    page1.append("{\"contentDetails\":{\"videoId\":\"UPL_%03d\"},\"status\":{\"privacyStatus\":\"public\"}}".formatted(i));
                }
                page1.append("]}");
                return new TransportResponse(200, page1.toString());
            }
            if (url.contains("youtube/v3/videos")) {
                String idsRaw = extractQueryParam(url, "id");
                String[] ids = idsRaw.split(",");
                if (url.contains("part=status")) {
                    statusBatches.incrementAndGet();
                    StringBuilder sb = new StringBuilder("{\"items\":[");
                    for (int i = 0; i < ids.length; i++) {
                        if (i > 0) sb.append(",");
                        sb.append("{\"id\":\"%s\",\"status\":{\"privacyStatus\":\"public\"}}".formatted(ids[i]));
                    }
                    sb.append("]}");
                    return new TransportResponse(200, sb.toString());
                }
                detailsBatches.incrementAndGet();
                StringBuilder sb = new StringBuilder("{\"items\":[");
                for (int i = 0; i < ids.length; i++) {
                    if (i > 0) sb.append(",");
                    sb.append("""
                        {"id":"%s","snippet":{"title":"Upload %s","description":"Desc","publishedAt":"2026-12-01T00:00:00Z"},"statistics":{"viewCount":"100","likeCount":"10","commentCount":"2"},"contentDetails":{"duration":"PT3M00S","caption":"true"}}
                        """.formatted(ids[i], ids[i]));
                }
                sb.append("]}");
                return new TransportResponse(200, sb.toString());
            }
            if (url.contains("youtubeanalytics.googleapis.com/v2/reports")) {
                if (url.contains("metrics=estimatedRevenue")) {
                    return new TransportResponse(200, "{\"columnHeaders\":[{\"name\":\"estimatedRevenue\"}],\"rows\":[[50.0]]}");
                }
                analyticsBatches.incrementAndGet();
                String filterRaw = extractQueryParam(url, "filters");
                String[] ids = filterRaw.replace("video==", "").split(",");
                StringBuilder rows = new StringBuilder("{\"rows\":[");
                for (int i = 0; i < ids.length; i++) {
                    if (i > 0) rows.append(",");
                    rows.append("[\"%s\",100,25.0,90.0,1]".formatted(ids[i]));
                }
                rows.append("]}");
                return new TransportResponse(200, rows.toString());
            }
            return new TransportResponse(200, "{}");
        };

        YoutubePublishService service = new YoutubePublishService(
            userRepository, revisionRepository, youtubeIngestionService, encryptionService,
            props, objectMapper, null, transport
        );
        service.connectWithOauthToken(user.getId(), "Bearer ya29.paginatedToken", null, null);

        ChannelSnapshotDto emptyScrape = new ChannelSnapshotDto(
            "UC_PAGINATED", "Big Channel", "https://www.youtube.com/channel/UC_PAGINATED",
            null, null, null, 0, 0, 0, 0, 0, "", 0, 0, 0, List.of()
        );
        ChannelSnapshotDto enriched = service.enrichSnapshotWithOauthData(user.getId(), emptyScrape);

        assertThat(enriched.videoCount()).isEqualTo(55);
        assertThat(enriched.totalSubscribersGained()).isEqualTo(55L);
        assertThat(enriched.videos()).noneMatch(v -> "PRIV_999".equals(v.videoId()));
        assertThat(statusBatches.get()).isEqualTo(2);
        assertThat(detailsBatches.get()).isEqualTo(2);
        assertThat(analyticsBatches.get()).isEqualTo(2);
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
