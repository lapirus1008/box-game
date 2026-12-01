-- 채팅·방명록 운영 (lib/moderation.js)
-- moderation_events: 욕설 필터(public/profanity.js)에 걸린 채팅·방명록 글. 30일 뒤 지움
CREATE TABLE IF NOT EXISTS moderation_events (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  source TEXT NOT NULL,            -- 'lobby_chat' · 'guestbook'
  message TEXT NOT NULL,
  level INTEGER NOT NULL,          -- 1 가벼운 비속어 · 2 욕설 · 3 패드립·성적·혐오
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS moderation_events_user_idx ON moderation_events (user_id, created_at DESC);

-- user_sanctions: 운영자가 내린 채팅 제한 (until NULL = 영구). lifted_at이 있으면 해제됨
CREATE TABLE IF NOT EXISTS user_sanctions (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  level INTEGER NOT NULL,          -- lib/moderation.js LEVELS
  until TIMESTAMPTZ,
  reason TEXT,
  lifted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS user_sanctions_user_idx ON user_sanctions (user_id, created_at DESC);

-- moderation_alerts: 운영자에게 보낸 알림 (같은 사람은 하루 한 번, 추천 단계가 오르면 다시)
CREATE TABLE IF NOT EXISTS moderation_alerts (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  level INTEGER NOT NULL,
  sent_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
