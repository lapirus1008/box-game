-- 두드리기 피버 타임 (game/tapfever.js): { gauge, until(ms), lastAt(ms) }
ALTER TABLE box_claims ADD COLUMN IF NOT EXISTS tap_fever JSONB NOT NULL DEFAULT '{}'::jsonb;
