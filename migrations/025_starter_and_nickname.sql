-- 초보 미션 진행 단계 (game/starter.js, 모드마다 따로) · 닉네임 바꾼 시각 (하루 한 번 제한)
ALTER TABLE box_claims ADD COLUMN IF NOT EXISTS starter_step INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN IF NOT EXISTS nickname_changed_at TIMESTAMPTZ;
