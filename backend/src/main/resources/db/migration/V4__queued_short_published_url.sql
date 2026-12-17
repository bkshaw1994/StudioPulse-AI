-- StudioPulse AI v2 - Versioned Schema Migration V4 (Direct YouTube Upload tracking for Post Immediately Shorts)
ALTER TABLE queued_shorts ADD COLUMN IF NOT EXISTS published_youtube_video_id VARCHAR(32);
ALTER TABLE queued_shorts ADD COLUMN IF NOT EXISTS published_youtube_url VARCHAR(500);
