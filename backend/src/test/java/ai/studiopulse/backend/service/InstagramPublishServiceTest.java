package ai.studiopulse.backend.service;

import ai.studiopulse.backend.config.AppProperties;
import ai.studiopulse.backend.controller.InstagramPublishController;
import ai.studiopulse.backend.dto.InstagramPublishDtos.ConnectInstagramTokenRequest;
import ai.studiopulse.backend.dto.InstagramPublishDtos.InstagramConnectionStatusResponse;
import ai.studiopulse.backend.dto.InstagramPublishDtos.SaveInstagramOauthCredentialsRequest;
import ai.studiopulse.backend.dto.InstagramPublishDtos.UploadedInstagramReelResult;
import ai.studiopulse.backend.entity.User;
import ai.studiopulse.backend.exception.AiServiceException;
import ai.studiopulse.backend.exception.BadRequestException;
import ai.studiopulse.backend.repository.UserRepository;
import ai.studiopulse.backend.security.CustomUserDetails;
import ai.studiopulse.backend.service.YoutubePublishService.HttpTransport;
import ai.studiopulse.backend.service.YoutubePublishService.TransportResponse;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.data.redis.core.StringRedisTemplate;

import java.net.URLDecoder;
import java.net.http.HttpRequest;
import java.nio.charset.StandardCharsets;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;

class InstagramPublishServiceTest {

    private UserRepository userRepository;
    private ApiKeyEncryptionService encryptionService;
    private AppProperties appProperties;
    private ObjectMapper objectMapper;
    private User user;

    @BeforeEach
    void setUp() {
        userRepository = Mockito.mock(UserRepository.class);
        appProperties = new AppProperties();
        appProperties.getEncryption().setMasterKey("studiopulse-test-master-key-32bytes!");
        appProperties.getInstagramOauth().setConfigId("2255617182006059");
        encryptionService = new ApiKeyEncryptionService(appProperties);
        objectMapper = new ObjectMapper().findAndRegisterModules();
        user = User.builder()
            .id(UUID.randomUUID())
            .email("creator@studiopulse.ai")
            .fullName("Creator")
            .passwordHash("hash")
            .build();
        when(userRepository.findById(user.getId())).thenReturn(Optional.of(user));
        when(userRepository.save(any(User.class))).thenAnswer(inv -> inv.getArgument(0));
    }

    @Test
    void oauthFlowResumableReelsUploadAndControllerEndpointsWork() {
        AtomicInteger statusPollCalls = new AtomicInteger(0);
        AtomicReference<HttpRequest> binaryUploadReq = new AtomicReference<>();

        HttpTransport transport = request -> {
            String url = request.uri().toString();
            String method = request.method();
            if (url.contains("graph.facebook.com/v22.0/oauth/access_token")) {
                if (url.contains("fb_exchange_token")) {
                    return new TransportResponse(200, "{\"access_token\":\"IG_LONG_TOKEN\",\"expires_in\":5184000}");
                }
                return new TransportResponse(200, "{\"access_token\":\"IG_SHORT_TOKEN\",\"expires_in\":3600}");
            }
            if (url.contains("/me/accounts")) {
                return new TransportResponse(200, """
                    {"data":[{"id":"PAGE_1","name":"BK Page","instagram_business_account":{"id":"IG_USER_99","username":"bk_creator"}}]}
                    """);
            }
            if (url.contains("/IG_USER_99/media_publish") && "POST".equals(method)) {
                return new TransportResponse(200, "{\"id\":\"IG_MEDIA_555\"}");
            }
            if (url.contains("/IG_USER_99/media") && "POST".equals(method)) {
                return new TransportResponse(200, "{\"id\":\"IG_CONTAINER_123\",\"uri\":\"https://rupload.facebook.com/ig-api-upload/v22.0/IG_CONTAINER_123\"}");
            }
            if (url.contains("rupload.facebook.com/ig-api-upload") && "POST".equals(method)) {
                binaryUploadReq.set(request);
                return new TransportResponse(200, "{\"success\":true}");
            }
            if (url.contains("/IG_CONTAINER_123") && "GET".equals(method)) {
                String code = statusPollCalls.incrementAndGet() >= 2 ? "FINISHED" : "IN_PROGRESS";
                return new TransportResponse(200, "{\"status_code\":\"" + code + "\"}");
            }
            if (url.contains("/IG_MEDIA_555") && url.contains("fields=permalink")) {
                return new TransportResponse(200, "{\"permalink\":\"https://www.instagram.com/reel/C9ABC123/\"}");
            }
            return new TransportResponse(404, "{}");
        };

        InstagramPublishService service = new InstagramPublishService(
            userRepository, encryptionService, appProperties, objectMapper, (StringRedisTemplate) null, transport, ms -> {}
        );
        InstagramPublishController controller =
            new InstagramPublishController(service, Mockito.mock(HistoryService.class));
        CustomUserDetails principal = new CustomUserDetails(user);

        InstagramConnectionStatusResponse initial = controller.getStatus(principal).getBody();
        assertThat(initial).isNotNull();
        assertThat(initial.connected()).isFalse();
        assertThat(initial.oauthConfigured()).isFalse();
        assertThat(initial.configId()).isEqualTo("2255617182006059");

        InstagramConnectionStatusResponse afterSave = controller.saveOauthCredentials(
            new SaveInstagramOauthCredentialsRequest(
                "1234567890",
                "meta-app-secret-123",
                "",
                "https://studio.example.com/api/instagram/oauth/callback"
            ),
            principal
        ).getBody();
        assertThat(afterSave).isNotNull();
        assertThat(afterSave.oauthConfigured()).isTrue();
        assertThat(afterSave.appIdMasked()).isEqualTo("1234...7890");
        assertThat(afterSave.configId()).isEqualTo("2255617182006059");
        assertThat(afterSave.redirectUri()).isEqualTo("https://studio.example.com/api/instagram/oauth/callback");

        assertThatThrownBy(() -> controller.saveOauthCredentials(
            new SaveInstagramOauthCredentialsRequest("1234567890", "meta-app-secret-123", "", "https://localhost:8080/api/instagram/oauth/callback"),
            principal
        )).isInstanceOf(BadRequestException.class);

        String authorizeUrl = controller.createAuthorizeUrl(principal).getBody().authorizeUrl();
        assertThat(authorizeUrl).contains("https://www.facebook.com/v22.0/dialog/oauth");
        assertThat(authorizeUrl).contains("config_id=2255617182006059");
        assertThat(authorizeUrl).contains("client_id=1234567890");
        assertThat(authorizeUrl).contains("redirect_uri=https%3A%2F%2Fstudio.example.com%2Fapi%2Finstagram%2Foauth%2Fcallback");

        String state = extractQueryParam(authorizeUrl, "state");
        var callbackRes = controller.handleOauthCallback("meta-code-1", state, null);
        assertThat(callbackRes.getHeaders().getLocation().toString())
            .contains("/youtube-publish?ig_oauth=connected");

        InstagramConnectionStatusResponse connected = controller.getStatus(principal).getBody();
        assertThat(connected.connected()).isTrue();
        assertThat(connected.connectedUsername()).isEqualTo("bk_creator");
        assertThat(connected.igUserId()).isEqualTo("IG_USER_99");

        UploadedInstagramReelResult uploaded = service.uploadReelVideo(
            user.getId(),
            "Amazing clutch highlight!",
            new byte[] {0, 0, 0, 24, 'f', 't', 'y', 'p', 'm', 'p', '4', '2'},
            "video/mp4",
            p -> {}
        );
        assertThat(uploaded.mediaId()).isEqualTo("IG_MEDIA_555");
        assertThat(uploaded.permalink()).isEqualTo("https://www.instagram.com/reel/C9ABC123/");
        assertThat(statusPollCalls.get()).isEqualTo(2);
        assertThat(binaryUploadReq.get()).isNotNull();
        assertThat(binaryUploadReq.get().headers().firstValue("Authorization"))
            .contains("OAuth IG_LONG_TOKEN");
        assertThat(binaryUploadReq.get().headers().firstValue("offset")).contains("0");
        assertThat(binaryUploadReq.get().headers().firstValue("Content-Type")).isEmpty();

        // 8. Verify IGAA account-level views fallback + permission error note when per-media insights fail
        var acctViewsPayload = encryptionService.encrypt(
            "{\"accessToken\":\"IGAA_VIEWS_TOK\",\"expiresAt\":\"2099-01-01T00:00:00Z\",\"igUserId\":\"17841405556667778\",\"username\":\"SilentQuestPS5\"}"
        );
        user.setEncryptedInstagramOauth(acctViewsPayload.cipherText());
        user.setInstagramOauthIv(acctViewsPayload.iv());

        var acctViewsSvc = new InstagramPublishService(
            userRepository,
            encryptionService,
            appProperties,
            objectMapper,
            (StringRedisTemplate) null,
            req -> {
                String u = req.uri().toString();
                if (u.contains("/17841405556667778/media?")) {
                    return new TransportResponse(200, "{\"data\":[{\"id\":\"M_ACC_1\",\"media_type\":\"IMAGE\",\"media_product_type\":\"FEED\",\"like_count\":10,\"comments_count\":1}]}");
                }
                if (u.contains("/M_ACC_1/insights")) {
                    return new TransportResponse(400, "{\"error\":{\"message\":\"(#10) Application does not have permission instagram_manage_insights\"}}");
                }
                if (u.contains("metric=views&period=day&metric_type=total_value")) {
                    return new TransportResponse(200, "{\"data\":[{\"total_value\":{\"value\":8900}}]}");
                }
                return new TransportResponse(404, "{}");
            },
            ms -> {}
        );
        var acctOverview = acctViewsSvc.getOverview(user.getId());
        assertThat(acctOverview.totalRecentPlays()).isEqualTo(8900L);

        // When both per-media and account insights fail, note explains instagram_manage_insights requirement
        var noPermViewsSvc = new InstagramPublishService(
            userRepository,
            encryptionService,
            appProperties,
            objectMapper,
            (StringRedisTemplate) null,
            req -> {
                String u = req.uri().toString();
                if (u.contains("/17841405556667778/media?")) {
                    return new TransportResponse(200, "{\"data\":[{\"id\":\"M_NP_1\",\"media_type\":\"VIDEO\",\"media_product_type\":\"REELS\",\"like_count\":5,\"comments_count\":0}]}");
                }
                if (u.contains("/insights")) {
                    return new TransportResponse(400, "{\"error\":{\"message\":\"Missing instagram_manage_insights\"}}");
                }
                return new TransportResponse(404, "{}");
            },
            ms -> {}
        );
        var noPermOverview = noPermViewsSvc.getOverview(user.getId());
        assertThat(noPermOverview.totalRecentPlays()).isEqualTo(0L);
        assertThat(noPermOverview.note()).contains("instagram_manage_insights");

        // Direct token connect + disconnect
        InstagramConnectionStatusResponse tokenConn = controller.connectWithToken(
            new ConnectInstagramTokenRequest("EAAB_DIRECT_TOKEN_123456", null, null),
            principal
        ).getBody();
        assertThat(tokenConn.connected()).isTrue();
        assertThat(tokenConn.connectedUsername()).isEqualTo("bk_creator");

        InstagramConnectionStatusResponse disconnected = controller.disconnect(principal).getBody();
        assertThat(disconnected.connected()).isFalse();
        assertThat(disconnected.connectedUsername()).isNull();
    }

    @Test
    void handlesCallbackErrorsProcessingFailuresAndMissingConnection() {
        HttpTransport failingTransport = request -> {
            String url = request.uri().toString();
            if (url.contains("/IG_USER_1/media") && "POST".equals(request.method())) {
                return new TransportResponse(200, "{\"id\":\"CONT_ERR\"}");
            }
            if (url.contains("rupload.facebook.com")) {
                return new TransportResponse(200, "{\"success\":true}");
            }
            if (url.contains("/CONT_ERR")) {
                return new TransportResponse(200, "{\"status_code\":\"ERROR\",\"status\":\"Unsupported audio codec\"}");
            }
            return new TransportResponse(400, "{\"error\":{\"message\":\"Bad Meta request\"}}");
        };

        InstagramPublishService service = new InstagramPublishService(
            userRepository, encryptionService, appProperties, objectMapper, (StringRedisTemplate) null, failingTransport, ms -> {}
        );

        assertThat(service.handleOauthCallback(null, null, "access_denied"))
            .contains("ig_oauth=error");
        assertThat(service.handleOauthCallback("code", "invalid-state", null))
            .contains("OAuth+state+expired");

        assertThatThrownBy(() -> service.uploadReelVideo(user.getId(), "hi", new byte[] {1, 2}, "video/mp4", null))
            .isInstanceOf(BadRequestException.class)
            .hasMessageContaining("Instagram account is not connected");

        service.connectWithToken(user.getId(), new ConnectInstagramTokenRequest("EAAB_TOKEN_VALID_9999", "IG_USER_1", "creator_ig"));
        assertThatThrownBy(() -> service.uploadReelVideo(user.getId(), "Caption", new byte[] {1, 2, 3}, "video/mp4", null))
            .isInstanceOf(AiServiceException.class)
            .hasMessageContaining("Unsupported audio codec");

        // Empty video rejected & missing credentials rejected
        assertThatThrownBy(() -> service.uploadReelVideo(user.getId(), "Caption", new byte[0], "video/mp4", null))
            .isInstanceOf(BadRequestException.class);
        assertThatThrownBy(() -> service.createAuthorizeUrl(user.getId()))
            .isInstanceOf(BadRequestException.class)
            .hasMessageContaining("Meta App ID");
    }

    @Test
    void coversRedisStateFallbacksServerDefaultsAndUpstreamFailureBranches() {
        StringRedisTemplate redis = Mockito.mock(StringRedisTemplate.class);
        @SuppressWarnings("unchecked")
        org.springframework.data.redis.core.ValueOperations<String, String> valueOps =
            Mockito.mock(org.springframework.data.redis.core.ValueOperations.class);
        when(redis.opsForValue()).thenReturn(valueOps);
        when(valueOps.getAndDelete(any())).thenReturn(user.getId().toString());

        appProperties.getInstagramOauth().setAppId("server-app-id-99");
        appProperties.getInstagramOauth().setAppSecret("server-app-secret-99");

        AtomicInteger stage = new AtomicInteger(0);
        HttpTransport branchTransport = request -> {
            String url = request.uri().toString();
            if (url.contains("oauth/access_token")) {
                if (url.contains("fb_exchange_token")) {
                    return new TransportResponse(500, "exchange skip");
                }
                if (stage.get() == 1) {
                    return new TransportResponse(400, "{\"error\":{\"message\":\"Invalid code\"}}");
                }
                if (stage.get() == 2) {
                    return new TransportResponse(200, "{}");
                }
                return new TransportResponse(200, "{\"access_token\":\"SHORT_TOK\",\"expires_in\":3600}");
            }
            if (url.contains("/me/accounts")) {
                return new TransportResponse(200, "{\"data\":[]}");
            }
            if (url.contains("graph.instagram.com")) {
                if (stage.get() == 3) {
                    return new TransportResponse(404, "{}");
                }
                return new TransportResponse(200, "{\"id\":\"IG_DIRECT_7\",\"username\":\"ig_direct\"}");
            }
            if (url.contains("/IG_DIRECT_7/media_publish")) {
                return stage.get() == 7
                    ? new TransportResponse(500, "publish boom")
                    : new TransportResponse(200, "{\"id\":\"MED_1\"}");
            }
            if (url.contains("/IG_DIRECT_7/media")) {
                return stage.get() == 4
                    ? new TransportResponse(500, "init boom")
                    : new TransportResponse(200, "{\"id\":\"CONT_9\"}");
            }
            if (url.contains("rupload.facebook.com")) {
                return stage.get() == 5
                    ? new TransportResponse(500, "upload boom")
                    : new TransportResponse(200, "{\"success\":true}");
            }
            if (url.contains("/CONT_9")) {
                if (stage.get() == 6) {
                    return new TransportResponse(500, "poll boom");
                }
                if (stage.get() == 8) {
                    return new TransportResponse(200, "{\"status_code\":\"IN_PROGRESS\"}");
                }
                return new TransportResponse(200, "{\"status_code\":\"FINISHED\"}");
            }
            if (url.contains("/MED_1")) {
                return new TransportResponse(500, "no permalink");
            }
            return new TransportResponse(404, "{}");
        };

        InstagramPublishService service = new InstagramPublishService(
            userRepository, encryptionService, appProperties, objectMapper, redis, branchTransport, ms -> {}
        );

        assertThat(service.getStatus(user.getId()).serverDefaultAvailable()).isTrue();
        assertThat(service.handleOauthCallback("", "", null)).contains("Missing+authorization+code");
        assertThat(service.handleOauthCallback("code", "s0", "access_denied")).contains("declined+or+failed");
        assertThat(service.handleOauthCallback("", "s0", null)).contains("Missing+authorization+code+parameter");

        stage.set(1);
        assertThat(service.handleOauthCallback("code", "s1", null)).contains("Invalid+code");

        stage.set(2);
        assertThat(service.handleOauthCallback("code", "s2", null)).contains("did+not+return+an+access+token");

        stage.set(3);
        assertThat(service.handleOauthCallback("code", "s3", null)).contains("No+Instagram+Professional");

        stage.set(0);
        String url = service.createAuthorizeUrl(user.getId()).authorizeUrl();
        assertThat(url).contains("client_id=server-app-id-99");
        assertThat(service.handleOauthCallback("code", "s4", null)).contains("ig_oauth=connected");

        // Permalink lookup fails -> clean profile fallback URL
        UploadedInstagramReelResult fallbackLink = service.uploadReelVideo(
            user.getId(), "A".repeat(2300), new byte[] {1, 2, 3}, null, p -> {}
        );
        assertThat(fallbackLink.permalink()).isEqualTo("https://www.instagram.com/ig_direct/reels/");

        stage.set(4);
        assertThatThrownBy(() -> service.uploadReelVideo(user.getId(), "cap", new byte[] {1}, "video/mp4", null))
            .isInstanceOf(AiServiceException.class);
        stage.set(5);
        assertThatThrownBy(() -> service.uploadReelVideo(user.getId(), "cap", new byte[] {1}, "video/mp4", null))
            .isInstanceOf(AiServiceException.class);
        stage.set(6);
        assertThatThrownBy(() -> service.uploadReelVideo(user.getId(), "cap", new byte[] {1}, "video/mp4", null))
            .isInstanceOf(AiServiceException.class);
        stage.set(7);
        assertThatThrownBy(() -> service.uploadReelVideo(user.getId(), "cap", new byte[] {1}, "video/mp4", null))
            .isInstanceOf(AiServiceException.class);
        stage.set(8);
        assertThatThrownBy(() -> service.uploadReelVideo(user.getId(), "cap", new byte[] {1}, "video/mp4", null))
            .isInstanceOf(AiServiceException.class)
            .hasMessageContaining("transcoding");

        // Verify connected_instagram_account + manual ID lookup + diagnostic error for unlinked Facebook Pages
        HttpTransport extraDiagTransport = req -> {
            String u = req.uri().toString();
            if (u.contains("/IG_MAN_1?fields=id,username")) {
                return new TransportResponse(200, "{\"id\":\"IG_MAN_1\",\"username\":\"resolved_handle\"}");
            }
            if (u.contains("/me/accounts") && stage.get() == 10) {
                return new TransportResponse(200, "{\"data\":[{\"id\":\"PG_2\",\"name\":\"Gaming Page\",\"connected_instagram_account\":{\"id\":\"IG_CONN_2\",\"username\":\"gaming_reels\"}}]}");
            }
            if (u.contains("/me/accounts") && stage.get() == 11) {
                return new TransportResponse(200, "{\"data\":[{\"id\":\"PG_3\",\"name\":\"Unlinked Page\"}]}");
            }
            return new TransportResponse(404, "{}");
        };
        InstagramPublishService diagSvc = new InstagramPublishService(
            userRepository, encryptionService, appProperties, objectMapper, (StringRedisTemplate) null, extraDiagTransport, ms -> {}
        );
        InstagramConnectionStatusResponse manualResolved = diagSvc.connectWithToken(
            user.getId(), new ConnectInstagramTokenRequest("EAAB_VALID_MAN_TOKEN", "IG_MAN_1", null)
        );
        assertThat(manualResolved.connectedUsername()).isEqualTo("resolved_handle");

        stage.set(10);
        InstagramConnectionStatusResponse connectedViaField = diagSvc.connectWithToken(
            user.getId(), new ConnectInstagramTokenRequest("EAAB_VALID_CONN_TOKEN", null, null)
        );
        assertThat(connectedViaField.igUserId()).isEqualTo("IG_CONN_2");
        assertThat(connectedViaField.connectedUsername()).isEqualTo("gaming_reels");

        stage.set(11);
        assertThatThrownBy(() -> diagSvc.connectWithToken(
            user.getId(), new ConnectInstagramTokenRequest("EAAB_VALID_UNLINKED_TOKEN", null, null)
        ))
            .isInstanceOf(BadRequestException.class)
            .hasMessageContaining("Unlinked Page");

        // Verify Page-token (/me), Business Portfolio (/me/businesses), and granular_scopes (/debug_token) fallbacks
        AtomicInteger fallbackMode = new AtomicInteger(0);
        HttpTransport multiPathTransport = req -> {
            String u = req.uri().toString();
            if (u.contains("/me/accounts")) {
                return new TransportResponse(400, "{\"error\":{\"message\":\"(#100) Tried accessing nonexisting field (accounts) on node type (Page)\"}}");
            }
            if (u.contains("/v22.0/me?fields=")) {
                if (fallbackMode.get() == 1) {
                    return new TransportResponse(200, "{\"id\":\"PAGE_TOK_1\",\"name\":\"Page Token\",\"instagram_business_account\":{\"id\":\"IG_PAGE_1\",\"username\":\"page_token_creator\"}}");
                }
                return new TransportResponse(200, "{\"id\":\"USR_1\"}");
            }
            if (u.contains("/me/businesses") && fallbackMode.get() == 2) {
                return new TransportResponse(200, "{\"data\":[{\"id\":\"BIZ_1\",\"owned_instagram_accounts\":{\"data\":[{\"id\":\"IG_BIZ_2\",\"username\":\"biz_creator\"}]}}]}");
            }
            if (u.contains("/debug_token") && fallbackMode.get() == 3) {
                return new TransportResponse(200, "{\"data\":{\"granular_scopes\":[{\"permission\":\"instagram_basic\",\"target_ids\":[\"IG_SCOPED_3\"]}]}}");
            }
            if (u.contains("/IG_SCOPED_3?fields=id,username")) {
                return new TransportResponse(200, "{\"id\":\"IG_SCOPED_3\",\"username\":\"scoped_creator\"}");
            }
            return new TransportResponse(404, "{}");
        };
        InstagramPublishService multiSvc = new InstagramPublishService(
            userRepository, encryptionService, appProperties, objectMapper, (StringRedisTemplate) null, multiPathTransport, ms -> {}
        );
        fallbackMode.set(1);
        assertThat(multiSvc.connectWithToken(user.getId(), new ConnectInstagramTokenRequest("EAAB_PAGE_TOKEN_1234", null, null)).connectedUsername())
            .isEqualTo("page_token_creator");
        fallbackMode.set(2);
        assertThat(multiSvc.connectWithToken(user.getId(), new ConnectInstagramTokenRequest("EAAB_BIZ_TOKEN_12345", null, null)).connectedUsername())
            .isEqualTo("biz_creator");
        fallbackMode.set(3);
        assertThat(multiSvc.connectWithToken(user.getId(), new ConnectInstagramTokenRequest("EAAB_SCOPED_TOKEN_123", null, null)).connectedUsername())
            .isEqualTo("scoped_creator");

        // Verify YouTube Short -> Instagram Reel caption + URL + engaging tags + multipart & auto-download paths
        InstagramPublishService shortSvc = new InstagramPublishService(
            userRepository,
            encryptionService,
            appProperties,
            objectMapper,
            (StringRedisTemplate) null,
            request -> {
                String u = request.uri().toString();
                if (u.contains("/IG_MAN_1?fields=id,username")) {
                    return new TransportResponse(200, "{\"id\":\"IG_MAN_1\",\"username\":\"creator_reels\"}");
                }
                if (u.contains("/IG_MAN_1/media_publish")) {
                    return new TransportResponse(200, "{\"id\":\"IG_SHORT_MED_1\"}");
                }
                if (u.contains("/IG_MAN_1/media")) {
                    return new TransportResponse(200, "{\"id\":\"IG_SHORT_CONT_1\"}");
                }
                if (u.contains("rupload.facebook.com")) {
                    return new TransportResponse(200, "{\"success\":true}");
                }
                if (u.contains("/IG_SHORT_CONT_1")) {
                    return new TransportResponse(200, "{\"status_code\":\"FINISHED\"}");
                }
                if (u.contains("/IG_SHORT_MED_1")) {
                    return new TransportResponse(200, "{\"permalink\":\"https://www.instagram.com/reel/SHORT123/\"}");
                }
                return new TransportResponse(404, "{}");
            },
            ms -> {}
        );
        shortSvc.connectWithToken(user.getId(), new ConnectInstagramTokenRequest("EAAB_SHORT_PUB_TOK", "IG_MAN_1", "creator_reels"));
        VideoCutService mockCutSvc = Mockito.mock(VideoCutService.class);
        when(mockCutSvc.downloadFullYoutubeShortMp4("shortVid123"))
            .thenReturn(new byte[] {0, 0, 0, 24, 'f', 't', 'y', 'p', 'm', 'p', '4', '2'});
        org.springframework.test.util.ReflectionTestUtils.setField(shortSvc, "videoCutService", mockCutSvc);

        InstagramPublishController shortController =
            new InstagramPublishController(shortSvc, Mockito.mock(HistoryService.class));
        UploadedInstagramReelResult autoRes = shortController.publishYoutubeShortJson(
            new ai.studiopulse.backend.dto.InstagramPublishDtos.PublishYoutubeShortInstagramRequest(
                "shortVid123",
                "Epic Boss Clutch #gaming",
                null,
                "Final second combo!",
                null
            ),
            new CustomUserDetails(user)
        ).getBody();
        assertThat(autoRes).isNotNull();
        assertThat(autoRes.permalink()).isEqualTo("https://www.instagram.com/reel/SHORT123/");

        org.springframework.mock.web.MockMultipartFile mp4File = new org.springframework.mock.web.MockMultipartFile(
            "videoFile",
            "short.mp4",
            "video/mp4",
            new byte[] {0, 0, 0, 24, 'f', 't', 'y', 'p', 'm', 'p', '4', '2'}
        );
        UploadedInstagramReelResult fileRes = shortController.publishYoutubeShortMultipart(
            "shortVid123",
            "Epic Boss Clutch",
            "https://www.youtube.com/shorts/shortVid123",
            "Final combo",
            "Custom hook caption",
            mp4File,
            new CustomUserDetails(user)
        ).getBody();
        assertThat(fileRes).isNotNull();
        assertThat(fileRes.mediaId()).isEqualTo("IG_SHORT_MED_1");

        // Verify Instagram Overview insights (connected vs disconnected)
        InstagramPublishService disconnectedSvc = new InstagramPublishService(
            userRepository, encryptionService, appProperties, objectMapper, (StringRedisTemplate) null, r -> new TransportResponse(404, "{}"), ms -> {}
        );
        user.setEncryptedInstagramOauth(null);
        user.setInstagramOauthIv(null);
        var disconnectedOverview = disconnectedSvc.getOverview(user.getId());
        assertThat(disconnectedOverview.connected()).isFalse();
        assertThat(disconnectedOverview.recentMedia()).isEmpty();

        InstagramPublishService overviewSvc = new InstagramPublishService(
            userRepository,
            encryptionService,
            appProperties,
            objectMapper,
            (StringRedisTemplate) null,
            req -> {
                String u = req.uri().toString();
                if (u.contains("/IG_MAN_1?fields=")) {
                    return new TransportResponse(200, "{\"id\":\"IG_MAN_1\",\"username\":\"creator_reels\",\"name\":\"BK Creator\",\"followers_count\":1250,\"follows_count\":42,\"media_count\":18}");
                }
                if (u.contains("/IG_MAN_1/media?fields=")) {
                    return new TransportResponse(200, "{\"data\":[{\"id\":\"M_1\",\"caption\":\"Clutch Reel #reels\",\"media_type\":\"VIDEO\",\"media_product_type\":\"REELS\",\"permalink\":\"https://www.instagram.com/reel/M1/\",\"timestamp\":\"2026-12-22T10:00:00+0000\",\"like_count\":145,\"comments_count\":19}]}");
                }
                if (u.contains("/M_1/insights?metric=plays")) {
                    return new TransportResponse(200, "{\"data\":[{\"name\":\"plays\",\"values\":[{\"value\":4200}]}]}");
                }
                return new TransportResponse(404, "{}");
            },
            ms -> {}
        );
        overviewSvc.connectWithToken(user.getId(), new ConnectInstagramTokenRequest("EAAB_OVERVIEW_TOK", "IG_MAN_1", "creator_reels"));
        var overviewController = new InstagramPublishController(overviewSvc, Mockito.mock(HistoryService.class));
        var overview = overviewController.getOverview(new CustomUserDetails(user)).getBody();
        assertThat(overview).isNotNull();
        assertThat(overview.connected()).isTrue();
        assertThat(overview.followersCount()).isEqualTo(1250L);
        assertThat(overview.totalRecentLikes()).isEqualTo(145L);
        assertThat(overview.totalRecentComments()).isEqualTo(19L);
        assertThat(overview.totalRecentPlays()).isEqualTo(4200L);
        assertThat(overview.recentMedia()).hasSize(1);

        // Overview fallback paths: queuedShortRepository count + metric=views + graph.instagram.com fallback
        var qRepo = Mockito.mock(ai.studiopulse.backend.repository.QueuedShortRepository.class);
        when(qRepo.findAllByUserIdOrderByCreatedAtDesc(user.getId())).thenReturn(java.util.List.of(
            ai.studiopulse.backend.entity.QueuedShort.builder()
                .id(UUID.randomUUID())
                .userId(user.getId())
                .sourceVideoId("v1")
                .sourceVideoTitle("T")
                .shortTitle("S")
                .publishedInstagramMediaId("IG_M1")
                .build()
        ));
        InstagramPublishService igFallbackOverviewSvc = new InstagramPublishService(
            userRepository,
            encryptionService,
            appProperties,
            objectMapper,
            (StringRedisTemplate) null,
            req -> {
                String u = req.uri().toString();
                if (u.contains("/IG_MAN_1?fields=") || u.contains("/IG_MAN_1/media?fields=")) {
                    return new TransportResponse(400, "{\"error\":{\"message\":\"Unsupported get request\"}}");
                }
                if (u.contains("graph.instagram.com/v22.0/me?fields=")) {
                    return new TransportResponse(200, "{\"id\":\"IG_MAN_1\",\"username\":\"ig_fallback\"}");
                }
                if (u.contains("graph.instagram.com/v22.0/me/media")) {
                    return new TransportResponse(200, "{\"data\":[{\"id\":\"M_2\",\"media_type\":\"VIDEO\",\"media_product_type\":\"REELS\",\"like_count\":12,\"comments_count\":2}]}");
                }
                if (u.contains("/M_2/insights?metric=views")) {
                    return new TransportResponse(200, "{\"data\":[{\"values\":[{\"value\":300}]}]}");
                }
                return new TransportResponse(404, "{}");
            },
            ms -> {}
        );
        org.springframework.test.util.ReflectionTestUtils.setField(igFallbackOverviewSvc, "queuedShortRepository", qRepo);
        var fallbackOverview = igFallbackOverviewSvc.getOverview(user.getId());
        assertThat(fallbackOverview.totalReelsPublishedFromStudio()).isEqualTo(1L);
        assertThat(fallbackOverview.totalRecentPlays()).isEqualTo(300L);
        assertThat(fallbackOverview.recentMedia()).hasSize(1);
    }

    @Test
    void resolveRealUsernameAndUpgradePlaceholderAcrossStatusOverviewAndManualConnect() {
        var syncMock = Mockito.mock(SupabaseSyncService.class);

        // 1. Manual IG Business User ID connect falls back to /media?fields=id,username when profile call returns 400
        InstagramPublishService mediaHandleSvc = new InstagramPublishService(
            userRepository,
            encryptionService,
            appProperties,
            objectMapper,
            (StringRedisTemplate) null,
            req -> {
                String u = req.uri().toString();
                if (u.contains("/IG_MAN_MEDIA/media?fields=")) {
                    return new TransportResponse(200, "{\"data\":[{\"id\":\"MED_99\",\"username\":\"@bk_real_reels\"}]}");
                }
                return new TransportResponse(400, "{\"error\":{\"message\":\"Unsupported get request\"}}");
            },
            ms -> {}
        );
        org.springframework.test.util.ReflectionTestUtils.setField(mediaHandleSvc, "supabaseSyncService", syncMock);
        InstagramConnectionStatusResponse connected = mediaHandleSvc.connectWithToken(
            user.getId(),
            new ConnectInstagramTokenRequest("EAAB_MEDIA_TOK", "IG_MAN_MEDIA", null)
        );
        assertThat(connected.connectedUsername()).isEqualTo("bk_real_reels");
        assertThat(user.getInstagramAccountUsername()).isEqualTo("bk_real_reels");
        Mockito.verify(syncMock, Mockito.atLeastOnce()).syncUser(user);

        // 2. Placeholder "instagram_creator" in DB is automatically upgraded during getStatus()
        user.setInstagramAccountUsername("instagram_creator");
        var placeholderPayload = encryptionService.encrypt(
            "{\"accessToken\":\"EAAB_UPGRADE_TOK\",\"expiresAt\":\"2099-01-01T00:00:00Z\",\"igUserId\":\"IG_UPGRADE_1\",\"username\":\"instagram_creator\"}"
        );
        user.setEncryptedInstagramOauth(placeholderPayload.cipherText());
        user.setInstagramOauthIv(placeholderPayload.iv());

        InstagramPublishService statusUpgradeSvc = new InstagramPublishService(
            userRepository,
            encryptionService,
            appProperties,
            objectMapper,
            (StringRedisTemplate) null,
            req -> {
                String u = req.uri().toString();
                if (u.contains("graph.instagram.com/v22.0/me?fields=")) {
                    return new TransportResponse(200, "{\"id\":\"IG_UPGRADE_1\",\"username\":\"upgraded_creator\"}");
                }
                return new TransportResponse(404, "{}");
            },
            ms -> {}
        );
        org.springframework.test.util.ReflectionTestUtils.setField(statusUpgradeSvc, "supabaseSyncService", syncMock);
        InstagramConnectionStatusResponse upgradedStatus = statusUpgradeSvc.getStatus(user.getId());
        assertThat(upgradedStatus.connectedUsername()).isEqualTo("upgraded_creator");
        assertThat(user.getInstagramAccountUsername()).isEqualTo("upgraded_creator");

        // 3. Placeholder "instagram_creator" is upgraded from /media username during getOverview() when profile lookup returns 404
        user.setInstagramAccountUsername("instagram_creator");
        user.setEncryptedInstagramOauth(placeholderPayload.cipherText());
        user.setInstagramOauthIv(placeholderPayload.iv());
        InstagramPublishService overviewUpgradeSvc = new InstagramPublishService(
            userRepository,
            encryptionService,
            appProperties,
            objectMapper,
            (StringRedisTemplate) null,
            req -> {
                String u = req.uri().toString();
                if (u.contains("/IG_UPGRADE_1/media?fields=")) {
                    return new TransportResponse(200, "{\"data\":[{\"id\":\"M_OVR_1\",\"username\":\"overview_real_handle\",\"media_type\":\"VIDEO\",\"media_product_type\":\"REELS\",\"like_count\":25,\"comments_count\":3}]}");
                }
                return new TransportResponse(404, "{}");
            },
            ms -> {}
        );
        org.springframework.test.util.ReflectionTestUtils.setField(overviewUpgradeSvc, "supabaseSyncService", syncMock);
        var upgradedOverview = overviewUpgradeSvc.getOverview(user.getId());
        assertThat(upgradedOverview.username()).isEqualTo("overview_real_handle");
        assertThat(user.getInstagramAccountUsername()).isEqualTo("overview_real_handle");

        // 4. Exercise graph.instagram.com/{igUserId}, graph.instagram.com/me/media, /me/accounts, /me/businesses & debug_token fallbacks
        var fbDirectIgSvc = new InstagramPublishService(
            userRepository,
            encryptionService,
            appProperties,
            objectMapper,
            (StringRedisTemplate) null,
            req -> {
                String u = req.uri().toString();
                if (u.contains("graph.instagram.com/v22.0/IG_FB_1?fields=user_id,id,username")) {
                    return new TransportResponse(200, "{\"id\":\"IG_FB_1\",\"username\":\"direct_ig_handle\"}");
                }
                return new TransportResponse(404, "{}");
            },
            ms -> {}
        );
        assertThat(fbDirectIgSvc.connectWithToken(user.getId(), new ConnectInstagramTokenRequest("TOK_A", "IG_FB_1", null)).connectedUsername())
            .isEqualTo("direct_ig_handle");

        var igMeMediaSvc = new InstagramPublishService(
            userRepository,
            encryptionService,
            appProperties,
            objectMapper,
            (StringRedisTemplate) null,
            req -> {
                String u = req.uri().toString();
                if (u.contains("graph.instagram.com/v22.0/me/media?fields=")) {
                    return new TransportResponse(200, "{\"data\":[{\"id\":\"MED_IG_ME\",\"username\":\"me_media_handle\"}]}");
                }
                return new TransportResponse(404, "{}");
            },
            ms -> {}
        );
        assertThat(igMeMediaSvc.connectWithToken(user.getId(), new ConnectInstagramTokenRequest("TOK_B", "IG_ME_MED", null)).connectedUsername())
            .isEqualTo("me_media_handle");

        var accountsHandleSvc = new InstagramPublishService(
            userRepository,
            encryptionService,
            appProperties,
            objectMapper,
            (StringRedisTemplate) null,
            req -> {
                String u = req.uri().toString();
                if (u.contains("/me/accounts?fields=")) {
                    return new TransportResponse(200, "{\"data\":[{\"id\":\"PG_9\",\"instagram_business_account\":{\"id\":\"IG_ACC_9\",\"username\":\"page_linked_handle\"}}]}");
                }
                return new TransportResponse(404, "{}");
            },
            ms -> {}
        );
        assertThat(accountsHandleSvc.connectWithToken(user.getId(), new ConnectInstagramTokenRequest("TOK_C", "IG_ACC_9", null)).connectedUsername())
            .isEqualTo("page_linked_handle");

        var bizHandleSvc = new InstagramPublishService(
            userRepository,
            encryptionService,
            appProperties,
            objectMapper,
            (StringRedisTemplate) null,
            req -> {
                String u = req.uri().toString();
                if (u.contains("/me/businesses?fields=")) {
                    return new TransportResponse(200, "{\"data\":[{\"id\":\"BIZ_9\",\"owned_instagram_accounts\":{\"data\":[{\"id\":\"IG_BIZ_9\",\"username\":\"biz_owned_handle\"}]}}]}");
                }
                return new TransportResponse(404, "{}");
            },
            ms -> {}
        );
        assertThat(bizHandleSvc.connectWithToken(user.getId(), new ConnectInstagramTokenRequest("TOK_D", "IG_BIZ_9", null)).connectedUsername())
            .isEqualTo("biz_owned_handle");

        // 5. Minimal profile fallback in fetchInstagramProfileNode + debug_token fallback in getStatus()
        user.setInstagramAccountUsername("instagram_creator");
        var debugPayload = encryptionService.encrypt(
            "{\"appId\":\"111\",\"appSecret\":\"sec\",\"accessToken\":\"TOK_DBG\",\"expiresAt\":\"2099-01-01T00:00:00Z\",\"igUserId\":\"IG_DBG_9\",\"username\":\"instagram_creator\"}"
        );
        user.setEncryptedInstagramOauth(debugPayload.cipherText());
        user.setInstagramOauthIv(debugPayload.iv());
        var debugCalled = new java.util.concurrent.atomic.AtomicBoolean(false);
        var dbgSvc = new InstagramPublishService(
            userRepository,
            encryptionService,
            appProperties,
            objectMapper,
            (StringRedisTemplate) null,
            req -> {
                String u = req.uri().toString();
                if (u.contains("/debug_token?")) {
                    debugCalled.set(true);
                    return new TransportResponse(200, "{\"data\":{\"granular_scopes\":[{\"permission\":\"instagram_content_publish\",\"target_ids\":[\"IG_DBG_9\"]}]}}");
                }
                if (debugCalled.get() && u.contains("/IG_DBG_9?fields=id,username") && !u.contains("followers_count")) {
                    return new TransportResponse(200, "{\"id\":\"IG_DBG_9\",\"username\":\"debug_scope_handle\"}");
                }
                return new TransportResponse(404, "{}");
            },
            ms -> {}
        );
        assertThat(dbgSvc.getStatus(user.getId()).connectedUsername()).isEqualTo("debug_scope_handle");
        // Calling getStatus() again with real username stored hits fast path cleanly
        assertThat(dbgSvc.getStatus(user.getId()).connectedUsername()).isEqualTo("debug_scope_handle");

        // 6. getOverview() hits minimal FB profile fallback when followers_count fails
        var minimalProfileOverviewSvc = new InstagramPublishService(
            userRepository,
            encryptionService,
            appProperties,
            objectMapper,
            (StringRedisTemplate) null,
            req -> {
                String u = req.uri().toString();
                if (u.contains("followers_count")) {
                    return new TransportResponse(400, "{}");
                }
                if (u.contains("/IG_DBG_9?fields=id%2Cusername%2Cname")) {
                    return new TransportResponse(200, "{\"id\":\"IG_DBG_9\",\"username\":\"minimal_fb_handle\",\"name\":\"Minimal Name\"}");
                }
                return new TransportResponse(404, "{}");
            },
            ms -> {}
        );
        var minOverview = minimalProfileOverviewSvc.getOverview(user.getId());
        assertThat(minOverview.username()).isEqualTo("minimal_fb_handle");
        assertThat(minOverview.profileName()).isEqualTo("Minimal Name");
    }

    @Test
    void nonNumericHandleResolutionRepairAndPublishErrors() throws Exception {
        // 1. Pasting "@SilentQuestPS5" or URL resolves numeric ID from /me/accounts
        var handleToNumericSvc = new InstagramPublishService(
            userRepository,
            encryptionService,
            appProperties,
            objectMapper,
            (StringRedisTemplate) null,
            req -> {
                String u = req.uri().toString();
                if (u.contains("/me/accounts?fields=")) {
                    return new TransportResponse(200, "{\"data\":[{\"id\":\"PG_SQ\",\"instagram_business_account\":{\"id\":\"17841401234567890\",\"username\":\"SilentQuestPS5\"}}]}");
                }
                return new TransportResponse(404, "{}");
            },
            ms -> {}
        );
        InstagramConnectionStatusResponse resolved = handleToNumericSvc.connectWithToken(
            user.getId(),
            new ConnectInstagramTokenRequest("EAAB_TOK", "https://instagram.com/SilentQuestPS5/", null)
        );
        assertThat(resolved.igUserId()).isEqualTo("17841401234567890");
        assertThat(resolved.connectedUsername()).isEqualTo("SilentQuestPS5");

        // 2. Non-numeric unresolvable handle throws clear BadRequestException instead of saving invalid ID
        var rejectHandleSvc = new InstagramPublishService(
            userRepository,
            encryptionService,
            appProperties,
            objectMapper,
            (StringRedisTemplate) null,
            req -> new TransportResponse(400, "{\"error\":{\"message\":\"Unsupported post request. Object with ID 'SilentQuestPS5' does not exist\"}}"),
            ms -> {}
        );
        assertThatThrownBy(() -> rejectHandleSvc.connectWithToken(
            user.getId(),
            new ConnectInstagramTokenRequest("EAAB_TOK", "SilentQuestPS5", null)
        )).isInstanceOf(BadRequestException.class)
          .hasMessageContaining("1784");

        // 3. Previously saved non-numeric "SilentQuestPS5" in DB triggers auto-repair via getStatus/getOverview using graph.instagram.com/me
        user.setInstagramAccountUsername("instagram_creator");
        var legacyPayload = encryptionService.encrypt(
            "{\"accessToken\":\"IGAA_TEST_TOK\",\"expiresAt\":\"2099-01-01T00:00:00Z\",\"igUserId\":\"SilentQuestPS5\",\"username\":\"instagram_creator\"}"
        );
        user.setEncryptedInstagramOauth(legacyPayload.cipherText());
        user.setInstagramOauthIv(legacyPayload.iv());

        var syncMock = Mockito.mock(SupabaseSyncService.class);
        var repairSvc = new InstagramPublishService(
            userRepository,
            encryptionService,
            appProperties,
            objectMapper,
            (StringRedisTemplate) null,
            req -> {
                String u = req.uri().toString();
                if (u.contains("graph.instagram.com/v22.0/me?fields=")) {
                    return new TransportResponse(200, "{\"user_id\":\"17841409998887776\",\"username\":\"SilentQuestPS5\"}");
                }
                if (u.contains("graph.instagram.com/v22.0/17841409998887776/media_publish")) {
                    return new TransportResponse(200, "{\"id\":\"MED_IGAA_1\"}");
                }
                if (u.contains("graph.instagram.com/v22.0/17841409998887776/media")) {
                    return new TransportResponse(200, "{\"id\":\"CONT_IGAA_1\"}");
                }
                if (u.contains("rupload.facebook.com")) {
                    return new TransportResponse(200, "{\"success\":true}");
                }
                if (u.contains("graph.instagram.com/v22.0/CONT_IGAA_1")) {
                    return new TransportResponse(200, "{\"status_code\":\"FINISHED\"}");
                }
                if (u.contains("graph.instagram.com/v22.0/MED_IGAA_1")) {
                    return new TransportResponse(200, "{\"permalink\":\"https://www.instagram.com/reel/IGAA1/\"}");
                }
                return new TransportResponse(404, "{}");
            },
            ms -> {}
        );
        org.springframework.test.util.ReflectionTestUtils.setField(repairSvc, "supabaseSyncService", syncMock);
        InstagramConnectionStatusResponse repairedStatus = repairSvc.getStatus(user.getId());
        assertThat(repairedStatus.igUserId()).isEqualTo("17841409998887776");
        assertThat(repairedStatus.connectedUsername()).isEqualTo("SilentQuestPS5");
        assertThat(user.getInstagramAccountUsername()).isEqualTo("SilentQuestPS5");
        Mockito.verify(syncMock, Mockito.atLeastOnce()).syncUser(user);

        UploadedInstagramReelResult igaaReel = repairSvc.uploadReelVideo(
            user.getId(), "IGAA Reel", new byte[] {1, 2, 3}, "video/mp4", null
        );
        assertThat(igaaReel.permalink()).isEqualTo("https://www.instagram.com/reel/IGAA1/");

        // 4. Unrepaired non-numeric ID in DB produces actionable BadRequestException on uploadReelVideo when Meta returns does not exist
        user.setEncryptedInstagramOauth(legacyPayload.cipherText());
        user.setInstagramOauthIv(legacyPayload.iv());
        var failUploadSvc = new InstagramPublishService(
            userRepository,
            encryptionService,
            appProperties,
            objectMapper,
            (StringRedisTemplate) null,
            req -> {
                String u = req.uri().toString();
                if (u.contains("/SilentQuestPS5/media")) {
                    return new TransportResponse(400, "{\"error\":{\"message\":\"Unsupported post request. Object with ID 'SilentQuestPS5' does not exist\"}}");
                }
                return new TransportResponse(404, "{}");
            },
            ms -> {}
        );
        assertThatThrownBy(() -> failUploadSvc.uploadReelVideo(user.getId(), "cap", new byte[] {1, 2}, "video/mp4", null))
            .isInstanceOf(BadRequestException.class)
            .hasMessageContaining("numeric IG Business User ID");

        // 5. getOverview() repairs legacy non-numeric ID and uploadReelVideo falls back to IG_GRAPH_BASE on FB token rejection
        user.setInstagramAccountUsername("instagram_creator");
        var fbRejectPayload = encryptionService.encrypt(
            "{\"accessToken\":\"EAAB_HYBRID_TOK\",\"expiresAt\":\"2099-01-01T00:00:00Z\",\"igUserId\":\"SilentQuestPS5\",\"username\":\"instagram_creator\"}"
        );
        user.setEncryptedInstagramOauth(fbRejectPayload.cipherText());
        user.setInstagramOauthIv(fbRejectPayload.iv());
        var hybridSvc = new InstagramPublishService(
            userRepository,
            encryptionService,
            appProperties,
            objectMapper,
            (StringRedisTemplate) null,
            req -> {
                String u = req.uri().toString();
                if (u.contains("/me/accounts?fields=")) {
                    return new TransportResponse(200, "{\"data\":[{\"id\":\"PG_HYB\",\"instagram_business_account\":{\"id\":\"17841405556667778\",\"username\":\"SilentQuestPS5\"}}]}");
                }
                if (u.contains("graph.facebook.com/v22.0/17841405556667778/media")) {
                    return new TransportResponse(400, "{\"error\":{\"message\":\"Cannot parse access token\"}}");
                }
                if (u.contains("graph.instagram.com/v22.0/17841405556667778/media_publish")) {
                    return new TransportResponse(200, "{\"id\":\"MED_HYB_1\"}");
                }
                if (u.contains("graph.instagram.com/v22.0/17841405556667778/media")) {
                    return new TransportResponse(200, "{\"id\":\"CONT_HYB_1\"}");
                }
                if (u.contains("rupload.facebook.com")) {
                    return new TransportResponse(200, "{\"success\":true}");
                }
                if (u.contains("graph.instagram.com/v22.0/CONT_HYB_1")) {
                    return new TransportResponse(200, "{\"status_code\":\"FINISHED\"}");
                }
                if (u.contains("graph.instagram.com/v22.0/MED_HYB_1")) {
                    return new TransportResponse(200, "{\"permalink\":\"https://www.instagram.com/reel/HYB1/\"}");
                }
                return new TransportResponse(404, "{}");
            },
            ms -> {}
        );
        var hybridOverview = hybridSvc.getOverview(user.getId());
        assertThat(hybridOverview.igUserId()).isEqualTo("17841405556667778");
        assertThat(hybridOverview.username()).isEqualTo("SilentQuestPS5");
        assertThat(hybridSvc.uploadReelVideo(user.getId(), "Hybrid", new byte[] {1, 2}, "video/mp4", null).permalink())
            .isEqualTo("https://www.instagram.com/reel/HYB1/");

        // 6. HTML error page returned by rupload is summarized cleanly without dumping raw HTML
        var htmlFailSvc = new InstagramPublishService(
            userRepository,
            encryptionService,
            appProperties,
            objectMapper,
            (StringRedisTemplate) null,
            req -> {
                String u = req.uri().toString();
                if (u.contains("/17841405556667778/media")) {
                    return new TransportResponse(200, "{\"id\":\"CONT_HTML_1\"}");
                }
                if (u.contains("rupload.facebook.com")) {
                    return new TransportResponse(400, "<!DOCTYPE html><html><head><title>Facebook | Error</title></head><body>Oops</body></html>");
                }
                return new TransportResponse(404, "{}");
            },
            ms -> {}
        );
        assertThatThrownBy(() -> htmlFailSvc.uploadReelVideo(user.getId(), "cap", new byte[] {1, 2}, "video/mp4", null))
            .isInstanceOf(AiServiceException.class)
            .hasMessageContaining("Facebook | Error");

        // ProcessingFailedError produces clear 40-second guidance
        var procFailSvc = new InstagramPublishService(
            userRepository,
            encryptionService,
            appProperties,
            objectMapper,
            (StringRedisTemplate) null,
            req -> {
                String u = req.uri().toString();
                if (u.contains("/17841405556667778/media")) {
                    return new TransportResponse(200, "{\"id\":\"CONT_PROC_1\"}");
                }
                if (u.contains("rupload.facebook.com")) {
                    return new TransportResponse(400, "{\"debug_info\":{\"retriable\":false,\"type\":\"ProcessingFailedError\",\"message\":\"Request processing failed\"}}");
                }
                return new TransportResponse(404, "{}");
            },
            ms -> {}
        );
        assertThatThrownBy(() -> procFailSvc.uploadReelVideo(user.getId(), "cap", new byte[] {1, 2}, "video/mp4", null))
            .isInstanceOf(AiServiceException.class)
            .hasMessageContaining("ProcessingFailedError")
            .hasMessageContaining("40 seconds");

        // 7. normalizeVideoForInstagramReels handles missing ffmpeg, primary transcode, and silent-audio fallback cleanly
        var smallBytes = new byte[] {1, 2, 3};
        assertThat(htmlFailSvc.normalizeVideoForInstagramReels(smallBytes)).isSameAs(smallBytes);

        byte[] largeRaw = new byte[5000];
        java.nio.file.Path fakeFfmpeg = java.nio.file.Files.createTempFile("fake-ffmpeg-", ".sh");
        fakeFfmpeg.toFile().setExecutable(true);
        java.nio.file.Files.writeString(
            fakeFfmpeg,
            "#!/bin/sh\n"
                + "out=\"\"\n"
                + "has_null=0\n"
                + "for a in \"$@\"; do\n"
                + "  if [ \"$a\" = \"anullsrc=channel_layout=stereo:sample_rate=48000\" ]; then has_null=1; fi\n"
                + "  out=\"$a\"\n"
                + "done\n"
                + "if [ \"$has_null\" = \"1\" ]; then\n"
                + "  dd if=/dev/zero of=\"$out\" bs=2048 count=1 2>/dev/null\n"
                + "  exit 0\n"
                + "fi\n"
                + "exit 1\n"
        );
        try {
            VideoCutService cutMock = Mockito.mock(VideoCutService.class);
            when(cutMock.resolveFfmpegExecutable()).thenReturn(Optional.of(fakeFfmpeg.toAbsolutePath().toString()));
            org.springframework.test.util.ReflectionTestUtils.setField(htmlFailSvc, "videoCutService", cutMock);

            byte[] normalizedFallback = htmlFailSvc.normalizeVideoForInstagramReels(largeRaw);
            assertThat(normalizedFallback).hasSize(2048);

            // Direct compact mode (>12MB input) passes compact 360k preset cleanly
            byte[] oversizedRaw = new byte[12_100_000];
            assertThat(htmlFailSvc.normalizeVideoForInstagramReels(oversizedRaw)).hasSize(2048);

            // Empty ffmpeg falls back to original bytes cleanly
            when(cutMock.resolveFfmpegExecutable()).thenReturn(Optional.empty());
            assertThat(htmlFailSvc.normalizeVideoForInstagramReels(largeRaw)).isSameAs(largeRaw);
        } finally {
            java.nio.file.Files.deleteIfExists(fakeFfmpeg);
        }
    }

    private static String extractQueryParam(String url, String key) {
        String query = url.substring(url.indexOf('?') + 1);
        for (String pair : query.split("&")) {
            int idx = pair.indexOf('=');
            if (idx > 0 && pair.substring(0, idx).equals(key)) {
                return URLDecoder.decode(pair.substring(idx + 1), StandardCharsets.UTF_8);
            }
        }
        throw new AssertionError("Missing query param: " + key);
    }
}
