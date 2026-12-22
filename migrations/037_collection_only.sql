-- 기록모드·시즌·예전 랭킹을 없앴습니다. 이제 모두 수집모드 세이브로 플레이합니다. (2026-12-22)
-- 기록모드 데이터(box_claims·user_items 의 mode = 'record', rebirth_history)는 지우지 않습니다.
ALTER TABLE users ALTER COLUMN active_mode SET DEFAULT 'collection';
UPDATE users SET active_mode = 'collection' WHERE active_mode IS DISTINCT FROM 'collection';
-- 수집모드 세이브가 없는 아주 오래된 계정이 있으면 새로 만들어 줍니다. (시작 골드 2,000)
INSERT INTO box_claims (user_id, mode, last_opened_at, total_treasure)
  SELECT u.id::text, 'collection', '1970-01-01T00:00:00.000Z', 2000 FROM users u
  WHERE NOT EXISTS (SELECT 1 FROM box_claims c WHERE c.user_id::text = u.id::text AND c.mode = 'collection')
  ON CONFLICT DO NOTHING;
