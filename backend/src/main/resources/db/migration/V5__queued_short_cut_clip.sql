-- StudioPulse AI v2 - Versioned Schema Migration V5 (Automatic 9:16 MP4 Short cutting state)
ALTER TABLE queued_shorts ADD COLUMN IF NOT EXISTS cut_clip_status VARCHAR(24) NOT NULL DEFAULT 'PENDING';
ALTER TABLE queued_shorts ADD COLUMN IF NOT EXISTS cut_clip_path VARCHAR(500);
ALTER TABLE queued_shorts ADD COLUMN IF NOT EXISTS cut_clip_error VARCHAR(500);
