-- StudioPulse AI v2 - Versioned Schema Migration V13 (AI Video Edit Director for Engaging Shorts)
ALTER TABLE queued_shorts ADD COLUMN IF NOT EXISTS edit_style VARCHAR(32) NOT NULL DEFAULT 'VIRAL_HYPE';
ALTER TABLE queued_shorts ADD COLUMN IF NOT EXISTS ai_edit_notes VARCHAR(400);
ALTER TABLE queued_shorts ADD COLUMN IF NOT EXISTS edit_plan_json TEXT;
