-- 출석 보상 (routes/box.js /attendance, game/attendance.js)
-- 계정 단위(두 모드 공통). { "lastDay": 마지막 출석 날짜번호, "streak": 연속 출석 일수, "total": 누적 출석 일수 }
-- 날짜는 game/season.js getDay (한국 시간 오전 9시 기준)
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS attendance JSONB NOT NULL DEFAULT '{}'::jsonb;
