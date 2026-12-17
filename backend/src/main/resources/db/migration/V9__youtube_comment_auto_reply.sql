CREATE TABLE IF NOT EXISTS youtube_auto_reply_settings (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
    enabled BOOLEAN NOT NULL DEFAULT FALSE,
    instructions VARCHAR(500) NOT NULL,
    last_checked_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_youtube_auto_reply_enabled
    ON youtube_auto_reply_settings(enabled);

CREATE TABLE IF NOT EXISTS youtube_auto_reply_attempts (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    comment_id VARCHAR(255) NOT NULL,
    status VARCHAR(16) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_youtube_auto_reply_comment UNIQUE (user_id, comment_id)
);

CREATE INDEX IF NOT EXISTS idx_youtube_auto_reply_attempt_user_status
    ON youtube_auto_reply_attempts(user_id, status);
