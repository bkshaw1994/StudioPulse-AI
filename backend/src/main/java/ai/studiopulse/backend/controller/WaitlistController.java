package ai.studiopulse.backend.controller;

import ai.studiopulse.backend.entity.LaunchSubscriber;
import ai.studiopulse.backend.repository.LaunchSubscriberRepository;
import ai.studiopulse.backend.service.SupabaseSyncService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.time.Instant;
import java.util.Locale;
import java.util.Optional;
import java.util.UUID;

@RestController
@RequestMapping("/api/public/waitlist")
@RequiredArgsConstructor
@Tag(name = "Launch Waitlist", description = "Public launch notification subscriptions")
public class WaitlistController {

    private final LaunchSubscriberRepository launchSubscriberRepository;

    @Autowired(required = false)
    private SupabaseSyncService supabaseSyncService;

    public record WaitlistSubscribeRequest(
        @NotBlank(message = "Email is required")
        @Email(message = "Please enter a valid email address")
        @Size(max = 255, message = "Email must not exceed 255 characters")
        String email,

        @Size(max = 120, message = "Name must not exceed 120 characters")
        String fullName,

        @Size(max = 500, message = "YouTube channel URL must not exceed 500 characters")
        String youtubeChannelUrl,

        @Size(max = 64, message = "Source must not exceed 64 characters")
        String source
    ) {}

    public record WaitlistSubscribeResponse(
        UUID id,
        String email,
        boolean alreadySubscribed,
        String message,
        Instant createdAt
    ) {}

    @PostMapping
    @Transactional
    @Operation(summary = "Subscribe to launch notifications for StudioPulse AI v2")
    public ResponseEntity<WaitlistSubscribeResponse> subscribe(
        @Valid @RequestBody WaitlistSubscribeRequest request
    ) {
        String normalizedEmail = request.email().trim().toLowerCase(Locale.ROOT);
        Optional<LaunchSubscriber> existing = launchSubscriberRepository.findByEmailIgnoreCase(normalizedEmail);
        if (existing.isPresent()) {
            LaunchSubscriber sub = existing.get();
            return ResponseEntity.ok(new WaitlistSubscribeResponse(
                sub.getId(),
                sub.getEmail(),
                true,
                "You're already subscribed! We'll notify you as soon as StudioPulse AI launches.",
                sub.getCreatedAt()
            ));
        }

        LaunchSubscriber subscriber = LaunchSubscriber.builder()
            .email(normalizedEmail)
            .fullName(trimToNull(request.fullName()))
            .youtubeChannelUrl(trimToNull(request.youtubeChannelUrl()))
            .source(trimToNull(request.source()) != null ? trimToNull(request.source()) : "marketing-waitlist")
            .build();

        LaunchSubscriber saved = launchSubscriberRepository.save(subscriber);
        if (supabaseSyncService != null) {
            supabaseSyncService.syncLaunchSubscriber(saved);
        }

        return ResponseEntity.status(HttpStatus.CREATED).body(new WaitlistSubscribeResponse(
            saved.getId(),
            saved.getEmail(),
            false,
            "You're on the list! We'll notify you as soon as StudioPulse AI launches.",
            saved.getCreatedAt()
        ));
    }

    private static String trimToNull(String value) {
        if (value == null) return null;
        String trimmed = value.trim();
        return trimmed.isEmpty() ? null : trimmed;
    }
}
