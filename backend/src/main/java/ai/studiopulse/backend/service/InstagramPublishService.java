package ai.studiopulse.backend.service;

import ai.studiopulse.backend.config.AppProperties;
import ai.studiopulse.backend.dto.InstagramPublishDtos.ConnectInstagramTokenRequest;
import ai.studiopulse.backend.dto.InstagramPublishDtos.InstagramConnectionStatusResponse;
import ai.studiopulse.backend.dto.InstagramPublishDtos.InstagramMediaItemDto;
import ai.studiopulse.backend.dto.InstagramPublishDtos.InstagramOauthUrlResponse;
import ai.studiopulse.backend.dto.InstagramPublishDtos.InstagramOverviewResponse;
import ai.studiopulse.backend.dto.InstagramPublishDtos.SaveInstagramOauthCredentialsRequest;
import ai.studiopulse.backend.dto.InstagramPublishDtos.UploadedInstagramReelResult;
import ai.studiopulse.backend.entity.User;
import ai.studiopulse.backend.exception.AiServiceException;
import ai.studiopulse.backend.exception.BadRequestException;
import ai.studiopulse.backend.exception.ResourceNotFoundException;
import ai.studiopulse.backend.repository.QueuedShortRepository;
import ai.studiopulse.backend.repository.UserRepository;
import ai.studiopulse.backend.security.UploadSecurityValidator;
import ai.studiopulse.backend.service.ApiKeyEncryptionService.EncryptedPayload;
import ai.studiopulse.backend.service.YoutubePublishService.HttpTransport;
import ai.studiopulse.backend.service.YoutubePublishService.TransportResponse;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpRequest;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.TimeUnit;
import java.util.function.IntConsumer;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

@Slf4j
@Service
public class InstagramPublishService {

    public static final String DEFAULT_META_CONFIG_ID = "2255617182006059";
    private static final String META_DIALOG_ENDPOINT = "https://www.facebook.com/v22.0/dialog/oauth";
    private static final String META_GRAPH_BASE = "https://graph.facebook.com/v22.0";
    private static final String META_RUPLOAD_BASE = "https://rupload.facebook.com/ig-api-upload/v22.0";
    private static final String IG_GRAPH_BASE = "https://graph.instagram.com/v22.0";
    private static final String IG_GRAPH_ME_ENDPOINT = IG_GRAPH_BASE + "/me";
    private static final String PLACEHOLDER_USERNAME = "instagram_creator";
    private static final String OAUTH_STATE_PREFIX = "studiopulse:ig:oauth:state:";
    private static final Duration STATE_TTL = Duration.ofMinutes(10);
    private static final int MAX_STATUS_POLLS = 24;
    private static final long POLL_INTERVAL_MS = 2_500L;
    private static final Pattern HASHTAG_PATTERN = Pattern.compile("#([A-Za-z0-9_]{2,32})");
    private static final Pattern WORD_PATTERN = Pattern.compile("[A-Za-z0-9]{3,20}");
    private static final Set<String> STOP_WORDS = Set.of(
        "the", "and", "for", "with", "this", "that", "from", "your", "you", "are", "was", "have", "how",
        "why", "what", "when", "into", "out", "about", "just", "now", "new", "best", "full", "video", "shorts"
    );

    private final UserRepository userRepository;
    private final ApiKeyEncryptionService encryptionService;
    private final AppProperties appProperties;
    private final ObjectMapper objectMapper;
    private final StringRedisTemplate redisTemplate;
    private final HttpTransport httpTransport;
    private final SleepStrategy sleepStrategy;
    private final Map<String, LocalStateEntry> localStateFallback = new ConcurrentHashMap<>();

    @Autowired(required = false)
    private SupabaseSyncService supabaseSyncService;

    @Autowired(required = false)
    private VideoCutService videoCutService;

    @Autowired(required = false)
    private QueuedShortRepository queuedShortRepository;

    public interface SleepStrategy {
        void sleepMillis(long millis) throws InterruptedException;
    }

    record StoredInstagramOauth(
        String appId,
        String appSecret,
        String configId,
        String redirectUri,
        String accessToken,
        Instant expiresAt,
        String igUserId,
        String username
    ) {}

    private record AppCredentialsPair(String appId, String appSecret, String configId) {}
    private record LocalStateEntry(UUID userId, Instant expiresAt) {}
    private record InstagramAccountIdentity(String igUserId, String username) {}

    @Autowired
    public InstagramPublishService(
        UserRepository userRepository,
        ApiKeyEncryptionService encryptionService,
        AppProperties appProperties,
        ObjectMapper objectMapper,
        StringRedisTemplate redisTemplate
    ) {
        this(
            userRepository,
            encryptionService,
            appProperties,
            objectMapper,
            redisTemplate,
            new YoutubePublishService.JavaHttpTransport(),
            Thread::sleep
        );
    }

    InstagramPublishService(
        UserRepository userRepository,
        ApiKeyEncryptionService encryptionService,
        AppProperties appProperties,
        ObjectMapper objectMapper,
        StringRedisTemplate redisTemplate,
        HttpTransport httpTransport,
        SleepStrategy sleepStrategy
    ) {
        this.userRepository = userRepository;
        this.encryptionService = encryptionService;
        this.appProperties = appProperties;
        this.objectMapper = objectMapper;
        this.redisTemplate = redisTemplate;
        this.httpTransport = httpTransport;
        this.sleepStrategy = sleepStrategy;
    }

    @Transactional
    public InstagramConnectionStatusResponse getStatus(UUID userId) {
        User user = findUser(userId);
        StoredInstagramOauth stored = decryptOauth(user);
        boolean hasCustomApp = stored != null && hasText(stored.appId()) && hasText(stored.appSecret());
        boolean serverDefault = hasServerAppCredentials();
        boolean oauthConfigured = hasCustomApp || serverDefault;
        boolean connected = stored != null && hasText(stored.accessToken()) && hasText(stored.igUserId());
        String effectiveAppId = hasCustomApp
            ? stored.appId()
            : (serverDefault ? appProperties.getInstagramOauth().getAppId().trim() : null);
        String effectiveConfigId = stored != null && hasText(stored.configId())
            ? stored.configId()
            : resolveDefaultConfigId();
        String username = firstRealUsername(user.getInstagramAccountUsername(), stored != null ? stored.username() : null);
        if (connected && isTokenActive(stored)) {
            if (!isNumericIgId(stored.igUserId())) {
                StoredInstagramOauth repaired = repairNonNumericIdentityIfNeeded(user, stored);
                if (repaired != null) {
                    stored = repaired;
                    username = firstRealUsername(user.getInstagramAccountUsername(), stored.username());
                }
            }
            if (!isRealUsername(username)) {
                String resolved = resolveRealInstagramUsername(
                    stored.accessToken(),
                    stored.igUserId(),
                    tryResolveAppCredentials(stored)
                );
                if (isRealUsername(resolved)) {
                    username = cleanUsername(resolved);
                    persistResolvedUsername(user, stored, username);
                }
            }
        }
        if (!hasText(username)) {
            username = hasText(user.getInstagramAccountUsername())
                ? cleanUsername(user.getInstagramAccountUsername())
                : (stored != null && hasText(stored.username()) ? cleanUsername(stored.username()) : null);
        }

        return new InstagramConnectionStatusResponse(
            connected,
            oauthConfigured,
            serverDefault,
            hasText(effectiveAppId) ? maskId(effectiveAppId) : null,
            effectiveConfigId,
            username,
            stored != null ? stored.igUserId() : null,
            resolveRedirectUri(stored)
        );
    }

    @Transactional
    public InstagramOverviewResponse getOverview(UUID userId) {
        User user = findUser(userId);
        StoredInstagramOauth stored = decryptOauth(user);
        long studioPostedCount = countStudioPublishedReels(userId);

        if (stored == null || !hasText(stored.accessToken()) || !hasText(stored.igUserId())) {
            return new InstagramOverviewResponse(
                false,
                null,
                null,
                null,
                null,
                null,
                null,
                null,
                studioPostedCount,
                0L,
                0L,
                0L,
                List.of(),
                "Connect Instagram in Direct Publish to load live follower, Reel likes, and play metrics."
            );
        }

        if (!isNumericIgId(stored.igUserId())) {
            StoredInstagramOauth repaired = repairNonNumericIdentityIfNeeded(user, stored);
            if (repaired != null) {
                stored = repaired;
            }
        }

        String token = stored.accessToken();
        String igUserId = stored.igUserId();
        String fallbackUsername = hasText(user.getInstagramAccountUsername())
            ? cleanUsername(user.getInstagramAccountUsername())
            : (hasText(stored.username()) ? cleanUsername(stored.username()) : null);

        if (stored.expiresAt() != null && stored.expiresAt().isBefore(Instant.now())) {
            return new InstagramOverviewResponse(
                true,
                igUserId,
                fallbackUsername,
                null,
                null,
                null,
                null,
                null,
                studioPostedCount,
                0L,
                0L,
                0L,
                List.of(),
                "Instagram access token expired. Reconnect Instagram in Direct Publish to refresh live stats."
            );
        }

        String username = fallbackUsername;
        String profileName = null;
        String profilePictureUrl = null;
        Long followersCount = null;
        Long followsCount = null;
        Long mediaCount = null;
        List<String> notes = new ArrayList<>();

        JsonNode profileJson = fetchInstagramProfileNode(igUserId, token);
        if (profileJson != null) {
            String fetchedUsername = cleanUsername(profileJson.path("username").asText(""));
            if (isRealUsername(fetchedUsername)) {
                username = fetchedUsername;
            }
            String fetchedName = profileJson.path("name").asText("");
            if (hasText(fetchedName)) profileName = fetchedName;
            String fetchedPic = profileJson.path("profile_picture_url").asText("");
            if (hasText(fetchedPic)) profilePictureUrl = fetchedPic;
            followersCount = readOptionalLong(profileJson, "followers_count");
            followsCount = readOptionalLong(profileJson, "follows_count");
            mediaCount = readOptionalLong(profileJson, "media_count");
        } else {
            notes.add("Profile follower metrics were unavailable from Meta Graph for this token scope.");
        }

        List<InstagramMediaItemDto> recentMedia = new ArrayList<>();
        long totalLikes = 0L;
        long totalComments = 0L;
        long totalPlays = 0L;

        TransportResponse mediaRes = executeGetSafely(
            META_GRAPH_BASE + "/" + urlEncode(igUserId) + "/media?fields="
                + urlEncode("id,caption,media_type,media_product_type,permalink,thumbnail_url,timestamp,like_count,comments_count,username")
                + "&limit=20",
            token,
            12
        );
        if (!is2xx(mediaRes)) {
            mediaRes = executeGetSafely(
                IG_GRAPH_BASE + "/me/media?fields="
                    + urlEncode("id,caption,media_type,media_product_type,permalink,thumbnail_url,timestamp,like_count,comments_count,username")
                    + "&limit=20",
                token,
                12
            );
        }
        if (is2xx(mediaRes)) {
            JsonNode items = parseJsonSafely(mediaRes.body()).path("data");
            if (items.isArray()) {
                int viewsBudget = 20;
                String[] insightsErrorRef = new String[1];
                boolean anyMediaHasViews = false;
                for (JsonNode item : items) {
                    String mediaId = item.path("id").asText("");
                    if (!hasText(mediaId)) continue;
                    if (!isRealUsername(username)) {
                        String itemUsername = cleanUsername(item.path("username").asText(""));
                        if (isRealUsername(itemUsername)) {
                            username = itemUsername;
                        }
                    }
                    Long likes = readOptionalLong(item, "like_count");
                    Long comments = readOptionalLong(item, "comments_count");
                    String mediaType = item.path("media_type").asText("");
                    String productType = item.path("media_product_type").asText("");
                    Long views = null;
                    if (viewsBudget > 0) {
                        views = fetchMediaViewsCount(mediaId, token, insightsErrorRef);
                        viewsBudget--;
                    }
                    if (likes != null) totalLikes += likes;
                    if (comments != null) totalComments += comments;
                    if (views != null) {
                        totalPlays += views;
                        anyMediaHasViews = true;
                    }

                    recentMedia.add(new InstagramMediaItemDto(
                        mediaId,
                        item.path("caption").asText(""),
                        mediaType,
                        productType,
                        item.path("permalink").asText(""),
                        item.path("thumbnail_url").asText(null),
                        item.path("timestamp").asText(""),
                        likes,
                        comments,
                        views
                    ));
                }
                if (!anyMediaHasViews) {
                    Long accountViews = fetchAccountTotalViews(igUserId, token, insightsErrorRef);
                    if (accountViews != null && accountViews > 0) {
                        totalPlays = accountViews;
                    } else {
                        notes.add(
                            hasText(insightsErrorRef[0])
                                ? "Instagram views unavailable (" + insightsErrorRef[0] + " — ensure token grants instagram_manage_insights)."
                                : "Instagram views unavailable for recent posts (ensure instagram_manage_insights permission is granted)."
                        );
                    }
                }
            }
        } else if (mediaRes != null) {
            notes.add("Recent Reels list unavailable (" + extractMetaError(mediaRes.body()) + ").");
        }

        if (!isRealUsername(username)) {
            String resolved = resolveRealInstagramUsername(token, igUserId, tryResolveAppCredentials(stored));
            if (isRealUsername(resolved)) {
                username = cleanUsername(resolved);
            }
        }
        if (isRealUsername(username)) {
            persistResolvedUsername(user, stored, username);
        }

        if (mediaCount == null && !recentMedia.isEmpty()) {
            mediaCount = (long) recentMedia.size();
        }
        return new InstagramOverviewResponse(
            true,
            igUserId,
            username,
            profileName,
            profilePictureUrl,
            followersCount,
            followsCount,
            mediaCount,
            studioPostedCount,
            totalLikes,
            totalComments,
            totalPlays,
            recentMedia,
            notes.isEmpty() ? null : String.join(" ", notes)
        );
    }

    private long countStudioPublishedReels(UUID userId) {
        if (queuedShortRepository == null) return 0L;
        return queuedShortRepository.findAllByUserIdOrderByCreatedAtDesc(userId).stream()
            .filter(item -> hasText(item.getPublishedInstagramMediaId()) || hasText(item.getPublishedInstagramUrl()))
            .count();
    }

    private JsonNode fetchInstagramProfileNode(String igUserId, String token) {
        String fields = urlEncode("id,username,name,followers_count,follows_count,media_count,profile_picture_url");
        TransportResponse fbRes = executeGetSafely(
            META_GRAPH_BASE + "/" + urlEncode(igUserId) + "?fields=" + fields,
            token,
            10
        );
        JsonNode fbNode = is2xx(fbRes) ? parseJsonSafely(fbRes.body()) : null;
        if (fbNode != null && isRealUsername(fbNode.path("username").asText(""))) {
            return fbNode;
        }
        String igFields = urlEncode("user_id,id,username,name,followers_count,follows_count,media_count,profile_picture_url");
        TransportResponse igIdRes = executeGetSafely(
            IG_GRAPH_BASE + "/" + urlEncode(igUserId) + "?fields=" + igFields,
            token,
            10
        );
        JsonNode igIdNode = is2xx(igIdRes) ? parseJsonSafely(igIdRes.body()) : null;
        if (igIdNode != null && isRealUsername(igIdNode.path("username").asText(""))) {
            return igIdNode;
        }
        TransportResponse igRes = executeGetSafely(
            IG_GRAPH_ME_ENDPOINT + "?fields=" + igFields,
            token,
            10
        );
        JsonNode igMeNode = is2xx(igRes) ? parseJsonSafely(igRes.body()) : null;
        if (igMeNode != null && isRealUsername(igMeNode.path("username").asText(""))) {
            return igMeNode;
        }
        if (fbNode != null) return fbNode;
        if (igIdNode != null) return igIdNode;
        if (igMeNode != null) return igMeNode;
        TransportResponse minimalFbRes = executeGetSafely(
            META_GRAPH_BASE + "/" + urlEncode(igUserId) + "?fields=" + urlEncode("id,username,name"),
            token,
            10
        );
        if (is2xx(minimalFbRes)) {
            return parseJsonSafely(minimalFbRes.body());
        }
        TransportResponse minimalIgRes = executeGetSafely(
            IG_GRAPH_ME_ENDPOINT + "?fields=" + urlEncode("user_id,id,username,name"),
            token,
            10
        );
        return is2xx(minimalIgRes) ? parseJsonSafely(minimalIgRes.body()) : null;
    }

    private Long fetchMediaViewsCount(String mediaId, String token, String[] insightsErrorRef) {
        String encodedId = urlEncode(mediaId);
        List<String> candidates = token.trim().startsWith("IG")
            ? List.of(
                IG_GRAPH_BASE + "/" + encodedId + "/insights?metric=views",
                IG_GRAPH_BASE + "/" + encodedId + "/insights?metric=plays",
                META_GRAPH_BASE + "/" + encodedId + "/insights?metric=views",
                META_GRAPH_BASE + "/" + encodedId + "/insights?metric=plays"
            )
            : List.of(
                META_GRAPH_BASE + "/" + encodedId + "/insights?metric=views",
                META_GRAPH_BASE + "/" + encodedId + "/insights?metric=plays",
                IG_GRAPH_BASE + "/" + encodedId + "/insights?metric=views",
                IG_GRAPH_BASE + "/" + encodedId + "/insights?metric=plays"
            );

        for (String url : candidates) {
            TransportResponse res = executeGetSafely(url, token, 8);
            if (is2xx(res)) {
                Long val = extractInsightNumericValue(res.body());
                if (val != null) {
                    return val;
                }
            } else if (res != null && insightsErrorRef != null && !hasText(insightsErrorRef[0])) {
                String msg = extractMetaError(res.body());
                if (hasText(msg) && res.statusCode() != 404) {
                    insightsErrorRef[0] = msg;
                }
            }
        }
        return null;
    }

    private Long fetchAccountTotalViews(String igUserId, String token, String[] insightsErrorRef) {
        List<String> urls = List.of(
            META_GRAPH_BASE + "/" + urlEncode(igUserId) + "/insights?metric=views&period=day&metric_type=total_value",
            IG_GRAPH_BASE + "/me/insights?metric=views&period=day&metric_type=total_value"
        );
        for (String url : urls) {
            TransportResponse res = executeGetSafely(url, token, 8);
            if (is2xx(res)) {
                Long val = extractInsightNumericValue(res.body());
                if (val != null) {
                    return val;
                }
            } else if (res != null && insightsErrorRef != null && !hasText(insightsErrorRef[0]) && res.statusCode() != 404) {
                insightsErrorRef[0] = extractMetaError(res.body());
            }
        }
        return null;
    }

    private Long extractInsightNumericValue(String body) {
        JsonNode data = parseJsonSafely(body).path("data");
        if (!data.isArray() || data.isEmpty()) return null;
        JsonNode first = data.get(0);
        JsonNode totalValue = first.path("total_value");
        if (totalValue.isObject() && totalValue.has("value") && totalValue.get("value").canConvertToLong()) {
            long val = totalValue.get("value").asLong(-1L);
            if (val >= 0) return val;
        }
        JsonNode values = first.path("values");
        if (values.isArray() && !values.isEmpty()) {
            long sum = 0L;
            boolean found = false;
            for (JsonNode entry : values) {
                if (entry.has("value") && entry.get("value").canConvertToLong()) {
                    long v = entry.get("value").asLong(-1L);
                    if (v >= 0) {
                        sum += v;
                        found = true;
                    }
                }
            }
            if (found) return sum;
        }
        return null;
    }

    private TransportResponse executeGetSafely(String url, String token, int timeoutSeconds) {
        try {
            return httpTransport.execute(buildGraphGetRequest(url, token, timeoutSeconds));
        } catch (Exception ex) {
            log.debug("Optional Instagram Graph GET failed cleanly: {}", ex.getClass().getSimpleName());
            return null;
        }
    }

    private JsonNode parseJsonSafely(String body) {
        if (!hasText(body)) return objectMapper.createObjectNode();
        try {
            return objectMapper.readTree(body);
        } catch (Exception ex) {
            return objectMapper.createObjectNode();
        }
    }

    private static Long readOptionalLong(JsonNode node, String field) {
        JsonNode val = node.path(field);
        return val.isNumber() ? val.asLong() : null;
    }

    @Transactional
    public InstagramConnectionStatusResponse saveOauthCredentials(
        UUID userId,
        SaveInstagramOauthCredentialsRequest request
    ) {
        User user = findUser(userId);
        StoredInstagramOauth existing = decryptOauth(user);
        String trimmedConfig = hasText(request.configId())
            ? request.configId().trim()
            : (existing != null && hasText(existing.configId()) ? existing.configId() : resolveDefaultConfigId());
        String normalizedRedirect = normalizeCustomRedirectUri(
            request.redirectUri(),
            existing != null ? existing.redirectUri() : null
        );

        StoredInstagramOauth updated = new StoredInstagramOauth(
            request.appId().trim(),
            request.appSecret().trim(),
            trimmedConfig,
            normalizedRedirect,
            existing != null ? existing.accessToken() : null,
            existing != null ? existing.expiresAt() : null,
            existing != null ? existing.igUserId() : null,
            existing != null ? existing.username() : null
        );
        saveEncryptedOauth(user, updated);
        saveAndSyncUser(user);
        return getStatus(userId);
    }

    public InstagramOauthUrlResponse createAuthorizeUrl(UUID userId) {
        User user = findUser(userId);
        StoredInstagramOauth existing = decryptOauth(user);
        AppCredentialsPair creds = resolveAppCredentials(existing);
        String state = UUID.randomUUID().toString();
        storeOauthState(state, userId);

        String url = META_DIALOG_ENDPOINT
            + "?client_id=" + urlEncode(creds.appId())
            + "&redirect_uri=" + urlEncode(resolveRedirectUri(existing))
            + "&config_id=" + urlEncode(creds.configId())
            + "&response_type=code"
            + "&state=" + urlEncode(state);
        return new InstagramOauthUrlResponse(url);
    }

    @Transactional
    public String handleOauthCallback(String code, String state, String error) {
        String frontendBase = getFrontendBaseUrl();
        if (!hasText(state)) {
            return frontendBase + "/youtube-publish?ig_oauth=error&ig_message="
                + urlEncode("Missing authorization code or state parameter.");
        }
        UUID userId = consumeOauthState(state);
        if (userId == null) {
            return frontendBase + "/youtube-publish?ig_oauth=error&ig_message="
                + urlEncode("OAuth state expired or invalid. Start Instagram Connect again.");
        }
        if (hasText(error)) {
            return frontendBase + "/youtube-publish?ig_oauth=error&ig_message="
                + urlEncode("Meta OAuth authorization was declined or failed.");
        }
        if (!hasText(code)) {
            return frontendBase + "/youtube-publish?ig_oauth=error&ig_message="
                + urlEncode("Missing authorization code parameter.");
        }

        try {
            User user = findUser(userId);
            StoredInstagramOauth existing = decryptOauth(user);
            AppCredentialsPair creds = resolveAppCredentials(existing);

            String tokenUrl = META_GRAPH_BASE + "/oauth/access_token"
                + "?client_id=" + urlEncode(creds.appId())
                + "&redirect_uri=" + urlEncode(resolveRedirectUri(existing))
                + "&client_secret=" + urlEncode(creds.appSecret())
                + "&code=" + urlEncode(code);

            TransportResponse tokenRes = httpTransport.execute(
                HttpRequest.newBuilder().uri(URI.create(tokenUrl)).timeout(Duration.ofSeconds(12)).GET().build()
            );
            if (tokenRes.statusCode() < 200 || tokenRes.statusCode() >= 300) {
                return frontendBase + "/youtube-publish?ig_oauth=error&ig_message="
                    + urlEncode(extractMetaError(tokenRes.body()));
            }

            JsonNode tokenJson = parseJson(tokenRes.body(), "Meta OAuth token response");
            String shortLivedToken = tokenJson.path("access_token").asText("");
            long expiresIn = tokenJson.path("expires_in").asLong(3600L);
            if (!hasText(shortLivedToken)) {
                return frontendBase + "/youtube-publish?ig_oauth=error&ig_message="
                    + urlEncode("Meta OAuth did not return an access token.");
            }

            String effectiveToken = shortLivedToken;
            long effectiveExpiresIn = expiresIn;
            String exchangeUrl = META_GRAPH_BASE + "/oauth/access_token"
                + "?grant_type=fb_exchange_token"
                + "&client_id=" + urlEncode(creds.appId())
                + "&client_secret=" + urlEncode(creds.appSecret())
                + "&fb_exchange_token=" + urlEncode(shortLivedToken);
            TransportResponse longRes = httpTransport.execute(
                HttpRequest.newBuilder().uri(URI.create(exchangeUrl)).timeout(Duration.ofSeconds(12)).GET().build()
            );
            if (longRes.statusCode() >= 200 && longRes.statusCode() < 300) {
                JsonNode longJson = parseJson(longRes.body(), "Meta long-lived token exchange");
                if (hasText(longJson.path("access_token").asText(""))) {
                    effectiveToken = longJson.path("access_token").asText("");
                    effectiveExpiresIn = longJson.path("expires_in").asLong(5_184_000L);
                }
            }

            InstagramAccountIdentity identity = resolveInstagramBusinessAccount(effectiveToken, creds);
            StoredInstagramOauth updated = new StoredInstagramOauth(
                creds.appId(),
                creds.appSecret(),
                creds.configId(),
                existing != null ? existing.redirectUri() : null,
                effectiveToken,
                Instant.now().plusSeconds(Math.max(300L, effectiveExpiresIn)),
                identity.igUserId(),
                identity.username()
            );
            saveEncryptedOauth(user, updated);
            user.setInstagramAccountUsername(identity.username());
            saveAndSyncUser(user);

            return frontendBase + "/youtube-publish?ig_oauth=connected";
        } catch (Exception ex) {
            String message = ex.getMessage() != null ? ex.getMessage() : "Meta Instagram connection failed";
            return frontendBase + "/youtube-publish?ig_oauth=error&ig_message=" + urlEncode(message);
        }
    }

    @Transactional
    public InstagramConnectionStatusResponse connectWithToken(
        UUID userId,
        ConnectInstagramTokenRequest request
    ) {
        User user = findUser(userId);
        StoredInstagramOauth existing = decryptOauth(user);
        String token = request.accessToken().trim();
        AppCredentialsPair optionalCreds = tryResolveAppCredentials(existing);
        InstagramAccountIdentity identity = hasText(request.igUserId())
            ? resolveManualInstagramIdentity(token, request.igUserId().trim(), request.username(), optionalCreds)
            : resolveInstagramBusinessAccount(token, optionalCreds);

        StoredInstagramOauth updated = new StoredInstagramOauth(
            existing != null ? existing.appId() : null,
            existing != null ? existing.appSecret() : null,
            existing != null && hasText(existing.configId()) ? existing.configId() : resolveDefaultConfigId(),
            existing != null ? existing.redirectUri() : null,
            token,
            Instant.now().plusSeconds(5_184_000L),
            identity.igUserId(),
            identity.username()
        );
        saveEncryptedOauth(user, updated);
        user.setInstagramAccountUsername(identity.username());
        saveAndSyncUser(user);
        return getStatus(userId);
    }

    @Transactional
    public InstagramConnectionStatusResponse disconnect(UUID userId) {
        User user = findUser(userId);
        user.setEncryptedInstagramOauth(null);
        user.setInstagramOauthIv(null);
        user.setInstagramAccountUsername(null);
        saveAndSyncUser(user);
        return getStatus(userId);
    }

    @Transactional
    public UploadedInstagramReelResult publishYoutubeShortToReel(
        UUID userId,
        String videoId,
        String title,
        String youtubeUrl,
        String description,
        String customCaption,
        MultipartFile videoFile
    ) {
        String cleanVideoId = videoId != null ? videoId.trim() : "";
        if (!cleanVideoId.matches("^[A-Za-z0-9_-]{6,15}$")) {
            throw new BadRequestException("Invalid YouTube Short video ID");
        }
        String canonicalUrl = hasText(youtubeUrl)
            ? youtubeUrl.trim()
            : "https://www.youtube.com/shorts/" + cleanVideoId;
        String finalCaption = buildInstagramReelCaption(title, description, canonicalUrl, customCaption);

        byte[] videoBytes;
        String mimeType = "video/mp4";
        if (videoFile != null && !videoFile.isEmpty()) {
            try {
                videoBytes = videoFile.getBytes();
                mimeType = hasText(videoFile.getContentType()) ? videoFile.getContentType() : "video/mp4";
                UploadSecurityValidator.validateVideoPayload(
                    videoBytes, mimeType, UploadSecurityValidator.MAX_VIDEO_UPLOAD_BYTES
                );
            } catch (IOException ex) {
                throw new BadRequestException("Unable to read uploaded MP4 clip: " + ex.getMessage());
            }
        } else {
            if (videoCutService == null) {
                throw new BadRequestException("Video download service unavailable. Attach a local .mp4 file.");
            }
            videoBytes = videoCutService.downloadFullYoutubeShortMp4(cleanVideoId);
        }

        return uploadReelVideo(userId, finalCaption, videoBytes, mimeType, null);
    }

    static String buildInstagramReelCaption(
        String title,
        String description,
        String youtubeUrl,
        String customCaption
    ) {
        String baseText;
        if (hasText(customCaption)) {
            baseText = customCaption.trim();
        } else {
            String headline = hasText(title) ? title.trim() : "Watch this highlight clip!";
            String cleanSnippet = hasText(description)
                ? HASHTAG_PATTERN.matcher(description.trim()).replaceAll("").replaceAll("\\s+", " ").trim()
                : "";
            if (cleanSnippet.length() > 220) {
                cleanSnippet = cleanSnippet.substring(0, 217).trim() + "...";
            }
            StringBuilder sb = new StringBuilder(headline);
            if (hasText(cleanSnippet) && !cleanSnippet.equalsIgnoreCase(headline)) {
                sb.append("\n\n").append(cleanSnippet);
            }
            baseText = sb.toString();
        }

        if (hasText(youtubeUrl) && !baseText.contains(youtubeUrl)) {
            baseText = baseText + "\n\nWatch on YouTube: " + youtubeUrl;
        }

        LinkedHashSet<String> tags = new LinkedHashSet<>();
        collectExistingHashtags(baseText, tags);
        collectExistingHashtags(title, tags);
        collectExistingHashtags(description, tags);
        if (hasText(title)) {
            Matcher wm = WORD_PATTERN.matcher(title.toLowerCase(Locale.ROOT));
            while (wm.find() && tags.size() < 7) {
                String word = wm.group();
                if (!STOP_WORDS.contains(word)) {
                    tags.add("#" + word);
                }
            }
        }
        for (String discoveryTag : List.of("#reels", "#instagramreels", "#viralreels", "#trending", "#explorepage", "#youtubeshorts")) {
            if (tags.size() >= 12) break;
            tags.add(discoveryTag);
        }

        final String captionBody = baseText;
        List<String> missingTags = tags.stream()
            .filter(tag -> !captionBody.toLowerCase(Locale.ROOT).contains(tag.toLowerCase(Locale.ROOT)))
            .toList();
        String combined = missingTags.isEmpty() ? captionBody : captionBody + "\n\n" + String.join(" ", missingTags);
        return combined.length() > 2200 ? combined.substring(0, 2200) : combined;
    }

    private static void collectExistingHashtags(String text, LinkedHashSet<String> tags) {
        if (!hasText(text)) return;
        Matcher m = HASHTAG_PATTERN.matcher(text);
        while (m.find() && tags.size() < 12) {
            tags.add("#" + m.group(1).toLowerCase(Locale.ROOT));
        }
    }

    @Transactional
    public UploadedInstagramReelResult uploadReelVideo(
        UUID userId,
        String caption,
        byte[] videoBytes,
        String mimeType,
        IntConsumer progressListener
    ) {
        if (videoBytes == null || videoBytes.length == 0) {
            throw new BadRequestException("Reel video file is empty");
        }
        User user = findUser(userId);
        StoredInstagramOauth oauth = decryptOauth(user);
        if (oauth == null || !hasText(oauth.accessToken()) || !hasText(oauth.igUserId())) {
            throw new BadRequestException(
                "Instagram account is not connected yet. Connect Instagram in Shorts Queue first."
            );
        }
        if (oauth.expiresAt() != null && oauth.expiresAt().isBefore(Instant.now())) {
            throw new BadRequestException(
                "Instagram access token has expired. Click Connect Instagram again to refresh access."
            );
        }
        if (!isNumericIgId(oauth.igUserId())) {
            StoredInstagramOauth repaired = repairNonNumericIdentityIfNeeded(user, oauth);
            if (repaired != null) {
                oauth = repaired;
            }
        }

        if (progressListener != null) progressListener.accept(10);

        byte[] preparedBytes = normalizeVideoForInstagramReels(videoBytes);

        String trimmedCaption = caption != null ? caption.trim() : "";
        if (trimmedCaption.length() > 2200) {
            trimmedCaption = trimmedCaption.substring(0, 2200);
        }

        String graphBase = oauth.accessToken().trim().startsWith("IG") ? IG_GRAPH_BASE : META_GRAPH_BASE;
        String initBody = writeJson(Map.of(
            "media_type", "REELS",
            "upload_type", "resumable",
            "caption", trimmedCaption
        ));
        HttpRequest initReq = HttpRequest.newBuilder()
            .uri(URI.create(graphBase + "/" + urlEncode(oauth.igUserId()) + "/media"))
            .header("Authorization", "Bearer " + oauth.accessToken())
            .header("Content-Type", "application/json")
            .timeout(Duration.ofSeconds(15))
            .POST(HttpRequest.BodyPublishers.ofString(initBody))
            .build();
        TransportResponse initRes = httpTransport.execute(initReq);
        if ((initRes.statusCode() < 200 || initRes.statusCode() >= 300)
            && META_GRAPH_BASE.equals(graphBase)
            && (initRes.body() != null && initRes.body().contains("Cannot parse access token"))) {
            graphBase = IG_GRAPH_BASE;
            initRes = httpTransport.execute(
                HttpRequest.newBuilder()
                    .uri(URI.create(graphBase + "/" + urlEncode(oauth.igUserId()) + "/media"))
                    .header("Authorization", "Bearer " + oauth.accessToken())
                    .header("Content-Type", "application/json")
                    .timeout(Duration.ofSeconds(15))
                    .POST(HttpRequest.BodyPublishers.ofString(initBody))
                    .build()
            );
        }
        if (initRes.statusCode() < 200 || initRes.statusCode() >= 300) {
            String metaError = extractMetaError(initRes.body());
            if (!isNumericIgId(oauth.igUserId()) && metaError.toLowerCase(Locale.ROOT).contains("does not exist")) {
                throw new BadRequestException(
                    "Saved Instagram Account ID '" + oauth.igUserId()
                        + "' is a username/handle instead of your numeric IG Business User ID (digits starting with 1784...). "
                        + "Open Direct Publish -> Instagram Reels, click Paste Meta Graph Token (or Disconnect & Reconnect), "
                        + "and enter your numeric IG Business User ID instead of '@" + extractHandleHint(oauth.igUserId()) + "'."
                );
            }
            throw new AiServiceException(
                HttpStatus.BAD_GATEWAY,
                "Instagram Container Creation Failed",
                "Meta rejected Reel upload initialization: " + metaError
            );
        }
        JsonNode initJson = parseJson(initRes.body(), "Instagram Reels container initialization");
        String containerId = initJson.path("id").asText("");
        if (!hasText(containerId)) {
            throw new AiServiceException(
                HttpStatus.BAD_GATEWAY,
                "Instagram Container Creation Failed",
                "Meta did not return a Reel media container ID."
            );
        }
        String uploadUri = initJson.path("uri").asText("");
        if (!hasText(uploadUri)) {
            uploadUri = META_RUPLOAD_BASE + "/" + urlEncode(containerId);
        }
        URI validatedUploadUri = UploadSecurityValidator.validateAllowedRemoteUri(
            uploadUri,
            Set.of("facebook.com", "instagram.com"),
            true
        );

        if (progressListener != null) progressListener.accept(35);

        HttpRequest binaryReq = HttpRequest.newBuilder()
            .uri(validatedUploadUri)
            .header("Authorization", "OAuth " + oauth.accessToken())
            .header("offset", "0")
            .header("file_size", String.valueOf(preparedBytes.length))
            .timeout(Duration.ofMinutes(3))
            .POST(HttpRequest.BodyPublishers.ofByteArray(preparedBytes))
            .build();
        long uploadStartMs = System.currentTimeMillis();
        TransportResponse binaryRes = httpTransport.execute(binaryReq);
        if (binaryRes.statusCode() < 200 || binaryRes.statusCode() >= 300) {
            long elapsedMs = System.currentTimeMillis() - uploadStartMs;
            String baseError = extractMetaError(binaryRes.body());
            log.warn(
                "Meta Reels binary upload failed: status={}, elapsedMs={}, bytes={}, error={}",
                binaryRes.statusCode(),
                elapsedMs,
                preparedBytes.length,
                baseError
            );
            if (binaryRes.body() != null && binaryRes.body().contains("ProcessingFailedError")) {
                throw new AiServiceException(
                    HttpStatus.BAD_GATEWAY,
                    "Instagram Video Upload Failed",
                    "Meta rejected video binary upload (HTTP " + binaryRes.statusCode() + ", "
                        + String.format(Locale.ROOT, "%.1f MB", preparedBytes.length / (1024.0 * 1024.0))
                        + " in " + elapsedMs + "ms): " + baseError
                        + ". Note: Meta's direct binary upload (rupload.facebook.com) often rejects clips over ~40 seconds or high-bitrate mixes; try a single highlight Short under 40s or re-cut."
                );
            }
            throw new AiServiceException(
                HttpStatus.BAD_GATEWAY,
                "Instagram Video Upload Failed",
                "Meta rejected video binary upload (HTTP " + binaryRes.statusCode() + "): " + baseError
            );
        }

        if (progressListener != null) progressListener.accept(65);
        waitForContainerFinished(graphBase, containerId, oauth.accessToken(), progressListener);

        if (progressListener != null) progressListener.accept(90);
        String publishBody = writeJson(Map.of("creation_id", containerId));
        HttpRequest publishReq = HttpRequest.newBuilder()
            .uri(URI.create(graphBase + "/" + urlEncode(oauth.igUserId()) + "/media_publish"))
            .header("Authorization", "Bearer " + oauth.accessToken())
            .header("Content-Type", "application/json")
            .timeout(Duration.ofSeconds(20))
            .POST(HttpRequest.BodyPublishers.ofString(publishBody))
            .build();
        TransportResponse publishRes = httpTransport.execute(publishReq);
        if (publishRes.statusCode() < 200 || publishRes.statusCode() >= 300) {
            throw new AiServiceException(
                HttpStatus.BAD_GATEWAY,
                "Instagram Publish Failed",
                "Meta could not publish the Reel container: " + extractMetaError(publishRes.body())
            );
        }
        String mediaId = parseJson(publishRes.body(), "Instagram Reels publish").path("id").asText("");
        if (!hasText(mediaId)) {
            throw new AiServiceException(
                HttpStatus.BAD_GATEWAY,
                "Instagram Publish Incomplete",
                "Meta did not return a published media ID."
            );
        }

        String permalink = fetchMediaPermalink(graphBase, mediaId, oauth.accessToken(), oauth.username());
        if (progressListener != null) progressListener.accept(100);
        return new UploadedInstagramReelResult(mediaId, permalink);
    }

    private static final long COMPACT_REEL_TARGET_BYTES = 4_800_000L;
    private static final long DIRECT_COMPACT_INPUT_BYTES = 12_000_000L;

    byte[] normalizeVideoForInstagramReels(byte[] rawBytes) {
        if (rawBytes == null || rawBytes.length < 4096 || videoCutService == null) {
            return rawBytes;
        }
        Optional<String> ffmpegOpt = videoCutService.resolveFfmpegExecutable();
        if (ffmpegOpt.isEmpty()) {
            return rawBytes;
        }
        String ffmpeg = ffmpegOpt.get();
        Path inFile = null;
        Path outFile = null;
        Path compactFile = null;
        try {
            inFile = Files.createTempFile("studiopulse-ig-in-", ".mp4");
            outFile = Files.createTempFile("studiopulse-ig-out-", ".mp4");
            Files.write(inFile, rawBytes);
            boolean useCompactFirst = rawBytes.length > DIRECT_COMPACT_INPUT_BYTES;
            if (runReelsTranscodeWithFallbackAudio(ffmpeg, inFile, outFile, useCompactFirst)) {
                if (!useCompactFirst && Files.size(outFile) > COMPACT_REEL_TARGET_BYTES) {
                    compactFile = Files.createTempFile("studiopulse-ig-compact-", ".mp4");
                    if (runReelsTranscodeWithFallbackAudio(ffmpeg, inFile, compactFile, true)
                        && Files.size(compactFile) < Files.size(outFile)) {
                        return Files.readAllBytes(compactFile);
                    }
                }
                return Files.readAllBytes(outFile);
            }
        } catch (Exception ex) {
            log.debug("Skipping Instagram Reels FFmpeg normalization fallback: {}", ex.getMessage());
        } finally {
            deleteTempQuietly(inFile);
            deleteTempQuietly(outFile);
            deleteTempQuietly(compactFile);
        }
        return rawBytes;
    }

    private boolean runReelsTranscodeWithFallbackAudio(String ffmpeg, Path inFile, Path outFile, boolean compact)
        throws IOException, InterruptedException {
        if (runReelsTranscode(ffmpeg, inFile, outFile, false, compact) && Files.size(outFile) > 1024) {
            return true;
        }
        return runReelsTranscode(ffmpeg, inFile, outFile, true, compact) && Files.size(outFile) > 1024;
    }

    private boolean runReelsTranscode(
        String ffmpeg,
        Path inFile,
        Path outFile,
        boolean synthAudio,
        boolean compact
    ) throws IOException, InterruptedException {
        int maxWidth = compact ? 540 : 720;
        int fps = compact ? 24 : 30;
        int gop = fps * 2;
        String videoBitrate = compact ? "360k" : "1400k";
        String maxRate = compact ? "460k" : "1800k";
        String bufSize = compact ? "920k" : "3600k";
        String audioBitrate = compact ? "64k" : "96k";

        List<String> cmd = new ArrayList<>();
        cmd.add(ffmpeg);
        cmd.add("-y");
        cmd.add("-i");
        cmd.add(inFile.toString());
        if (synthAudio) {
            cmd.add("-f");
            cmd.add("lavfi");
            cmd.add("-i");
            cmd.add("anullsrc=channel_layout=stereo:sample_rate=48000");
        }
        cmd.add("-map_metadata");
        cmd.add("-1");
        cmd.add("-vf");
        cmd.add(
            "sidedata=mode=delete,scale=w='min(" + maxWidth + ",iw)':h='trunc(ow/dar/2)*2',format=yuv420p,fps="
                + fps
                + ",setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709:range=tv,setpts=PTS-STARTPTS,setsar=1"
        );
        cmd.add("-af");
        cmd.add("asetpts=PTS-STARTPTS");
        cmd.add("-g");
        cmd.add(String.valueOf(gop));
        cmd.add("-c:v");
        cmd.add("libx264");
        cmd.add("-profile:v");
        cmd.add("high");
        cmd.add("-level:v");
        cmd.add("4.0");
        cmd.add("-preset");
        cmd.add("veryfast");
        cmd.add("-b:v");
        cmd.add(videoBitrate);
        cmd.add("-maxrate");
        cmd.add(maxRate);
        cmd.add("-bufsize");
        cmd.add(bufSize);
        if (synthAudio) {
            cmd.add("-map");
            cmd.add("0:v:0");
            cmd.add("-map");
            cmd.add("1:a:0");
        } else {
            cmd.add("-map");
            cmd.add("0:v:0");
            cmd.add("-map");
            cmd.add("0:a:0");
        }
        cmd.add("-c:a");
        cmd.add("aac");
        cmd.add("-ar");
        cmd.add("48000");
        cmd.add("-ac");
        cmd.add("2");
        cmd.add("-b:a");
        cmd.add(audioBitrate);
        cmd.add("-shortest");
        cmd.add("-movflags");
        cmd.add("+faststart");
        cmd.add(outFile.toString());

        ProcessBuilder pb = new ProcessBuilder(cmd);
        pb.redirectErrorStream(true);
        Process process = pb.start();
        Thread drain = Thread.ofVirtual().start(() -> {
            byte[] buf = new byte[4096];
            try (var in = process.getInputStream()) {
                while (in.read(buf) != -1) {
                    // Drain FFmpeg log output to prevent pipe deadlock
                }
            } catch (IOException ignored) {
                // Ignore closed stream on process termination
            }
        });
        boolean finished = process.waitFor(90, TimeUnit.SECONDS);
        if (!finished) {
            process.destroyForcibly();
            drain.join(1000);
            return false;
        }
        drain.join(2000);
        return process.exitValue() == 0;
    }

    private static void deleteTempQuietly(Path path) {
        if (path == null) return;
        try {
            Files.deleteIfExists(path);
        } catch (IOException ignored) {
            // Best-effort temp file cleanup
        }
    }

    private void waitForContainerFinished(
        String graphBase,
        String containerId,
        String accessToken,
        IntConsumer progressListener
    ) {
        for (int attempt = 0; attempt < MAX_STATUS_POLLS; attempt++) {
            HttpRequest statusReq = HttpRequest.newBuilder()
                .uri(URI.create(graphBase + "/" + urlEncode(containerId) + "?fields=status_code,status"))
                .header("Authorization", "Bearer " + accessToken)
                .timeout(Duration.ofSeconds(12))
                .GET()
                .build();
            TransportResponse statusRes = httpTransport.execute(statusReq);
            if (statusRes.statusCode() < 200 || statusRes.statusCode() >= 300) {
                throw new AiServiceException(
                    HttpStatus.BAD_GATEWAY,
                    "Instagram Processing Status Failed",
                    "Could not check Instagram video processing status: " + extractMetaError(statusRes.body())
                );
            }
            JsonNode json = parseJson(statusRes.body(), "Instagram container status");
            String statusCode = json.path("status_code").asText("");
            if ("FINISHED".equalsIgnoreCase(statusCode) || "PUBLISHED".equalsIgnoreCase(statusCode)) {
                return;
            }
            if ("ERROR".equalsIgnoreCase(statusCode) || "EXPIRED".equalsIgnoreCase(statusCode)) {
                String detail = json.path("status").asText(statusCode);
                throw new AiServiceException(
                    HttpStatus.BAD_GATEWAY,
                    "Instagram Video Processing Failed",
                    "Meta rejected the Reel during transcoding (" + detail + "). Ensure H.264 MP4 + AAC audio."
                );
            }
            if (progressListener != null) {
                progressListener.accept(Math.min(85, 65 + (attempt * 2)));
            }
            try {
                sleepStrategy.sleepMillis(POLL_INTERVAL_MS);
            } catch (InterruptedException ex) {
                Thread.currentThread().interrupt();
                throw new AiServiceException(
                    HttpStatus.GATEWAY_TIMEOUT,
                    "Instagram Upload Interrupted",
                    "Interrupted while waiting for Instagram video processing",
                    ex
                );
            }
        }
        throw new AiServiceException(
            HttpStatus.GATEWAY_TIMEOUT,
            "Instagram Processing Timeout",
            "Meta is still transcoding the Reel after 60 seconds. Check your Instagram profile shortly."
        );
    }

    private String fetchMediaPermalink(String graphBase, String mediaId, String accessToken, String username) {
        try {
            HttpRequest req = HttpRequest.newBuilder()
                .uri(URI.create(graphBase + "/" + urlEncode(mediaId) + "?fields=permalink"))
                .header("Authorization", "Bearer " + accessToken)
                .timeout(Duration.ofSeconds(10))
                .GET()
                .build();
            TransportResponse res = httpTransport.execute(req);
            if (res.statusCode() >= 200 && res.statusCode() < 300) {
                String link = parseJson(res.body(), "Instagram media permalink").path("permalink").asText("");
                if (hasText(link)) {
                    return link;
                }
            }
        } catch (Exception ex) {
            log.debug("Could not resolve Instagram permalink directly: {}", ex.getClass().getSimpleName());
        }
        return hasText(username)
            ? "https://www.instagram.com/" + username.replaceFirst("^@", "") + "/reels/"
            : "https://www.instagram.com/reels/";
    }

    private InstagramAccountIdentity resolveManualInstagramIdentity(
        String accessToken,
        String igUserId,
        String requestedUsername
    ) {
        return resolveManualInstagramIdentity(accessToken, igUserId, requestedUsername, null);
    }

    private InstagramAccountIdentity resolveManualInstagramIdentity(
        String accessToken,
        String igUserId,
        String requestedUsername,
        AppCredentialsPair appCreds
    ) {
        String rawInput = igUserId != null ? igUserId.trim() : "";
        String hint = extractHandleHint(rawInput);
        if (isNumericIgId(rawInput)) {
            if (isRealUsername(requestedUsername)) {
                return new InstagramAccountIdentity(rawInput, cleanUsername(requestedUsername));
            }
            String resolved = resolveRealInstagramUsername(accessToken, rawInput, appCreds);
            if (isRealUsername(resolved)) {
                return new InstagramAccountIdentity(rawInput, cleanUsername(resolved));
            }
            return new InstagramAccountIdentity(rawInput, PLACEHOLDER_USERNAME);
        }

        // Non-numeric input (e.g. "SilentQuestPS5" or "@SilentQuestPS5"): first try resolving numeric ID from token
        InstagramAccountIdentity discoveredNumeric = resolveNumericIdentityFromHintOrToken(
            accessToken, hint, requestedUsername, appCreds
        );
        if (discoveredNumeric != null) {
            return discoveredNumeric;
        }

        // Preserve compatibility with direct Graph node ID mocks (e.g. "IG_MAN_1" / "IG_USER_1")
        if (isRealUsername(requestedUsername)) {
            return new InstagramAccountIdentity(rawInput, cleanUsername(requestedUsername));
        }
        String directResolved = resolveRealInstagramUsername(accessToken, rawInput, appCreds);
        if (isRealUsername(directResolved)) {
            return new InstagramAccountIdentity(rawInput, cleanUsername(directResolved));
        }

        throw new BadRequestException(
            "Invalid Instagram Business User ID '" + rawInput
                + "'. Meta Graph API requires your numeric IG Business User ID (digits starting with 1784..., e.g. 17841401234567890) "
                + "rather than '@" + hint + "'. Leave IG Business User ID blank to auto-discover, or run "
                + "GET /me/accounts?fields=instagram_business_account{id,username} in Meta Graph Explorer to copy the numeric id."
        );
    }

    private StoredInstagramOauth repairNonNumericIdentityIfNeeded(User user, StoredInstagramOauth stored) {
        if (stored == null || isNumericIgId(stored.igUserId()) || !isTokenActive(stored)) {
            return null;
        }
        String hint = extractHandleHint(stored.igUserId());
        InstagramAccountIdentity repaired = resolveNumericIdentityFromHintOrToken(
            stored.accessToken(),
            hint,
            stored.username(),
            tryResolveAppCredentials(stored)
        );
        if (repaired == null || !isNumericIgId(repaired.igUserId())) {
            return null;
        }
        String cleanUser = isRealUsername(repaired.username())
            ? cleanUsername(repaired.username())
            : (isRealUsername(stored.username()) ? cleanUsername(stored.username()) : hint);
        StoredInstagramOauth updated = new StoredInstagramOauth(
            stored.appId(),
            stored.appSecret(),
            stored.configId(),
            stored.redirectUri(),
            stored.accessToken(),
            stored.expiresAt(),
            repaired.igUserId(),
            isRealUsername(cleanUser) ? cleanUser : PLACEHOLDER_USERNAME
        );
        saveEncryptedOauth(user, updated);
        if (isRealUsername(cleanUser)) {
            user.setInstagramAccountUsername(cleanUser);
        }
        saveAndSyncUser(user);
        return updated;
    }

    private InstagramAccountIdentity resolveNumericIdentityFromHintOrToken(
        String accessToken,
        String hint,
        String requestedUsername,
        AppCredentialsPair appCreds
    ) {
        if (!hasText(accessToken)) {
            return null;
        }
        try {
            InstagramAccountIdentity discovered = resolveInstagramBusinessAccount(accessToken, appCreds);
            if (discovered != null && isNumericIgId(discovered.igUserId())) {
                String u = isRealUsername(discovered.username())
                    ? cleanUsername(discovered.username())
                    : (isRealUsername(requestedUsername) ? cleanUsername(requestedUsername) : hint);
                return new InstagramAccountIdentity(
                    discovered.igUserId(),
                    isRealUsername(u) ? u : PLACEHOLDER_USERNAME
                );
            }
        } catch (Exception ignored) {
            // Non-fatal fallback: let caller decide whether to keep direct ID or surface BadRequestException
        }
        return null;
    }

    private static boolean isNumericIgId(String value) {
        return hasText(value) && value.trim().matches("^\\d{5,30}$");
    }

    private static String extractHandleHint(String raw) {
        if (!hasText(raw)) return "";
        String cleaned = raw.trim();
        Matcher m = Pattern.compile("instagram\\.com/([A-Za-z0-9._]+)").matcher(cleaned);
        if (m.find()) {
            cleaned = m.group(1);
        }
        return cleanUsername(cleaned);
    }

    private String resolveRealInstagramUsername(
        String accessToken,
        String igUserId,
        AppCredentialsPair appCreds
    ) {
        if (!hasText(accessToken)) {
            return null;
        }
        if (hasText(igUserId)) {
            TransportResponse directFb = executeGetSafely(
                META_GRAPH_BASE + "/" + urlEncode(igUserId) + "?fields=id,username",
                accessToken,
                10
            );
            String u1 = extractUsernameFromNode(is2xx(directFb) ? parseJsonSafely(directFb.body()) : null);
            if (isRealUsername(u1)) return u1;

            TransportResponse directIg = executeGetSafely(
                IG_GRAPH_BASE + "/" + urlEncode(igUserId) + "?fields=user_id,id,username",
                accessToken,
                10
            );
            String u3 = extractUsernameFromNode(is2xx(directIg) ? parseJsonSafely(directIg.body()) : null);
            if (isRealUsername(u3)) return u3;

            TransportResponse igMedia = executeGetSafely(
                META_GRAPH_BASE + "/" + urlEncode(igUserId) + "/media?fields=" + urlEncode("id,username") + "&limit=1",
                accessToken,
                10
            );
            String u4 = extractUsernameFromMediaResponse(igMedia);
            if (isRealUsername(u4)) return u4;
        }

        TransportResponse igMe = executeGetSafely(
            IG_GRAPH_ME_ENDPOINT + "?fields=user_id,id,username",
            accessToken,
            10
        );
        String u5 = extractUsernameFromNode(is2xx(igMe) ? parseJsonSafely(igMe.body()) : null);
        if (isRealUsername(u5)) return u5;

        TransportResponse igMeMedia = executeGetSafely(
            IG_GRAPH_BASE + "/me/media?fields=" + urlEncode("id,username") + "&limit=1",
            accessToken,
            10
        );
        String u6 = extractUsernameFromMediaResponse(igMeMedia);
        if (isRealUsername(u6)) return u6;

        TransportResponse pagesRes = executeGetSafely(
            META_GRAPH_BASE + "/me/accounts?fields="
                + urlEncode("id,name,instagram_business_account{id,username},connected_instagram_account{id,username}"),
            accessToken,
            10
        );
        if (is2xx(pagesRes)) {
            JsonNode pages = parseJsonSafely(pagesRes.body()).path("data");
            if (pages.isArray()) {
                for (JsonNode page : pages) {
                    InstagramAccountIdentity found = extractIgFromPageNode(page);
                    if (found != null && (!hasText(igUserId) || igUserId.equals(found.igUserId())) && isRealUsername(found.username())) {
                        return cleanUsername(found.username());
                    }
                }
            }
        }

        InstagramAccountIdentity bizIg = resolveFromBusinesses(accessToken);
        if (bizIg != null && (!hasText(igUserId) || igUserId.equals(bizIg.igUserId())) && isRealUsername(bizIg.username())) {
            return cleanUsername(bizIg.username());
        }

        if (appCreds != null) {
            try {
                InstagramAccountIdentity scoped = resolveFromDebugToken(accessToken, appCreds);
                if (scoped != null && isRealUsername(scoped.username())) {
                    return cleanUsername(scoped.username());
                }
            } catch (Exception ignored) {
                // Best-effort lookup only
            }
        }
        return null;
    }

    private String extractUsernameFromMediaResponse(TransportResponse mediaRes) {
        if (!is2xx(mediaRes)) return null;
        JsonNode items = parseJsonSafely(mediaRes.body()).path("data");
        if (items.isArray()) {
            for (JsonNode item : items) {
                String candidate = extractUsernameFromNode(item);
                if (isRealUsername(candidate)) {
                    return candidate;
                }
            }
        }
        return null;
    }

    private static String extractUsernameFromNode(JsonNode node) {
        if (node == null || node.isMissingNode() || node.isNull()) return null;
        String candidate = cleanUsername(node.path("username").asText(""));
        return isRealUsername(candidate) ? candidate : null;
    }

    private void persistResolvedUsername(User user, StoredInstagramOauth stored, String resolvedUsername) {
        String clean = cleanUsername(resolvedUsername);
        if (!isRealUsername(clean) || stored == null) {
            return;
        }
        String currentDb = cleanUsername(user.getInstagramAccountUsername());
        String currentOauth = cleanUsername(stored.username());
        if (clean.equals(currentDb) && clean.equals(currentOauth)) {
            return;
        }
        StoredInstagramOauth updated = new StoredInstagramOauth(
            stored.appId(),
            stored.appSecret(),
            stored.configId(),
            stored.redirectUri(),
            stored.accessToken(),
            stored.expiresAt(),
            stored.igUserId(),
            clean
        );
        saveEncryptedOauth(user, updated);
        user.setInstagramAccountUsername(clean);
        saveAndSyncUser(user);
    }

    private static boolean isTokenActive(StoredInstagramOauth stored) {
        return stored != null && hasText(stored.accessToken())
            && (stored.expiresAt() == null || stored.expiresAt().isAfter(Instant.now()));
    }

    private static boolean isRealUsername(String username) {
        String clean = cleanUsername(username);
        return hasText(clean) && !PLACEHOLDER_USERNAME.equalsIgnoreCase(clean);
    }

    private static String firstRealUsername(String primary, String secondary) {
        if (isRealUsername(primary)) return cleanUsername(primary);
        if (isRealUsername(secondary)) return cleanUsername(secondary);
        return null;
    }

    private static String cleanUsername(String username) {
        return username == null ? "" : username.trim().replaceFirst("^@+", "");
    }

    private InstagramAccountIdentity resolveInstagramBusinessAccount(
        String accessToken,
        AppCredentialsPair appCreds
    ) {
        // 1. Facebook User token -> /me/accounts
        HttpRequest pagesReq = buildGraphGetRequest(
            META_GRAPH_BASE + "/me/accounts?fields="
                + urlEncode("id,name,instagram_business_account{id,username},connected_instagram_account{id,username}"),
            accessToken,
            12
        );
        TransportResponse pagesRes = httpTransport.execute(pagesReq);
        String pagesDiagnosis;
        if (is2xx(pagesRes)) {
            JsonNode data = parseJson(pagesRes.body(), "Meta Pages lookup").path("data");
            if (data.isArray() && !data.isEmpty()) {
                List<String> unlinkedPages = new ArrayList<>();
                for (JsonNode page : data) {
                    InstagramAccountIdentity found = extractIgFromPageNode(page);
                    if (found != null) {
                        return found;
                    }
                    unlinkedPages.add(page.path("name").asText(page.path("id").asText("unnamed page")));
                }
                pagesDiagnosis = "Facebook Page(s) visible [" + String.join(", ", unlinkedPages)
                    + "], but none have an Instagram Professional (Business/Creator) account linked or instagram_basic permission.";
            } else {
                pagesDiagnosis = "Meta /me/accounts returned 0 Facebook Pages for this token (grant pages_show_list + select your Page when generating the token).";
            }
        } else {
            pagesDiagnosis = "Meta /me/accounts HTTP " + pagesRes.statusCode() + ": " + extractMetaError(pagesRes.body());
        }

        // 2. Facebook Page Access Token -> /me IS the Page node itself
        HttpRequest pageMeReq = buildGraphGetRequest(
            META_GRAPH_BASE + "/me?fields="
                + urlEncode("id,name,instagram_business_account{id,username},connected_instagram_account{id,username}"),
            accessToken,
            10
        );
        TransportResponse pageMeRes = httpTransport.execute(pageMeReq);
        if (is2xx(pageMeRes)) {
            InstagramAccountIdentity pageIg = extractIgFromPageNode(parseJson(pageMeRes.body(), "Meta /me page lookup"));
            if (pageIg != null) {
                return pageIg;
            }
        }

        // 3. Meta Business Manager / System User token -> /me/businesses
        InstagramAccountIdentity bizIg = resolveFromBusinesses(accessToken);
        if (bizIg != null) {
            return bizIg;
        }

        // 4. Meta Business Login / granular_scopes via /debug_token (when App ID + Secret are available)
        if (appCreds != null) {
            InstagramAccountIdentity scopedIg = resolveFromDebugToken(accessToken, appCreds);
            if (scopedIg != null) {
                return scopedIg;
            }
        }

        // 5. Direct Instagram Login User token -> graph.instagram.com/v22.0/me
        HttpRequest igMeReq = buildGraphGetRequest(
            IG_GRAPH_ME_ENDPOINT + "?fields=user_id,id,username",
            accessToken,
            10
        );
        TransportResponse igMeRes = httpTransport.execute(igMeReq);
        if (is2xx(igMeRes)) {
            JsonNode igMe = parseJson(igMeRes.body(), "Instagram me lookup");
            String igId = igMe.path("user_id").asText("");
            if (!hasText(igId)) {
                igId = igMe.path("id").asText("");
            }
            if (hasText(igId)) {
                return new InstagramAccountIdentity(igId, igMe.path("username").asText("instagram_creator"));
            }
        }

        throw new BadRequestException(
            "No Instagram Professional (Business/Creator) account linked to a Facebook Page was found for this Meta login. "
                + pagesDiagnosis
                + " If your token lacks pages_show_list, paste your IG Business User ID in 'Optional IG User ID' to connect directly."
        );
    }

    private InstagramAccountIdentity resolveFromBusinesses(String accessToken) {
        try {
            HttpRequest req = buildGraphGetRequest(
                META_GRAPH_BASE + "/me/businesses?fields="
                    + urlEncode(
                        "id,name,owned_instagram_accounts{id,username},client_instagram_accounts{id,username},"
                            + "owned_pages{id,name,instagram_business_account{id,username},connected_instagram_account{id,username}}"
                    ),
                accessToken,
                10
            );
            TransportResponse res = httpTransport.execute(req);
            if (!is2xx(res)) {
                return null;
            }
            JsonNode businesses = parseJson(res.body(), "Meta businesses lookup").path("data");
            if (!businesses.isArray()) {
                return null;
            }
            for (JsonNode biz : businesses) {
                InstagramAccountIdentity direct = extractFirstIgFromList(biz.path("owned_instagram_accounts").path("data"));
                if (direct != null) return direct;
                InstagramAccountIdentity clientIg = extractFirstIgFromList(biz.path("client_instagram_accounts").path("data"));
                if (clientIg != null) return clientIg;
                JsonNode pages = biz.path("owned_pages").path("data");
                if (pages.isArray()) {
                    for (JsonNode page : pages) {
                        InstagramAccountIdentity pageIg = extractIgFromPageNode(page);
                        if (pageIg != null) return pageIg;
                    }
                }
            }
        } catch (Exception ex) {
            log.debug("Meta /me/businesses fallback unavailable: {}", ex.getClass().getSimpleName());
        }
        return null;
    }

    private InstagramAccountIdentity resolveFromDebugToken(String userToken, AppCredentialsPair appCreds) {
        try {
            String appAccessToken = appCreds.appId() + "|" + appCreds.appSecret();
            HttpRequest req = buildGraphGetRequest(
                META_GRAPH_BASE + "/debug_token?input_token=" + urlEncode(userToken)
                    + "&access_token=" + urlEncode(appAccessToken),
                userToken,
                10
            );
            TransportResponse res = httpTransport.execute(req);
            if (!is2xx(res)) {
                return null;
            }
            JsonNode scopes = parseJson(res.body(), "Meta debug_token lookup").path("data").path("granular_scopes");
            if (!scopes.isArray()) {
                return null;
            }
            for (JsonNode scope : scopes) {
                String perm = scope.path("permission").asText("");
                JsonNode targetIds = scope.path("target_ids");
                if (!targetIds.isArray() || targetIds.isEmpty()) {
                    continue;
                }
                if (perm.startsWith("instagram_")) {
                    String targetIgId = targetIds.get(0).asText("");
                    if (hasText(targetIgId)) {
                        return resolveManualInstagramIdentity(userToken, targetIgId, null);
                    }
                }
                if (perm.startsWith("pages_")) {
                    for (JsonNode targetNode : targetIds) {
                        String pageId = targetNode.asText("");
                        if (!hasText(pageId)) continue;
                        TransportResponse pageRes = httpTransport.execute(
                            buildGraphGetRequest(
                                META_GRAPH_BASE + "/" + urlEncode(pageId) + "?fields="
                                    + urlEncode("id,name,instagram_business_account{id,username},connected_instagram_account{id,username}"),
                                userToken,
                                10
                            )
                        );
                        if (is2xx(pageRes)) {
                            InstagramAccountIdentity found = extractIgFromPageNode(parseJson(pageRes.body(), "Meta Page by target ID"));
                            if (found != null) return found;
                        }
                    }
                }
            }
        } catch (Exception ex) {
            log.debug("Meta /debug_token fallback unavailable: {}", ex.getClass().getSimpleName());
        }
        return null;
    }

    private InstagramAccountIdentity extractIgFromPageNode(JsonNode page) {
        if (page == null || !page.isObject()) {
            return null;
        }
        JsonNode ig = page.path("instagram_business_account");
        String igId = ig.path("id").asText("");
        if (!hasText(igId)) {
            ig = page.path("connected_instagram_account");
            igId = ig.path("id").asText("");
        }
        if (!hasText(igId)) {
            return null;
        }
        String username = ig.path("username").asText(page.path("name").asText("instagram_creator"));
        return new InstagramAccountIdentity(igId, username);
    }

    private InstagramAccountIdentity extractFirstIgFromList(JsonNode dataArray) {
        if (dataArray == null || !dataArray.isArray()) {
            return null;
        }
        for (JsonNode ig : dataArray) {
            String igId = ig.path("id").asText("");
            if (hasText(igId)) {
                return new InstagramAccountIdentity(igId, ig.path("username").asText("instagram_creator"));
            }
        }
        return null;
    }

    private AppCredentialsPair tryResolveAppCredentials(StoredInstagramOauth stored) {
        if (stored != null && hasText(stored.appId()) && hasText(stored.appSecret())) {
            String configId = hasText(stored.configId()) ? stored.configId().trim() : resolveDefaultConfigId();
            return new AppCredentialsPair(stored.appId().trim(), stored.appSecret().trim(), configId);
        }
        if (hasServerAppCredentials()) {
            return new AppCredentialsPair(
                appProperties.getInstagramOauth().getAppId().trim(),
                appProperties.getInstagramOauth().getAppSecret().trim(),
                resolveDefaultConfigId()
            );
        }
        return null;
    }

    private static HttpRequest buildGraphGetRequest(String url, String accessToken, int timeoutSeconds) {
        return HttpRequest.newBuilder()
            .uri(URI.create(url))
            .header("Authorization", "Bearer " + accessToken)
            .timeout(Duration.ofSeconds(timeoutSeconds))
            .GET()
            .build();
    }

    private static boolean is2xx(TransportResponse res) {
        return res != null && res.statusCode() >= 200 && res.statusCode() < 300;
    }

    private AppCredentialsPair resolveAppCredentials(StoredInstagramOauth stored) {
        String configId = stored != null && hasText(stored.configId())
            ? stored.configId().trim()
            : resolveDefaultConfigId();
        if (stored != null && hasText(stored.appId()) && hasText(stored.appSecret())) {
            return new AppCredentialsPair(stored.appId().trim(), stored.appSecret().trim(), configId);
        }
        if (hasServerAppCredentials()) {
            return new AppCredentialsPair(
                appProperties.getInstagramOauth().getAppId().trim(),
                appProperties.getInstagramOauth().getAppSecret().trim(),
                configId
            );
        }
        throw new BadRequestException(
            "Meta App ID and App Secret are not configured yet. Enter your Meta App ID & Secret alongside Configuration ID "
                + configId + " in the Instagram Connect card."
        );
    }

    private boolean hasServerAppCredentials() {
        return appProperties.getInstagramOauth() != null
            && hasText(appProperties.getInstagramOauth().getAppId())
            && hasText(appProperties.getInstagramOauth().getAppSecret());
    }

    private String resolveDefaultConfigId() {
        if (appProperties.getInstagramOauth() != null && hasText(appProperties.getInstagramOauth().getConfigId())) {
            return appProperties.getInstagramOauth().getConfigId().trim();
        }
        return DEFAULT_META_CONFIG_ID;
    }

    private String resolveRedirectUri(StoredInstagramOauth stored) {
        if (stored != null && hasText(stored.redirectUri())) {
            return stored.redirectUri().trim();
        }
        return getRedirectUri();
    }

    private String normalizeCustomRedirectUri(String requestedRedirectUri, String existingRedirectUri) {
        if (!hasText(requestedRedirectUri)) {
            return hasText(existingRedirectUri) ? existingRedirectUri.trim() : null;
        }
        String trimmed = requestedRedirectUri.trim();
        URI parsed;
        try {
            parsed = URI.create(trimmed);
        } catch (IllegalArgumentException ex) {
            throw new BadRequestException("Invalid Redirect URI format.");
        }
        String host = parsed.getHost() != null ? parsed.getHost().toLowerCase() : "";
        String path = parsed.getPath() != null ? parsed.getPath() : "";
        if (!"https".equalsIgnoreCase(parsed.getScheme())
            || !hasText(host)
            || parsed.getUserInfo() != null
            || "localhost".equals(host)
            || "127.0.0.1".equals(host)
            || !path.endsWith("/api/instagram/oauth/callback")) {
            throw new BadRequestException(
                "Meta requires a public HTTPS OAuth Redirect URI ending in /api/instagram/oauth/callback (localhost and plain http:// are rejected). Example: https://your-domain.com/api/instagram/oauth/callback"
            );
        }
        return trimmed;
    }

    private String getRedirectUri() {
        return appProperties.getInstagramOauth() != null && hasText(appProperties.getInstagramOauth().getRedirectUri())
            ? appProperties.getInstagramOauth().getRedirectUri().trim()
            : "http://localhost:8080/api/instagram/oauth/callback";
    }

    private String getFrontendBaseUrl() {
        String raw = appProperties.getInstagramOauth() != null && hasText(appProperties.getInstagramOauth().getFrontendUrl())
            ? appProperties.getInstagramOauth().getFrontendUrl().trim()
            : "http://localhost:3000";
        return raw.replaceAll("/+$", "");
    }

    private void storeOauthState(String state, UUID userId) {
        boolean savedInRedis = false;
        if (redisTemplate != null) {
            try {
                redisTemplate.opsForValue().set(OAUTH_STATE_PREFIX + state, userId.toString(), STATE_TTL);
                savedInRedis = true;
            } catch (Exception ex) {
                log.warn("Redis unavailable for Instagram OAuth state, using local fallback");
            }
        }
        if (!savedInRedis) {
            Instant now = Instant.now();
            localStateFallback.entrySet().removeIf(e -> !e.getValue().expiresAt().isAfter(now));
            localStateFallback.put(state, new LocalStateEntry(userId, now.plus(STATE_TTL)));
        }
    }

    private UUID consumeOauthState(String state) {
        if (redisTemplate != null) {
            try {
                String raw = redisTemplate.opsForValue().getAndDelete(OAUTH_STATE_PREFIX + state);
                if (hasText(raw)) {
                    return UUID.fromString(raw);
                }
            } catch (Exception ex) {
                log.warn("Redis lookup failed for Instagram OAuth state, checking local fallback");
            }
        }
        LocalStateEntry entry = localStateFallback.remove(state);
        if (entry != null && entry.expiresAt().isAfter(Instant.now())) {
            return entry.userId();
        }
        return null;
    }

    private StoredInstagramOauth decryptOauth(User user) {
        if (!hasText(user.getEncryptedInstagramOauth()) || !hasText(user.getInstagramOauthIv())) {
            return null;
        }
        String json = encryptionService.decrypt(user.getEncryptedInstagramOauth(), user.getInstagramOauthIv());
        try {
            return objectMapper.readValue(json, StoredInstagramOauth.class);
        } catch (JsonProcessingException ex) {
            throw new IllegalStateException("Failed to deserialize encrypted Instagram OAuth state", ex);
        }
    }

    private void saveEncryptedOauth(User user, StoredInstagramOauth oauth) {
        EncryptedPayload payload = encryptionService.encrypt(writeJson(oauth));
        user.setEncryptedInstagramOauth(payload.cipherText());
        user.setInstagramOauthIv(payload.iv());
    }

    private User findUser(UUID userId) {
        return userRepository.findById(userId)
            .orElseThrow(() -> new ResourceNotFoundException("User account not found"));
    }

    private User saveAndSyncUser(User user) {
        User saved = userRepository.save(user);
        if (supabaseSyncService != null) {
            supabaseSyncService.syncUser(saved);
        }
        return saved;
    }

    private JsonNode parseJson(String body, String context) {
        try {
            return objectMapper.readTree(body);
        } catch (JsonProcessingException ex) {
            throw new AiServiceException(
                HttpStatus.BAD_GATEWAY,
                "Invalid Upstream JSON",
                "Failed to parse " + context,
                ex
            );
        }
    }

    private String writeJson(Object value) {
        try {
            return objectMapper.writeValueAsString(value);
        } catch (JsonProcessingException ex) {
            throw new IllegalStateException("Failed to serialize Instagram payload", ex);
        }
    }

    private String extractMetaError(String body) {
        if (!hasText(body)) {
            return "Empty Meta Graph API response";
        }
        try {
            JsonNode err = objectMapper.readTree(body).path("error");
            if (err.isObject() && hasText(err.path("message").asText(""))) {
                return err.path("message").asText();
            }
        } catch (Exception ignored) {
            // Fall through
        }
        String trimmed = body.trim();
        if (trimmed.startsWith("<")) {
            Matcher titleMatcher = Pattern.compile("<title>(.*?)</title>", Pattern.CASE_INSENSITIVE | Pattern.DOTALL)
                .matcher(trimmed);
            String title = titleMatcher.find() ? titleMatcher.group(1).replaceAll("\\s+", " ").trim() : "HTML error page";
            return title + " (ensure MP4 uses H.264 video + AAC audio and matches Instagram Reels upload requirements)";
        }
        return body.length() > 220 ? body.substring(0, 220) : body;
    }

    private static String maskId(String appId) {
        String trimmed = appId.trim();
        if (trimmed.length() <= 6) {
            return "..." + trimmed;
        }
        return trimmed.substring(0, 4) + "..." + trimmed.substring(trimmed.length() - 4);
    }

    private static String urlEncode(String val) {
        return URLEncoder.encode(val != null ? val : "", StandardCharsets.UTF_8);
    }

    private static boolean hasText(String s) {
        return s != null && !s.isBlank();
    }
}
