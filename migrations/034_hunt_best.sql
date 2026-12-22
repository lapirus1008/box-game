-- 던전 최고 기록 (lib/hunt.js): { "방 수준": 깬 최고 웨이브 }. 수준마다 난이도가 달라서 따로 기록
ALTER TABLE users ADD COLUMN IF NOT EXISTS hunt_best JSONB NOT NULL DEFAULT '{}'::jsonb;
