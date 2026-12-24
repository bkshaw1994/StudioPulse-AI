-- StudioPulse AI v2 - Versioned Schema Migration V12 (Instagram OAuth & Reels Publishing)
ALTER TABLE users ADD COLUMN IF NOT EXISTS encrypted_instagram_oauth TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS instagram_oauth_iv VARCHAR(64);
ALTER TABLE users ADD COLUMN IF NOT EXISTS instagram_account_username VARCHAR(160);

ALTER TABLE queued_shorts ADD COLUMN IF NOT EXISTS published_instagram_media_id VARCHAR(64);
ALTER TABLE queued_shorts ADD COLUMN IF NOT EXISTS published_instagram_url VARCHAR(500);
