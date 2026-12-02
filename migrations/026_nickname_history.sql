-- 닉네임 바꾼 기록 (다른 사람 프로필 창에서 "이전 닉네임"으로 보임, 신고·사칭 확인용)
CREATE TABLE IF NOT EXISTS nickname_history (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  old_nickname TEXT NOT NULL,
  new_nickname TEXT NOT NULL,
  changed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS nickname_history_user_idx ON nickname_history (user_id, changed_at DESC);
