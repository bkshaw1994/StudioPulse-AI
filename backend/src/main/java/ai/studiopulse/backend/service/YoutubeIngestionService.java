package ai.studiopulse.backend.service;

import ai.studiopulse.backend.dto.GenerationDtos.ChannelSnapshotDto;
import ai.studiopulse.backend.dto.GenerationDtos.ChannelVideoDto;
import ai.studiopulse.backend.exception.BadRequestException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.w3c.dom.Document;
import org.w3c.dom.Element;
import org.w3c.dom.NodeList;

import javax.xml.parsers.DocumentBuilderFactory;
import java.io.ByteArrayInputStream;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.Executors;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

@Slf4j
@Service
public class YoutubeIngestionService {

    private static final Pattern YOUTUBE_URL_PATTERN = Pattern.compile(
        "^(?:https?://)?(?:www\\.|m\\.)?(?:youtube\\.com/(?:watch\\?v=|shorts/|embed/|live/)|youtu\\.be/)([A-Za-z0-9_-]{6,15}).*$"
    );
    private static final Pattern CHANNEL_URL_PATTERN = Pattern.compile(
        "^(?:https?://)?(?:www\\.|m\\.)?youtube\\.com/(?:(@[A-Za-z0-9_.-]+)|channel/(UC[A-Za-z0-9_-]{10,40})|c/([A-Za-z0-9_.-]+)|user/([A-Za-z0-9_.-]+)).*$"
    );
    private static final Pattern HANDLE_ONLY_PATTERN = Pattern.compile("^@[A-Za-z0-9_.-]{3,60}$");
    private static final Pattern CHANNEL_ID_IN_HTML = Pattern.compile(
        "\"(?:externalId|channelId|browseId)\"\\s*:\\s*\"(UC[A-Za-z0-9_-]{20,30})\""
    );
    private static final Pattern META_TITLE_PATTERN = Pattern.compile(
        "<meta\\s+(?:name=\"title\"|property=\"og:title\")\\s+content=\"([^\"]*)\"",
        Pattern.CASE_INSENSITIVE
    );
    private static final Pattern META_IMAGE_PATTERN = Pattern.compile(
        "<meta\\s+property=\"og:image\"\\s+content=\"([^\"]*)\"",
        Pattern.CASE_INSENSITIVE
    );
    private static final Pattern META_DESCRIPTION_PATTERN = Pattern.compile(
        "<meta\\s+(?:name=\"description\"|property=\"og:description\")\\s+content=\"([^\"]*)\"",
        Pattern.CASE_INSENSITIVE
    );
    private static final Pattern META_KEYWORDS_PATTERN = Pattern.compile(
        "<meta\\s+name=\"keywords\"\\s+content=\"([^\"]*)\"",
        Pattern.CASE_INSENSITIVE
    );
    private static final Pattern SUBSCRIBER_TEXT_PATTERN = Pattern.compile(
        "\"subscriberCountText\"\\s*:\\s*\\{.{0,200}?\"simpleText\"\\s*:\\s*\"([^\"]+)\""
    );
    private static final Pattern SUBSCRIBER_ABOUT_PATTERN = Pattern.compile(
        "\"subscriberCountText\"\\s*:\\s*\"([^\"]+)\""
    );
    private static final Pattern SUBSCRIBER_CONTENT_PATTERN = Pattern.compile(
        "\"content\"\\s*:\\s*\"([0-9][0-9.,]*\\s*[KMBkmb]?\\s+subscribers?)\"",
        Pattern.CASE_INSENSITIVE
    );
    private static final Pattern CHANNEL_ABOUT_VIEWS_PATTERN = Pattern.compile(
        "\"viewCountText\"\\s*:\\s*\"([^\"]+)\""
    );
    private static final Pattern WATCH_COMMENT_COUNT_PATTERN = Pattern.compile(
        "\"title\"\\s*:\\s*\\{\"runs\"\\s*:\\s*\\[\\{\"text\"\\s*:\\s*\"Comments\"\\}\\]\\},\"contextualInfo\"\\s*:\\s*\\{\"runs\"\\s*:\\s*\\[\\{\"text\"\\s*:\\s*\"([^\"]+)\""
    );
    private static final Pattern WATCH_SIMPLE_COMMENT_PATTERN = Pattern.compile(
        "\"commentCount\"\\s*:\\s*\\{\"simpleText\"\\s*:\\s*\"([^\"]+)\""
    );
    private static final Pattern HEX_ESCAPED_COMMENTS_PATTERN = Pattern.compile(
        "\\\\x22text\\\\x22:\\\\x22Comments\\\\x22.*?\\\\x22contextualInfo\\\\x22:\\\\x7b\\\\x22runs\\\\x22:\\\\x5b\\\\x7b\\\\x22text\\\\x22:\\\\x22([^\\\\]+)"
    );
    private static final Pattern CAPTION_TRACKS_PATTERN = Pattern.compile(
        "\"captionTracks\"\\s*:\\s*(\\[.*?\\])"
    );
    private static final Pattern SHORTS_LINK_IN_HTML = Pattern.compile(
        "/shorts/([A-Za-z0-9_-]{6,15})"
    );
    private static final Pattern ISO_DURATION_PATTERN = Pattern.compile(
        "^PT(?:(\\d+)H)?(?:(\\d+)M)?(?:(\\d+)S)?$"
    );
    private static final Pattern YT_INITIAL_DATA_PATTERN = Pattern.compile(
        "(?:var\\s+ytInitialData\\s*=|window\\[\"ytInitialData\"\\]\\s*=)\\s*(\\{.*?\\});\\s*</script>",
        Pattern.DOTALL
    );
    private static final Pattern WATCH_UPLOAD_DATE_PATTERN = Pattern.compile(
        "(?:itemprop=\"uploadDate\"\\s+content=\"|\"publishDate\"\\s*:\\s*\")([^\"]+)\""
    );
    private static final Pattern WATCH_LENGTH_SECONDS_PATTERN = Pattern.compile(
        "\"lengthSeconds\"\\s*:\\s*\"(\\d+)\""
    );
    private static final Pattern WATCH_LIVE_BROADCAST_PATTERN = Pattern.compile(
        "(?:itemprop=\"isLiveBroadcast\"\\s+content=\"True\"|\"isLive\"\\s*:\\s*true)",
        Pattern.CASE_INSENSITIVE
    );
    private static final Pattern WATCH_START_DATE_PATTERN = Pattern.compile(
        "(?:itemprop=\"startDate\"\\s+content=\"|\"startTimestamp\"\\s*:\\s*\")([^\"]+)\""
    );
    private static final Pattern WATCH_END_DATE_PATTERN = Pattern.compile(
        "(?:itemprop=\"endDate\"\\s+content=\"|\"endTimestamp\"\\s*:\\s*\")([^\"]+)\""
    );
    private static final Pattern RELATIVE_TIME_PATTERN = Pattern.compile(
        "(\\d+)\\s+(second|minute|min|hour|hr|day|week|month|year)s?\\s+ago",
        Pattern.CASE_INSENSITIVE
    );
    private static final Pattern INNERTUBE_API_KEY_PATTERN = Pattern.compile(
        "\"INNERTUBE_API_KEY\"\\s*:\\s*\"([A-Za-z0-9_-]{20,80})\""
    );
    private static final Pattern INNERTUBE_CLIENT_VERSION_PATTERN = Pattern.compile(
        "\"INNERTUBE_CLIENT_VERSION\"\\s*:\\s*\"([0-9.]+)\""
    );
    private static final int MAX_TAB_VIDEOS = 500;
    private static final int MAX_SHORTS_IDS = 500;
    private static final int MAX_CONTINUATION_PAGES = 15;

    private final ObjectMapper objectMapper;
    private final HttpClient httpClient;

    @Autowired
    public YoutubeIngestionService(ObjectMapper objectMapper) {
        this(
            objectMapper,
            HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(5))
                .followRedirects(HttpClient.Redirect.NEVER)
                .build()
        );
    }

    YoutubeIngestionService(ObjectMapper objectMapper, HttpClient httpClient) {
        this.objectMapper = objectMapper;
        this.httpClient = httpClient;
    }

    public boolean isChannelInput(String input) {
        if (input == null || input.isBlank()) {
            return false;
        }
        String trimmed = input.trim();
        return CHANNEL_URL_PATTERN.matcher(trimmed).matches()
            || HANDLE_ONLY_PATTERN.matcher(trimmed).matches();
    }

    public String extractVideoId(String url) {
        if (url == null || url.isBlank()) {
            throw new BadRequestException("YouTube URL is required for YOUTUBE_URL mode");
        }
        Matcher matcher = YOUTUBE_URL_PATTERN.matcher(url.trim());
        if (!matcher.matches()) {
            throw new BadRequestException("Please provide a valid YouTube video or Shorts URL");
        }
        return matcher.group(1);
    }

    public String normalizeChannelUrl(String input) {
        if (input == null || input.isBlank()) {
            throw new BadRequestException("YouTube channel URL or @handle is required");
        }
        String trimmed = input.trim();
        if (HANDLE_ONLY_PATTERN.matcher(trimmed).matches()) {
            return "https://www.youtube.com/" + trimmed;
        }
        Matcher matcher = CHANNEL_URL_PATTERN.matcher(trimmed);
        if (matcher.matches()) {
            if (matcher.group(1) != null) return "https://www.youtube.com/" + matcher.group(1);
            if (matcher.group(2) != null) return "https://www.youtube.com/channel/" + matcher.group(2);
            if (matcher.group(3) != null) return "https://www.youtube.com/c/" + matcher.group(3);
            if (matcher.group(4) != null) return "https://www.youtube.com/user/" + matcher.group(4);
        }
        if (YOUTUBE_URL_PATTERN.matcher(trimmed).matches()) {
            throw new BadRequestException("That looks like a video URL. Paste a YouTube channel URL (e.g. https://youtube.com/@handle) or switch to Video URL mode.");
        }
        throw new BadRequestException("Please provide a valid YouTube channel URL or @handle (e.g. https://www.youtube.com/@channelname)");
    }

    public String buildIngestionPayload(String youtubeUrl, String supplementaryNotes) {
        String videoId = extractVideoId(youtubeUrl);
        String canonicalUrl = "https://www.youtube.com/watch?v=" + videoId;
        StringBuilder context = new StringBuilder();
        context.append("YouTube Video URL: ").append(canonicalUrl).append("\n");
        context.append("Video ID: ").append(videoId).append("\n");

        fetchOEmbedMetadata(canonicalUrl, context);
        String watchHtml = fetchHtml(canonicalUrl);
        if (watchHtml != null) {
            extractRegexGroup(META_DESCRIPTION_PATTERN, watchHtml)
                .ifPresent(desc -> context.append("Video Metadata Description: ").append(unescapeHtml(desc)).append("\n"));

            Optional<String> transcript = extractTranscriptFromWatchHtml(watchHtml, 14_000);
            if (transcript.isPresent()) {
                context.append("\nExtracted Video Transcript (Timestamped):\n")
                    .append(transcript.get())
                    .append("\n");
            }
        }

        if (supplementaryNotes != null && !supplementaryNotes.isBlank()) {
            context.append("\nCreator Notes / Transcript Snippet:\n")
                .append(supplementaryNotes.trim());
        }

        return context.toString();
    }

    public ChannelSnapshotDto fetchChannelSnapshot(String channelInput) {
        String canonicalChannelUrl = normalizeChannelUrl(channelInput);
        String channelId = null;
        Matcher directUc = Pattern.compile("youtube\\.com/channel/(UC[A-Za-z0-9_-]{10,40})").matcher(canonicalChannelUrl);
        if (directUc.find()) {
            channelId = directUc.group(1);
        }

        String channelTitle = canonicalChannelUrl.substring(canonicalChannelUrl.lastIndexOf('/') + 1);
        String avatarUrl = null;
        String subscriberText = null;
        String channelDescription = null;

        String pageHtml = fetchHtml(canonicalChannelUrl);
        if (pageHtml != null) {
            if (channelId == null) {
                Matcher idMatcher = CHANNEL_ID_IN_HTML.matcher(pageHtml);
                if (idMatcher.find()) {
                    channelId = idMatcher.group(1);
                }
            }
            channelTitle = extractRegexGroup(META_TITLE_PATTERN, pageHtml)
                .map(YoutubeIngestionService::unescapeHtml)
                .orElse(channelTitle);
            avatarUrl = extractRegexGroup(META_IMAGE_PATTERN, pageHtml).orElse(null);
            subscriberText = extractSubscriberText(pageHtml);
            channelDescription = extractRegexGroup(META_DESCRIPTION_PATTERN, pageHtml)
                .map(YoutubeIngestionService::unescapeHtml)
                .orElse(null);
        }

        long channelLifetimeViews = 0L;
        String aboutUrl = canonicalChannelUrl.endsWith("/")
            ? canonicalChannelUrl + "about"
            : canonicalChannelUrl + "/about";
        String aboutHtml = fetchHtml(aboutUrl);
        if (aboutHtml != null) {
            if (subscriberText == null || subscriberText.isBlank()) {
                subscriberText = extractSubscriberText(aboutHtml);
            }
            channelLifetimeViews = extractRegexGroup(CHANNEL_ABOUT_VIEWS_PATTERN, aboutHtml)
                .map(YoutubeIngestionService::parseCompactNumber)
                .orElse(0L);
        }

        List<ChannelVideoDto> videos = fetchChannelRssVideos(channelId, canonicalChannelUrl);
        videos = enrichPublicVideosWithComments(videos);

        return buildSnapshotStats(
            channelId,
            channelTitle,
            canonicalChannelUrl,
            avatarUrl,
            subscriberText,
            channelDescription,
            videos,
            false,
            channelLifetimeViews,
            0.0,
            false
        );
    }

    public ChannelVideoDto fetchVideoDetails(String videoId, String channelUrl) {
        if (videoId == null || !videoId.matches("^[A-Za-z0-9_-]{6,15}$")) {
            throw new BadRequestException("Invalid YouTube video ID");
        }
        String watchUrl = "https://www.youtube.com/watch?v=" + videoId;

        if (channelUrl != null && !channelUrl.isBlank()) {
            try {
                ChannelSnapshotDto snapshot = fetchChannelSnapshot(channelUrl);
                Optional<ChannelVideoDto> match = snapshot.videos().stream()
                    .filter(v -> videoId.equals(v.videoId()))
                    .findFirst();
                if (match.isPresent()) {
                    ChannelVideoDto base = match.get();
                    String watchHtml = fetchHtml(watchUrl);
                    String richDesc = base.descriptionSnippet();
                    Optional<String> transcript = Optional.empty();
                    int resolvedDuration = base.durationSeconds();
                    if (watchHtml != null) {
                        richDesc = extractRegexGroup(META_DESCRIPTION_PATTERN, watchHtml)
                            .map(YoutubeIngestionService::unescapeHtml)
                            .orElse(base.descriptionSnippet());
                        if (resolvedDuration <= 0) {
                            resolvedDuration = extractWatchLengthSeconds(watchHtml);
                        }
                        transcript = extractRichHighlightContextFromWatchHtml(watchHtml, 7500);
                    }
                    return new ChannelVideoDto(
                        base.videoId(),
                        base.title(),
                        base.url(),
                        base.thumbnailUrl(),
                        base.publishedAt(),
                        base.views(),
                        base.ratingAverage(),
                        base.ratingCount(),
                        richDesc,
                        base.shortVideo(),
                        base.titleLength(),
                        resolvedDuration,
                        base.commentsCount(),
                        base.watchTimeMinutes(),
                        base.avgViewDurationSeconds(),
                        base.subscribersGained(),
                        transcript.isPresent(),
                        transcript.orElse("")
                    );
                }
            } catch (Exception ex) {
                log.debug("Channel snapshot lookup failed: {}", ex.getClass().getSimpleName());
            }
        }

        StringBuilder meta = new StringBuilder();
        fetchOEmbedMetadata(watchUrl, meta);
        String watchHtml = fetchHtml(watchUrl);
        Optional<String> transcript = Optional.empty();
        int fallbackDuration = 0;
        if (watchHtml != null) {
            extractRegexGroup(META_DESCRIPTION_PATTERN, watchHtml)
                .ifPresent(d -> meta.append("Video Metadata Description: ").append(unescapeHtml(d)).append("\n"));
            fallbackDuration = extractWatchLengthSeconds(watchHtml);
            transcript = extractRichHighlightContextFromWatchHtml(watchHtml, 7500);
        }
        String title = "YouTube Video (" + videoId + ")";
        String desc = "";
        for (String line : meta.toString().split("\n")) {
            if (line.startsWith("Video Title: ")) {
                title = line.substring("Video Title: ".length()).trim();
            } else if (line.startsWith("Video Metadata Description: ")) {
                desc = line.substring("Video Metadata Description: ".length()).trim();
            }
        }

        return new ChannelVideoDto(
            videoId,
            title,
            watchUrl,
            "https://i.ytimg.com/vi/" + videoId + "/hqdefault.jpg",
            "",
            0L,
            0.0,
            0L,
            desc,
            false,
            title.length(),
            fallbackDuration,
            0L,
            0.0,
            0.0,
            0L,
            transcript.isPresent(),
            transcript.orElse("")
        );
    }

    public String formatChannelAuditPayload(ChannelSnapshotDto snapshot, String supplementaryNotes) {
        StringBuilder context = new StringBuilder();
        context.append("YouTube Channel URL: ").append(snapshot.channelUrl()).append("\n");
        if (snapshot.channelTitle() != null) {
            context.append("Channel Title: ").append(snapshot.channelTitle()).append("\n");
        }
        if (snapshot.channelId() != null) {
            context.append("Channel ID: ").append(snapshot.channelId()).append("\n");
        }
        if (snapshot.subscriberText() != null) {
            context.append("Subscribers: ").append(snapshot.subscriberText()).append("\n");
        }
        if (snapshot.channelDescription() != null) {
            context.append("Channel Bio/Description: ").append(snapshot.channelDescription()).append("\n");
        }

        List<ChannelVideoDto> longVideos = snapshot.videos().stream().filter(v -> !v.shortVideo()).toList();
        List<ChannelVideoDto> shortVideos = snapshot.videos().stream().filter(ChannelVideoDto::shortVideo).toList();

        context.append(String.format(
            Locale.ROOT,
            "Catalog Summary (%d recent videos): Total Views=%d, Blended Avg Views=%.0f, Blended Median=%d, Max Views=%d, Overall Avg Days Between Uploads=%.1f, Shorts=%d, LongForm=%d%n",
            snapshot.videoCount(),
            snapshot.totalViews(),
            snapshot.averageViews(),
            snapshot.medianViews(),
            snapshot.maxViews(),
            snapshot.averageDaysBetweenUploads(),
            snapshot.shortsCount(),
            snapshot.longFormCount()
        ));
        if (!longVideos.isEmpty()) {
            long longViews = longVideos.stream().mapToLong(ChannelVideoDto::views).sum();
            long longRatings = longVideos.stream().mapToLong(ChannelVideoDto::ratingCount).sum();
            double longAvg = (double) longViews / longVideos.size();
            double longEng = longViews > 0 ? ((double) longRatings / longViews) * 100.0 : 0.0;
            long longCrisp = longVideos.stream().filter(v -> v.titleLength() <= 60).count();
            context.append(String.format(
                Locale.ROOT,
                "Long-Form Metrics (%d videos): Total Views=%d, Long Avg Views=%.0f, Engagement=%.2f%%, Mobile Titles <=60ch=%d/%d, Long Avg Upload Gap=%.1fd%n",
                longVideos.size(), longViews, longAvg, longEng, longCrisp, longVideos.size(),
                computeAverageUploadGapDays(longVideos)
            ));
        }
        if (!shortVideos.isEmpty()) {
            long shortViews = shortVideos.stream().mapToLong(ChannelVideoDto::views).sum();
            long shortRatings = shortVideos.stream().mapToLong(ChannelVideoDto::ratingCount).sum();
            double shortAvg = (double) shortViews / shortVideos.size();
            double shortEng = shortViews > 0 ? ((double) shortRatings / shortViews) * 100.0 : 0.0;
            long shortCrisp = shortVideos.stream().filter(v -> v.titleLength() <= 50).count();
            context.append(String.format(
                Locale.ROOT,
                "Shorts Metrics (%d clips): Total Views=%d, Shorts Avg Views=%.0f, Like Rate=%.2f%%, Hook Titles <=50ch=%d/%d, Shorts Avg Upload Gap=%.1fd%n",
                shortVideos.size(), shortViews, shortAvg, shortEng, shortCrisp, shortVideos.size(),
                computeAverageUploadGapDays(shortVideos)
            ));
        }

        if (!snapshot.videos().isEmpty()) {
            context.append("\nRecent Uploaded Videos:\n");
            for (int i = 0; i < snapshot.videos().size(); i++) {
                ChannelVideoDto v = snapshot.videos().get(i);
                context.append(i + 1)
                    .append(". \"")
                    .append(v.title())
                    .append("\" | Published: ")
                    .append(v.publishedAt().length() >= 10 ? v.publishedAt().substring(0, 10) : v.publishedAt())
                    .append(" | Views: ")
                    .append(v.views())
                    .append(" | Ratings: ")
                    .append(v.ratingCount())
                    .append(v.shortVideo() ? " | Format: Short" : " | Format: Video");
                if (v.descriptionSnippet() != null && !v.descriptionSnippet().isBlank()) {
                    context.append("\n   Desc snippet: ").append(v.descriptionSnippet());
                }
                context.append("\n");
            }
        }

        if (supplementaryNotes != null && !supplementaryNotes.isBlank()) {
            context.append("\nCreator Goals / Additional Notes:\n")
                .append(supplementaryNotes.trim());
        }

        return context.toString();
    }

    public String buildChannelAuditPayload(String channelInput, String supplementaryNotes) {
        ChannelSnapshotDto snapshot = fetchChannelSnapshot(channelInput);
        return formatChannelAuditPayload(snapshot, supplementaryNotes);
    }

    public ChannelSnapshotDto buildSnapshotStats(
        String channelId,
        String channelTitle,
        String channelUrl,
        String avatarUrl,
        String subscriberText,
        String channelDescription,
        List<ChannelVideoDto> videos
    ) {
        return buildSnapshotStats(
            channelId, channelTitle, channelUrl, avatarUrl, subscriberText, channelDescription, videos, false
        );
    }

    public ChannelSnapshotDto buildSnapshotStats(
        String channelId,
        String channelTitle,
        String channelUrl,
        String avatarUrl,
        String subscriberText,
        String channelDescription,
        List<ChannelVideoDto> videos,
        boolean oauthAnalyticsSynced
    ) {
        return buildSnapshotStats(
            channelId, channelTitle, channelUrl, avatarUrl, subscriberText, channelDescription,
            videos, oauthAnalyticsSynced, 0L, 0.0, false
        );
    }

    public ChannelSnapshotDto buildSnapshotStats(
        String channelId,
        String channelTitle,
        String channelUrl,
        String avatarUrl,
        String subscriberText,
        String channelDescription,
        List<ChannelVideoDto> videos,
        boolean oauthAnalyticsSynced,
        long channelLifetimeViews,
        double estimatedRevenueUsd,
        boolean revenueSynced
    ) {
        int count = videos.size();
        long totalViews = videos.stream().mapToLong(ChannelVideoDto::views).sum();
        double avgViews = count > 0 ? (double) totalViews / count : 0.0;
        long maxViews = videos.stream().mapToLong(ChannelVideoDto::views).max().orElse(0L);
        String topTitle = videos.stream()
            .max(java.util.Comparator.comparingLong(ChannelVideoDto::views))
            .map(ChannelVideoDto::title)
            .orElse("");

        long medianViews = 0L;
        if (count > 0) {
            long[] sorted = videos.stream().mapToLong(ChannelVideoDto::views).sorted().toArray();
            medianViews = count % 2 == 0
                ? (sorted[count / 2 - 1] + sorted[count / 2]) / 2
                : sorted[count / 2];
        }

        int shortsCount = (int) videos.stream().filter(ChannelVideoDto::shortVideo).count();
        int longFormCount = count - shortsCount;
        double avgDaysBetween = computeAverageUploadGapDays(videos);

        double totalWatchMinutes = videos.stream().mapToDouble(ChannelVideoDto::watchTimeMinutes).sum();
        double totalWatchHours = Math.round((totalWatchMinutes / 60.0) * 10.0) / 10.0;
        double avgViewDur = videos.stream()
            .filter(v -> v.avgViewDurationSeconds() > 0)
            .mapToDouble(ChannelVideoDto::avgViewDurationSeconds)
            .average()
            .orElse(0.0);
        long totalSubsGained = videos.stream().mapToLong(ChannelVideoDto::subscribersGained).sum();
        long totalComments = videos.stream().mapToLong(ChannelVideoDto::commentsCount).sum();
        long resolvedChannelTotalViews = Math.max(channelLifetimeViews, totalViews);
        double roundedRevenue = Math.round(estimatedRevenueUsd * 100.0) / 100.0;

        return new ChannelSnapshotDto(
            channelId,
            channelTitle,
            channelUrl,
            avatarUrl,
            subscriberText,
            channelDescription,
            count,
            totalViews,
            Math.round(avgViews * 10.0) / 10.0,
            medianViews,
            maxViews,
            topTitle,
            avgDaysBetween,
            shortsCount,
            longFormCount,
            videos,
            oauthAnalyticsSynced,
            totalWatchHours,
            Math.round(avgViewDur * 10.0) / 10.0,
            totalSubsGained,
            resolvedChannelTotalViews,
            totalComments,
            roundedRevenue,
            revenueSynced
        );
    }

    private double computeAverageUploadGapDays(List<ChannelVideoDto> videos) {
        if (videos.size() < 2) {
            return 0.0;
        }
        List<Instant> instants = new ArrayList<>();
        for (ChannelVideoDto v : videos) {
            try {
                if (v.publishedAt() != null && !v.publishedAt().isBlank()) {
                    instants.add(Instant.parse(v.publishedAt()));
                }
            } catch (Exception ignored) {
                // Skip unparseable timestamps
            }
        }
        if (instants.size() < 2) {
            return 0.0;
        }
        instants.sort(java.util.Comparator.reverseOrder());
        long totalHours = ChronoUnit.HOURS.between(instants.get(instants.size() - 1), instants.get(0));
        double avgDays = (totalHours / 24.0) / (instants.size() - 1);
        return Math.round(avgDays * 10.0) / 10.0;
    }

    private List<ChannelVideoDto> fetchChannelRssVideos(String channelId, String canonicalChannelUrl) {
        List<ChannelVideoDto> primaryRss = List.of();
        List<ChannelVideoDto> shortsRss = List.of();
        String shortsHtml = null;
        String videosHtml = null;
        String streamsHtml = null;

        try (var executor = Executors.newVirtualThreadPerTaskExecutor()) {
            var primaryFuture = CompletableFuture.supplyAsync(() ->
                (channelId != null && !channelId.isBlank())
                    ? parseRssFeed("https://www.youtube.com/feeds/videos.xml?channel_id=" + channelId, false, Set.of())
                    : List.<ChannelVideoDto>of(),
                executor
            );
            var shortsRssFuture = CompletableFuture.supplyAsync(() ->
                (channelId != null && channelId.startsWith("UC") && channelId.length() > 2)
                    ? parseRssFeed("https://www.youtube.com/feeds/videos.xml?playlist_id=UUSH" + channelId.substring(2), true, Set.of())
                    : List.<ChannelVideoDto>of(),
                executor
            );
            var shortsHtmlFuture = CompletableFuture.supplyAsync(() -> fetchTabHtml(canonicalChannelUrl, "shorts"), executor);
            var videosHtmlFuture = CompletableFuture.supplyAsync(() -> fetchTabHtml(canonicalChannelUrl, "videos"), executor);
            var streamsHtmlFuture = CompletableFuture.supplyAsync(() -> fetchTabHtml(canonicalChannelUrl, "streams"), executor);

            primaryRss = primaryFuture.join();
            shortsRss = shortsRssFuture.join();
            shortsHtml = shortsHtmlFuture.join();
            videosHtml = videosHtmlFuture.join();
            streamsHtml = streamsHtmlFuture.join();
        } catch (Exception ex) {
            log.debug("Parallel channel feed fetch fell back cleanly: {}", ex.getClass().getSimpleName());
        }

        Set<String> knownShortIds = extractShortsTabVideoIds(shortsHtml);
        List<ChannelVideoDto> htmlShorts = parseShortsTabWithContinuations(shortsHtml);
        for (ChannelVideoDto s : htmlShorts) {
            if (s.videoId() != null && !s.videoId().isBlank()) {
                knownShortIds.add(s.videoId());
            }
        }
        for (ChannelVideoDto s : shortsRss) {
            if (s.videoId() != null && !s.videoId().isBlank()) {
                knownShortIds.add(s.videoId());
            }
        }

        List<ChannelVideoDto> htmlVideos = parseVideosTabWithContinuations(videosHtml, knownShortIds);
        List<ChannelVideoDto> htmlStreams = parseVideosTabWithContinuations(streamsHtml, knownShortIds).stream()
            .map(YoutubeIngestionService::markAsBroadcast)
            .toList();

        List<List<ChannelVideoDto>> allSources = new ArrayList<>();
        allSources.add(shortsRss);
        allSources.add(primaryRss);
        allSources.add(htmlShorts);
        allSources.add(htmlVideos);
        allSources.add(htmlStreams);
        return mergeChannelVideoSources(allSources, knownShortIds);
    }

    List<ChannelVideoDto> mergeChannelFeeds(
        List<ChannelVideoDto> primaryFeed,
        List<ChannelVideoDto> shortsFeed,
        Set<String> knownShortIds
    ) {
        return mergeChannelVideoSources(List.of(shortsFeed, primaryFeed), knownShortIds);
    }

    private List<ChannelVideoDto> mergeChannelVideoSources(
        List<List<ChannelVideoDto>> sources,
        Set<String> knownShortIds
    ) {
        Map<String, ChannelVideoDto> byId = new LinkedHashMap<>();
        for (List<ChannelVideoDto> source : sources) {
            if (source == null) continue;
            for (ChannelVideoDto video : source) {
                if (video.videoId() == null || video.videoId().isBlank()) {
                    continue;
                }
                boolean isShort = video.shortVideo() || knownShortIds.contains(video.videoId());
                ChannelVideoDto normalized = isShort ? markAsShort(video) : video;
                byId.merge(video.videoId(), normalized, (existing, incoming) -> mergeVideoEntries(existing, incoming, isShort));
            }
        }

        List<ChannelVideoDto> merged = new ArrayList<>(byId.values());
        merged.sort(Comparator.comparing(
            (ChannelVideoDto v) -> v.publishedAt() != null ? v.publishedAt() : "",
            Comparator.reverseOrder()
        ));
        return merged;
    }

    private static ChannelVideoDto mergeVideoEntries(
        ChannelVideoDto existing,
        ChannelVideoDto incoming,
        boolean forceShort
    ) {
        boolean isShort = forceShort || existing.shortVideo() || incoming.shortVideo();
        String title = preferRealTitle(existing.title(), incoming.title());
        String publishedAt = hasText(existing.publishedAt()) ? existing.publishedAt() : incoming.publishedAt();
        long views = Math.max(existing.views(), incoming.views());
        double ratingAvg = existing.ratingAverage() > 0 ? existing.ratingAverage() : incoming.ratingAverage();
        long ratingCount = Math.max(existing.ratingCount(), incoming.ratingCount());
        String desc = hasText(existing.descriptionSnippet()) ? existing.descriptionSnippet() : incoming.descriptionSnippet();
        int durationSec = existing.durationSeconds() > 0 ? existing.durationSeconds() : incoming.durationSeconds();
        long comments = Math.max(existing.commentsCount(), incoming.commentsCount());
        double watchMin = existing.watchTimeMinutes() > 0 ? existing.watchTimeMinutes() : incoming.watchTimeMinutes();
        double avgViewDur = existing.avgViewDurationSeconds() > 0 ? existing.avgViewDurationSeconds() : incoming.avgViewDurationSeconds();
        long subsGained = Math.max(existing.subscribersGained(), incoming.subscribersGained());
        boolean hasCaptions = existing.hasCaptions() || incoming.hasCaptions();
        String transcriptPreview = hasText(existing.transcriptPreview()) ? existing.transcriptPreview() : incoming.transcriptPreview();
        boolean liveBroadcast = existing.liveBroadcast() || incoming.liveBroadcast();
        String liveStatus = hasText(existing.liveBroadcastStatus())
            ? existing.liveBroadcastStatus()
            : incoming.liveBroadcastStatus();
        String actualStart = hasText(existing.actualStartTime()) ? existing.actualStartTime() : incoming.actualStartTime();
        String actualEnd = hasText(existing.actualEndTime()) ? existing.actualEndTime() : incoming.actualEndTime();
        String scheduledStart = hasText(existing.scheduledStartTime())
            ? existing.scheduledStartTime()
            : incoming.scheduledStartTime();
        long concurrentViewers = Math.max(existing.concurrentViewers(), incoming.concurrentViewers());
        String url = isShort
            ? "https://www.youtube.com/shorts/" + existing.videoId()
            : (hasText(existing.url()) ? existing.url() : incoming.url());
        String thumb = hasText(existing.thumbnailUrl()) ? existing.thumbnailUrl() : incoming.thumbnailUrl();

        return new ChannelVideoDto(
            existing.videoId(),
            title,
            url,
            thumb,
            publishedAt,
            views,
            ratingAvg,
            ratingCount,
            desc,
            isShort,
            title.length(),
            durationSec,
            comments,
            watchMin,
            avgViewDur,
            subsGained,
            hasCaptions,
            transcriptPreview,
            liveBroadcast,
            liveStatus != null ? liveStatus : "",
            actualStart != null ? actualStart : "",
            actualEnd != null ? actualEnd : "",
            scheduledStart != null ? scheduledStart : "",
            concurrentViewers
        );
    }

    private static ChannelVideoDto markAsBroadcast(ChannelVideoDto video) {
        return new ChannelVideoDto(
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
            video.watchTimeMinutes(),
            video.avgViewDurationSeconds(),
            video.subscribersGained(),
            video.hasCaptions(),
            video.transcriptPreview(),
            true,
            hasText(video.liveBroadcastStatus()) ? video.liveBroadcastStatus() : "completed",
            video.actualStartTime() != null ? video.actualStartTime() : "",
            video.actualEndTime() != null ? video.actualEndTime() : "",
            video.scheduledStartTime() != null ? video.scheduledStartTime() : "",
            video.concurrentViewers()
        );
    }

    private static boolean hasText(String value) {
        return value != null && !value.isBlank();
    }

    private static String preferRealTitle(String primary, String fallback) {
        if (hasText(primary) && !primary.startsWith("YouTube Video (") && !primary.startsWith("YouTube Short (")) {
            return primary;
        }
        return hasText(fallback) ? fallback : (primary != null ? primary : "");
    }

    private static ChannelVideoDto markAsShort(ChannelVideoDto video) {
        String shortUrl = (video.videoId() != null && !video.videoId().isBlank())
            ? "https://www.youtube.com/shorts/" + video.videoId()
            : video.url();
        return new ChannelVideoDto(
            video.videoId(),
            video.title(),
            shortUrl,
            video.thumbnailUrl(),
            video.publishedAt(),
            video.views(),
            video.ratingAverage(),
            video.ratingCount(),
            video.descriptionSnippet(),
            true,
            video.titleLength(),
            video.durationSeconds(),
            video.commentsCount(),
            video.watchTimeMinutes(),
            video.avgViewDurationSeconds(),
            video.subscribersGained(),
            video.hasCaptions(),
            video.transcriptPreview(),
            video.liveBroadcast(),
            video.liveBroadcastStatus() != null ? video.liveBroadcastStatus() : "",
            video.actualStartTime() != null ? video.actualStartTime() : "",
            video.actualEndTime() != null ? video.actualEndTime() : "",
            video.scheduledStartTime() != null ? video.scheduledStartTime() : "",
            video.concurrentViewers()
        );
    }

    private String fetchTabHtml(String canonicalChannelUrl, String tab) {
        if (canonicalChannelUrl == null || canonicalChannelUrl.isBlank()) {
            return null;
        }
        String tabUrl = canonicalChannelUrl.endsWith("/")
            ? canonicalChannelUrl + tab
            : canonicalChannelUrl + "/" + tab;
        return fetchHtml(tabUrl);
    }

    private Set<String> extractShortsTabVideoIds(String shortsHtml) {
        Set<String> shortIds = new HashSet<>();
        if (shortsHtml == null || shortsHtml.isBlank()) {
            return shortIds;
        }
        Matcher m = SHORTS_LINK_IN_HTML.matcher(shortsHtml);
        while (m.find() && shortIds.size() < MAX_SHORTS_IDS) {
            shortIds.add(m.group(1));
        }
        return shortIds;
    }

    List<ChannelVideoDto> parseVideosTabFromHtml(String videosHtml, Set<String> knownShortIds) {
        JsonNode root = extractYtInitialData(videosHtml);
        if (root == null) {
            return List.of();
        }
        List<ChannelVideoDto> results = new ArrayList<>();
        Set<String> seenIds = new HashSet<>();
        collectLockupAndVideoRenderers(root, knownShortIds, seenIds, results);
        return results;
    }

    List<ChannelVideoDto> parseShortsTabFromHtml(String shortsHtml) {
        JsonNode root = extractYtInitialData(shortsHtml);
        if (root == null) {
            return List.of();
        }
        List<ChannelVideoDto> results = new ArrayList<>();
        Set<String> seenIds = new HashSet<>();
        collectShortsRenderers(root, seenIds, results);
        return results;
    }

    private List<ChannelVideoDto> parseVideosTabWithContinuations(String html, Set<String> knownShortIds) {
        return collectTabWithContinuations(html, false, knownShortIds);
    }

    private List<ChannelVideoDto> parseShortsTabWithContinuations(String html) {
        return collectTabWithContinuations(html, true, Set.of());
    }

    private List<ChannelVideoDto> collectTabWithContinuations(
        String html,
        boolean shortsTab,
        Set<String> knownShortIds
    ) {
        JsonNode root = extractYtInitialData(html);
        if (root == null) {
            return List.of();
        }
        List<ChannelVideoDto> results = new ArrayList<>();
        Set<String> seenIds = new HashSet<>();
        if (shortsTab) {
            collectShortsRenderers(root, seenIds, results);
        } else {
            collectLockupAndVideoRenderers(root, knownShortIds, seenIds, results);
        }

        Optional<String> apiKey = extractRegexGroup(INNERTUBE_API_KEY_PATTERN, html);
        if (apiKey.isEmpty()) {
            return results;
        }
        String clientVersion = extractRegexGroup(INNERTUBE_CLIENT_VERSION_PATTERN, html)
            .orElse("2.20250101.00.00");
        String token = extractContinuationToken(root);
        Set<String> seenTokens = new HashSet<>();
        int pages = 0;

        while (hasText(token)
            && seenTokens.add(token)
            && pages < MAX_CONTINUATION_PAGES
            && results.size() < MAX_TAB_VIDEOS) {
            JsonNode nextRoot = fetchBrowseContinuation(apiKey.get(), clientVersion, token);
            if (nextRoot == null) {
                break;
            }
            int beforeCount = results.size();
            if (shortsTab) {
                collectShortsRenderers(nextRoot, seenIds, results);
            } else {
                collectLockupAndVideoRenderers(nextRoot, knownShortIds, seenIds, results);
            }
            if (results.size() == beforeCount) {
                break;
            }
            token = extractContinuationToken(nextRoot);
            pages++;
        }
        return results;
    }

    private JsonNode fetchBrowseContinuation(String apiKey, String clientVersion, String token) {
        try {
            String body = objectMapper.writeValueAsString(Map.of(
                "context", Map.of(
                    "client", Map.of(
                        "clientName", "WEB",
                        "clientVersion", clientVersion
                    )
                ),
                "continuation", token
            ));
            HttpRequest request = HttpRequest.newBuilder()
                .uri(URI.create("https://www.youtube.com/youtubei/v1/browse?key=" + URLEncoder.encode(apiKey, StandardCharsets.UTF_8)))
                .header("Content-Type", "application/json")
                .header(
                    "User-Agent",
                    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
                )
                .header("Origin", "https://www.youtube.com")
                .timeout(Duration.ofSeconds(6))
                .POST(HttpRequest.BodyPublishers.ofString(body))
                .build();
            HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString());
            if (response.statusCode() != 200 || response.body() == null || response.body().isBlank()) {
                return null;
            }
            return objectMapper.readTree(response.body());
        } catch (Exception ex) {
            log.debug("YouTube browse continuation skipped: {}", ex.getClass().getSimpleName());
            return null;
        }
    }

    private String extractContinuationToken(JsonNode node) {
        if (node == null) return null;
        if (node.isObject()) {
            if (node.has("continuationItemRenderer")) {
                String token = node.get("continuationItemRenderer")
                    .path("continuationEndpoint")
                    .path("continuationCommand")
                    .path("token")
                    .asText("");
                if (!token.isBlank()) {
                    return token;
                }
            }
            for (JsonNode child : node) {
                String found = extractContinuationToken(child);
                if (found != null) return found;
            }
        } else if (node.isArray()) {
            for (JsonNode item : node) {
                String found = extractContinuationToken(item);
                if (found != null) return found;
            }
        }
        return null;
    }

    private void collectLockupAndVideoRenderers(
        JsonNode node,
        Set<String> knownShortIds,
        Set<String> seenIds,
        List<ChannelVideoDto> out
    ) {
        if (node == null || out.size() >= MAX_TAB_VIDEOS) return;
        if (node.isObject()) {
            if (node.has("lockupViewModel")) {
                parseLockupViewModel(node.get("lockupViewModel"), knownShortIds, seenIds, out);
            } else if (node.has("videoRenderer")) {
                parseClassicVideoRenderer(node.get("videoRenderer"), knownShortIds, seenIds, out);
            }
            for (JsonNode child : node) {
                collectLockupAndVideoRenderers(child, knownShortIds, seenIds, out);
                if (out.size() >= MAX_TAB_VIDEOS) break;
            }
        } else if (node.isArray()) {
            for (JsonNode item : node) {
                collectLockupAndVideoRenderers(item, knownShortIds, seenIds, out);
                if (out.size() >= MAX_TAB_VIDEOS) break;
            }
        }
    }

    private void parseLockupViewModel(
        JsonNode lvm,
        Set<String> knownShortIds,
        Set<String> seenIds,
        List<ChannelVideoDto> out
    ) {
        String videoId = lvm.path("contentId").asText("").trim();
        if (videoId.isBlank() || !seenIds.add(videoId)) return;

        String title = lvm.path("metadata").path("lockupMetadataViewModel")
            .path("title").path("content").asText("").trim();
        if (title.isBlank()) title = "YouTube Video (" + videoId + ")";

        long views = 0L;
        String publishedAt = "";
        JsonNode rows = lvm.path("metadata").path("lockupMetadataViewModel")
            .path("metadata").path("contentMetadataViewModel").path("metadataRows");
        if (rows.isArray()) {
            for (JsonNode row : rows) {
                JsonNode parts = row.path("metadataParts");
                if (!parts.isArray()) continue;
                for (JsonNode part : parts) {
                    String text = part.path("text").path("content").asText("");
                    String a11y = part.path("accessibilityLabel").asText("");
                    String combined = !a11y.isBlank() ? a11y : text;
                    if (views == 0L && combined.toLowerCase(Locale.ROOT).contains("view")) {
                        views = parseCompactNumber(combined);
                    } else if (publishedAt.isBlank() && text.toLowerCase(Locale.ROOT).contains("ago")) {
                        publishedAt = parseRelativePublishedIso(text);
                    }
                }
            }
        }

        int durationSec = extractDurationFromOverlays(
            lvm.path("contentImage").path("thumbnailViewModel").path("overlays")
        );
        boolean isShort = knownShortIds.contains(videoId) || (durationSec > 0 && durationSec <= 60);
        String url = isShort
            ? "https://www.youtube.com/shorts/" + videoId
            : "https://www.youtube.com/watch?v=" + videoId;
        out.add(new ChannelVideoDto(
            videoId,
            title,
            url,
            "https://i.ytimg.com/vi/" + videoId + "/hqdefault.jpg",
            publishedAt,
            views,
            0.0,
            0L,
            "",
            isShort,
            title.length(),
            durationSec,
            0L,
            0.0,
            0.0,
            0L,
            false,
            ""
        ));
    }

    private void parseClassicVideoRenderer(
        JsonNode vr,
        Set<String> knownShortIds,
        Set<String> seenIds,
        List<ChannelVideoDto> out
    ) {
        String videoId = vr.path("videoId").asText("").trim();
        if (videoId.isBlank() || !seenIds.add(videoId)) return;

        String title = vr.path("title").path("runs").path(0).path("text").asText(
            vr.path("title").path("simpleText").asText("")
        ).trim();
        if (title.isBlank()) title = "YouTube Video (" + videoId + ")";
        long views = parseCompactNumber(vr.path("viewCountText").path("simpleText").asText("0"));
        String publishedAt = parseRelativePublishedIso(
            vr.path("publishedTimeText").path("simpleText").asText("")
        );
        int durationSec = parseClockDurationSeconds(vr.path("lengthText").path("simpleText").asText(""));
        boolean isShort = knownShortIds.contains(videoId) || (durationSec > 0 && durationSec <= 60);
        out.add(new ChannelVideoDto(
            videoId,
            title,
            isShort ? "https://www.youtube.com/shorts/" + videoId : "https://www.youtube.com/watch?v=" + videoId,
            "https://i.ytimg.com/vi/" + videoId + "/hqdefault.jpg",
            publishedAt,
            views,
            0.0,
            0L,
            "",
            isShort,
            title.length(),
            durationSec,
            0L,
            0.0,
            0.0,
            0L,
            false,
            ""
        ));
    }

    private void collectShortsRenderers(JsonNode node, Set<String> seenIds, List<ChannelVideoDto> out) {
        if (node == null || out.size() >= MAX_TAB_VIDEOS) return;
        if (node.isObject()) {
            if (node.has("shortsLockupViewModel")) {
                JsonNode slvm = node.get("shortsLockupViewModel");
                String videoId = slvm.path("onTap").path("innertubeCommand")
                    .path("reelWatchEndpoint").path("videoId").asText("").trim();
                if (videoId.isBlank()) {
                    String entityId = slvm.path("entityId").asText("");
                    if (entityId.startsWith("shorts-shelf-item-")) {
                        videoId = entityId.substring("shorts-shelf-item-".length());
                    }
                }
                if (!videoId.isBlank() && seenIds.add(videoId)) {
                    String title = slvm.path("overlayMetadata").path("primaryText").path("content").asText("").trim();
                    if (title.isBlank()) title = "YouTube Short (" + videoId + ")";
                    long views = 0L;
                    JsonNode parts = slvm.path("overlayMetadata").path("secondRow").path("metadataParts");
                    if (parts.isArray()) {
                        for (JsonNode part : parts) {
                            String text = part.path("text").path("content").asText("");
                            if (text.toLowerCase(Locale.ROOT).contains("view")) {
                                views = parseCompactNumber(text);
                                break;
                            }
                        }
                    }
                    out.add(new ChannelVideoDto(
                        videoId,
                        title,
                        "https://www.youtube.com/shorts/" + videoId,
                        "https://i.ytimg.com/vi/" + videoId + "/hqdefault.jpg",
                        "",
                        views,
                        0.0,
                        0L,
                        "",
                        true,
                        title.length(),
                        0,
                        0L,
                        0.0,
                        0.0,
                        0L,
                        false,
                        ""
                    ));
                }
            }
            for (JsonNode child : node) {
                collectShortsRenderers(child, seenIds, out);
                if (out.size() >= MAX_TAB_VIDEOS) break;
            }
        } else if (node.isArray()) {
            for (JsonNode item : node) {
                collectShortsRenderers(item, seenIds, out);
                if (out.size() >= MAX_TAB_VIDEOS) break;
            }
        }
    }

    private JsonNode extractYtInitialData(String html) {
        if (html == null || html.isBlank()) return null;
        try {
            int idx = html.indexOf("var ytInitialData");
            if (idx < 0) {
                idx = html.indexOf("window[\"ytInitialData\"]");
            }
            if (idx < 0) {
                return null;
            }
            int braceStart = html.indexOf('{', idx);
            if (braceStart < 0) {
                return null;
            }
            int depth = 0;
            boolean inString = false;
            boolean escaped = false;
            for (int i = braceStart; i < html.length(); i++) {
                char c = html.charAt(i);
                if (escaped) {
                    escaped = false;
                    continue;
                }
                if (c == '\\' && inString) {
                    escaped = true;
                    continue;
                }
                if (c == '"') {
                    inString = !inString;
                    continue;
                }
                if (!inString) {
                    if (c == '{') {
                        depth++;
                    } else if (c == '}') {
                        depth--;
                        if (depth == 0) {
                            return objectMapper.readTree(html.substring(braceStart, i + 1));
                        }
                    }
                }
            }
            return null;
        } catch (Exception ex) {
            log.debug("Failed parsing YouTube metadata: {}", ex.getClass().getSimpleName());
            return null;
        }
    }

    private static int extractDurationFromOverlays(JsonNode overlays) {
        if (!overlays.isArray()) return 0;
        for (JsonNode overlay : overlays) {
            JsonNode badges = overlay.path("thumbnailBottomOverlayViewModel").path("badges");
            if (badges.isArray() && !badges.isEmpty()) {
                int parsed = parseClockDurationSeconds(
                    badges.get(0).path("thumbnailBadgeViewModel").path("text").asText("")
                );
                if (parsed > 0) return parsed;
            }
        }
        return 0;
    }

    static int parseClockDurationSeconds(String clock) {
        if (clock == null || clock.isBlank() || !clock.contains(":")) return 0;
        String[] parts = clock.trim().split(":");
        try {
            if (parts.length == 2) {
                return Integer.parseInt(parts[0]) * 60 + Integer.parseInt(parts[1]);
            }
            if (parts.length == 3) {
                return Integer.parseInt(parts[0]) * 3600
                    + Integer.parseInt(parts[1]) * 60
                    + Integer.parseInt(parts[2]);
            }
        } catch (NumberFormatException ignored) {
            // Skip non-numeric badges such as LIVE
        }
        return 0;
    }

    static String parseRelativePublishedIso(String text) {
        if (text == null || text.isBlank()) return "";
        Matcher m = RELATIVE_TIME_PATTERN.matcher(text.replace('\u00A0', ' '));
        if (!m.find()) return "";
        long amount = Long.parseLong(m.group(1));
        String unit = m.group(2).toLowerCase(Locale.ROOT);
        Instant now = Instant.now();
        Instant approx = switch (unit) {
            case "second" -> now.minus(amount, ChronoUnit.SECONDS);
            case "minute", "min" -> now.minus(amount, ChronoUnit.MINUTES);
            case "hour", "hr" -> now.minus(amount, ChronoUnit.HOURS);
            case "day" -> now.minus(amount, ChronoUnit.DAYS);
            case "week" -> now.minus(amount * 7L, ChronoUnit.DAYS);
            case "month" -> now.minus(amount * 30L, ChronoUnit.DAYS);
            case "year" -> now.minus(amount * 365L, ChronoUnit.DAYS);
            default -> now;
        };
        return approx.truncatedTo(ChronoUnit.SECONDS).toString();
    }

    private List<ChannelVideoDto> parseRssFeed(String feedUrl, boolean forceShort, Set<String> knownShortIds) {
        try {
            HttpRequest request = HttpRequest.newBuilder()
                .uri(URI.create(feedUrl))
                .header("User-Agent", "Mozilla/5.0")
                .timeout(Duration.ofSeconds(6))
                .GET()
                .build();
            HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString());
            if (response.statusCode() != 200 || response.body() == null) {
                return List.of();
            }
            return parseRssXml(response.body(), forceShort, knownShortIds);
        } catch (Exception ex) {
            log.debug("YouTube channel RSS fetch skipped: {}", ex.getClass().getSimpleName());
            return List.of();
        }
    }

    List<ChannelVideoDto> parseRssXml(String xmlBody, boolean forceShort, Set<String> knownShortIds) {
        List<ChannelVideoDto> results = new ArrayList<>();
        try {
            DocumentBuilderFactory factory = DocumentBuilderFactory.newInstance();
            factory.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true);
            Document doc = factory.newDocumentBuilder()
                .parse(new ByteArrayInputStream(xmlBody.getBytes(StandardCharsets.UTF_8)));

            NodeList entries = doc.getElementsByTagName("entry");
            int count = Math.min(entries.getLength(), 15);
            for (int i = 0; i < count; i++) {
                Element entry = (Element) entries.item(i);
                String videoId = getChildText(entry, "yt:videoId");
                String title = getChildText(entry, "title");
                String published = getChildText(entry, "published");
                String url = getAlternateLink(entry, videoId);
                long views = parseLongSafe(getAttributeValue(entry, "media:statistics", "views"));
                double ratingAvg = parseDoubleSafe(getAttributeValue(entry, "media:starRating", "average"));
                long ratingCount = parseLongSafe(getAttributeValue(entry, "media:starRating", "count"));
                String desc = getChildText(entry, "media:description").replaceAll("\\s+", " ");
                if (desc.length() > 220) {
                    desc = desc.substring(0, 220) + "...";
                }
                boolean isShort = forceShort
                    || knownShortIds.contains(videoId)
                    || url.contains("/shorts/")
                    || title.toLowerCase(Locale.ROOT).contains("#short")
                    || desc.toLowerCase(Locale.ROOT).contains("#short");

                if (isShort && !videoId.isBlank()) {
                    url = "https://www.youtube.com/shorts/" + videoId;
                }

                String thumbnailUrl = !videoId.isBlank()
                    ? "https://i.ytimg.com/vi/" + videoId + "/hqdefault.jpg"
                    : "";

                results.add(new ChannelVideoDto(
                    videoId,
                    title,
                    url,
                    thumbnailUrl,
                    published,
                    views,
                    ratingAvg,
                    ratingCount,
                    desc,
                    isShort,
                    title.length()
                ));
            }
        } catch (Exception ex) {
            log.debug("YouTube RSS XML parse skipped: {}", ex.getClass().getSimpleName());
        }
        return results;
    }

    private String fetchHtml(String url) {
        try {
            HttpRequest request = HttpRequest.newBuilder()
                .uri(URI.create(url))
                .header(
                    "User-Agent",
                    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
                )
                .header("Accept-Language", "en-US,en;q=0.9")
                .timeout(Duration.ofSeconds(6))
                .GET()
                .build();
            HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString());
            return response.statusCode() == 200 ? response.body() : null;
        } catch (Exception ex) {
            log.debug("HTML fetch skipped: {}", ex.getClass().getSimpleName());
            return null;
        }
    }

    private void fetchOEmbedMetadata(String canonicalUrl, StringBuilder out) {
        try {
            String encoded = URLEncoder.encode(canonicalUrl, StandardCharsets.UTF_8);
            HttpRequest request = HttpRequest.newBuilder()
                .uri(URI.create("https://www.youtube.com/oembed?url=" + encoded + "&format=json"))
                .timeout(Duration.ofSeconds(4))
                .GET()
                .build();
            HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString());
            if (response.statusCode() == 200) {
                JsonNode node = objectMapper.readTree(response.body());
                if (node.hasNonNull("title")) {
                    out.append("Video Title: ").append(node.get("title").asText()).append("\n");
                }
                if (node.hasNonNull("author_name")) {
                    out.append("Channel Author: ").append(node.get("author_name").asText()).append("\n");
                }
            }
        } catch (Exception ex) {
            log.debug("YouTube oEmbed lookup skipped: {}", ex.getClass().getSimpleName());
        }
    }

    Optional<String> extractRichHighlightContextFromWatchHtml(String watchHtml, int maxChars) {
        if (watchHtml == null || watchHtml.isBlank()) {
            return Optional.empty();
        }
        String peaks = extractMostReplayedPeaks(watchHtml);
        int transcriptBudget = Math.max(1200, maxChars - (peaks.isEmpty() ? 0 : peaks.length() + 2));
        Optional<String> transcript = extractTranscriptFromWatchHtml(watchHtml, transcriptBudget);
        if (peaks.isEmpty()) {
            return transcript;
        }
        if (transcript.isEmpty()) {
            return Optional.of(peaks);
        }
        return Optional.of(peaks + "\n\n" + transcript.get());
    }

    String extractMostReplayedPeaks(String watchHtml) {
        JsonNode root = extractYtInitialData(watchHtml);
        if (root == null) {
            return "";
        }
        record HeatPeak(int startSec, int endSec, double intensity) {}
        List<int[]> rawPeaks = new ArrayList<>();
        HeatMarkerCollector.collect(root, rawPeaks);
        if (rawPeaks.isEmpty()) {
            return "";
        }
        List<HeatPeak> peaks = rawPeaks.stream()
            .map(arr -> new HeatPeak(arr[0], arr[1], arr[2] / 1000.0))
            .sorted(Comparator.comparingDouble(HeatPeak::intensity).reversed())
            .toList();
        List<HeatPeak> selected = new ArrayList<>();
        for (HeatPeak candidate : peaks) {
            boolean overlaps = selected.stream().anyMatch(
                existing -> Math.abs(existing.startSec() - candidate.startSec()) < 20
            );
            if (!overlaps) {
                selected.add(candidate);
                if (selected.size() >= 8) break;
            }
        }
        selected.sort(Comparator.comparingInt(HeatPeak::startSec));
        StringBuilder sb = new StringBuilder("[MOST REPLAYED PEAKS]\n");
        for (HeatPeak peak : selected) {
            sb.append(formatHighlightRange(peak.startSec(), peak.endSec()))
                .append(String.format(Locale.ROOT, " (intensity %.2f)%n", peak.intensity()));
        }
        return sb.toString().trim();
    }

    private static final class HeatMarkerCollector {
        static void collect(JsonNode node, List<int[]> rawOut) {
            if (node == null || rawOut.size() >= 200) return;
            if (node.isObject()) {
                if (node.has("heatMarkerRenderer")) {
                    JsonNode hm = node.get("heatMarkerRenderer");
                    double score = hm.path("heatMarkerIntensityScoreNormalized").asDouble(0.0);
                    long startMs = hm.path("timeRangeStartMillis").asLong(-1L);
                    long durMs = hm.path("markerDurationMillis").asLong(12_000L);
                    if (startMs >= 0 && score >= 0.45) {
                        int startSec = (int) (startMs / 1000L);
                        int spanSec = Math.max(10, Math.min(20, (int) Math.round(durMs / 1000.0)));
                        rawOut.add(new int[] {startSec, startSec + spanSec, (int) Math.round(score * 1000)});
                    }
                }
                for (JsonNode child : node) {
                    collect(child, rawOut);
                }
            } else if (node.isArray()) {
                for (JsonNode item : node) {
                    collect(item, rawOut);
                }
            }
        }
    }

    private static String formatHighlightRange(int startSec, int endSec) {
        return String.format(Locale.ROOT, "%02d:%02d - %02d:%02d", startSec / 60, startSec % 60, endSec / 60, endSec % 60);
    }

    Optional<String> extractTranscriptFromWatchHtml(String watchHtml, int maxChars) {
        if (watchHtml == null || watchHtml.isBlank()) {
            return Optional.empty();
        }
        try {
            Matcher m = CAPTION_TRACKS_PATTERN.matcher(watchHtml);
            if (!m.find()) {
                return Optional.empty();
            }
            JsonNode tracks = objectMapper.readTree(m.group(1));
            if (!tracks.isArray() || tracks.isEmpty()) {
                return Optional.empty();
            }

            String chosenUrl = null;
            for (JsonNode track : tracks) {
                String lang = track.path("languageCode").asText("");
                String baseUrl = track.path("baseUrl").asText("");
                if (!baseUrl.isBlank() && lang.startsWith("en")) {
                    chosenUrl = baseUrl;
                    break;
                }
            }
            if (chosenUrl == null) {
                chosenUrl = tracks.get(0).path("baseUrl").asText("");
            }
            if (chosenUrl == null || chosenUrl.isBlank()) {
                return Optional.empty();
            }
            URI safeTimedTextUri = ai.studiopulse.backend.security.UploadSecurityValidator.validateAllowedRemoteUri(
                chosenUrl,
                Set.of("youtube.com", "googlevideo.com"),
                true
            );

            HttpRequest req = HttpRequest.newBuilder()
                .uri(safeTimedTextUri)
                .header("User-Agent", "Mozilla/5.0")
                .timeout(Duration.ofSeconds(5))
                .GET()
                .build();
            HttpResponse<String> xmlRes = httpClient.send(req, HttpResponse.BodyHandlers.ofString());
            if (xmlRes.statusCode() != 200 || xmlRes.body() == null || xmlRes.body().isBlank()) {
                return Optional.empty();
            }

            return parseTimedTextXml(xmlRes.body(), maxChars);
        } catch (Exception ex) {
            log.debug("TimedText transcript extraction skipped: {}", ex.getClass().getSimpleName());
            return Optional.empty();
        }
    }

    Optional<String> parseTimedTextXml(String xml, int maxChars) {
        try {
            DocumentBuilderFactory factory = DocumentBuilderFactory.newInstance();
            factory.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true);
            Document doc = factory.newDocumentBuilder()
                .parse(new ByteArrayInputStream(xml.getBytes(StandardCharsets.UTF_8)));

            NodeList texts = doc.getElementsByTagName("text");
            if (texts.getLength() == 0) {
                return Optional.empty();
            }

            List<String> lines = new ArrayList<>(texts.getLength());
            int totalChars = 0;
            for (int i = 0; i < texts.getLength(); i++) {
                Element el = (Element) texts.item(i);
                double startSec = parseDoubleSafe(el.getAttribute("start"));
                String lineText = unescapeHtml(el.getTextContent() != null ? el.getTextContent() : "")
                    .replaceAll("\\s+", " ")
                    .trim();
                if (lineText.isBlank()) continue;

                int mins = (int) (startSec / 60);
                int secs = (int) (startSec % 60);
                String formatted = String.format(Locale.ROOT, "[%02d:%02d] %s", mins, secs, lineText);
                lines.add(formatted);
                totalChars += formatted.length() + 1;
            }
            if (lines.isEmpty()) {
                return Optional.empty();
            }

            StringBuilder sb = new StringBuilder();
            if (totalChars <= maxChars) {
                for (String line : lines) {
                    sb.append(line).append('\n');
                }
                return Optional.of(sb.toString().trim());
            }

            // Sample evenly across the entire video timeline so middle & late highlights are visible
            int step = Math.max(1, (int) Math.ceil((double) totalChars / Math.max(1, maxChars)));
            for (int i = 0; i < lines.size(); i += step) {
                String line = lines.get(i);
                if (sb.length() + line.length() + 1 > maxChars) {
                    break;
                }
                sb.append(line).append('\n');
            }
            return sb.isEmpty() ? Optional.empty() : Optional.of(sb.toString().trim());
        } catch (Exception ex) {
            log.debug("Failed to parse TimedText XML: {}", ex.getClass().getSimpleName());
            return Optional.empty();
        }
    }

    public static int parseIsoDurationSeconds(String isoDuration) {
        if (isoDuration == null || isoDuration.isBlank()) {
            return 0;
        }
        Matcher m = ISO_DURATION_PATTERN.matcher(isoDuration.trim());
        if (!m.matches()) {
            return 0;
        }
        int hours = m.group(1) != null ? Integer.parseInt(m.group(1)) : 0;
        int minutes = m.group(2) != null ? Integer.parseInt(m.group(2)) : 0;
        int seconds = m.group(3) != null ? Integer.parseInt(m.group(3)) : 0;
        return hours * 3600 + minutes * 60 + seconds;
    }

    private String extractSubscriberText(String html) {
        if (html == null || html.isBlank()) {
            return null;
        }
        return extractRegexGroup(SUBSCRIBER_ABOUT_PATTERN, html)
            .or(() -> extractRegexGroup(SUBSCRIBER_CONTENT_PATTERN, html))
            .or(() -> extractRegexGroup(SUBSCRIBER_TEXT_PATTERN, html))
            .map(YoutubeIngestionService::unescapeHtml)
            .orElse(null);
    }

    private List<ChannelVideoDto> enrichPublicVideosWithComments(List<ChannelVideoDto> videos) {
        if (videos == null || videos.isEmpty()) {
            return List.of();
        }
        int limit = Math.min(videos.size(), 45);
        try (var executor = Executors.newVirtualThreadPerTaskExecutor()) {
            List<CompletableFuture<ChannelVideoDto>> futures = new ArrayList<>();
            for (int i = 0; i < videos.size(); i++) {
                ChannelVideoDto video = videos.get(i);
                if (i >= limit || video.videoId() == null || video.videoId().isBlank() || video.commentsCount() > 0) {
                    futures.add(CompletableFuture.completedFuture(video));
                    continue;
                }
                futures.add(CompletableFuture.supplyAsync(() -> {
                    String watchHtml = fetchHtml("https://www.youtube.com/watch?v=" + video.videoId());
                    if (watchHtml == null || watchHtml.isBlank()) {
                        return video;
                    }
                    long parsedComments = video.commentsCount() > 0
                        ? video.commentsCount()
                        : extractCommentCountFromWatchHtml(watchHtml);
                    String resolvedPublished = (video.publishedAt() != null && !video.publishedAt().isBlank())
                        ? video.publishedAt()
                        : extractWatchPublishIso(watchHtml);
                    int resolvedDuration = video.durationSeconds() > 0
                        ? video.durationSeconds()
                        : extractWatchLengthSeconds(watchHtml);
                    String resolvedDesc = (video.descriptionSnippet() != null && !video.descriptionSnippet().isBlank())
                        ? video.descriptionSnippet()
                        : extractRegexGroup(META_DESCRIPTION_PATTERN, watchHtml)
                            .map(YoutubeIngestionService::unescapeHtml)
                            .orElse("");
                    String resolvedStart = hasText(video.actualStartTime())
                        ? video.actualStartTime()
                        : extractRegexGroup(WATCH_START_DATE_PATTERN, watchHtml).orElse("");
                    String resolvedEnd = hasText(video.actualEndTime())
                        ? video.actualEndTime()
                        : extractRegexGroup(WATCH_END_DATE_PATTERN, watchHtml).orElse("");
                    boolean detectedBroadcast = video.liveBroadcast()
                        || hasText(resolvedStart)
                        || hasText(resolvedEnd)
                        || WATCH_LIVE_BROADCAST_PATTERN.matcher(watchHtml).find();
                    String resolvedStatus = hasText(video.liveBroadcastStatus())
                        ? video.liveBroadcastStatus()
                        : (detectedBroadcast ? "completed" : "");
                    return new ChannelVideoDto(
                        video.videoId(),
                        video.title(),
                        video.url(),
                        video.thumbnailUrl(),
                        resolvedPublished,
                        video.views(),
                        video.ratingAverage(),
                        video.ratingCount(),
                        resolvedDesc,
                        video.shortVideo(),
                        video.titleLength(),
                        resolvedDuration,
                        parsedComments,
                        video.watchTimeMinutes(),
                        video.avgViewDurationSeconds(),
                        video.subscribersGained(),
                        video.hasCaptions(),
                        video.transcriptPreview(),
                        detectedBroadcast,
                        resolvedStatus,
                        resolvedStart,
                        resolvedEnd,
                        video.scheduledStartTime() != null ? video.scheduledStartTime() : "",
                        video.concurrentViewers()
                    );
                }, executor));
            }
            List<ChannelVideoDto> enriched = new ArrayList<>(futures.stream().map(CompletableFuture::join).toList());
            enriched.sort(Comparator.comparing(
                (ChannelVideoDto v) -> v.publishedAt() != null ? v.publishedAt() : "",
                Comparator.reverseOrder()
            ));
            return enriched;
        } catch (Exception ex) {
            log.debug("Public video comment enrichment skipped: {}", ex.getClass().getSimpleName());
            return videos;
        }
    }

    private static String extractWatchPublishIso(String watchHtml) {
        Optional<String> raw = extractRegexGroup(WATCH_UPLOAD_DATE_PATTERN, watchHtml);
        if (raw.isEmpty()) return "";
        try {
            return java.time.OffsetDateTime.parse(raw.get().trim()).toInstant().toString();
        } catch (Exception ex) {
            return raw.get().trim();
        }
    }

    private static int extractWatchLengthSeconds(String watchHtml) {
        return extractRegexGroup(WATCH_LENGTH_SECONDS_PATTERN, watchHtml)
            .map(raw -> (int) parseLongSafe(raw))
            .orElse(0);
    }

    static long extractCommentCountFromWatchHtml(String watchHtml) {
        if (watchHtml == null || watchHtml.isBlank()) {
            return 0L;
        }
        return extractRegexGroup(WATCH_COMMENT_COUNT_PATTERN, watchHtml)
            .or(() -> extractRegexGroup(WATCH_SIMPLE_COMMENT_PATTERN, watchHtml))
            .or(() -> extractRegexGroup(HEX_ESCAPED_COMMENTS_PATTERN, watchHtml))
            .map(YoutubeIngestionService::parseCompactNumber)
            .orElse(0L);
    }

    static long parseCompactNumber(String raw) {
        if (raw == null || raw.isBlank()) {
            return 0L;
        }
        String cleaned = raw.trim().toUpperCase(Locale.ROOT)
            .replaceAll("\\s*(VIEWS?|SUBSCRIBERS?|COMMENTS?)\\s*$", "")
            .replace(",", "")
            .trim();
        if (cleaned.isBlank()) {
            return 0L;
        }
        double multiplier = 1.0;
        if (cleaned.endsWith("K")) {
            multiplier = 1_000.0;
            cleaned = cleaned.substring(0, cleaned.length() - 1).trim();
        } else if (cleaned.endsWith("M")) {
            multiplier = 1_000_000.0;
            cleaned = cleaned.substring(0, cleaned.length() - 1).trim();
        } else if (cleaned.endsWith("B")) {
            multiplier = 1_000_000_000.0;
            cleaned = cleaned.substring(0, cleaned.length() - 1).trim();
        }
        try {
            return Math.max(0L, Math.round(Double.parseDouble(cleaned) * multiplier));
        } catch (NumberFormatException ex) {
            return 0L;
        }
    }

    private static Optional<String> extractRegexGroup(Pattern pattern, String input) {
        Matcher m = pattern.matcher(input);
        if (m.find() && m.group(1) != null && !m.group(1).isBlank()) {
            return Optional.of(m.group(1));
        }
        return Optional.empty();
    }

    private static String getChildText(Element parent, String tagName) {
        NodeList list = parent.getElementsByTagName(tagName);
        if (list.getLength() > 0 && list.item(0).getTextContent() != null) {
            return list.item(0).getTextContent().trim();
        }
        return "";
    }

    private static String getAlternateLink(Element entry, String videoId) {
        NodeList links = entry.getElementsByTagName("link");
        for (int i = 0; i < links.getLength(); i++) {
            if (links.item(i) instanceof Element el) {
                String href = el.getAttribute("href");
                if (href != null && !href.isBlank()) {
                    return href;
                }
            }
        }
        return !videoId.isBlank() ? "https://www.youtube.com/watch?v=" + videoId : "";
    }

    private static String getAttributeValue(Element entry, String tagName, String attrName) {
        NodeList list = entry.getElementsByTagName(tagName);
        if (list.getLength() > 0 && list.item(0) instanceof Element el) {
            return el.getAttribute(attrName);
        }
        return "";
    }

    private static long parseLongSafe(String raw) {
        try {
            return raw == null || raw.isBlank() ? 0L : Long.parseLong(raw.trim());
        } catch (NumberFormatException ex) {
            return 0L;
        }
    }

    private static double parseDoubleSafe(String raw) {
        try {
            return raw == null || raw.isBlank() ? 0.0 : Double.parseDouble(raw.trim());
        } catch (NumberFormatException ex) {
            return 0.0;
        }
    }

    private static String unescapeHtml(String raw) {
        return raw
            .replace("&amp;", "&")
            .replace("&quot;", "\"")
            .replace("&#39;", "'")
            .replace("&lt;", "<")
            .replace("&gt;", ">");
    }
}
