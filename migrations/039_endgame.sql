-- 레벨 50 이후의 성장 (docs/ENDGAME_DESIGN.md)
-- hunt_extra: 장비 추가 능력. 부위마다 3줄 { "weapon": [{ "g": 등급 0~5, "n": 뽑은 횟수 }, …], "gloves": …, "boots": …, "charm": … } (game/extra.js)
-- hunt_mastery: 숙련 포인트를 쓴 곳 { "atk": 0, "reward": 0, "speed": 0 }. 숙련 레벨은 hunt_xp 에서 계산하므로 칸이 없음 (game/mastery.js)
ALTER TABLE users ADD COLUMN IF NOT EXISTS hunt_extra JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE users ADD COLUMN IF NOT EXISTS hunt_mastery JSONB NOT NULL DEFAULT '{}'::jsonb;
