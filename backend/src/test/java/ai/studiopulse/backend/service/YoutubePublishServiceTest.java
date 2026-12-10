package ai.studiopulse.backend.service;

import ai.studiopulse.backend.config.AppProperties;
import ai.studiopulse.backend.dto.YoutubePublishDtos.OauthUrlResponse;
import ai.studiopulse.backend.dto.YoutubePublishDtos.SaveYoutubeOauthCredentialsRequest;
import ai.studiopulse.backend.dto.YoutubePublishDtos.UpdateYoutubeVideoRequest;
import ai.studiopulse.backend.dto.YoutubePublishDtos.UpdateYoutubeVideoResponse;
import ai.studiopulse.backend.dto.YoutubePublishDtos.YoutubeConnectionStatusResponse;
import ai.studiopulse.backend.entity.User;
import ai.studiopulse.backend.repository.UserRepository;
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
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;

class YoutubePublishServiceTest {

    private UserRepository userRepository;
    private ApiKeyEncryptionService encryptionService;
    private ObjectMapper objectMapper;
    private User user;

    @BeforeEach
    void setUp() {
        userRepository = Mockito.mock(UserRepository.class);
        AppProperties props = new AppProperties();
        props.getEncryption().setMasterKey("test-master-encryption-key-32bytes!");
        encryptionService = new ApiKeyEncryptionService(props);

        objectMapper = new ObjectMapper();
        objectMapper.registerModule(new JavaTimeModule());
        objectMapper.disable(SerializationFeature.WRITE_DATES_AS_TIMESTAMPS);

        user = User.builder()
            .id(UUID.randomUUID())
            .email("creator@studiopulse.ai")
            .fullName("Creator")
            .passwordHash("hashed")
            .build();

        when(userRepository.findById(user.getId())).thenReturn(Optional.of(user));
        when(userRepository.save(any(User.class))).thenAnswer(inv -> inv.getArgument(0));
    }

    @Test
    void encryptsCredentialsHandlesOauthCallbackAndUpdatesVideo() {
        AppProperties props = new AppProperties();
        props.getEncryption().setMasterKey("test-master-encryption-key-32bytes!");
        props.getYoutubeOauth().setFrontendUrl("http://localhost:3000");
        props.getYoutubeOauth().setRedirectUri("http://localhost:8080/api/youtube/oauth/callback");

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
                    {"items":[{"id":"UC_TEST_123","snippet":{"title":"BK Gaming"}}]}
                    """);
            }
            if (url.contains("youtube/v3/videos") && "GET".equals(method)) {
                return new TransportResponse(200, """
                    {"items":[{"id":"LvK_GMColPE","snippet":{"title":"Old Title","description":"Old Desc","categoryId":"20","defaultLanguage":"en","tags":["old"]},"status":{"privacyStatus":"public"}}]}
                    """);
            }
            if (url.contains("youtube/v3/videos") && "PUT".equals(method)) {
                return new TransportResponse(200, """
                    {"id":"LvK_GMColPE","snippet":{"title":"Upgraded Boss Guide","description":"New SEO Desc\\n00:00 Intro","categoryId":"20","tags":["horizon","ps5","boss guide"]}}
                    """);
            }
            return new TransportResponse(404, "{}");
        };

        YoutubePublishService service = new YoutubePublishService(
            userRepository, encryptionService, props, objectMapper, null, fakeTransport
        );

        YoutubeConnectionStatusResponse afterSave = service.saveOauthCredentials(
            user.getId(),
            new SaveYoutubeOauthCredentialsRequest("1234567890-testclient.apps.googleusercontent.com", "GOCSPX-secret")
        );

        assertThat(afterSave.oauthConfigured()).isTrue();
        assertThat(afterSave.hasCustomClientCredentials()).isTrue();
        assertThat(afterSave.connected()).isFalse();
        assertThat(user.getEncryptedYoutubeOauth()).isNotBlank();
        assertThat(user.getEncryptedYoutubeOauth()).doesNotContain("GOCSPX-secret");

        OauthUrlResponse authUrlRes = service.createAuthorizeUrl(user.getId());
        assertThat(authUrlRes.authorizeUrl()).contains("https://accounts.google.com/o/oauth2/v2/auth");
        assertThat(authUrlRes.authorizeUrl()).contains("youtube.force-ssl");

        String state = extractQueryParam(authUrlRes.authorizeUrl(), "state");
        String redirectTarget = service.handleOauthCallback("sample-auth-code", state, null);
        assertThat(redirectTarget).isEqualTo("http://localhost:3000/youtube-publish?connected=1");

        YoutubeConnectionStatusResponse connectedStatus = service.getStatus(user.getId());
        assertThat(connectedStatus.connected()).isTrue();
        assertThat(connectedStatus.connectedChannelTitle()).isEqualTo("BK Gaming");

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

        assertThat(updateRes.videoId()).isEqualTo("LvK_GMColPE");
        assertThat(updateRes.categoryId()).isEqualTo("20");
        assertThat(updateRes.title()).isEqualTo("Upgraded Boss Guide");
        assertThat(updateRes.youtubeStudioUrl()).isEqualTo("https://studio.youtube.com/video/LvK_GMColPE/edit");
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
