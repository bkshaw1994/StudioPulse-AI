-- Idempotent repair for first-statement columns previously preceded by SQL comments
ALTER TABLE users ADD COLUMN IF NOT EXISTS encrypted_youtube_oauth TEXT;
ALTER TABLE queued_shorts ADD COLUMN IF NOT EXISTS published_youtube_video_id VARCHAR(32);
ALTER TABLE queued_shorts ADD COLUMN IF NOT EXISTS published_youtube_url VARCHAR(500);
ALTER TABLE queued_shorts ADD COLUMN IF NOT EXISTS cut_clip_status VARCHAR(24) NOT NULL DEFAULT 'PENDING';
ALTER TABLE queued_shorts ADD COLUMN IF NOT EXISTS cut_clip_path VARCHAR(500);
ALTER TABLE queued_shorts ADD COLUMN IF NOT EXISTS cut_clip_error VARCHAR(500);
