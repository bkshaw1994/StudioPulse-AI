package ai.studiopulse.backend.service;

import ai.studiopulse.backend.dto.GenerationDtos.ChannelSnapshotDto;
import ai.studiopulse.backend.dto.GenerationDtos.ChannelVideoDto;
import ai.studiopulse.backend.exception.BadRequestException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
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
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

@Slf4j
@Service
@RequiredArgsConstructor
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
        "\"subscriberCountText\"\\s*:\\s*\\{[^}]*\"simpleText\"\\s*:\\s*\"([^\"]+)\""
    );

    private final ObjectMapper objectMapper;
    private final HttpClient httpClient = HttpClient.newBuilder()
        .connectTimeout(Duration.ofSeconds(5))
        .followRedirects(HttpClient.Redirect.NORMAL)
        .build();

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
        fetchWatchDescription(canonicalUrl, context);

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
            subscriberText = extractRegexGroup(SUBSCRIBER_TEXT_PATTERN, pageHtml)
                .map(YoutubeIngestionService::unescapeHtml)
                .orElse(null);
            channelDescription = extractRegexGroup(META_DESCRIPTION_PATTERN, pageHtml)
                .map(YoutubeIngestionService::unescapeHtml)
                .orElse(null);
        }

        List<ChannelVideoDto> videos = channelId != null
            ? fetchChannelRssVideos(channelId)
            : List.of();

        return buildSnapshotStats(
            channelId,
            channelTitle,
            canonicalChannelUrl,
            avatarUrl,
            subscriberText,
            channelDescription,
            videos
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
                    StringBuilder fullDesc = new StringBuilder();
                    fetchWatchDescription(watchUrl, fullDesc);
                    String richDesc = fullDesc.length() > 0
                        ? fullDesc.toString().replace("Video Metadata Description: ", "").trim()
                        : base.descriptionSnippet();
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
                        base.titleLength()
                    );
                }
            } catch (Exception ex) {
                log.debug("Channel snapshot lookup failed for video {}: {}", videoId, ex.getMessage());
            }
        }

        StringBuilder meta = new StringBuilder();
        fetchOEmbedMetadata(watchUrl, meta);
        fetchWatchDescription(watchUrl, meta);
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
            title.length()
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

        context.append(String.format(
            Locale.ROOT,
            "Catalog Summary (%d recent videos): Total Views=%d, Avg Views=%.0f, Median Views=%d, Max Views=%d, Avg Days Between Uploads=%.1f, Shorts=%d, LongForm=%d%n",
            snapshot.videoCount(),
            snapshot.totalViews(),
            snapshot.averageViews(),
            snapshot.medianViews(),
            snapshot.maxViews(),
            snapshot.averageDaysBetweenUploads(),
            snapshot.shortsCount(),
            snapshot.longFormCount()
        ));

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

    ChannelSnapshotDto buildSnapshotStats(
        String channelId,
        String channelTitle,
        String channelUrl,
        String avatarUrl,
        String subscriberText,
        String channelDescription,
        List<ChannelVideoDto> videos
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
            videos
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

    private List<ChannelVideoDto> fetchChannelRssVideos(String channelId) {
        List<ChannelVideoDto> results = new ArrayList<>();
        try {
            String feedUrl = "https://www.youtube.com/feeds/videos.xml?channel_id=" + channelId;
            HttpRequest request = HttpRequest.newBuilder()
                .uri(URI.create(feedUrl))
                .header("User-Agent", "Mozilla/5.0")
                .timeout(Duration.ofSeconds(6))
                .GET()
                .build();
            HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString());
            if (response.statusCode() != 200 || response.body() == null) {
                return results;
            }

            DocumentBuilderFactory factory = DocumentBuilderFactory.newInstance();
            factory.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true);
            Document doc = factory.newDocumentBuilder()
                .parse(new ByteArrayInputStream(response.body().getBytes(StandardCharsets.UTF_8)));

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
                boolean isShort = url.contains("/shorts/")
                    || title.toLowerCase(Locale.ROOT).contains("#short")
                    || desc.toLowerCase(Locale.ROOT).contains("#short");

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
            log.debug("YouTube channel RSS fetch skipped for {}: {}", channelId, ex.getMessage());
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

    private void fetchWatchDescription(String canonicalUrl, StringBuilder out) {
        String html = fetchHtml(canonicalUrl);
        if (html != null) {
            extractRegexGroup(META_DESCRIPTION_PATTERN, html)
                .ifPresent(desc -> out.append("Video Metadata Description: ").append(unescapeHtml(desc)).append("\n"));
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
