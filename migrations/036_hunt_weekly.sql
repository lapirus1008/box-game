-- 주간 사냥 랭킹 (game/huntrank.js · lib/huntRank.js): 한 주(월요일 오전 9시에 바뀜)마다 사람별 점수 한 줄
-- week = game/quests.js weekId · claimed = 그 주 순위 보상을 받았는지
CREATE TABLE IF NOT EXISTS hunt_weekly (
  week INTEGER NOT NULL,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  score BIGINT NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  claimed BOOLEAN NOT NULL DEFAULT FALSE,
  PRIMARY KEY (week, user_id)
);
CREATE INDEX IF NOT EXISTS hunt_weekly_rank_idx ON hunt_weekly (week, score DESC, updated_at);
