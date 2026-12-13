package ai.studiopulse.backend.controller;

import ai.studiopulse.backend.dto.HistoryDtos.HistoryEventResponse;
import ai.studiopulse.backend.security.CustomUserDetails;
import ai.studiopulse.backend.service.HistoryService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
@RequestMapping("/api/history")
@RequiredArgsConstructor
@Tag(name = "History", description = "Recent application changes for the signed-in user")
public class HistoryController {

    private final HistoryService historyService;

    @GetMapping
    @Operation(summary = "List the 200 most recent application changes")
    public ResponseEntity<List<HistoryEventResponse>> listRecentEvents(
        @AuthenticationPrincipal CustomUserDetails principal
    ) {
        return ResponseEntity.ok(historyService.listRecentEvents(principal.getId()));
    }
}
