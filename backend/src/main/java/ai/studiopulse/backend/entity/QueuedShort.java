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
import java.util.UUID;

@Entity
@Table(
    name = "queued_shorts",
    indexes = {
        @Index(name = "idx_qs_user_created", columnList = "user_id, created_at"),
        @Index(name = "idx_qs_user_source_vid", columnList = "user_id, source_video_id")
    }
)
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class QueuedShort {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(name = "user_id", nullable = false)
    private UUID userId;

    @Column(name = "project_id", nullable = false)
    private UUID projectId;

    @Column(name = "source_video_id", nullable = false, length = 32)
    private String sourceVideoId;

    @Column(name = "source_video_title", nullable = false, length = 240)
    private String sourceVideoTitle;

    @Column(name = "source_video_url", nullable = false, length = 500)
    private String sourceVideoUrl;

    @Column(name = "source_thumbnail_url", length = 500)
    private String sourceThumbnailUrl;

    @Column(name = "source_duration_seconds", nullable = false)
    @Builder.Default
    private Integer sourceDurationSeconds = 0;

    @Column(name = "clip_time_range", nullable = false, length = 240)
    private String clipTimeRange;

    @Column(name = "cut_mode", nullable = false, length = 16)
    @Builder.Default
    private String cutMode = "SINGLE";

    @Column(name = "clip_duration_seconds", nullable = false)
    @Builder.Default
    private Integer clipDurationSeconds = 30;

    @Column(name = "short_title", nullable = false, length = 120)
    private String shortTitle;

    @Column(name = "hook_line", nullable = false, length = 240)
    private String hookLine;

    @Column(name = "on_screen_text", nullable = false, length = 160)
    private String onScreenText;

    @Column(name = "vertical_crop_notes", nullable = false, length = 260)
    private String verticalCropNotes;

    @Column(name = "shorts_caption", nullable = false, columnDefinition = "TEXT")
    private String shortsCaption;

    @Column(name = "hashtags_csv", length = 400)
    private String hashtagsCsv;

    @Column(name = "crisp_score", nullable = false)
    @Builder.Default
    private Integer crispScore = 90;

    @Column(name = "script_beats", columnDefinition = "TEXT")
    private String scriptBeats;

    @Column(name = "status", nullable = false, length = 24)
    @Builder.Default
    private String status = "READY";

    @Column(name = "scheduled_for")
    private Instant scheduledFor;

    @Column(name = "auto_created", nullable = false)
    @Builder.Default
    private Boolean autoCreated = false;

    @Column(name = "published_youtube_video_id", length = 32)
    private String publishedYoutubeVideoId;

    @Column(name = "published_youtube_url", length = 500)
    private String publishedYoutubeUrl;

    @Column(name = "published_instagram_media_id", length = 64)
    private String publishedInstagramMediaId;

    @Column(name = "published_instagram_url", length = 500)
    private String publishedInstagramUrl;

    @Column(name = "cut_clip_status", nullable = false, length = 24)
    @Builder.Default
    private String cutClipStatus = "PENDING";

    @Column(name = "cut_clip_path", length = 500)
    private String cutClipPath;

    @Column(name = "cut_clip_error", length = 500)
    private String cutClipError;

    @Column(name = "edit_style", nullable = false, length = 32)
    @Builder.Default
    private String editStyle = "VIRAL_HYPE";

    @Column(name = "ai_edit_notes", length = 400)
    private String aiEditNotes;

    @Column(name = "edit_plan_json", columnDefinition = "TEXT")
    private String editPlanJson;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    @PrePersist
    void onCreate() {
        Instant now = Instant.now();
        if (createdAt == null) {
            createdAt = now;
        }
        updatedAt = now;
    }

    @PreUpdate
    void onUpdate() {
        updatedAt = Instant.now();
    }
}
