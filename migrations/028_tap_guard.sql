-- 두드리기 매크로 감지 (routes/box.js tapGuard): 감지 시각 · 그 뒤로 얻은 것(되돌릴 장부) · 경고 횟수 등
ALTER TABLE box_claims ADD COLUMN IF NOT EXISTS tap_guard JSONB NOT NULL DEFAULT '{}'::jsonb;
