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

    private final ObjectMapper objectMapper;
    private final HttpClient httpClient;

    @Autowired
    public YoutubeIngestionService(ObjectMapper objectMapper) {
        this(
            objectMapper,
            HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(5))
                .followRedirects(HttpClient.Redirect.NORMAL)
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

        List<ChannelVideoDto> videos = channelId != null
            ? fetchChannelRssVideos(channelId, canonicalChannelUrl)
            : List.of();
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
                    if (watchHtml != null) {
                        richDesc = extractRegexGroup(META_DESCRIPTION_PATTERN, watchHtml)
                            .map(YoutubeIngestionService::unescapeHtml)
                            .orElse(base.descriptionSnippet());
                        transcript = extractTranscriptFromWatchHtml(watchHtml, 1200);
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
                        base.durationSeconds(),
                        base.commentsCount(),
                        base.watchTimeMinutes(),
                        base.avgViewDurationSeconds(),
                        base.subscribersGained(),
                        transcript.isPresent(),
                        transcript.orElse("")
                    );
                }
            } catch (Exception ex) {
                log.debug("Channel snapshot lookup failed for video {}: {}", videoId, ex.getMessage());
            }
        }

        StringBuilder meta = new StringBuilder();
        fetchOEmbedMetadata(watchUrl, meta);
        String watchHtml = fetchHtml(watchUrl);
        Optional<String> transcript = Optional.empty();
        if (watchHtml != null) {
            extractRegexGroup(META_DESCRIPTION_PATTERN, watchHtml)
                .ifPresent(d -> meta.append("Video Metadata Description: ").append(unescapeHtml(d)).append("\n"));
            transcript = extractTranscriptFromWatchHtml(watchHtml, 1200);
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
            0,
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
        Set<String> knownShortIds = fetchShortsTabVideoIds(canonicalChannelUrl);
        List<ChannelVideoDto> primaryFeed = parseRssFeed(
            "https://www.youtube.com/feeds/videos.xml?channel_id=" + channelId,
            false,
            knownShortIds
        );
        List<ChannelVideoDto> shortsFeed = (channelId.startsWith("UC") && channelId.length() > 2)
            ? parseRssFeed(
                "https://www.youtube.com/feeds/videos.xml?playlist_id=UUSH" + channelId.substring(2),
                true,
                knownShortIds
            )
            : List.of();

        return mergeChannelFeeds(primaryFeed, shortsFeed, knownShortIds);
    }

    List<ChannelVideoDto> mergeChannelFeeds(
        List<ChannelVideoDto> primaryFeed,
        List<ChannelVideoDto> shortsFeed,
        Set<String> knownShortIds
    ) {
        Map<String, ChannelVideoDto> byId = new LinkedHashMap<>();
        for (ChannelVideoDto video : shortsFeed) {
            if (video.videoId() != null && !video.videoId().isBlank()) {
                byId.put(video.videoId(), markAsShort(video));
            }
        }
        for (ChannelVideoDto video : primaryFeed) {
            if (video.videoId() == null || video.videoId().isBlank()) {
                continue;
            }
            boolean isShort = video.shortVideo()
                || byId.containsKey(video.videoId())
                || knownShortIds.contains(video.videoId());
            ChannelVideoDto normalized = isShort ? markAsShort(video) : video;
            byId.putIfAbsent(video.videoId(), normalized);
            if (isShort && !byId.get(video.videoId()).shortVideo()) {
                byId.put(video.videoId(), normalized);
            }
        }

        List<ChannelVideoDto> merged = new ArrayList<>(byId.values());
        merged.sort(Comparator.comparing(
            (ChannelVideoDto v) -> v.publishedAt() != null ? v.publishedAt() : "",
            Comparator.reverseOrder()
        ));
        return merged;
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
            video.transcriptPreview()
        );
    }

    private Set<String> fetchShortsTabVideoIds(String canonicalChannelUrl) {
        Set<String> shortIds = new HashSet<>();
        if (canonicalChannelUrl == null || canonicalChannelUrl.isBlank()) {
            return shortIds;
        }
        String shortsTabUrl = canonicalChannelUrl.endsWith("/")
            ? canonicalChannelUrl + "shorts"
            : canonicalChannelUrl + "/shorts";
        String html = fetchHtml(shortsTabUrl);
        if (html == null || html.isBlank()) {
            return shortIds;
        }
        Matcher m = SHORTS_LINK_IN_HTML.matcher(html);
        while (m.find() && shortIds.size() < 60) {
            shortIds.add(m.group(1));
        }
        return shortIds;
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
            log.debug("YouTube channel RSS fetch skipped for {}: {}", feedUrl, ex.getMessage());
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
            log.debug("YouTube RSS XML parse skipped: {}", ex.getMessage());
        }
        return results;
    }

    private String fetchHtml(String url) {
        try {
            HttpRequest request = HttpRequest.newBuilder()
                .uri(URI.create(url))
                .header("User-Agent", "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36")
                .header("Accept-Language", "en-US,en;q=0.9")
                .timeout(Duration.ofSeconds(6))
                .GET()
                .build();
            HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString());
            return response.statusCode() == 200 ? response.body() : null;
        } catch (Exception ex) {
            log.debug("HTML fetch skipped for {}: {}", url, ex.getMessage());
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
            log.debug("YouTube oEmbed lookup skipped for {}: {}", canonicalUrl, ex.getMessage());
        }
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

            HttpRequest req = HttpRequest.newBuilder()
                .uri(URI.create(chosenUrl))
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
            log.debug("TimedText transcript extraction skipped: {}", ex.getMessage());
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

            StringBuilder sb = new StringBuilder();
            for (int i = 0; i < texts.getLength(); i++) {
                Element el = (Element) texts.item(i);
                double startSec = parseDoubleSafe(el.getAttribute("start"));
                String lineText = unescapeHtml(el.getTextContent() != null ? el.getTextContent() : "")
                    .replaceAll("\\s+", " ")
                    .trim();
                if (lineText.isBlank()) continue;

                int mins = (int) (startSec / 60);
                int secs = (int) (startSec % 60);
                String formatted = String.format(Locale.ROOT, "[%02d:%02d] %s%n", mins, secs, lineText);
                if (sb.length() + formatted.length() > maxChars) {
                    break;
                }
                sb.append(formatted);
            }
            return sb.isEmpty() ? Optional.empty() : Optional.of(sb.toString().trim());
        } catch (Exception ex) {
            log.debug("Failed to parse TimedText XML: {}", ex.getMessage());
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
        int limit = Math.min(videos.size(), 20);
        try (var executor = Executors.newVirtualThreadPerTaskExecutor()) {
            List<CompletableFuture<ChannelVideoDto>> futures = new ArrayList<>();
            for (int i = 0; i < videos.size(); i++) {
                ChannelVideoDto video = videos.get(i);
                if (i >= limit || video.videoId() == null || video.videoId().isBlank() || video.commentsCount() > 0) {
                    futures.add(CompletableFuture.completedFuture(video));
                    continue;
                }
                futures.add(CompletableFuture.supplyAsync(() -> {
                    long parsedComments = fetchPublicVideoCommentCount(video.videoId());
                    if (parsedComments <= 0) {
                        return video;
                    }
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
                        parsedComments,
                        video.watchTimeMinutes(),
                        video.avgViewDurationSeconds(),
                        video.subscribersGained(),
                        video.hasCaptions(),
                        video.transcriptPreview()
                    );
                }, executor));
            }
            return futures.stream().map(CompletableFuture::join).toList();
        } catch (Exception ex) {
            log.debug("Public video comment enrichment skipped: {}", ex.getMessage());
            return videos;
        }
    }

    private long fetchPublicVideoCommentCount(String videoId) {
        String watchHtml = fetchHtml("https://www.youtube.com/watch?v=" + videoId);
        return extractCommentCountFromWatchHtml(watchHtml);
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
