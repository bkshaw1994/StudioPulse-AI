package ai.studiopulse.backend.controller;

import ai.studiopulse.backend.dto.GenerationDtos.ChannelVideoDto;
import ai.studiopulse.backend.dto.ProjectDtos.ConnectChannelRequest;
import ai.studiopulse.backend.dto.ProjectDtos.ProjectResponse;
import ai.studiopulse.backend.security.CustomUserDetails;
import ai.studiopulse.backend.service.HistoryService;
import ai.studiopulse.backend.service.ProjectService;
import ai.studiopulse.backend.service.YoutubeIngestionService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.regex.Matcher;
import java.util.regex.Pattern;

@RestController
@RequestMapping("/api/channel")
@RequiredArgsConstructor
@Tag(name = "Channel Workspace", description = "Single YouTube channel workspace per authenticated user")
public class ChannelController {

    private static final Pattern HANDLE_PATTERN = Pattern.compile("(@[A-Za-z0-9_.-]+)");

    private final ProjectService projectService;
    private final YoutubeIngestionService youtubeIngestionService;
    private final HistoryService historyService;

    @GetMapping
    @Operation(summary = "Get the signed-in user's connected YouTube channel workspace (or 204 if not yet connected)")
    public ResponseEntity<ProjectResponse> getMyChannel(
        @AuthenticationPrincipal CustomUserDetails principal
    ) {
        ProjectResponse channel = projectService.getPrimaryChannelWorkspace(principal.getId());
        if (channel == null) {
            return ResponseEntity.noContent().build();
        }
        return ResponseEntity.ok(channel);
    }

    @PutMapping
    @Operation(summary = "Connect or update the signed-in user's YouTube channel")
    public ResponseEntity<ProjectResponse> connectMyChannel(
        @Valid @RequestBody ConnectChannelRequest request,
        @AuthenticationPrincipal CustomUserDetails principal
    ) {
        String normalizedUrl = youtubeIngestionService.normalizeChannelUrl(request.channelUrl());
        String derivedTitle = deriveTitle(normalizedUrl);
        ProjectResponse updated = projectService.connectOrUpdatePrimaryChannel(
            request, normalizedUrl, derivedTitle, principal.getId()
        );
        historyService.record(principal.getId(), "CHANNEL", "CONNECTED");
        return ResponseEntity.ok(updated);
    }

    @GetMapping("/videos/{videoId}")
    @Operation(summary = "Fetch current details for a specific YouTube video in the user's channel")
    public ResponseEntity<ChannelVideoDto> getChannelVideoDetails(
        @PathVariable String videoId,
        @AuthenticationPrincipal CustomUserDetails principal
    ) {
        ProjectResponse channel = projectService.getPrimaryChannelWorkspace(principal.getId());
        String channelUrl = channel != null ? channel.youtubeUrl() : null;
        return ResponseEntity.ok(youtubeIngestionService.fetchVideoDetails(videoId, channelUrl));
    }

    private static String deriveTitle(String normalizedUrl) {
        Matcher m = HANDLE_PATTERN.matcher(normalizedUrl);
        if (m.find()) {
            return m.group(1);
        }
        int lastSlash = normalizedUrl.lastIndexOf('/');
        if (lastSlash >= 0 && lastSlash < normalizedUrl.length() - 1) {
            return normalizedUrl.substring(lastSlash + 1);
        }
        return "My YouTube Channel";
    }
}
