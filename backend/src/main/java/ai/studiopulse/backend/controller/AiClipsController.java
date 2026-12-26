package ai.studiopulse.backend.controller;

import ai.studiopulse.backend.exception.BadRequestException;
import ai.studiopulse.backend.service.GeminiHighlightService;
import ai.studiopulse.backend.service.GeminiHighlightService.ClipSuggestion;
import ai.studiopulse.backend.service.VideoCutService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.nio.file.Path;
import java.util.List;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

@RestController
@RequestMapping("/api/ai")
@Tag(name = "AI Auto-Shorts", description = "Gemini highlight detection and 9:16 Short rendering")
public class AiClipsController {

    private static final Pattern YOUTUBE_ID_PATTERN = Pattern.compile(
        "(?:v=|youtu\\.be/|shorts/)([A-Za-z0-9_-]{6,15})"
    );

    public record SuggestClipsRequest(
        String videoUrl,
        String transcript,
        String topicContext
    ) {}

    public record SuggestClipsResponse(
        List<ClipSuggestion> clips
    ) {}

    public record GenerateShortRequest(
        String videoUrl,
        String startTime,
        String endTime,
        String hookTitle
    ) {}

    public record GenerateShortResponse(
        UUID shortId,
        String clipPath,
        String clipUrl,
        String hookTitle,
        String clipTimeRange
    ) {}

    private final GeminiHighlightService geminiHighlightService;
    private final VideoCutService videoCutService;

    public AiClipsController(
        GeminiHighlightService geminiHighlightService,
        VideoCutService videoCutService
    ) {
        this.geminiHighlightService = geminiHighlightService;
        this.videoCutService = videoCutService;
    }

    @PostMapping("/suggest-clips")
    @Operation(summary = "Analyze transcript/video context with Gemini and suggest 3-5 viral Shorts")
    public ResponseEntity<SuggestClipsResponse> suggestClips(@RequestBody SuggestClipsRequest request) {
        List<ClipSuggestion> clips = geminiHighlightService.suggestClips(
            request.videoUrl(),
            request.transcript(),
            request.topicContext()
        );
        return ResponseEntity.ok(new SuggestClipsResponse(clips));
    }

    @PostMapping("/generate-short")
    @Operation(summary = "Cut a 9:16 vertical Short from YouTube using VideoCutService with burned-in hookTitle")
    public ResponseEntity<GenerateShortResponse> generateShort(@RequestBody GenerateShortRequest request) {
        String videoId = extractYoutubeVideoId(request.videoUrl());
        String start = toMmSs(request.startTime());
        String end = toMmSs(request.endTime());
        String range = start + "-" + end;
        UUID shortId = UUID.randomUUID();
        Path rendered = videoCutService.cutYoutubeClipToShort(
            shortId,
            videoId,
            range,
            request.hookTitle() == null ? "" : request.hookTitle().trim()
        );
        return ResponseEntity.ok(
            new GenerateShortResponse(
                shortId,
                rendered.toString(),
                "/api/shorts-queue/" + shortId + "/clip.mp4",
                request.hookTitle(),
                range
            )
        );
    }

    private static String extractYoutubeVideoId(String videoUrl) {
        if (videoUrl == null || videoUrl.isBlank()) {
            throw new BadRequestException("videoUrl is required");
        }
        String trimmed = videoUrl.trim();
        if (trimmed.matches("^[A-Za-z0-9_-]{6,15}$")) {
            return trimmed;
        }
        Matcher m = YOUTUBE_ID_PATTERN.matcher(trimmed);
        if (m.find()) {
            return m.group(1);
        }
        throw new BadRequestException("Invalid YouTube videoUrl");
    }

    private static String toMmSs(String hhMmSs) {
        if (hhMmSs == null || hhMmSs.isBlank()) {
            return "00:00";
        }
        String[] parts = hhMmSs.trim().split(":");
        if (parts.length == 3) {
            int h = Integer.parseInt(parts[0]);
            int m = Integer.parseInt(parts[1]) + h * 60;
            return String.format("%02d:%s", m, parts[2]);
        }
        return hhMmSs.trim();
    }
}
