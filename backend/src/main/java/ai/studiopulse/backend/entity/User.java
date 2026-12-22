package ai.studiopulse.backend.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.PrePersist;
import jakarta.persistence.PreUpdate;
import jakarta.persistence.Table;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.UUID;

@Entity
@Table(
    name = "users",
    indexes = {
        @Index(name = "idx_users_email", columnList = "email", unique = true)
    }
)
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class User {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(nullable = false, unique = true, length = 255)
    private String email;

    @Column(nullable = false, length = 120)
    private String fullName;

    @Column(nullable = false, length = 255)
    private String passwordHash;

    @Column(name = "encrypted_gemini_key", columnDefinition = "TEXT")
    private String encryptedGeminiKey;

    @Column(name = "key_iv", length = 64)
    private String keyIv;

    @Column(name = "key_last4", length = 4)
    private String keyLast4;

    @Column(name = "encrypted_youtube_oauth", columnDefinition = "TEXT")
    private String encryptedYoutubeOauth;

    @Column(name = "youtube_oauth_iv", length = 64)
    private String youtubeOauthIv;

    @Column(name = "youtube_oauth_channel_title", length = 160)
    private String youtubeOauthChannelTitle;

    @Column(name = "encrypted_instagram_oauth", columnDefinition = "TEXT")
    private String encryptedInstagramOauth;

    @Column(name = "instagram_oauth_iv", length = 64)
    private String instagramOauthIv;

    @Column(name = "instagram_account_username", length = 160)
    private String instagramAccountUsername;

    @Column(name = "youtube_channel_url", length = 500)
    private String youtubeChannelUrl;

    @Column(name = "onboarding_completed", nullable = false)
    @Builder.Default
    private Boolean onboardingCompleted = false;

    @Column(name = "daily_free_runs_used", nullable = false)
    @Builder.Default
    private Integer dailyFreeRunsUsed = 0;

    @Column(name = "quota_reset_date", nullable = false)
    @Builder.Default
    private LocalDate quotaResetDate = LocalDate.now(ZoneOffset.UTC);

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    @PrePersist
    void prePersist() {
        Instant now = Instant.now();
        this.createdAt = now;
        this.updatedAt = now;
        if (this.quotaResetDate == null) {
            this.quotaResetDate = LocalDate.now(ZoneOffset.UTC);
        }
        if (this.dailyFreeRunsUsed == null) {
            this.dailyFreeRunsUsed = 0;
        }
        if (this.onboardingCompleted == null) {
            this.onboardingCompleted = false;
        }
    }

    @PreUpdate
    void preUpdate() {
        this.updatedAt = Instant.now();
    }
}
