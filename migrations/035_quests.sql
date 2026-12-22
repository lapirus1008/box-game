-- 퀘스트 (game/quests.js · lib/quests.js): 누적 횟수와 진행을 한 칸에 저장
-- { s: 누적 횟수, main: 메인 단계, sub: { 키: 받은 단계 수 }, day · week: { id, base, done }, loop: { base, count } }
ALTER TABLE users ADD COLUMN IF NOT EXISTS quests JSONB NOT NULL DEFAULT '{}'::jsonb;
