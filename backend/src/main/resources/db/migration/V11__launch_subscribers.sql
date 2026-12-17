CREATE TABLE IF NOT EXISTS launch_subscribers (
    id UUID PRIMARY KEY,
    email VARCHAR(255) NOT NULL UNIQUE,
    full_name VARCHAR(120),
    youtube_channel_url VARCHAR(500),
    source VARCHAR(64) NOT NULL DEFAULT 'marketing-waitlist',
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_launch_subscribers_created_at
    ON launch_subscribers (created_at DESC);
