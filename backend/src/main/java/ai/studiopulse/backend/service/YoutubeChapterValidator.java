package ai.studiopulse.backend.service;

import ai.studiopulse.backend.dto.GenerationDtos.ChapterItemDto;
import ai.studiopulse.backend.exception.BadRequestException;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

@Component
public class YoutubeChapterValidator {

    private static final Pattern TIMESTAMP_PATTERN = Pattern.compile("^(?:(\\d{1,2}):)?(\\d{1,2}):(\\d{2})$");
    private static final int MIN_CHAPTERS = 3;
    private static final int MIN_SPACING_SECONDS = 10;

    public void validateStrict(List<ChapterItemDto> chapters) {
        if (chapters == null || chapters.size() < MIN_CHAPTERS) {
            throw new BadRequestException("YouTube chapters must contain at least " + MIN_CHAPTERS + " chapters");
        }

        int previousSeconds = -1;
        for (int i = 0; i < chapters.size(); i++) {
            ChapterItemDto chapter = chapters.get(i);
            int seconds = parseTimestampSeconds(chapter.timestamp());

            if (i == 0 && seconds != 0) {
                throw new BadRequestException("First YouTube chapter must start at 00:00 (found " + chapter.timestamp() + ")");
            }
            if (i > 0) {
                if (seconds <= previousSeconds) {
                    throw new BadRequestException(
                        "YouTube chapters must be strictly chronological (" + chapter.timestamp() + " is not after previous)"
                    );
                }
                if (seconds - previousSeconds < MIN_SPACING_SECONDS) {
                    throw new BadRequestException(
                        "YouTube chapters must have at least " + MIN_SPACING_SECONDS + " seconds between timestamps"
                    );
                }
            }
            previousSeconds = seconds;
        }
    }

    public List<ChapterItemDto> enforceAndNormalize(List<ChapterItemDto> rawChapters) {
        List<IndexedChapter> parsed = new ArrayList<>();
        if (rawChapters != null) {
            for (int i = 0; i < rawChapters.size(); i++) {
                ChapterItemDto ch = rawChapters.get(i);
                if (ch == null || ch.title() == null || ch.title().isBlank()) {
                    continue;
                }
                int secs = safeParseSeconds(ch.timestamp(), i * 30);
                parsed.add(new IndexedChapter(secs, ch.title().trim(), safeSummary(ch.summary())));
            }
        }

        if (parsed.isEmpty()) {
            return List.of(
                new ChapterItemDto("00:00", "Introduction & Core Premise", "Opening hook and overview of the main topic."),
                new ChapterItemDto("01:00", "Core Deep Dive", "Primary breakdown of key concepts and workflow."),
                new ChapterItemDto("02:30", "Key Takeaways & Next Steps", "Summary of practical insights and closing call to action.")
            );
        }

        parsed.sort(Comparator.comparingInt(IndexedChapter::seconds));

        List<ChapterItemDto> normalized = new ArrayList<>();
        int expectedMin = 0;
        for (int i = 0; i < parsed.size(); i++) {
            IndexedChapter item = parsed.get(i);
            int clampedSeconds = (i == 0) ? 0 : Math.max(item.seconds(), expectedMin);
            normalized.add(new ChapterItemDto(
                formatTimestamp(clampedSeconds),
                item.title(),
                item.summary()
            ));
            expectedMin = clampedSeconds + MIN_SPACING_SECONDS;
        }

        while (normalized.size() < MIN_CHAPTERS) {
            int idx = normalized.size();
            int nextSeconds = Math.max(expectedMin, idx * 45);
            String title = idx == 1 ? "Main Breakdown" : "Wrap-Up & Takeaways";
            String summary = idx == 1
                ? "Core walkthrough and supporting details."
                : "Final summary and actionable takeaways.";
            normalized.add(new ChapterItemDto(formatTimestamp(nextSeconds), title, summary));
            expectedMin = nextSeconds + MIN_SPACING_SECONDS;
        }

        return normalized;
    }

    public int parseTimestampSeconds(String timestamp) {
        if (timestamp == null || timestamp.isBlank()) {
            throw new BadRequestException("Chapter timestamp must not be blank");
        }
        Matcher matcher = TIMESTAMP_PATTERN.matcher(timestamp.trim());
        if (!matcher.matches()) {
            throw new BadRequestException("Invalid chapter timestamp format '" + timestamp + "' (expected MM:SS or HH:MM:SS)");
        }
        int hours = matcher.group(1) != null ? Integer.parseInt(matcher.group(1)) : 0;
        int minutes = Integer.parseInt(matcher.group(2));
        int seconds = Integer.parseInt(matcher.group(3));
        if (seconds >= 60 || (matcher.group(1) != null && minutes >= 60)) {
            throw new BadRequestException("Invalid time component in timestamp '" + timestamp + "'");
        }
        return hours * 3600 + minutes * 60 + seconds;
    }

    public String formatTimestamp(int totalSeconds) {
        int clamped = Math.max(0, totalSeconds);
        int hours = clamped / 3600;
        int minutes = (clamped % 3600) / 60;
        int seconds = clamped % 60;
        if (hours > 0) {
            return String.format("%02d:%02d:%02d", hours, minutes, seconds);
        }
        return String.format("%02d:%02d", minutes, seconds);
    }

    private int safeParseSeconds(String timestamp, int fallbackSeconds) {
        try {
            return parseTimestampSeconds(timestamp);
        } catch (BadRequestException ex) {
            return fallbackSeconds;
        }
    }

    private static String safeSummary(String summary) {
        return (summary != null && !summary.isBlank())
            ? summary.trim()
            : "Section breakdown and key talking points.";
    }

    private record IndexedChapter(int seconds, String title, String summary) {}
}
