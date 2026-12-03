-- 사냥터 (lib/hunt.js · game/hunt.js · routes/gear.js)
-- users.hunt_xp: 사냥 경험치(레벨은 계산) · hunt_daily: 오늘 받은 사냥 보상 { day, boxes, shards } (하루 상한)
ALTER TABLE users ADD COLUMN IF NOT EXISTS hunt_xp BIGINT NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN IF NOT EXISTS hunt_daily JSONB NOT NULL DEFAULT '{}'::jsonb;
-- 사냥으로만 얻는 장비 (부위 weapon·gloves·boots·charm, 등급, 아이템 레벨, 강화, 착용)
CREATE TABLE IF NOT EXISTS hunt_gear (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  slot TEXT NOT NULL,
  rarity TEXT NOT NULL,
  level INTEGER NOT NULL,
  enhance INTEGER NOT NULL DEFAULT 0,
  equipped BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS hunt_gear_user_idx ON hunt_gear (user_id);
