-- 두드리기 (POST /api/box/tap): 다음 상자까지 두드린 횟수 · 마지막으로 두드린 시각(너무 빠른 횟수 거르기)
ALTER TABLE box_claims ADD COLUMN IF NOT EXISTS tap_progress INTEGER NOT NULL DEFAULT 0;
ALTER TABLE box_claims ADD COLUMN IF NOT EXISTS last_tap_at TIMESTAMPTZ;
