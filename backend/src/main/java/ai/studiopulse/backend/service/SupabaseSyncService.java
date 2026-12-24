package ai.studiopulse.backend.service;

import ai.studiopulse.backend.config.AppProperties;
import ai.studiopulse.backend.entity.GenerationRun;
import ai.studiopulse.backend.entity.HistoryEvent;
import ai.studiopulse.backend.entity.LaunchSubscriber;
import ai.studiopulse.backend.entity.QueuedShort;
import ai.studiopulse.backend.entity.RefreshToken;
import ai.studiopulse.backend.entity.User;
import ai.studiopulse.backend.entity.VideoPublishRevision;
import ai.studiopulse.backend.entity.WorkspaceProject;
import ai.studiopulse.backend.entity.YoutubeAutoReplyAttempt;
import ai.studiopulse.backend.entity.YoutubeAutoReplySettings;
import ai.studiopulse.backend.repository.GenerationRunRepository;
import ai.studiopulse.backend.repository.HistoryEventRepository;
import ai.studiopulse.backend.repository.LaunchSubscriberRepository;
import ai.studiopulse.backend.repository.QueuedShortRepository;
import ai.studiopulse.backend.repository.RefreshTokenRepository;
import ai.studiopulse.backend.repository.UserRepository;
import ai.studiopulse.backend.repository.VideoPublishRevisionRepository;
import ai.studiopulse.backend.repository.WorkspaceProjectRepository;
import ai.studiopulse.backend.repository.YoutubeAutoReplyAttemptRepository;
import ai.studiopulse.backend.repository.YoutubeAutoReplySettingsRepository;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.annotation.PreDestroy;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Mirrors all user, workspace, generation, Shorts queue, publish revision,
 * history, auto-reply, and session records into Supabase PostgREST when the
 * primary JDBC datasource is local PostgreSQL and SUPABASE_URL + SUPABASE_SECRET_KEY
 * are configured.
 */
@Slf4j
@Service
public class SupabaseSyncService {

    private final AppProperties appProperties;
    private final ObjectMapper objectMapper;
    private final HttpClient httpClient;
    private final String datasourceUrl;
    private final ExecutorService orderedExecutor;

    @Autowired(required = false)
    private UserRepository userRepository;
    @Autowired(required = false)
    private WorkspaceProjectRepository projectRepository;
    @Autowired(required = false)
    private GenerationRunRepository generationRunRepository;
    @Autowired(required = false)
    private QueuedShortRepository queuedShortRepository;
    @Autowired(required = false)
    private VideoPublishRevisionRepository revisionRepository;
    @Autowired(required = false)
    private HistoryEventRepository historyEventRepository;
    @Autowired(required = false)
    private YoutubeAutoReplySettingsRepository autoReplySettingsRepository;
    @Autowired(required = false)
    private YoutubeAutoReplyAttemptRepository autoReplyAttemptRepository;
    @Autowired(required = false)
    private RefreshTokenRepository refreshTokenRepository;
    @Autowired(required = false)
    private LaunchSubscriberRepository launchSubscriberRepository;

    @Autowired
    public SupabaseSyncService(
        AppProperties appProperties,
        ObjectMapper objectMapper,
        @Value("${spring.datasource.url:}") String datasourceUrl
    ) {
        this(
            appProperties,
            objectMapper,
            datasourceUrl,
            HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(6)).build(),
            Executors.newSingleThreadExecutor(r -> {
                Thread t = new Thread(r, "supabase-sync");
                t.setDaemon(true);
                return t;
            })
        );
    }

    SupabaseSyncService(
        AppProperties appProperties,
        ObjectMapper objectMapper,
        String datasourceUrl,
        HttpClient httpClient,
        ExecutorService orderedExecutor
    ) {
        this.appProperties = appProperties;
        this.objectMapper = objectMapper;
        this.datasourceUrl = datasourceUrl != null ? datasourceUrl : "";
        this.httpClient = httpClient;
        this.orderedExecutor = orderedExecutor;
    }

    public boolean isActive() {
        AppProperties.Supabase supa = appProperties.getSupabase();
        if (supa == null || !supa.isEnabled()) {
            return false;
        }
        if (datasourceUrl.contains("supabase.co")) {
            return false;
        }
        return hasText(supa.getUrl()) && hasText(supa.getSecretKey());
    }

    @EventListener(ApplicationReadyEvent.class)
    public void backfillOnStartup() {
        if (!isActive() || userRepository == null) {
            return;
        }
        orderedExecutor.submit(() -> {
            try {
                List<User> users = userRepository.findAll();
                for (User u : users) {
                    upsertRowSync("users", toUserRow(u));
                }
                if (projectRepository != null) {
                    for (WorkspaceProject p : projectRepository.findAll()) {
                        upsertRowSync("workspace_projects", toProjectRow(p));
                    }
                }
                if (generationRunRepository != null) {
                    for (GenerationRun r : generationRunRepository.findAll()) {
                        upsertRowSync("generation_runs", toRunRow(r));
                    }
                }
                if (queuedShortRepository != null) {
                    for (QueuedShort q : queuedShortRepository.findAll()) {
                        upsertRowSync("queued_shorts", toQueuedShortRow(q));
                    }
                }
                if (revisionRepository != null) {
                    for (VideoPublishRevision rev : revisionRepository.findAll()) {
                        upsertRowSync("video_publish_revisions", toRevisionRow(rev));
                    }
                }
                if (historyEventRepository != null) {
                    for (HistoryEvent h : historyEventRepository.findAll()) {
                        upsertRowSync("history_events", toHistoryRow(h));
                    }
                }
                if (autoReplySettingsRepository != null) {
                    for (YoutubeAutoReplySettings s : autoReplySettingsRepository.findAll()) {
                        upsertRowSync("youtube_auto_reply_settings", toAutoReplySettingsRow(s));
                    }
                }
                if (autoReplyAttemptRepository != null) {
                    for (YoutubeAutoReplyAttempt a : autoReplyAttemptRepository.findAll()) {
                        upsertRowSync("youtube_auto_reply_attempts", toAutoReplyAttemptRow(a));
                    }
                }
                if (refreshTokenRepository != null) {
                    for (RefreshToken rt : refreshTokenRepository.findAll()) {
                        upsertRowSync("refresh_tokens", toRefreshTokenRow(rt));
                    }
                }
                if (launchSubscriberRepository != null) {
                    for (LaunchSubscriber ls : launchSubscriberRepository.findAll()) {
                        upsertRowSync("launch_subscribers", toLaunchSubscriberRow(ls));
                    }
                }
                log.info("Synchronized {} user record(s) with Supabase", users.size());
            } catch (Exception ex) {
                log.warn("Initial Supabase backfill warning: {}", ex.getClass().getSimpleName());
            }
        });
    }

    public void syncUser(User user) {
        if (user == null || !isActive()) return;
        Map<String, Object> row = toUserRow(user);
        submitTask(() -> upsertRowSync("users", row));
    }

    public void syncProject(WorkspaceProject project) {
        if (project == null || !isActive()) return;
        Map<String, Object> row = toProjectRow(project);
        submitTask(() -> upsertRowSync("workspace_projects", row));
    }

    public void syncGenerationRun(GenerationRun run) {
        if (run == null || !isActive()) return;
        Map<String, Object> row = toRunRow(run);
        submitTask(() -> upsertRowSync("generation_runs", row));
    }

    public void syncQueuedShort(QueuedShort queuedShort) {
        if (queuedShort == null || !isActive()) return;
        Map<String, Object> row = toQueuedShortRow(queuedShort);
        submitTask(() -> upsertRowSync("queued_shorts", row));
    }

    public void syncRevision(VideoPublishRevision rev) {
        if (rev == null || !isActive()) return;
        Map<String, Object> row = toRevisionRow(rev);
        submitTask(() -> upsertRowSync("video_publish_revisions", row));
    }

    public void syncHistoryEvent(HistoryEvent event) {
        if (event == null || !isActive()) return;
        Map<String, Object> row = toHistoryRow(event);
        submitTask(() -> upsertRowSync("history_events", row));
    }

    public void syncAutoReplySettings(YoutubeAutoReplySettings settings) {
        if (settings == null || !isActive()) return;
        Map<String, Object> row = toAutoReplySettingsRow(settings);
        submitTask(() -> upsertRowSync("youtube_auto_reply_settings", row));
    }

    public void syncAutoReplyAttempt(YoutubeAutoReplyAttempt attempt) {
        if (attempt == null || !isActive()) return;
        Map<String, Object> row = toAutoReplyAttemptRow(attempt);
        submitTask(() -> upsertRowSync("youtube_auto_reply_attempts", row));
    }

    public void syncRefreshToken(RefreshToken token) {
        if (token == null || !isActive()) return;
        Map<String, Object> row = toRefreshTokenRow(token);
        submitTask(() -> upsertRowSync("refresh_tokens", row));
    }

    public void syncLaunchSubscriber(LaunchSubscriber subscriber) {
        if (subscriber == null || !isActive()) return;
        Map<String, Object> row = toLaunchSubscriberRow(subscriber);
        submitTask(() -> upsertRowSync("launch_subscribers", row));
    }

    public void deleteRecord(String table, UUID id) {
        if (id == null || !isActive()) return;
        submitTask(() -> deleteSync(table, "id=eq." + id));
    }

    public void deleteUserCascade(UUID userId) {
        if (userId == null || !isActive()) return;
        submitTask(() -> deleteSync("users", "id=eq." + userId));
    }

    private void submitTask(Runnable task) {
        try {
            if (TransactionSynchronizationManager.isActualTransactionActive()) {
                TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                    @Override
                    public void afterCommit() {
                        orderedExecutor.submit(task);
                    }
                });
                return;
            }
            orderedExecutor.submit(task);
        } catch (Exception ex) {
            log.debug("Failed to enqueue Supabase sync task: {}", ex.getClass().getSimpleName());
        }
    }

    void upsertRowSync(String table, Map<String, Object> row) {
        try {
            String baseUrl = appProperties.getSupabase().getUrl().trim().replaceAll("/+$", "");
            String secretKey = appProperties.getSupabase().getSecretKey().trim();
            String json = objectMapper.writeValueAsString(List.of(row));

            HttpRequest request = HttpRequest.newBuilder()
                .uri(URI.create(baseUrl + "/rest/v1/" + table + "?on_conflict=id"))
                .header("apikey", secretKey)
                .header("Authorization", "Bearer " + secretKey)
                .header("Content-Type", "application/json")
                .header("Prefer", "resolution=merge-duplicates,return=minimal")
                .timeout(Duration.ofSeconds(8))
                .POST(HttpRequest.BodyPublishers.ofString(json))
                .build();

            HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString());
            if (response.statusCode() < 200 || response.statusCode() >= 300) {
                log.warn("Supabase upsert to {} returned HTTP {}", table, response.statusCode());
            }
        } catch (Exception ex) {
            log.warn("Supabase upsert to {} failed: {}", table, ex.getClass().getSimpleName());
        }
    }

    private void deleteSync(String table, String filter) {
        try {
            String baseUrl = appProperties.getSupabase().getUrl().trim().replaceAll("/+$", "");
            String secretKey = appProperties.getSupabase().getSecretKey().trim();

            HttpRequest request = HttpRequest.newBuilder()
                .uri(URI.create(baseUrl + "/rest/v1/" + table + "?" + filter))
                .header("apikey", secretKey)
                .header("Authorization", "Bearer " + secretKey)
                .header("Prefer", "return=minimal")
                .timeout(Duration.ofSeconds(8))
                .DELETE()
                .build();

            HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString());
            if (response.statusCode() < 200 || response.statusCode() >= 300) {
                log.warn("Supabase delete on {} returned HTTP {}", table, response.statusCode());
            }
        } catch (Exception ex) {
            log.warn("Supabase delete on {} failed: {}", table, ex.getClass().getSimpleName());
        }
    }

    private Map<String, Object> toUserRow(User u) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", u.getId());
        m.put("email", u.getEmail());
        m.put("full_name", u.getFullName());
        m.put("password_hash", u.getPasswordHash());
        m.put("encrypted_gemini_key", u.getEncryptedGeminiKey());
        m.put("key_iv", u.getKeyIv());
        m.put("key_last4", u.getKeyLast4());
        m.put("encrypted_youtube_oauth", u.getEncryptedYoutubeOauth());
        m.put("youtube_oauth_iv", u.getYoutubeOauthIv());
        m.put("youtube_oauth_channel_title", u.getYoutubeOauthChannelTitle());
        m.put("encrypted_instagram_oauth", u.getEncryptedInstagramOauth());
        m.put("instagram_oauth_iv", u.getInstagramOauthIv());
        m.put("instagram_account_username", u.getInstagramAccountUsername());
        m.put("youtube_channel_url", u.getYoutubeChannelUrl());
        m.put("onboarding_completed", Boolean.TRUE.equals(u.getOnboardingCompleted()));
        m.put("daily_free_runs_used", u.getDailyFreeRunsUsed());
        m.put("quota_reset_date", u.getQuotaResetDate() != null ? u.getQuotaResetDate().toString() : null);
        m.put("created_at", u.getCreatedAt() != null ? u.getCreatedAt().toString() : null);
        m.put("updated_at", u.getUpdatedAt() != null ? u.getUpdatedAt().toString() : null);
        return m;
    }

    private Map<String, Object> toProjectRow(WorkspaceProject p) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", p.getId());
        m.put("user_id", p.getUser().getId());
        m.put("title", p.getTitle());
        m.put("description", p.getDescription());
        m.put("source_type", p.getSourceType().name());
        m.put("youtube_url", p.getYoutubeUrl());
        m.put("default_tone", p.getDefaultTone());
        m.put("default_audience", p.getDefaultAudience());
        m.put("created_at", p.getCreatedAt() != null ? p.getCreatedAt().toString() : null);
        m.put("updated_at", p.getUpdatedAt() != null ? p.getUpdatedAt().toString() : null);
        return m;
    }

    private Map<String, Object> toRunRow(GenerationRun r) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", r.getId());
        m.put("project_id", r.getProject().getId());
        m.put("user_id", r.getUser().getId());
        m.put("parent_run_id", r.getParentRunId());
        m.put("run_type", r.getRunType().name());
        m.put("input_payload", r.getInputPayload());
        m.put("model_used", r.getModelUsed());
        m.put("tone", r.getTone());
        JsonNode parsedJson = null;
        if (hasText(r.getOutputJson())) {
            try {
                parsedJson = objectMapper.readTree(r.getOutputJson());
            } catch (Exception ignored) {
                parsedJson = null;
            }
        }
        m.put("output_json", parsedJson);
        m.put("prompt_tokens", r.getPromptTokens());
        m.put("output_tokens", r.getOutputTokens());
        m.put("latency_ms", r.getLatencyMs());
        m.put("estimated_cost_usd", r.getEstimatedCostUsd());
        m.put("cache_hit", r.getCacheHit());
        m.put("created_at", r.getCreatedAt() != null ? r.getCreatedAt().toString() : null);
        return m;
    }

    private Map<String, Object> toQueuedShortRow(QueuedShort q) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", q.getId());
        m.put("user_id", q.getUserId());
        m.put("project_id", q.getProjectId());
        m.put("source_video_id", q.getSourceVideoId());
        m.put("source_video_title", q.getSourceVideoTitle());
        m.put("source_video_url", q.getSourceVideoUrl());
        m.put("source_thumbnail_url", q.getSourceThumbnailUrl());
        m.put("source_duration_seconds", q.getSourceDurationSeconds());
        m.put("clip_time_range", q.getClipTimeRange());
        m.put("cut_mode", q.getCutMode());
        m.put("clip_duration_seconds", q.getClipDurationSeconds());
        m.put("short_title", q.getShortTitle());
        m.put("hook_line", q.getHookLine());
        m.put("on_screen_text", q.getOnScreenText());
        m.put("vertical_crop_notes", q.getVerticalCropNotes());
        m.put("shorts_caption", q.getShortsCaption());
        m.put("hashtags_csv", q.getHashtagsCsv());
        m.put("crisp_score", q.getCrispScore());
        m.put("script_beats", q.getScriptBeats());
        m.put("status", q.getStatus());
        m.put("scheduled_for", q.getScheduledFor() != null ? q.getScheduledFor().toString() : null);
        m.put("auto_created", q.getAutoCreated());
        m.put("published_youtube_video_id", q.getPublishedYoutubeVideoId());
        m.put("published_youtube_url", q.getPublishedYoutubeUrl());
        m.put("published_instagram_media_id", q.getPublishedInstagramMediaId());
        m.put("published_instagram_url", q.getPublishedInstagramUrl());
        m.put("cut_clip_status", q.getCutClipStatus());
        m.put("cut_clip_path", q.getCutClipPath());
        m.put("cut_clip_error", q.getCutClipError());
        m.put("edit_style", q.getEditStyle() != null ? q.getEditStyle() : "VIRAL_HYPE");
        m.put("ai_edit_notes", q.getAiEditNotes());
        m.put("edit_plan_json", q.getEditPlanJson());
        m.put("created_at", q.getCreatedAt() != null ? q.getCreatedAt().toString() : null);
        m.put("updated_at", q.getUpdatedAt() != null ? q.getUpdatedAt().toString() : null);
        return m;
    }

    private Map<String, Object> toRevisionRow(VideoPublishRevision r) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", r.getId());
        m.put("user_id", r.getUserId());
        m.put("video_id", r.getVideoId());
        m.put("action_type", r.getActionType());
        m.put("previous_title", r.getPreviousTitle());
        m.put("previous_description", r.getPreviousDescription());
        m.put("previous_tags_json", r.getPreviousTagsJson());
        m.put("previous_category_id", r.getPreviousCategoryId());
        m.put("new_title", r.getNewTitle());
        m.put("new_description", r.getNewDescription());
        m.put("new_tags_json", r.getNewTagsJson());
        m.put("new_category_id", r.getNewCategoryId());
        m.put("views_before", r.getViewsBefore());
        m.put("likes_before", r.getLikesBefore());
        m.put("views_latest", r.getViewsLatest());
        m.put("likes_latest", r.getLikesLatest());
        m.put("created_at", r.getCreatedAt() != null ? r.getCreatedAt().toString() : null);
        m.put("metrics_updated_at", r.getMetricsUpdatedAt() != null ? r.getMetricsUpdatedAt().toString() : null);
        return m;
    }

    private Map<String, Object> toHistoryRow(HistoryEvent h) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", h.getId());
        m.put("user_id", h.getUserId());
        m.put("category", h.getCategory());
        m.put("action", h.getAction());
        m.put("created_at", h.getCreatedAt() != null ? h.getCreatedAt().toString() : null);
        return m;
    }

    private Map<String, Object> toAutoReplySettingsRow(YoutubeAutoReplySettings s) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", s.getId());
        m.put("user_id", s.getUserId());
        m.put("enabled", s.isEnabled());
        m.put("instructions", s.getInstructions());
        m.put("last_checked_at", s.getLastCheckedAt() != null ? s.getLastCheckedAt().toString() : null);
        m.put("created_at", s.getCreatedAt() != null ? s.getCreatedAt().toString() : null);
        m.put("updated_at", s.getUpdatedAt() != null ? s.getUpdatedAt().toString() : null);
        return m;
    }

    private Map<String, Object> toAutoReplyAttemptRow(YoutubeAutoReplyAttempt a) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", a.getId());
        m.put("user_id", a.getUserId());
        m.put("comment_id", a.getCommentId());
        m.put("status", a.getStatus());
        m.put("created_at", a.getCreatedAt() != null ? a.getCreatedAt().toString() : null);
        return m;
    }

    private Map<String, Object> toRefreshTokenRow(RefreshToken rt) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", rt.getId());
        m.put("user_id", rt.getUser().getId());
        m.put("token_hash", rt.getTokenHash());
        m.put("expires_at", rt.getExpiresAt() != null ? rt.getExpiresAt().toString() : null);
        m.put("revoked_at", rt.getRevokedAt() != null ? rt.getRevokedAt().toString() : null);
        m.put("created_at", rt.getCreatedAt() != null ? rt.getCreatedAt().toString() : null);
        return m;
    }

    private Map<String, Object> toLaunchSubscriberRow(LaunchSubscriber ls) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", ls.getId());
        m.put("email", ls.getEmail());
        m.put("full_name", ls.getFullName());
        m.put("youtube_channel_url", ls.getYoutubeChannelUrl());
        m.put("source", ls.getSource());
        m.put("created_at", ls.getCreatedAt() != null ? ls.getCreatedAt().toString() : null);
        return m;
    }

    private static boolean hasText(String s) {
        return s != null && !s.isBlank();
    }

    @PreDestroy
    void shutdown() {
        orderedExecutor.shutdown();
    }
}
