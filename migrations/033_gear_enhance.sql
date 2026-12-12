-- 장비 강화 개편 (2026-12-12): 강화석(사냥에서 얻음) · 장인의 기운(실패할수록 차고 100%면 다음 강화 확정)
ALTER TABLE users ADD COLUMN IF NOT EXISTS hunt_stones BIGINT NOT NULL DEFAULT 0;
ALTER TABLE hunt_gear ADD COLUMN IF NOT EXISTS enhance_gauge REAL NOT NULL DEFAULT 0;
