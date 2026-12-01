-- 자동 시험용 기본 표 (users · box_claims · user_items · user_discoveries · rebirth_history)
-- 이 다섯 표는 마이그레이션(001~) 이전에 만들어져서 저장소에 만드는 SQL이 없습니다.
-- 코드가 쓰는 모양을 보고 다시 만든 것이라 운영 DB(Neon)와 세부(제약 등)가 다를 수 있습니다.
-- 운영 DB 구조를 내려받으면(docs/DEVLOG.md "기본 DB 구조 파일 없음") 이 파일을 그것으로 바꾸십시오.
-- 순서: 이 파일 → 서버 시작 시 migrations/ 자동 적용
CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  email TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  nickname TEXT NOT NULL,
  active_mode TEXT NOT NULL DEFAULT 'record',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS box_claims (
  user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  mode TEXT NOT NULL,
  last_opened_at TIMESTAMPTZ,
  total_treasure BIGINT NOT NULL DEFAULT 0,
  box_charges INT NOT NULL DEFAULT 0,
  last_charge_calculated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_income_collected_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  mythic_pity INT NOT NULL DEFAULT 0,
  rebirth_count INT NOT NULL DEFAULT 0,
  run_started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  auto_open_remaining_ms BIGINT NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, mode)
);
CREATE TABLE IF NOT EXISTS user_items (
  user_id INT NOT NULL,
  mode TEXT NOT NULL,
  item_key TEXT NOT NULL,
  count INT NOT NULL DEFAULT 0,
  first_obtained_at TIMESTAMPTZ DEFAULT NOW(),
  PRIMARY KEY (user_id, mode, item_key)
);
CREATE TABLE IF NOT EXISTS user_discoveries (
  user_id INT NOT NULL,
  mode TEXT NOT NULL,
  item_key TEXT NOT NULL,
  first_discovered_at TIMESTAMPTZ DEFAULT NOW(),
  PRIMARY KEY (user_id, mode, item_key)
);
CREATE TABLE IF NOT EXISTS rebirth_history (
  id SERIAL PRIMARY KEY,
  user_id INT NOT NULL,
  mode TEXT NOT NULL,
  rebirth_number INT,
  duration_ms BIGINT,
  completed_at TIMESTAMPTZ DEFAULT NOW()
);
