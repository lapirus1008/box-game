-- 광장 스킬 (game/lobbyskills.js): 배운 스킬 레벨 · 신화 조각으로 산 스킬 포인트
ALTER TABLE users ADD COLUMN IF NOT EXISTS lobby_skills JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE users ADD COLUMN IF NOT EXISTS lobby_sp_bought INTEGER NOT NULL DEFAULT 0;
