-- StudioPulse AI v2 - Versioned Schema Migration V2 (YouTube OAuth & Direct Publish Revision History)
ALTER TABLE users ADD COLUMN IF NOT EXISTS encrypted_youtube_oauth TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS youtube_oauth_iv VARCHAR(64);
ALTER TABLE users ADD COLUMN IF NOT EXISTS youtube_oauth_channel_title VARCHAR(160);

CREATE TABLE IF NOT EXISTS video_publish_revisions (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL,
    video_id VARCHAR(32) NOT NULL,
    action_type VARCHAR(32) NOT NULL,
    previous_title VARCHAR(200),
    previous_description TEXT,
    previous_tags_json TEXT,
    previous_category_id VARCHAR(16),
    new_title VARCHAR(200),
    new_description TEXT,
    new_tags_json TEXT,
    new_category_id VARCHAR(16),
    views_before BIGINT NOT NULL DEFAULT 0,
    likes_before BIGINT NOT NULL DEFAULT 0,
    views_latest BIGINT NOT NULL DEFAULT 0,
    likes_latest BIGINT NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    metrics_updated_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_vpr_user_created ON video_publish_revisions(user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_vpr_user_video ON video_publish_revisions(user_id, video_id);
