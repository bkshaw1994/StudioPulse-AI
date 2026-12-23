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
import ai.studiopulse.backend.security.UploadSecurityValidator;
import ai.studiopulse.backend.service.ApiKeyEncryptionService.EncryptedPayload;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.nio.ByteBuffer;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Base64;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.Flow;
import java.util.concurrent.atomic.AtomicLong;
import java.util.function.IntConsumer;

@Slf4j
@Service
public class YoutubePublishService {

    private static final String OAUTH_STATE_PREFIX = "youtube:oauth:state:";
    private static final Duration STATE_TTL = Duration.ofMinutes(10);
    private static final String GOOGLE_AUTH_ENDPOINT = "https://accounts.google.com/o/oauth2/v2/auth";
    private static final String GOOGLE_TOKEN_ENDPOINT = "https://oauth2.googleapis.com/token";
    private static final String GOOGLE_REVOKE_ENDPOINT = "https://oauth2.googleapis.com/revoke";
    private static final String YOUTUBE_CHANNELS_ENDPOINT = "https://www.googleapis.com/youtube/v3/channels";
    private static final String YOUTUBE_PLAYLIST_ITEMS_ENDPOINT = "https://www.googleapis.com/youtube/v3/playlistItems";
    private static final String YOUTUBE_VIDEOS_ENDPOINT = "https://www.googleapis.com/youtube/v3/videos";
    private static final String YOUTUBE_COMMENT_THREADS_ENDPOINT = "https://www.googleapis.com/youtube/v3/commentThreads";
    private static final String YOUTUBE_COMMENTS_ENDPOINT = "https://www.googleapis.com/youtube/v3/comments";
    private static final String YOUTUBE_VIDEO_UPLOAD_ENDPOINT = "https://www.googleapis.com/upload/youtube/v3/videos";
    private static final String YOUTUBE_THUMBNAIL_UPLOAD_ENDPOINT = "https://www.googleapis.com/upload/youtube/v3/thumbnails/set";
    private static final String YOUTUBE_ANALYTICS_ENDPOINT = "https://youtubeanalytics.googleapis.com/v2/reports";
    private static final String YOUTUBE_OAUTH_SCOPES =
        "https://www.googleapis.com/auth/youtube.force-ssl https://www.googleapis.com/auth/yt-analytics.readonly https://www.googleapis.com/auth/yt-analytics-monetary.readonly";

    private static final int MAX_THUMBNAIL_BYTES = 2 * 1024 * 1024;
    private static final int MAX_SHORT_VIDEO_BYTES = 100 * 1024 * 1024;
    private static final int MAX_UPLOAD_PLAYLIST_PAGES = 20;

    private final UserRepository userRepository;
    private final VideoPublishRevisionRepository revisionRepository;
    private final YoutubeIngestionService youtubeIngestionService;
    private final ApiKeyEncryptionService encryptionService;
    private final AppProperties appProperties;
    private final ObjectMapper objectMapper;
    private final StringRedisTemplate redisTemplate;
    private final HttpTransport httpTransport;

    private final Map<String, LocalStateEntry> localStateFallback = new ConcurrentHashMap<>();

    @Autowired(required = false)
    private SupabaseSyncService supabaseSyncService;

    private User saveUserAndSync(User user) {
        User saved = userRepository.save(user);
        if (supabaseSyncService != null) {
            supabaseSyncService.syncUser(saved);
        }
        return saved;
    }

    private VideoPublishRevision saveRevisionAndSync(VideoPublishRevision rev) {
        VideoPublishRevision saved = revisionRepository.save(rev);
        if (supabaseSyncService != null) {
            supabaseSyncService.syncRevision(saved);
        }
        return saved;
    }

    public interface HttpTransport {
        TransportResponse execute(HttpRequest request);
    }

    public record TransportResponse(int statusCode, String body) {}
    public record UploadedYoutubeVideoResult(String videoId, String shortsUrl, String studioUrl) {}
    public record YoutubeComment(
        String id,
        String videoId,
        String videoTitle,
        String authorDisplayName,
        long likeCount,
        String text,
        Instant publishedAt,
        boolean alreadyRepliedByOwner
    ) {
        public YoutubeComment(String id, String text, Instant publishedAt) {
            this(id, "", "", "", 0L, text, publishedAt, false);
        }

        public YoutubeComment(
            String id,
            String videoId,
            String videoTitle,
            String authorDisplayName,
            String text,
            Instant publishedAt,
            boolean alreadyRepliedByOwner
        ) {
            this(id, videoId, videoTitle, authorDisplayName, 0L, text, publishedAt, alreadyRepliedByOwner);
        }
    }
    public record ConnectedOauthChannel(String channelId, String channelTitle, String channelUrl) {}

    record StoredYoutubeOauth(
        String clientId,
        String clientSecret,
        String refreshToken,
        String accessToken,
        Instant expiresAt,
        String channelId,
        String channelTitle
    ) {}

    private record OauthClientPair(String clientId, String clientSecret) {}
    private record LocalStateEntry(UUID userId, Instant expiresAt) {}
    private record VideoAnalyticsMetrics(double watchTimeMinutes, double avgViewDurationSeconds, long subscribersGained) {}
    private record RevenueMetrics(double estimatedRevenueUsd, boolean synced) {}
    private record CommentThreadCandidate(
        String commentId,
        String videoId,
        Instant publishedAt,
        JsonNode topLevelComment,
        boolean alreadyRepliedByOwner
    ) {}

    @Autowired
    public YoutubePublishService(
        UserRepository userRepository,
        VideoPublishRevisionRepository revisionRepository,
        YoutubeIngestionService youtubeIngestionService,
        ApiKeyEncryptionService encryptionService,
        AppProperties appProperties,
        ObjectMapper objectMapper,
        StringRedisTemplate redisTemplate
    ) {
        this(
            userRepository,
            revisionRepository,
            youtubeIngestionService,
            encryptionService,
            appProperties,
            objectMapper,
            redisTemplate,
            null
        );
    }

    YoutubePublishService(
        UserRepository userRepository,
        VideoPublishRevisionRepository revisionRepository,
        YoutubeIngestionService youtubeIngestionService,
        ApiKeyEncryptionService encryptionService,
        AppProperties appProperties,
        ObjectMapper objectMapper,
        StringRedisTemplate redisTemplate,
        HttpTransport customTransport
    ) {
        this.userRepository = userRepository;
        this.revisionRepository = revisionRepository;
        this.youtubeIngestionService = youtubeIngestionService;
        this.encryptionService = encryptionService;
        this.appProperties = appProperties;
        this.objectMapper = objectMapper;
        this.redisTemplate = redisTemplate;
        this.httpTransport = customTransport != null ? customTransport : new JavaHttpTransport();
    }

    @Transactional(readOnly = true)
    public YoutubeConnectionStatusResponse getStatus(UUID userId) {
        User user = findUser(userId);
        StoredYoutubeOauth stored = decryptOauth(user);
        boolean hasCustomClient = stored != null && hasText(stored.clientId()) && hasText(stored.clientSecret());
        boolean oauthConfigured = hasCustomClient || hasServerOauthCredentials();
        boolean hasActiveAccessToken = stored != null
            && hasText(stored.accessToken())
            && (stored.expiresAt() == null || stored.expiresAt().isAfter(Instant.now()));
        boolean connected = stored != null && (hasText(stored.refreshToken()) || hasActiveAccessToken);

        String maskedClientId = hasCustomClient ? maskClientId(stored.clientId()) : null;
        return new YoutubeConnectionStatusResponse(
            connected,
            oauthConfigured,
            hasCustomClient,
            maskedClientId,
            user.getYoutubeOauthChannelTitle(),
            getRedirectUri()
        );
    }

    @Transactional
    public YoutubeConnectionStatusResponse saveOauthCredentials(
        UUID userId,
        SaveYoutubeOauthCredentialsRequest request
    ) {
        User user = findUser(userId);
        StoredYoutubeOauth existing = decryptOauth(user);

        StoredYoutubeOauth updated = new StoredYoutubeOauth(
            request.clientId().trim(),
            request.clientSecret().trim(),
            existing != null ? existing.refreshToken() : null,
            existing != null ? existing.accessToken() : null,
            existing != null ? existing.expiresAt() : null,
            existing != null ? existing.channelId() : null,
            existing != null ? existing.channelTitle() : user.getYoutubeOauthChannelTitle()
        );
        saveEncryptedOauth(user, updated);
        saveUserAndSync(user);
        log.info("Saved encrypted custom YouTube OAuth client credentials");
        return getStatus(userId);
    }

    @Transactional
    public YoutubeConnectionStatusResponse connectWithOauthToken(
        UUID userId,
        ConnectYoutubeOauthTokenRequest request
    ) {
        connectWithOauthToken(
            userId,
            request.oauthToken(),
            request.clientId(),
            request.clientSecret()
        );
        return getStatus(userId);
    }

    @Transactional
    public ConnectedOauthChannel connectWithOauthToken(
        UUID userId,
        String rawToken,
        String clientId,
        String clientSecret
    ) {
        if (!hasText(rawToken)) {
            throw new BadRequestException("Google OAuth token is required.");
        }

        User user = findUser(userId);
        StoredYoutubeOauth existing = decryptOauth(user);

        String trimmed = rawToken.trim();
        if (trimmed.regionMatches(true, 0, "Bearer ", 0, 7)) {
            trimmed = trimmed.substring(7).trim();
        }

        String accessToken = null;
        String refreshToken = null;
        String effectiveClientId = hasText(clientId)
            ? clientId.trim()
            : (existing != null ? existing.clientId() : null);
        String effectiveClientSecret = hasText(clientSecret)
            ? clientSecret.trim()
            : (existing != null ? existing.clientSecret() : null);

        if (trimmed.startsWith("{")) {
            JsonNode json = parseJson(trimmed, "Google OAuth token JSON");
            if (hasText(json.path("access_token").asText(null))) {
                accessToken = json.path("access_token").asText().trim();
            }
            if (hasText(json.path("refresh_token").asText(null))) {
                refreshToken = json.path("refresh_token").asText().trim();
            }
            if (hasText(json.path("client_id").asText(null))) {
                effectiveClientId = json.path("client_id").asText().trim();
            }
            if (hasText(json.path("client_secret").asText(null))) {
                effectiveClientSecret = json.path("client_secret").asText().trim();
            }
        } else if (trimmed.startsWith("1//")) {
            refreshToken = trimmed;
        } else {
            accessToken = trimmed;
        }

        if (!hasText(accessToken) && !hasText(refreshToken)) {
            throw new BadRequestException("Google OAuth token could not be parsed. Paste an access token (ya29...) or refresh token (1//...).");
        }

        Instant expiresAt = Instant.now().plusSeconds(3300);
        if (hasText(refreshToken) && !hasText(accessToken)) {
            StoredYoutubeOauth clientHolder = new StoredYoutubeOauth(
                effectiveClientId,
                effectiveClientSecret,
                refreshToken,
                null,
                null,
                null,
                null
            );
            OauthClientPair clientPair = resolveOauthClient(clientHolder);
            String formBody = "client_id=" + urlEncode(clientPair.clientId())
                + "&client_secret=" + urlEncode(clientPair.clientSecret())
                + "&refresh_token=" + urlEncode(refreshToken)
                + "&grant_type=refresh_token";

            HttpRequest tokenRequest = HttpRequest.newBuilder()
                .uri(URI.create(GOOGLE_TOKEN_ENDPOINT))
                .header("Content-Type", "application/x-www-form-urlencoded")
                .timeout(Duration.ofSeconds(12))
                .POST(HttpRequest.BodyPublishers.ofString(formBody))
                .build();
            TransportResponse tokenRes = httpTransport.execute(tokenRequest);
            if (tokenRes.statusCode() < 200 || tokenRes.statusCode() >= 300) {
                throw new BadRequestException(
                    "Google OAuth refresh token was rejected (" + extractGoogleError(tokenRes.body()) + ")."
                );
            }
            JsonNode tokenJson = parseJson(tokenRes.body(), "Google OAuth token exchange");
            accessToken = tokenJson.path("access_token").asText("");
            long expiresIn = tokenJson.path("expires_in").asLong(3500L);
            if (!hasText(accessToken)) {
                throw new BadRequestException("Google did not return a valid access token for your refresh token.");
            }
            expiresAt = Instant.now().plusSeconds(Math.max(60L, expiresIn - 60L));
        }

        ChannelIdentity identity = fetchMineChannelIdentityStrict(accessToken);
        String resolvedChannelUrl = resolveCanonicalChannelUrl(identity);
        String storedRefreshToken = hasText(refreshToken)
            ? refreshToken
            : (existing != null ? existing.refreshToken() : null);

        StoredYoutubeOauth updated = new StoredYoutubeOauth(
            effectiveClientId,
            effectiveClientSecret,
            storedRefreshToken,
            accessToken,
            expiresAt,
            identity.channelId(),
            identity.channelTitle()
        );
        user.setYoutubeOauthChannelTitle(identity.channelTitle());
        if (!hasText(user.getYoutubeChannelUrl()) && hasText(resolvedChannelUrl)) {
            user.setYoutubeChannelUrl(resolvedChannelUrl);
        }
        saveEncryptedOauth(user, updated);
        saveUserAndSync(user);
        log.info("Connected YouTube OAuth account via pasted token");
        return new ConnectedOauthChannel(identity.channelId(), identity.channelTitle(), resolvedChannelUrl);
    }

    @Transactional
    public YoutubeConnectionStatusResponse disconnect(UUID userId) {
        User user = findUser(userId);
        StoredYoutubeOauth stored = decryptOauth(user);
        if (stored != null) {
            String tokenToRevoke = hasText(stored.refreshToken()) ? stored.refreshToken() : stored.accessToken();
            if (hasText(tokenToRevoke)) {
                revokeTokenBestEffort(tokenToRevoke);
            }
        }
        user.setEncryptedYoutubeOauth(null);
        user.setYoutubeOauthIv(null);
        user.setYoutubeOauthChannelTitle(null);
        saveUserAndSync(user);
        log.info("Disconnected YouTube OAuth credentials");
        return getStatus(userId);
    }

    private void revokeTokenBestEffort(String token) {
        try {
            HttpRequest revokeRequest = HttpRequest.newBuilder()
                .uri(URI.create(GOOGLE_REVOKE_ENDPOINT))
                .header("Content-Type", "application/x-www-form-urlencoded")
                .timeout(Duration.ofSeconds(6))
                .POST(HttpRequest.BodyPublishers.ofString("token=" + urlEncode(token)))
                .build();
            httpTransport.execute(revokeRequest);
        } catch (Exception ex) {
            log.debug("Google OAuth token revocation skipped: {}", ex.getClass().getSimpleName());
        }
    }

    @Transactional(readOnly = true)
    public OauthUrlResponse createAuthorizeUrl(UUID userId) {
        User user = findUser(userId);
        StoredYoutubeOauth stored = decryptOauth(user);
        OauthClientPair clientPair = resolveOauthClient(stored);

        String state = UUID.randomUUID().toString();
        storeOauthState(state, userId);

        String url = GOOGLE_AUTH_ENDPOINT
            + "?client_id=" + urlEncode(clientPair.clientId())
            + "&redirect_uri=" + urlEncode(getRedirectUri())
            + "&response_type=code"
            + "&scope=" + urlEncode(YOUTUBE_OAUTH_SCOPES)
            + "&access_type=offline"
            + "&prompt=consent"
            + "&include_granted_scopes=true"
            + "&state=" + urlEncode(state);

        return new OauthUrlResponse(url);
    }

    @Transactional
    public String handleOauthCallback(String code, String state, String errorParam) {
        String frontendBase = getFrontendBaseUrl();
        if (!hasText(state)) {
            return frontendBase + "/youtube-publish?oauthError=" + urlEncode("Missing OAuth state parameter.");
        }

        UUID userId = consumeOauthState(state.trim());
        if (userId == null) {
            return frontendBase + "/youtube-publish?oauthError=" + urlEncode("OAuth session expired. Please try connecting again.");
        }
        if (hasText(errorParam)) {
            return frontendBase + "/youtube-publish?oauthError=" + urlEncode("Google OAuth authorization was declined or failed.");
        }
        if (!hasText(code)) {
            return frontendBase + "/youtube-publish?oauthError=" + urlEncode("Missing OAuth authorization code.");
        }

        try {
            User user = findUser(userId);
            StoredYoutubeOauth existing = decryptOauth(user);
            OauthClientPair clientPair = resolveOauthClient(existing);

            String formBody = "code=" + urlEncode(code.trim())
                + "&client_id=" + urlEncode(clientPair.clientId())
                + "&client_secret=" + urlEncode(clientPair.clientSecret())
                + "&redirect_uri=" + urlEncode(getRedirectUri())
                + "&grant_type=authorization_code";

            HttpRequest tokenRequest = HttpRequest.newBuilder()
                .uri(URI.create(GOOGLE_TOKEN_ENDPOINT))
                .header("Content-Type", "application/x-www-form-urlencoded")
                .timeout(Duration.ofSeconds(15))
                .POST(HttpRequest.BodyPublishers.ofString(formBody))
                .build();

            TransportResponse tokenRes = httpTransport.execute(tokenRequest);
            if (tokenRes.statusCode() < 200 || tokenRes.statusCode() >= 300) {
                return frontendBase + "/youtube-publish?oauthError=" + urlEncode(
                    "YouTube authorization could not be completed. Please reconnect."
                );
            }

            JsonNode tokenJson = parseJson(tokenRes.body(), "Google token response");
            String accessToken = tokenJson.path("access_token").asText("");
            String refreshToken = tokenJson.path("refresh_token").asText("");
            long expiresIn = tokenJson.path("expires_in").asLong(3500L);

            if (!hasText(refreshToken) && existing != null && hasText(existing.refreshToken())) {
                refreshToken = existing.refreshToken();
            }
            if (!hasText(accessToken)) {
                return frontendBase + "/youtube-publish?oauthError=" + urlEncode("Google did not return an access token.");
            }
            if (!hasText(refreshToken)) {
                return frontendBase + "/youtube-publish?oauthError=" + urlEncode(
                    "Google did not return a refresh token. Revoke app access in your Google Account permissions and reconnect."
                );
            }

            ChannelIdentity identity = fetchMineChannelIdentity(accessToken);
            Instant expiresAt = Instant.now().plusSeconds(Math.max(60L, expiresIn - 60L));

            StoredYoutubeOauth updated = new StoredYoutubeOauth(
                existing != null ? existing.clientId() : null,
                existing != null ? existing.clientSecret() : null,
                refreshToken,
                accessToken,
                expiresAt,
                identity.channelId(),
                identity.channelTitle()
            );
            user.setYoutubeOauthChannelTitle(identity.channelTitle());
            saveEncryptedOauth(user, updated);
            saveUserAndSync(user);

            log.info("Connected YouTube OAuth channel");
            return frontendBase + "/youtube-publish?connected=1";
        } catch (Exception ex) {
            log.warn("YouTube OAuth callback failed: {}", ex.getClass().getSimpleName());
            return frontendBase + "/youtube-publish?oauthError="
                + urlEncode("YouTube authorization could not be completed. Please reconnect.");
        }
    }

    /**
     * Enriches a public channel snapshot using YouTube Data API v3 (paginated uploads playlist + batched video stats)
     * and YouTube Analytics API v2 (watch time, avg view duration, subscribers gained) when OAuth is connected.
     */
    @Transactional
    public ChannelSnapshotDto enrichSnapshotWithOauthData(UUID userId, ChannelSnapshotDto publicSnapshot) {
        if (publicSnapshot == null || userId == null) {
            return publicSnapshot;
        }
        User user = userRepository.findById(userId).orElse(null);
        if (user == null) {
            return publicSnapshot;
        }
        StoredYoutubeOauth stored = decryptOauth(user);
        if (stored == null || (!hasText(stored.refreshToken()) && !hasText(stored.accessToken()))) {
            return publicSnapshot;
        }

        try {
            StoredYoutubeOauth oauth = ensureValidAccessToken(user);
            HttpRequest chanReq = HttpRequest.newBuilder()
                .uri(URI.create(YOUTUBE_CHANNELS_ENDPOINT + "?part=snippet,statistics,contentDetails&mine=true"))
                .header("Authorization", "Bearer " + oauth.accessToken())
                .timeout(Duration.ofSeconds(10))
                .GET()
                .build();
            TransportResponse chanRes = httpTransport.execute(chanReq);
            if (chanRes.statusCode() < 200 || chanRes.statusCode() >= 300) {
                return publicSnapshot;
            }

            JsonNode chanItems = parseJson(chanRes.body(), "YouTube channels.list").path("items");
            if (!chanItems.isArray() || chanItems.isEmpty()) {
                return publicSnapshot;
            }
            JsonNode mine = chanItems.get(0);
            String mineChannelId = mine.path("id").asText(null);

            if (hasText(publicSnapshot.channelId()) && hasText(mineChannelId)
                && !publicSnapshot.channelId().equals(mineChannelId)) {
                return publicSnapshot;
            }

            Set<String> knownShortIds = new HashSet<>();
            Set<String> knownBroadcastIds = new HashSet<>();
            List<ChannelVideoDto> publicVideos = publicSnapshot.videos() != null
                ? publicSnapshot.videos()
                : List.of();
            for (ChannelVideoDto pv : publicVideos) {
                if (pv.shortVideo() && hasText(pv.videoId())) {
                    knownShortIds.add(pv.videoId());
                }
                if (pv.liveBroadcast() && hasText(pv.videoId())) {
                    knownBroadcastIds.add(pv.videoId());
                }
            }

            String uploadsPlaylistId = mine.path("contentDetails")
                .path("relatedPlaylists")
                .path("uploads")
                .asText("");
            List<String> uploadVideoIds = fetchAllPublicUploadIds(oauth.accessToken(), uploadsPlaylistId);

            Set<String> candidateIdSet = new java.util.LinkedHashSet<>();
            for (ChannelVideoDto pv : publicVideos) {
                if (hasText(pv.videoId())) {
                    candidateIdSet.add(pv.videoId());
                }
            }
            candidateIdSet.addAll(uploadVideoIds);
            List<String> candidateVideoIds = new ArrayList<>(candidateIdSet);
            if (candidateVideoIds.isEmpty()) {
                return publicSnapshot;
            }

            Set<String> publicStatusVideoIds = new HashSet<>();
            for (int startIdx = 0; startIdx < candidateVideoIds.size(); startIdx += 50) {
                List<String> batch = candidateVideoIds.subList(startIdx, Math.min(startIdx + 50, candidateVideoIds.size()));
                Set<String> requestedBatchIds = new HashSet<>(batch);
                HttpRequest visibilityReq = HttpRequest.newBuilder()
                    .uri(URI.create(YOUTUBE_VIDEOS_ENDPOINT + "?part=status&id=" + urlEncode(String.join(",", batch))))
                    .header("Authorization", "Bearer " + oauth.accessToken())
                    .timeout(Duration.ofSeconds(12))
                    .GET()
                    .build();
                TransportResponse visibilityRes = httpTransport.execute(visibilityReq);
                if (visibilityRes.statusCode() < 200 || visibilityRes.statusCode() >= 300) {
                    if (publicStatusVideoIds.isEmpty()) {
                        return publicSnapshot;
                    }
                    break;
                }

                for (JsonNode video : parseJson(visibilityRes.body(), "videos.list privacy status").path("items")) {
                    String videoId = video.path("id").asText("");
                    if (requestedBatchIds.contains(videoId)
                        && "public".equalsIgnoreCase(video.path("status").path("privacyStatus").asText(""))) {
                        publicStatusVideoIds.add(videoId);
                    }
                }
            }
            List<String> videoIds = candidateVideoIds.stream()
                .filter(publicStatusVideoIds::contains)
                .toList();

            List<ChannelVideoDto> enrichedVideos = new ArrayList<>();
            for (int startIdx = 0; startIdx < videoIds.size(); startIdx += 50) {
                List<String> batch = videoIds.subList(startIdx, Math.min(startIdx + 50, videoIds.size()));
                String idsParam = String.join(",", batch);
                HttpRequest vidsReq = HttpRequest.newBuilder()
                    .uri(URI.create(YOUTUBE_VIDEOS_ENDPOINT + "?part=snippet,statistics,contentDetails,liveStreamingDetails&id=" + urlEncode(idsParam)))
                    .header("Authorization", "Bearer " + oauth.accessToken())
                    .timeout(Duration.ofSeconds(12))
                    .GET()
                    .build();
                TransportResponse vidsRes = httpTransport.execute(vidsReq);
                if (vidsRes.statusCode() < 200 || vidsRes.statusCode() >= 300) {
                    if (enrichedVideos.isEmpty()) {
                        return publicSnapshot;
                    }
                    break;
                }

                for (JsonNode vNode : parseJson(vidsRes.body(), "videos.list").path("items")) {
                    String vid = vNode.path("id").asText("");
                    if (!publicStatusVideoIds.contains(vid)) {
                        continue;
                    }
                    JsonNode snip = vNode.path("snippet");
                    JsonNode stats = vNode.path("statistics");
                    JsonNode details = vNode.path("contentDetails");
                    JsonNode liveDetails = vNode.path("liveStreamingDetails");
                    String liveContent = snip.path("liveBroadcastContent").asText("none");
                    String actualStart = liveDetails.path("actualStartTime").asText("");
                    String actualEnd = liveDetails.path("actualEndTime").asText("");
                    String scheduledStart = liveDetails.path("scheduledStartTime").asText("");
                    long concurrentViewers = liveDetails.path("concurrentViewers").asLong(0L);
                    boolean isBroadcast = knownBroadcastIds.contains(vid)
                        || hasText(actualStart)
                        || hasText(actualEnd)
                        || hasText(scheduledStart)
                        || "live".equalsIgnoreCase(liveContent)
                        || "upcoming".equalsIgnoreCase(liveContent);
                    String liveStatus = "live".equalsIgnoreCase(liveContent)
                        ? "live"
                        : ("upcoming".equalsIgnoreCase(liveContent)
                            ? "upcoming"
                            : (isBroadcast ? "completed" : ""));

                    String title = snip.path("title").asText("");
                    String publishedAt = snip.path("publishedAt").asText("");
                    String desc = snip.path("description").asText("").replaceAll("\\s+", " ");
                    if (desc.length() > 220) {
                        desc = desc.substring(0, 220) + "...";
                    }

                    long views = stats.path("viewCount").asLong(0L);
                    long likes = stats.path("likeCount").asLong(0L);
                    long comments = stats.path("commentCount").asLong(0L);
                    int durationSec = YoutubeIngestionService.parseIsoDurationSeconds(details.path("duration").asText(""));
                    boolean hashtagShort = title.toLowerCase(Locale.ROOT).contains("#short")
                        || desc.toLowerCase(Locale.ROOT).contains("#short");
                    boolean isShort = (durationSec > 0 && durationSec <= 60)
                        || ((durationSec == 0 || durationSec <= 180) && (knownShortIds.contains(vid) || hashtagShort));
                    boolean hasCaptions = "true".equalsIgnoreCase(details.path("caption").asText("false"));

                    String thumbUrl = snip.path("thumbnails").path("high").path("url")
                        .asText("https://i.ytimg.com/vi/" + vid + "/hqdefault.jpg");

                    enrichedVideos.add(new ChannelVideoDto(
                        vid,
                        title,
                        isShort ? "https://www.youtube.com/shorts/" + vid : "https://www.youtube.com/watch?v=" + vid,
                        thumbUrl,
                        publishedAt,
                        views,
                        0.0,
                        likes,
                        desc,
                        isShort,
                        title.length(),
                        durationSec,
                        comments,
                        0.0,
                        0.0,
                        0L,
                        hasCaptions,
                        "",
                        isBroadcast,
                        liveStatus,
                        actualStart,
                        actualEnd,
                        scheduledStart,
                        concurrentViewers
                    ));
                }
            }

            List<String> confirmedPublicVideoIds = enrichedVideos.stream()
                .map(ChannelVideoDto::videoId)
                .toList();
            Map<String, VideoAnalyticsMetrics> analyticsMap =
                fetchPerVideoAnalytics(oauth.accessToken(), confirmedPublicVideoIds);
            boolean analyticsLoaded = !analyticsMap.isEmpty();
            if (analyticsLoaded) {
                List<ChannelVideoDto> analyticsEnrichedVideos = new ArrayList<>(enrichedVideos.size());
                for (ChannelVideoDto video : enrichedVideos) {
                    VideoAnalyticsMetrics metrics = analyticsMap.get(video.videoId());
                    analyticsEnrichedVideos.add(new ChannelVideoDto(
                        video.videoId(),
                        video.title(),
                        video.url(),
                        video.thumbnailUrl(),
                        video.publishedAt(),
                        video.views(),
                        video.ratingAverage(),
                        video.ratingCount(),
                        video.descriptionSnippet(),
                        video.shortVideo(),
                        video.titleLength(),
                        video.durationSeconds(),
                        video.commentsCount(),
                        metrics != null ? metrics.watchTimeMinutes() : 0.0,
                        metrics != null ? metrics.avgViewDurationSeconds() : 0.0,
                        metrics != null ? metrics.subscribersGained() : 0L,
                        video.hasCaptions(),
                        video.transcriptPreview(),
                        video.liveBroadcast(),
                        video.liveBroadcastStatus(),
                        video.actualStartTime(),
                        video.actualEndTime(),
                        video.scheduledStartTime(),
                        video.concurrentViewers()
                    ));
                }
                enrichedVideos = analyticsEnrichedVideos;
            }
            enrichedVideos.sort(Comparator.comparing(
                (ChannelVideoDto v) -> v.publishedAt() != null ? v.publishedAt() : "",
                Comparator.reverseOrder()
            ));

            boolean hiddenSubscribers = mine.path("statistics").path("hiddenSubscriberCount").asBoolean(false);
            String subCountRaw = mine.path("statistics").path("subscriberCount").asText("");
            long channelLifetimeViews = mine.path("statistics").path("viewCount").asLong(0L);
            String subscriberText = hiddenSubscribers
                ? null
                : (hasText(subCountRaw) ? subCountRaw + " subscribers" : publicSnapshot.subscriberText());
            String avatarUrl = mine.path("snippet").path("thumbnails").path("high").path("url")
                .asText(publicSnapshot.avatarUrl());
            String channelDesc = mine.path("snippet").path("description")
                .asText(publicSnapshot.channelDescription());
            String channelTitle = mine.path("snippet").path("title")
                .asText(publicSnapshot.channelTitle());
            RevenueMetrics revenue = fetchEstimatedRevenue(oauth.accessToken());

            return youtubeIngestionService.buildSnapshotStats(
                mineChannelId != null ? mineChannelId : publicSnapshot.channelId(),
                channelTitle,
                publicSnapshot.channelUrl(),
                avatarUrl,
                subscriberText,
                channelDesc,
                enrichedVideos,
                analyticsLoaded || !enrichedVideos.isEmpty(),
                channelLifetimeViews,
                revenue.estimatedRevenueUsd(),
                revenue.synced()
            );
        } catch (Exception ex) {
            log.debug("OAuth channel snapshot enrichment skipped: {}", ex.getClass().getSimpleName());
            return publicSnapshot;
        }
    }

    private List<String> fetchAllPublicUploadIds(String accessToken, String uploadsPlaylistId) {
        if (!hasText(uploadsPlaylistId)) {
            return List.of();
        }
        List<String> uploadIds = new ArrayList<>();
        Set<String> seenTokens = new HashSet<>();
        String pageToken = null;
        int page = 0;

        while (page < MAX_UPLOAD_PLAYLIST_PAGES) {
            String pageParam = hasText(pageToken) ? "&pageToken=" + urlEncode(pageToken) : "";
            String url = YOUTUBE_PLAYLIST_ITEMS_ENDPOINT
                + "?part=contentDetails,status&playlistId=" + urlEncode(uploadsPlaylistId)
                + "&maxResults=50"
                + pageParam;
            HttpRequest req = HttpRequest.newBuilder()
                .uri(URI.create(url))
                .header("Authorization", "Bearer " + accessToken)
                .timeout(Duration.ofSeconds(10))
                .GET()
                .build();
            TransportResponse res = httpTransport.execute(req);
            if (res.statusCode() < 200 || res.statusCode() >= 300) {
                break;
            }
            JsonNode root = parseJson(res.body(), "YouTube playlistItems.list");
            for (JsonNode item : root.path("items")) {
                String privacyStatus = item.path("status").path("privacyStatus").asText("");
                if (hasText(privacyStatus) && !"public".equalsIgnoreCase(privacyStatus)) {
                    continue;
                }
                String vid = item.path("contentDetails").path("videoId").asText("");
                if (hasText(vid)) {
                    uploadIds.add(vid);
                }
            }
            String nextToken = root.path("nextPageToken").asText(null);
            if (!hasText(nextToken) || !seenTokens.add(nextToken)) {
                break;
            }
            pageToken = nextToken;
            page++;
        }
        return uploadIds;
    }

    private Map<String, VideoAnalyticsMetrics> fetchPerVideoAnalytics(
        String accessToken,
        List<String> publicVideoIds
    ) {
        Map<String, VideoAnalyticsMetrics> metrics = new HashMap<>();
        if (publicVideoIds.isEmpty()) {
            return metrics;
        }

        Set<String> allowedVideoIds = new HashSet<>(publicVideoIds);
        LocalDate end = LocalDate.now(ZoneOffset.UTC);
        LocalDate start = LocalDate.of(2015, 1, 1);

        for (int startIdx = 0; startIdx < publicVideoIds.size(); startIdx += 50) {
            List<String> batch = publicVideoIds.subList(startIdx, Math.min(startIdx + 50, publicVideoIds.size()));
            try {
                String url = YOUTUBE_ANALYTICS_ENDPOINT
                    + "?ids=channel==MINE"
                    + "&startDate=" + start
                    + "&endDate=" + end
                    + "&metrics=views,estimatedMinutesWatched,averageViewDuration,subscribersGained"
                    + "&dimensions=video"
                    + "&filters=" + urlEncode("video==" + String.join(",", batch))
                    + "&maxResults=50"
                    + "&sort=-views";

                HttpRequest req = HttpRequest.newBuilder()
                    .uri(URI.create(url))
                    .header("Authorization", "Bearer " + accessToken)
                    .timeout(Duration.ofSeconds(10))
                    .GET()
                    .build();
                TransportResponse res = httpTransport.execute(req);
                if (res.statusCode() >= 200 && res.statusCode() < 300) {
                    JsonNode rows = parseJson(res.body(), "YouTube Analytics reports").path("rows");
                    if (rows.isArray()) {
                        for (JsonNode row : rows) {
                            if (row.isArray() && row.size() >= 5) {
                                String vid = row.get(0).asText("");
                                double watchMin = row.get(2).asDouble(0.0);
                                double avgDur = row.get(3).asDouble(0.0);
                                long subs = row.get(4).asLong(0L);
                                if (allowedVideoIds.contains(vid)) {
                                    metrics.put(vid, new VideoAnalyticsMetrics(watchMin, avgDur, subs));
                                }
                            }
                        }
                    }
                }
            } catch (Exception ex) {
                log.debug("YouTube Analytics API reports batch skipped: {}", ex.getClass().getSimpleName());
            }
        }
        return metrics;
    }

    public List<YoutubeComment> fetchNewPublicComments(UUID userId, Instant after) {
        Instant cutoff = after != null ? after : Instant.now();
        return fetchPublicComments(userId, cutoff, 500, true).stream()
            .sorted(Comparator.comparing(YoutubeComment::publishedAt))
            .toList();
    }

    public List<YoutubeComment> fetchRecentPublicComments(UUID userId, int limit) {
        int clampedLimit = Math.max(1, Math.min(limit, 100));
        int maxCandidates = Math.min(300, Math.max(clampedLimit * 2, 100));
        return fetchPublicComments(userId, null, maxCandidates, false).stream()
            .sorted(Comparator.comparing(YoutubeComment::publishedAt).reversed())
            .limit(clampedLimit)
            .toList();
    }

    private List<YoutubeComment> fetchPublicComments(
        UUID userId,
        Instant cutoff,
        int maxCandidates,
        boolean skipOwnerReplied
    ) {
        User user = findUser(userId);
        StoredYoutubeOauth oauth = ensureValidAccessToken(user);
        String channelId = oauth.channelId();
        if (!hasText(channelId)) {
            channelId = fetchMineChannelIdentity(oauth.accessToken()).channelId();
        }
        if (!hasText(channelId)) {
            throw new AiServiceException(
                HttpStatus.BAD_GATEWAY,
                "YouTube Channel Not Found",
                "Could not identify the connected YouTube channel for comment monitoring."
            );
        }

        List<CommentThreadCandidate> candidates = new ArrayList<>();
        String pageToken = null;
        boolean stopPaging = false;
        do {
            String pageParam = hasText(pageToken) ? "&pageToken=" + urlEncode(pageToken) : "";
            String url = YOUTUBE_COMMENT_THREADS_ENDPOINT
                + "?allThreadsRelatedToChannelId=" + urlEncode(channelId)
                + "&part=snippet,replies&order=time&moderationStatus=published&maxResults=100&textFormat=plainText"
                + pageParam;
            HttpRequest request = HttpRequest.newBuilder()
                .uri(URI.create(url))
                .header("Authorization", "Bearer " + oauth.accessToken())
                .timeout(Duration.ofSeconds(12))
                .GET()
                .build();
            TransportResponse response = httpTransport.execute(request);
            if (response.statusCode() < 200 || response.statusCode() >= 300) {
                throw new AiServiceException(
                    HttpStatus.BAD_GATEWAY,
                    "YouTube Comments Fetch Failed",
                    "YouTube did not allow comment monitoring (HTTP " + response.statusCode() + ")."
                );
            }

            JsonNode root = parseJson(response.body(), "YouTube comment threads");
            JsonNode items = root.path("items");
            if (items.isArray()) {
                for (JsonNode thread : items) {
                    JsonNode topLevelComment = thread.path("snippet").path("topLevelComment");
                    JsonNode commentSnippet = topLevelComment.path("snippet");
                    String commentId = topLevelComment.path("id").asText("");
                    String videoId = thread.path("snippet").path("videoId").asText("");
                    String authorChannelId = commentSnippet.path("authorChannelId").path("value").asText("");
                    Instant publishedAt;
                    try {
                        publishedAt = Instant.parse(commentSnippet.path("publishedAt").asText(""));
                    } catch (Exception ex) {
                        continue;
                    }

                    if (cutoff != null && publishedAt.isBefore(cutoff)) {
                        stopPaging = true;
                        continue;
                    }
                    if (!hasText(commentId)
                        || !hasText(videoId)
                        || !thread.path("snippet").path("canReply").asBoolean(true)
                        || channelId.equals(authorChannelId)) {
                        continue;
                    }

                    boolean alreadyRepliedByOwner = hasOwnerReply(thread.path("replies").path("comments"), channelId);
                    if (skipOwnerReplied && alreadyRepliedByOwner) {
                        continue;
                    }
                    candidates.add(new CommentThreadCandidate(
                        commentId,
                        videoId,
                        publishedAt,
                        topLevelComment,
                        alreadyRepliedByOwner
                    ));
                    if (maxCandidates > 0 && candidates.size() >= maxCandidates) {
                        stopPaging = true;
                        break;
                    }
                }
            }

            if (cutoff == null && candidates.size() >= maxCandidates) {
                stopPaging = true;
            }
            pageToken = root.path("nextPageToken").asText(null);
        } while (!stopPaging && hasText(pageToken));

        if (candidates.isEmpty()) {
            return List.of();
        }

        Set<String> candidateVideoIds = new LinkedHashSet<>();
        candidates.forEach(candidate -> candidateVideoIds.add(candidate.videoId()));
        List<String> videoIds = new ArrayList<>(candidateVideoIds);
        Set<String> publicVideoIds = new HashSet<>();
        Map<String, String> publicVideoTitles = new HashMap<>();
        for (int startIdx = 0; startIdx < videoIds.size(); startIdx += 50) {
            List<String> batch = videoIds.subList(startIdx, Math.min(startIdx + 50, videoIds.size()));
            HttpRequest request = HttpRequest.newBuilder()
                .uri(URI.create(YOUTUBE_VIDEOS_ENDPOINT + "?part=status,snippet&id=" + urlEncode(String.join(",", batch))))
                .header("Authorization", "Bearer " + oauth.accessToken())
                .timeout(Duration.ofSeconds(12))
                .GET()
                .build();
            TransportResponse response = httpTransport.execute(request);
            if (response.statusCode() < 200 || response.statusCode() >= 300) {
                throw new AiServiceException(
                    HttpStatus.BAD_GATEWAY,
                    "YouTube Video Visibility Check Failed",
                    "Could not verify video visibility before processing new comments."
                );
            }
            for (JsonNode video : parseJson(response.body(), "YouTube video visibility").path("items")) {
                String videoId = video.path("id").asText("");
                if (candidateVideoIds.contains(videoId)
                    && "public".equalsIgnoreCase(video.path("status").path("privacyStatus").asText(""))) {
                    publicVideoIds.add(videoId);
                    String title = video.path("snippet").path("title").asText("").trim();
                    if (hasText(title)) {
                        publicVideoTitles.put(videoId, title);
                    }
                }
            }
        }

        return candidates.stream()
            .filter(candidate -> publicVideoIds.contains(candidate.videoId()))
            .map(candidate -> {
                JsonNode commentSnippet = candidate.topLevelComment().path("snippet");
                return new YoutubeComment(
                    candidate.commentId(),
                    candidate.videoId(),
                    publicVideoTitles.getOrDefault(candidate.videoId(), ""),
                    commentSnippet.path("authorDisplayName").asText("").trim(),
                    Math.max(0L, commentSnippet.path("likeCount").asLong(0L)),
                    commentSnippet.path("textOriginal").asText("").trim(),
                    candidate.publishedAt(),
                    candidate.alreadyRepliedByOwner()
                );
            })
            .filter(comment -> hasText(comment.text()))
            .toList();
    }

    private static boolean hasOwnerReply(JsonNode repliesNode, String channelId) {
        if (repliesNode == null || !repliesNode.isArray() || !hasText(channelId)) {
            return false;
        }
        for (JsonNode reply : repliesNode) {
            String replyAuthorChannelId = reply.path("snippet").path("authorChannelId").path("value").asText("");
            if (channelId.equals(replyAuthorChannelId)) {
                return true;
            }
        }
        return false;
    }

    public void postYoutubeCommentReply(UUID userId, String commentId, String replyText) {
        if (!hasText(commentId) || commentId.length() > 255) {
            throw new BadRequestException("Invalid YouTube comment ID");
        }
        if (!hasText(replyText) || replyText.length() > 1000) {
            throw new BadRequestException("Reply must contain 1 to 1000 characters");
        }

        User user = findUser(userId);
        StoredYoutubeOauth oauth = ensureValidAccessToken(user);
        String body = writeJson(Map.of("snippet", Map.of(
            "parentId", commentId,
            "textOriginal", replyText.trim()
        )));
        HttpRequest request = HttpRequest.newBuilder()
            .uri(URI.create(YOUTUBE_COMMENTS_ENDPOINT + "?part=snippet"))
            .header("Authorization", "Bearer " + oauth.accessToken())
            .header("Content-Type", "application/json")
            .timeout(Duration.ofSeconds(12))
            .POST(HttpRequest.BodyPublishers.ofString(body))
            .build();
        TransportResponse response = httpTransport.execute(request);
        if (response.statusCode() < 200 || response.statusCode() >= 300) {
            throw new AiServiceException(
                HttpStatus.BAD_GATEWAY,
                "YouTube Comment Reply Failed",
                "YouTube rejected the automatic comment reply (HTTP " + response.statusCode() + ")."
            );
        }
    }

    private RevenueMetrics fetchEstimatedRevenue(String accessToken) {
        try {
            LocalDate end = LocalDate.now(ZoneOffset.UTC);
            LocalDate start = LocalDate.of(2015, 1, 1);
            String url = YOUTUBE_ANALYTICS_ENDPOINT
                + "?ids=channel==MINE"
                + "&startDate=" + start
                + "&endDate=" + end
                + "&metrics=estimatedRevenue";
            HttpRequest req = HttpRequest.newBuilder()
                .uri(URI.create(url))
                .header("Authorization", "Bearer " + accessToken)
                .timeout(Duration.ofSeconds(8))
                .GET()
                .build();
            TransportResponse res = httpTransport.execute(req);
            if (res.statusCode() >= 200 && res.statusCode() < 300) {
                JsonNode root = parseJson(res.body(), "YouTube Revenue reports");
                JsonNode headers = root.path("columnHeaders");
                int revIdx = 0;
                if (headers.isArray() && !headers.isEmpty()) {
                    revIdx = -1;
                    for (int i = 0; i < headers.size(); i++) {
                        if ("estimatedRevenue".equals(headers.get(i).path("name").asText(""))) {
                            revIdx = i;
                            break;
                        }
                    }
                }
                JsonNode rows = root.path("rows");
                if (revIdx >= 0 && rows.isArray() && !rows.isEmpty()) {
                    JsonNode firstRow = rows.get(0);
                    if (firstRow.isArray() && firstRow.size() > revIdx && firstRow.get(revIdx).isNumber()) {
                        return new RevenueMetrics(firstRow.get(revIdx).asDouble(0.0), true);
                    }
                }
            }
        } catch (Exception ex) {
            log.debug("YouTube Analytics estimatedRevenue skipped: {}", ex.getClass().getSimpleName());
        }
        return new RevenueMetrics(0.0, false);
    }

    @Transactional
    public LiveYoutubeVideoResponse fetchLiveVideoSnippet(String videoId, UUID userId) {
        validateVideoId(videoId);
        User user = findUser(userId);
        StoredYoutubeOauth oauth = ensureValidAccessToken(user);
        return queryVideoSnippet(videoId.trim(), oauth.accessToken());
    }

    @Transactional
    public UpdateYoutubeVideoResponse updateYoutubeVideo(
        String videoId,
        UpdateYoutubeVideoRequest request,
        UUID userId
    ) {
        validateVideoId(videoId);
        String cleanVideoId = videoId.trim();

        User user = findUser(userId);
        StoredYoutubeOauth oauth = ensureValidAccessToken(user);

        LiveYoutubeVideoResponse current = queryVideoSnippet(cleanVideoId, oauth.accessToken());
        return executeVideoMetadataUpdate(
            userId,
            oauth,
            cleanVideoId,
            current,
            request.title(),
            request.description(),
            request.tags(),
            request.categoryId(),
            "METADATA_UPDATE"
        );
    }

    @Transactional
    public UpdateYoutubeVideoResponse rollbackRevision(
        String videoId,
        UUID revisionId,
        UUID userId
    ) {
        validateVideoId(videoId);
        String cleanVideoId = videoId.trim();
        VideoPublishRevision rev = revisionRepository.findByIdAndUserId(revisionId, userId)
            .orElseThrow(() -> new ResourceNotFoundException("Publish revision not found"));
        if (!cleanVideoId.equals(rev.getVideoId())) {
            throw new BadRequestException("Revision does not belong to video " + cleanVideoId);
        }
        if (!hasText(rev.getPreviousTitle())) {
            throw new BadRequestException("This revision does not contain restorable text metadata");
        }

        User user = findUser(userId);
        StoredYoutubeOauth oauth = ensureValidAccessToken(user);
        LiveYoutubeVideoResponse current = queryVideoSnippet(cleanVideoId, oauth.accessToken());
        List<String> prevTags = readJsonTags(rev.getPreviousTagsJson());

        return executeVideoMetadataUpdate(
            userId,
            oauth,
            cleanVideoId,
            current,
            rev.getPreviousTitle(),
            rev.getPreviousDescription() != null ? rev.getPreviousDescription() : "",
            prevTags,
            rev.getPreviousCategoryId(),
            "ROLLBACK"
        );
    }

    @Transactional
    public ThumbnailUploadResponse uploadThumbnail(
        String videoId,
        ThumbnailUploadRequest request,
        UUID userId
    ) {
        validateVideoId(videoId);
        String cleanVideoId = videoId.trim();
        ParsedImageData decoded = decodeDataUrl(request.imageDataUrl());
        if (decoded.bytes().length > MAX_THUMBNAIL_BYTES) {
            throw new BadRequestException("Thumbnail image exceeds YouTube's 2MB upload limit");
        }

        User user = findUser(userId);
        StoredYoutubeOauth oauth = ensureValidAccessToken(user);
        LiveYoutubeVideoResponse current = queryVideoSnippet(cleanVideoId, oauth.accessToken());

        HttpRequest uploadReq = HttpRequest.newBuilder()
            .uri(URI.create(YOUTUBE_THUMBNAIL_UPLOAD_ENDPOINT + "?videoId=" + urlEncode(cleanVideoId) + "&uploadType=media"))
            .header("Authorization", "Bearer " + oauth.accessToken())
            .header("Content-Type", decoded.mimeType())
            .timeout(Duration.ofSeconds(20))
            .POST(HttpRequest.BodyPublishers.ofByteArray(decoded.bytes()))
            .build();

        TransportResponse res = httpTransport.execute(uploadReq);
        if (res.statusCode() < 200 || res.statusCode() >= 300) {
            throw new AiServiceException(
                HttpStatus.BAD_GATEWAY,
                "YouTube Thumbnail Upload Failed",
                "YouTube API rejected the thumbnail upload (" + res.statusCode() + "): " + extractGoogleError(res.body())
            );
        }

        VideoPublishRevision rev = saveRevisionAndSync(VideoPublishRevision.builder()
            .userId(userId)
            .videoId(cleanVideoId)
            .actionType("THUMBNAIL_UPDATE")
            .previousTitle(current.title())
            .newTitle(current.title() + " [Thumbnail Updated]")
            .viewsBefore(current.views())
            .likesBefore(current.likes())
            .viewsLatest(current.views())
            .likesLatest(current.likes())
            .build());

        log.info("Uploaded custom thumbnail for YouTube video");
        return new ThumbnailUploadResponse(
            cleanVideoId,
            Instant.now(),
            "https://studio.youtube.com/video/" + cleanVideoId + "/edit",
            rev.getId()
        );
    }

    @Transactional
    public UploadedYoutubeVideoResult uploadShortVideo(
        UUID userId,
        String title,
        String description,
        List<String> tags,
        String privacyStatus,
        byte[] videoBytes,
        String contentType
    ) {
        return uploadShortVideo(userId, title, description, tags, privacyStatus, videoBytes, contentType, ignored -> {});
    }

    public UploadedYoutubeVideoResult uploadShortVideo(
        UUID userId,
        String title,
        String description,
        List<String> tags,
        String privacyStatus,
        byte[] videoBytes,
        String contentType,
        IntConsumer uploadProgress
    ) {
        if (videoBytes == null || videoBytes.length == 0) {
            throw new BadRequestException("Short video file is empty");
        }
        if (videoBytes.length > MAX_SHORT_VIDEO_BYTES) {
            throw new BadRequestException("Short video exceeds 100MB upload limit");
        }
        String normalizedPrivacy = switch (privacyStatus != null ? privacyStatus.trim().toLowerCase(Locale.ROOT) : "public") {
            case "public", "unlisted", "private" -> privacyStatus.trim().toLowerCase(Locale.ROOT);
            default -> throw new BadRequestException("Invalid privacy status. Use public, unlisted, or private");
        };
        String safeMime = (hasText(contentType) && contentType.startsWith("video/")) ? contentType.trim() : "video/mp4";

        User user = findUser(userId);
        StoredYoutubeOauth oauth = ensureValidAccessToken(user);

        String safeTitle = hasText(title) ? title.trim() : "New YouTube Short";
        if (safeTitle.length() > 100) {
            safeTitle = safeTitle.substring(0, 100);
        }
        String safeDesc = hasText(description) ? description.trim() : safeTitle + " #shorts";
        if (!safeDesc.toLowerCase(Locale.ROOT).contains("#short")) {
            safeDesc = safeDesc + " #shorts";
        }
        List<String> cleanTags = tags == null ? List.of("shorts") : tags.stream()
            .filter(YoutubePublishService::hasText)
            .map(String::trim)
            .distinct()
            .limit(15)
            .toList();

        Map<String, Object> snippet = new LinkedHashMap<>();
        snippet.put("title", safeTitle);
        snippet.put("description", safeDesc);
        snippet.put("tags", cleanTags);
        snippet.put("categoryId", "20");

        Map<String, Object> status = new LinkedHashMap<>();
        status.put("privacyStatus", normalizedPrivacy);
        status.put("selfDeclaredMadeForKids", false);

        Map<String, Object> metadata = new LinkedHashMap<>();
        metadata.put("snippet", snippet);
        metadata.put("status", status);

        String metadataJson = writeJson(metadata);
        String boundary = "studiopulse_short_" + UUID.randomUUID().toString().replace("-", "");
        byte[] multipartBody = buildMultipartRelatedBody(boundary, metadataJson, videoBytes, safeMime);

        HttpRequest uploadReq = HttpRequest.newBuilder()
            .uri(URI.create(YOUTUBE_VIDEO_UPLOAD_ENDPOINT + "?uploadType=multipart&part=snippet,status"))
            .header("Authorization", "Bearer " + oauth.accessToken())
            .header("Content-Type", "multipart/related; boundary=" + boundary)
            .timeout(Duration.ofSeconds(90))
            .POST(progressTrackingPublisher(multipartBody, uploadProgress))
            .build();

        TransportResponse res = httpTransport.execute(uploadReq);
        if (res.statusCode() < 200 || res.statusCode() >= 300) {
            throw new AiServiceException(
                HttpStatus.BAD_GATEWAY,
                "YouTube Short Upload Failed",
                "YouTube API rejected the Short upload (" + res.statusCode() + "): " + extractGoogleError(res.body())
            );
        }

        JsonNode root = parseJson(res.body(), "YouTube videos.insert response");
        String uploadedId = root.path("id").asText("");
        if (!hasText(uploadedId)) {
            throw new AiServiceException(
                HttpStatus.BAD_GATEWAY,
                "YouTube Short Upload Incomplete",
                "YouTube API did not return a video ID for the uploaded Short."
            );
        }
        uploadProgress.accept(100);

        revisionRepository.save(VideoPublishRevision.builder()
            .userId(userId)
            .videoId(uploadedId)
            .actionType("SHORT_UPLOAD")
            .newTitle(safeTitle)
            .newDescription(safeDesc)
            .newCategoryId("20")
            .build());

        log.info("Uploaded new YouTube Short");
        return new UploadedYoutubeVideoResult(
            uploadedId,
            "https://www.youtube.com/shorts/" + uploadedId,
            "https://studio.youtube.com/video/" + uploadedId + "/edit"
        );
    }

    static HttpRequest.BodyPublisher progressTrackingPublisher(byte[] body, IntConsumer onProgress) {
        HttpRequest.BodyPublisher delegate = HttpRequest.BodyPublishers.ofByteArray(body);
        long contentLength = delegate.contentLength();
        AtomicLong emittedBytes = new AtomicLong();

        return new HttpRequest.BodyPublisher() {
            @Override
            public long contentLength() {
                return contentLength;
            }

            @Override
            public void subscribe(Flow.Subscriber<? super ByteBuffer> downstream) {
                delegate.subscribe(new Flow.Subscriber<>() {
                    @Override
                    public void onSubscribe(Flow.Subscription subscription) {
                        downstream.onSubscribe(subscription);
                    }

                    @Override
                    public void onNext(ByteBuffer buffer) {
                        int chunkBytes = buffer.remaining();
                        downstream.onNext(buffer);
                        long sent = emittedBytes.addAndGet(chunkBytes);
                        int percent = (int) Math.min(99, sent * 100 / contentLength);
                        onProgress.accept(percent);
                    }

                    @Override
                    public void onError(Throwable error) {
                        downstream.onError(error);
                    }

                    @Override
                    public void onComplete() {
                        downstream.onComplete();
                    }
                });
            }
        };
    }

    private static byte[] buildMultipartRelatedBody(
        String boundary,
        String metadataJson,
        byte[] videoBytes,
        String videoMimeType
    ) {
        try {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            String header = "--" + boundary + "\r\n"
                + "Content-Type: application/json; charset=UTF-8\r\n\r\n"
                + metadataJson + "\r\n"
                + "--" + boundary + "\r\n"
                + "Content-Type: " + videoMimeType + "\r\n"
                + "Content-Transfer-Encoding: binary\r\n\r\n";
            out.write(header.getBytes(StandardCharsets.UTF_8));
            out.write(videoBytes);
            out.write(("\r\n--" + boundary + "--\r\n").getBytes(StandardCharsets.UTF_8));
            return out.toByteArray();
        } catch (IOException ex) {
            throw new IllegalStateException("Failed to build YouTube multipart upload payload", ex);
        }
    }

    @Transactional(readOnly = true)
    public List<VideoRevisionResponse> listRevisions(UUID userId) {
        return revisionRepository.findTop25ByUserIdOrderByCreatedAtDesc(userId).stream()
            .map(YoutubePublishService::toRevisionResponse)
            .toList();
    }

    @Transactional
    public VideoRevisionResponse refreshRevisionImpact(UUID revisionId, UUID userId) {
        VideoPublishRevision rev = revisionRepository.findByIdAndUserId(revisionId, userId)
            .orElseThrow(() -> new ResourceNotFoundException("Publish revision not found"));
        User user = findUser(userId);
        StoredYoutubeOauth oauth = ensureValidAccessToken(user);
        LiveYoutubeVideoResponse live = queryVideoSnippet(rev.getVideoId(), oauth.accessToken());

        rev.setViewsLatest(live.views());
        rev.setLikesLatest(live.likes());
        rev.setMetricsUpdatedAt(Instant.now());
        saveRevisionAndSync(rev);

        return toRevisionResponse(rev);
    }

    private UpdateYoutubeVideoResponse executeVideoMetadataUpdate(
        UUID userId,
        StoredYoutubeOauth oauth,
        String cleanVideoId,
        LiveYoutubeVideoResponse current,
        String rawTitle,
        String rawDescription,
        List<String> rawTags,
        String requestedCategoryId,
        String actionType
    ) {
        String resolvedCategoryId = hasText(requestedCategoryId)
            ? requestedCategoryId.trim()
            : (hasText(current.categoryId()) ? current.categoryId() : "20");

        String cleanTitle = rawTitle.trim();
        if (cleanTitle.length() > 100) {
            cleanTitle = cleanTitle.substring(0, 100);
        }

        String cleanDescription = rawDescription != null ? rawDescription.trim() : "";
        if (cleanDescription.length() > 5000) {
            cleanDescription = cleanDescription.substring(0, 5000);
        }

        List<String> sanitizedTags = sanitizeTags(rawTags);
        Map<String, Object> body = buildUpdatePayload(
            cleanVideoId,
            cleanTitle,
            cleanDescription,
            sanitizedTags,
            resolvedCategoryId,
            current.defaultLanguage()
        );

        String jsonBody = writeJson(body);
        HttpRequest putRequest = HttpRequest.newBuilder()
            .uri(URI.create(YOUTUBE_VIDEOS_ENDPOINT + "?part=snippet"))
            .header("Authorization", "Bearer " + oauth.accessToken())
            .header("Content-Type", "application/json")
            .timeout(Duration.ofSeconds(15))
            .PUT(HttpRequest.BodyPublishers.ofString(jsonBody))
            .build();

        TransportResponse response = httpTransport.execute(putRequest);
        if (response.statusCode() < 200 || response.statusCode() >= 300) {
            throw new AiServiceException(
                HttpStatus.BAD_GATEWAY,
                "YouTube Update Failed",
                "YouTube API rejected the update (" + response.statusCode() + "): " + extractGoogleError(response.body())
            );
        }

        JsonNode updatedRoot = parseJson(response.body(), "YouTube videos.update response");
        JsonNode snippet = updatedRoot.path("snippet");
        List<String> returnedTags = readStringArray(snippet.path("tags"));
        List<String> finalTags = returnedTags.isEmpty() ? sanitizedTags : returnedTags;

        VideoPublishRevision rev = saveRevisionAndSync(VideoPublishRevision.builder()
            .userId(userId)
            .videoId(cleanVideoId)
            .actionType(actionType)
            .previousTitle(current.title())
            .previousDescription(current.description())
            .previousTagsJson(writeJson(current.tags()))
            .previousCategoryId(current.categoryId())
            .newTitle(snippet.path("title").asText(cleanTitle))
            .newDescription(snippet.path("description").asText(cleanDescription))
            .newTagsJson(writeJson(finalTags))
            .newCategoryId(snippet.path("categoryId").asText(resolvedCategoryId))
            .viewsBefore(current.views())
            .likesBefore(current.likes())
            .viewsLatest(current.views())
            .likesLatest(current.likes())
            .build());

        log.info("Updated live YouTube video");

        return new UpdateYoutubeVideoResponse(
            updatedRoot.path("id").asText(cleanVideoId),
            snippet.path("title").asText(cleanTitle),
            snippet.path("description").asText(cleanDescription),
            finalTags,
            snippet.path("categoryId").asText(resolvedCategoryId),
            Instant.now(),
            "https://studio.youtube.com/video/" + cleanVideoId + "/edit",
            "https://www.youtube.com/watch?v=" + cleanVideoId,
            rev.getId()
        );
    }

    private static VideoRevisionResponse toRevisionResponse(VideoPublishRevision r) {
        long vb = r.getViewsBefore() != null ? r.getViewsBefore() : 0L;
        long lb = r.getLikesBefore() != null ? r.getLikesBefore() : 0L;
        long vl = r.getViewsLatest() != null ? r.getViewsLatest() : 0L;
        long ll = r.getLikesLatest() != null ? r.getLikesLatest() : 0L;
        boolean canRollback = !"THUMBNAIL_UPDATE".equals(r.getActionType()) && hasText(r.getPreviousTitle());

        return new VideoRevisionResponse(
            r.getId(),
            r.getVideoId(),
            r.getActionType(),
            r.getPreviousTitle(),
            r.getNewTitle(),
            vb,
            lb,
            vl,
            ll,
            vl - vb,
            ll - lb,
            canRollback,
            r.getCreatedAt(),
            r.getMetricsUpdatedAt()
        );
    }

    private record ParsedImageData(String mimeType, byte[] bytes) {}

    private static ParsedImageData decodeDataUrl(String raw) {
        if (!hasText(raw)) {
            throw new BadRequestException("Thumbnail image payload is empty");
        }
        String trimmed = raw.trim();
        if (!trimmed.startsWith("data:image/")) {
            throw new BadRequestException("Expected data:image/png or data:image/jpeg base64 data URL");
        }
        int comma = trimmed.indexOf(',');
        if (comma < 0) {
            throw new BadRequestException("Malformed image data URL");
        }
        String header = trimmed.substring(5, comma);
        String mimeType = header.split(";")[0].toLowerCase(Locale.ROOT);
        if (!"image/png".equals(mimeType) && !"image/jpeg".equals(mimeType)) {
            throw new BadRequestException("YouTube thumbnails must be PNG or JPEG");
        }
        String encodedPayload = trimmed.substring(comma + 1);
        if (encodedPayload.length() > (UploadSecurityValidator.MAX_THUMBNAIL_BYTES * 4L / 3L) + 16) {
            throw new BadRequestException("Uploaded thumbnail exceeds 2 MB limit");
        }
        try {
            byte[] bytes = Base64.getDecoder().decode(encodedPayload);
            String verifiedMime = UploadSecurityValidator.validateImagePayload(
                bytes,
                mimeType,
                UploadSecurityValidator.MAX_THUMBNAIL_BYTES,
                false
            );
            return new ParsedImageData(verifiedMime, bytes);
        } catch (IllegalArgumentException ex) {
            throw new BadRequestException("Invalid base64 image payload");
        }
    }

    static List<String> sanitizeTags(List<String> rawTags) {
        if (rawTags == null || rawTags.isEmpty()) {
            return List.of();
        }
        Set<String> seenLower = new LinkedHashSet<>();
        List<String> cleaned = new ArrayList<>();
        int totalChars = 0;

        for (String tag : rawTags) {
            if (tag == null) continue;
            String normalized = tag.trim().replaceAll("^#+", "").replaceAll("[<>]", "");
            if (normalized.isBlank()) continue;
            if (normalized.length() > 60) {
                normalized = normalized.substring(0, 60).trim();
            }
            String key = normalized.toLowerCase(Locale.ROOT);
            if (seenLower.contains(key)) continue;

            int projected = totalChars + (cleaned.isEmpty() ? 0 : 1) + normalized.length();
            if (projected > 470) break;

            seenLower.add(key);
            cleaned.add(normalized);
            totalChars = projected;
        }
        return cleaned;
    }

    static Map<String, Object> buildUpdatePayload(
        String videoId,
        String title,
        String description,
        List<String> tags,
        String categoryId,
        String defaultLanguage
    ) {
        Map<String, Object> snippet = new LinkedHashMap<>();
        snippet.put("title", title);
        snippet.put("description", description);
        snippet.put("categoryId", categoryId);
        if (tags != null && !tags.isEmpty()) {
            snippet.put("tags", tags);
        }
        if (hasText(defaultLanguage)) {
            snippet.put("defaultLanguage", defaultLanguage.trim());
        }

        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("id", videoId);
        payload.put("snippet", snippet);
        return payload;
    }

    private LiveYoutubeVideoResponse queryVideoSnippet(String videoId, String accessToken) {
        String url = YOUTUBE_VIDEOS_ENDPOINT
            + "?part=snippet,status,statistics&id=" + urlEncode(videoId);

        HttpRequest getRequest = HttpRequest.newBuilder()
            .uri(URI.create(url))
            .header("Authorization", "Bearer " + accessToken)
            .timeout(Duration.ofSeconds(12))
            .GET()
            .build();

        TransportResponse response = httpTransport.execute(getRequest);
        if (response.statusCode() < 200 || response.statusCode() >= 300) {
            throw new AiServiceException(
                HttpStatus.BAD_GATEWAY,
                "YouTube Fetch Failed",
                "Failed to fetch live YouTube video details (" + response.statusCode() + "): " + extractGoogleError(response.body())
            );
        }

        JsonNode root = parseJson(response.body(), "YouTube videos.list response");
        JsonNode items = root.path("items");
        if (!items.isArray() || items.isEmpty()) {
            throw new ResourceNotFoundException("Video ID '" + videoId + "' was not found on YouTube.");
        }

        JsonNode item = items.get(0);
        JsonNode snippet = item.path("snippet");
        JsonNode status = item.path("status");
        JsonNode stats = item.path("statistics");

        return new LiveYoutubeVideoResponse(
            item.path("id").asText(videoId),
            snippet.path("title").asText(""),
            snippet.path("description").asText(""),
            readStringArray(snippet.path("tags")),
            snippet.path("categoryId").asText("20"),
            snippet.path("defaultLanguage").asText(null),
            status.path("privacyStatus").asText("unknown"),
            stats.path("viewCount").asLong(0L),
            stats.path("likeCount").asLong(0L)
        );
    }

    private StoredYoutubeOauth ensureValidAccessToken(User user) {
        StoredYoutubeOauth stored = decryptOauth(user);
        if (stored == null || (!hasText(stored.refreshToken()) && !hasText(stored.accessToken()))) {
            throw new BadRequestException(
                "YouTube account is not connected yet. Connect your YouTube channel via OAuth in the Direct Publish (Beta) tab first."
            );
        }

        if (hasText(stored.accessToken())
            && (stored.expiresAt() == null || stored.expiresAt().isAfter(Instant.now().plusSeconds(30)))) {
            return stored;
        }

        if (!hasText(stored.refreshToken())) {
            throw new AiServiceException(
                HttpStatus.BAD_GATEWAY,
                "YouTube Session Expired",
                "Your Google OAuth access token has expired. Connect via OAuth or paste a fresh token in Direct Publish (Beta)."
            );
        }

        OauthClientPair clientPair = resolveOauthClient(stored);
        String formBody = "client_id=" + urlEncode(clientPair.clientId())
            + "&client_secret=" + urlEncode(clientPair.clientSecret())
            + "&refresh_token=" + urlEncode(stored.refreshToken())
            + "&grant_type=refresh_token";

        HttpRequest refreshRequest = HttpRequest.newBuilder()
            .uri(URI.create(GOOGLE_TOKEN_ENDPOINT))
            .header("Content-Type", "application/x-www-form-urlencoded")
            .timeout(Duration.ofSeconds(12))
            .POST(HttpRequest.BodyPublishers.ofString(formBody))
            .build();

        TransportResponse refreshResponse = httpTransport.execute(refreshRequest);
        if (refreshResponse.statusCode() < 200 || refreshResponse.statusCode() >= 300) {
            throw new AiServiceException(
                HttpStatus.BAD_GATEWAY,
                "YouTube Session Expired",
                "Unable to refresh your Google OAuth token (" + extractGoogleError(refreshResponse.body()) + "). Please reconnect YouTube."
            );
        }

        JsonNode json = parseJson(refreshResponse.body(), "Google token refresh response");
        String newAccessToken = json.path("access_token").asText("");
        long expiresIn = json.path("expires_in").asLong(3500L);
        if (!hasText(newAccessToken)) {
            throw new AiServiceException(
                HttpStatus.BAD_GATEWAY,
                "YouTube Session Expired",
                "Google did not return a refreshed access token. Please reconnect YouTube."
            );
        }

        StoredYoutubeOauth refreshed = new StoredYoutubeOauth(
            stored.clientId(),
            stored.clientSecret(),
            stored.refreshToken(),
            newAccessToken,
            Instant.now().plusSeconds(Math.max(60L, expiresIn - 60L)),
            stored.channelId(),
            stored.channelTitle()
        );
        saveEncryptedOauth(user, refreshed);
        userRepository.save(user);
        return refreshed;
    }

    private record ChannelIdentity(String channelId, String channelTitle, String customUrl) {}

    private ChannelIdentity fetchMineChannelIdentityStrict(String accessToken) {
        HttpRequest request = HttpRequest.newBuilder()
            .uri(URI.create(YOUTUBE_CHANNELS_ENDPOINT + "?part=snippet&mine=true"))
            .header("Authorization", "Bearer " + accessToken)
            .timeout(Duration.ofSeconds(10))
            .GET()
            .build();

        TransportResponse response = httpTransport.execute(request);
        if (response.statusCode() < 200 || response.statusCode() >= 300) {
            throw new BadRequestException(
                "Google OAuth token could not verify your YouTube channel ("
                    + extractGoogleError(response.body())
                    + "). Ensure the token includes youtube.force-ssl scope."
            );
        }

        JsonNode root = parseJson(response.body(), "YouTube channels.list response");
        JsonNode items = root.path("items");
        if (!items.isArray() || items.isEmpty()) {
            throw new BadRequestException("No YouTube channel is associated with this Google OAuth token.");
        }

        JsonNode first = items.get(0);
        return new ChannelIdentity(
            first.path("id").asText(null),
            first.path("snippet").path("title").asText("Connected YouTube Channel"),
            first.path("snippet").path("customUrl").asText(null)
        );
    }

    private String resolveCanonicalChannelUrl(ChannelIdentity identity) {
        if (identity == null) return null;
        if (hasText(identity.customUrl())) {
            String handle = identity.customUrl().trim();
            return "https://www.youtube.com/" + (handle.startsWith("@") ? handle : "@" + handle);
        }
        if (hasText(identity.channelId())) {
            return "https://www.youtube.com/channel/" + identity.channelId().trim();
        }
        return null;
    }

    private ChannelIdentity fetchMineChannelIdentity(String accessToken) {
        try {
            HttpRequest request = HttpRequest.newBuilder()
                .uri(URI.create(YOUTUBE_CHANNELS_ENDPOINT + "?part=snippet&mine=true"))
                .header("Authorization", "Bearer " + accessToken)
                .timeout(Duration.ofSeconds(10))
                .GET()
                .build();

            TransportResponse response = httpTransport.execute(request);
            if (response.statusCode() >= 200 && response.statusCode() < 300) {
                JsonNode root = parseJson(response.body(), "YouTube channels.list response");
                JsonNode items = root.path("items");
                if (items.isArray() && !items.isEmpty()) {
                    JsonNode first = items.get(0);
                    return new ChannelIdentity(
                        first.path("id").asText(null),
                        first.path("snippet").path("title").asText("Connected YouTube Channel"),
                        first.path("snippet").path("customUrl").asText(null)
                    );
                }
            }
        } catch (Exception ex) {
            log.debug("Unable to resolve YouTube channel title on callback: {}", ex.getClass().getSimpleName());
        }
        return new ChannelIdentity(null, "Connected YouTube Channel", null);
    }

    private OauthClientPair resolveOauthClient(StoredYoutubeOauth stored) {
        if (stored != null && hasText(stored.clientId()) && hasText(stored.clientSecret())) {
            return new OauthClientPair(stored.clientId().trim(), stored.clientSecret().trim());
        }
        if (hasServerOauthCredentials()) {
            return new OauthClientPair(
                appProperties.getYoutubeOauth().getClientId().trim(),
                appProperties.getYoutubeOauth().getClientSecret().trim()
            );
        }
        throw new BadRequestException(
            "Google OAuth Client ID and Client Secret are not configured yet. Add your Google Cloud OAuth credentials in the Direct Publish (Beta) tab."
        );
    }

    private boolean hasServerOauthCredentials() {
        return appProperties.getYoutubeOauth() != null
            && hasText(appProperties.getYoutubeOauth().getClientId())
            && hasText(appProperties.getYoutubeOauth().getClientSecret());
    }

    private String getRedirectUri() {
        return appProperties.getYoutubeOauth() != null && hasText(appProperties.getYoutubeOauth().getRedirectUri())
            ? appProperties.getYoutubeOauth().getRedirectUri().trim()
            : "http://localhost:8080/api/youtube/oauth/callback";
    }

    private String getFrontendBaseUrl() {
        String raw = appProperties.getYoutubeOauth() != null && hasText(appProperties.getYoutubeOauth().getFrontendUrl())
            ? appProperties.getYoutubeOauth().getFrontendUrl().trim()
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
                log.warn("Redis unavailable for YouTube OAuth state, using local fallback");
            }
        }
        if (!savedInRedis) {
            localStateFallback.put(state, new LocalStateEntry(userId, Instant.now().plus(STATE_TTL)));
        }
    }

    private UUID consumeOauthState(String state) {
        if (redisTemplate != null) {
            try {
                String key = OAUTH_STATE_PREFIX + state;
                String raw = redisTemplate.opsForValue().getAndDelete(key);
                if (hasText(raw)) {
                    return UUID.fromString(raw);
                }
            } catch (Exception ex) {
                log.warn("Redis state lookup failed, checking local fallback");
            }
        }
        LocalStateEntry local = localStateFallback.remove(state);
        if (local != null && local.expiresAt().isAfter(Instant.now())) {
            return local.userId();
        }
        return null;
    }

    private StoredYoutubeOauth decryptOauth(User user) {
        if (!hasText(user.getEncryptedYoutubeOauth()) || !hasText(user.getYoutubeOauthIv())) {
            return null;
        }
        String json = encryptionService.decrypt(user.getEncryptedYoutubeOauth(), user.getYoutubeOauthIv());
        return parseJson(json, StoredYoutubeOauth.class);
    }

    private void saveEncryptedOauth(User user, StoredYoutubeOauth oauth) {
        EncryptedPayload payload = encryptionService.encrypt(writeJson(oauth));
        user.setEncryptedYoutubeOauth(payload.cipherText());
        user.setYoutubeOauthIv(payload.iv());
    }

    private User findUser(UUID userId) {
        return userRepository.findById(userId)
            .orElseThrow(() -> new ResourceNotFoundException("User account not found"));
    }

    private List<String> readJsonTags(String json) {
        if (!hasText(json)) return List.of();
        try {
            return objectMapper.readValue(json, new TypeReference<List<String>>() {});
        } catch (Exception ex) {
            return List.of();
        }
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

    private <T> T parseJson(String body, Class<T> type) {
        try {
            return objectMapper.readValue(body, type);
        } catch (JsonProcessingException ex) {
            throw new IllegalStateException("Failed to deserialize encrypted YouTube OAuth state", ex);
        }
    }

    private String writeJson(Object value) {
        try {
            return objectMapper.writeValueAsString(value);
        } catch (JsonProcessingException ex) {
            throw new IllegalStateException("Failed to serialize YouTube payload", ex);
        }
    }

    private List<String> readStringArray(JsonNode node) {
        if (node == null || !node.isArray()) {
            return List.of();
        }
        List<String> list = new ArrayList<>();
        node.forEach(item -> {
            if (item != null && !item.asText("").isBlank()) {
                list.add(item.asText());
            }
        });
        return list;
    }

    private String extractGoogleError(String body) {
        if (!hasText(body)) {
            return "Empty upstream error response";
        }
        try {
            JsonNode root = objectMapper.readTree(body);
            if (root.has("error_description")) {
                return root.get("error_description").asText();
            }
            if (root.has("error")) {
                JsonNode err = root.get("error");
                if (err.isObject() && err.has("message")) {
                    return err.get("message").asText();
                }
                return err.asText();
            }
        } catch (Exception ignored) {
            // Fall through
        }
        return body.length() > 220 ? body.substring(0, 220) : body;
    }

    private static void validateVideoId(String videoId) {
        if (videoId == null || !videoId.trim().matches("^[A-Za-z0-9_-]{6,15}$")) {
            throw new BadRequestException("Invalid YouTube video ID");
        }
    }

    private static String maskClientId(String clientId) {
        String trimmed = clientId.trim();
        if (trimmed.length() <= 10) {
            return "..." + trimmed;
        }
        return trimmed.substring(0, 6) + "..." + trimmed.substring(trimmed.length() - 8);
    }

    private static String urlEncode(String val) {
        return URLEncoder.encode(val != null ? val : "", StandardCharsets.UTF_8);
    }

    private static boolean hasText(String s) {
        return s != null && !s.isBlank();
    }

    static final class JavaHttpTransport implements HttpTransport {
        private final HttpClient client = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(10))
            .followRedirects(HttpClient.Redirect.NEVER)
            .build();

        @Override
        public TransportResponse execute(HttpRequest request) {
            try {
                HttpResponse<String> response = client.send(request, HttpResponse.BodyHandlers.ofString());
                return new TransportResponse(response.statusCode(), response.body());
            } catch (Exception ex) {
                throw new AiServiceException(
                    HttpStatus.BAD_GATEWAY,
                    "YouTube Network Error",
                    "Failed to contact external OAuth/video API (" + ex.getClass().getSimpleName() + ")",
                    ex
                );
            }
        }
    }
}
