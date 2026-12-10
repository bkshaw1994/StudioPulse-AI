package ai.studiopulse.backend.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.PrePersist;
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
    name = "video_publish_revisions",
    indexes = {
        @Index(name = "idx_vpr_user_created", columnList = "user_id, created_at"),
        @Index(name = "idx_vpr_user_video", columnList = "user_id, video_id")
    }
)
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class VideoPublishRevision {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(name = "user_id", nullable = false)
    private UUID userId;

    @Column(name = "video_id", nullable = false, length = 32)
    private String videoId;

    @Column(name = "action_type", nullable = false, length = 32)
    private String actionType;

    @Column(name = "previous_title", length = 200)
    private String previousTitle;

    @Column(name = "previous_description", columnDefinition = "TEXT")
    private String previousDescription;

    @Column(name = "previous_tags_json", columnDefinition = "TEXT")
    private String previousTagsJson;

    @Column(name = "previous_category_id", length = 16)
    private String previousCategoryId;

    @Column(name = "new_title", length = 200)
    private String newTitle;

    @Column(name = "new_description", columnDefinition = "TEXT")
    private String newDescription;

    @Column(name = "new_tags_json", columnDefinition = "TEXT")
    private String newTagsJson;

    @Column(name = "new_category_id", length = 16)
    private String newCategoryId;

    @Column(name = "views_before", nullable = false)
    @Builder.Default
    private Long viewsBefore = 0L;

    @Column(name = "likes_before", nullable = false)
    @Builder.Default
    private Long likesBefore = 0L;

    @Column(name = "views_latest", nullable = false)
    @Builder.Default
    private Long viewsLatest = 0L;

    @Column(name = "likes_latest", nullable = false)
    @Builder.Default
    private Long likesLatest = 0L;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @Column(name = "metrics_updated_at")
    private Instant metricsUpdatedAt;

    @PrePersist
    void prePersist() {
        Instant now = Instant.now();
        if (this.createdAt == null) {
            this.createdAt = now;
        }
        if (this.metricsUpdatedAt == null) {
            this.metricsUpdatedAt = now;
        }
    }
}
