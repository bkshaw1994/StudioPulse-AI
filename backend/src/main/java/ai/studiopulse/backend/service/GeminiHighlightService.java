package ai.studiopulse.backend.service;

import ai.studiopulse.backend.exception.AiServiceException;
import ai.studiopulse.backend.exception.BadRequestException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.List;
import java.util.Map;

@Slf4j
@Service
public class GeminiHighlightService {

    private static final String GEMINI_API_BASE = "https://generativelanguage.googleapis.com/v1beta/models/";

    public record ClipSuggestion(
        String startTime,
        String endTime,
        String hookTitle,
        String caption,
        List<String> hashtags,
        int viralityScore
    ) {}

    private final String apiKey;
    private final String model;
    private final ObjectMapper objectMapper;
    private final HttpClient httpClient;

    public GeminiHighlightService(
        @Value("${gemini.api.key:${GEMINI_API_KEY:}}") String apiKey,
        @Value("${gemini.model:gemini-3.8-flash}") String model,
        ObjectMapper objectMapper
    ) {
        this.apiKey = apiKey == null ? "" : apiKey.trim();
        this.model = (model == null || model.isBlank()) ? "gemini-3.8-flash" : model.trim();
        this.objectMapper = objectMapper;
        this.httpClient = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(15))
            .build();
    }

    public List<ClipSuggestion> suggestClips(String videoUrl, String transcript, String topicContext) {
        if (apiKey.isBlank()) {
            throw new AiServiceException(
                HttpStatus.SERVICE_UNAVAILABLE,
                "Gemini API Key Missing",
                "GEMINI_API_KEY is not configured on the server."
            );
        }
        String safeTranscript = transcript == null ? "" : transcript.trim();
        String safeTopic = topicContext == null ? "" : topicContext.trim();
        if (safeTranscript.isBlank() && safeTopic.isBlank() && (videoUrl == null || videoUrl.isBlank())) {
            throw new BadRequestException("Provide a videoUrl, transcript, or topic context.");
        }

        String prompt = """
            Analyze this gaming/creator video context and return a JSON array of 3 to 5 best Shorts/Reels clip candidates.
            Each item MUST be a JSON object with exact keys:
            - "startTime": string in "HH:MM:SS"
            - "endTime": string in "HH:MM:SS" (25-59 seconds after startTime)
            - "hookTitle": short high-retention 3-second on-screen title (max 60 chars)
            - "caption": engaging YouTube Shorts / Instagram Reels caption
            - "hashtags": array of 5-8 relevant gaming/creator hashtags
            - "viralityScore": integer 1-100

            Video URL: %s
            Topic / Quest Context: %s
            Transcript / Chapters:
            %s
            """.formatted(
            videoUrl == null ? "" : videoUrl.trim(),
            safeTopic,
            safeTranscript
        );

        Map<String, Object> body = Map.of(
            "contents", List.of(
                Map.of("parts", List.of(Map.of("text", prompt)))
            ),
            "generationConfig", Map.of(
                "responseMimeType", "application/json",
                "temperature", 0.4
            )
        );

        try {
            String requestJson = objectMapper.writeValueAsString(body);
            HttpRequest request = HttpRequest.newBuilder()
                .uri(URI.create(GEMINI_API_BASE + model + ":generateContent"))
                .timeout(Duration.ofSeconds(60))
                .header("Content-Type", "application/json")
                .header("x-goog-api-key", apiKey)
                .POST(HttpRequest.BodyPublishers.ofString(requestJson))
                .build();

            HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString());
            int status = response.statusCode();
            if (status == 429) {
                throw new AiServiceException(
                    HttpStatus.TOO_MANY_REQUESTS,
                    "Gemini Rate Limit Reached",
                    "Gemini free-tier rate limit exceeded (HTTP 429). Please wait and retry."
                );
            }
            if (status == 403 || status == 401) {
                throw new AiServiceException(
                    HttpStatus.FORBIDDEN,
                    "Invalid Gemini API Key",
                    "Gemini API rejected the configured key (HTTP " + status + ")."
                );
            }
            if (status < 200 || status >= 300) {
                throw new AiServiceException(
                    HttpStatus.BAD_GATEWAY,
                    "Gemini API Error",
                    "Gemini API returned HTTP " + status
                );
            }

            return parseClipsFromResponse(response.body());
        } catch (AiServiceException | BadRequestException ex) {
            throw ex;
        } catch (IOException | InterruptedException ex) {
            if (ex instanceof InterruptedException) {
                Thread.currentThread().interrupt();
            }
            throw new AiServiceException(
                HttpStatus.BAD_GATEWAY,
                "Gemini Request Failed",
                "Unable to reach Gemini API: " + ex.getMessage(),
                ex
            );
        }
    }

    private List<ClipSuggestion> parseClipsFromResponse(String rawBody) {
        try {
            JsonNode root = objectMapper.readTree(rawBody);
            String text = root.path("candidates").path(0).path("content").path("parts").path(0).path("text").asText("");
            String cleaned = stripCodeFences(text);
            if (cleaned.isBlank()) {
                return List.of();
            }
            return objectMapper.readValue(cleaned, new TypeReference<List<ClipSuggestion>>() {});
        } catch (Exception ex) {
            log.warn("Failed to parse Gemini clip suggestions JSON: {}", ex.getMessage());
            throw new AiServiceException(
                HttpStatus.BAD_GATEWAY,
                "Invalid Gemini JSON Response",
                "Gemini returned an unexpected JSON format. Please retry.",
                ex
            );
        }
    }

    private static String stripCodeFences(String raw) {
        String trimmed = raw == null ? "" : raw.trim();
        if (trimmed.startsWith("```")) {
            int firstNewline = trimmed.indexOf('\n');
            if (firstNewline > 0) {
                trimmed = trimmed.substring(firstNewline + 1);
            }
            if (trimmed.endsWith("```")) {
                trimmed = trimmed.substring(0, trimmed.length() - 3);
            }
        }
        return trimmed.trim();
    }
}
