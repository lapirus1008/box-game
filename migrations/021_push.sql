-- 푸시 알림 (lib/push.js · routes/push.js)
-- push_keys: 서버가 처음 켜질 때 스스로 만든 VAPID 키 (환경변수 VAPID_PUBLIC_KEY/VAPID_PRIVATE_KEY가 있으면 그것을 씀)
CREATE TABLE IF NOT EXISTS push_keys (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  public_key TEXT NOT NULL,
  private_key TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- push_subscriptions: 기기(브라우저·앱)마다 하나. prefs = { storage, charges, raid } 켜고 끄기
-- notify_at/notify_kind: 다음에 보낼 "창고 가득" 알림 시각 (상태를 받을 때마다 다시 계산)
CREATE TABLE IF NOT EXISTS push_subscriptions (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  endpoint TEXT NOT NULL UNIQUE,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  prefs JSONB NOT NULL DEFAULT '{"storage": true, "charges": true, "raid": true}'::jsonb,
  notify_at TIMESTAMPTZ,
  notify_kind TEXT,
  last_raid_push_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS push_subscriptions_user_idx ON push_subscriptions (user_id);
CREATE INDEX IF NOT EXISTS push_subscriptions_due_idx ON push_subscriptions (notify_at) WHERE notify_at IS NOT NULL;
