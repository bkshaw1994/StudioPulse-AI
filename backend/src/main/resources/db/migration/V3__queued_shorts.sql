-- StudioPulse AI v2 - Versioned Schema Migration V3 (Ready-to-Post Shorts Queue from Long Videos)
CREATE TABLE IF NOT EXISTS queued_shorts (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL,
    project_id UUID NOT NULL,
    source_video_id VARCHAR(32) NOT NULL,
    source_video_title VARCHAR(240) NOT NULL,
    source_video_url VARCHAR(500) NOT NULL,
    source_thumbnail_url VARCHAR(500),
    source_duration_seconds INT NOT NULL DEFAULT 0,
    clip_time_range VARCHAR(48) NOT NULL,
    clip_duration_seconds INT NOT NULL DEFAULT 30,
    short_title VARCHAR(120) NOT NULL,
    hook_line VARCHAR(240) NOT NULL,
    on_screen_text VARCHAR(160) NOT NULL,
    vertical_crop_notes VARCHAR(260) NOT NULL,
    shorts_caption TEXT NOT NULL,
    hashtags_csv VARCHAR(400),
    crisp_score INT NOT NULL DEFAULT 90,
    script_beats TEXT,
    status VARCHAR(24) NOT NULL DEFAULT 'READY',
    scheduled_for TIMESTAMPTZ,
    auto_created BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_qs_user_created ON queued_shorts(user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_qs_user_source_vid ON queued_shorts(user_id, source_video_id);
