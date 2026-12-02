-- 매일 오전 9시 "오늘의 신화가 바뀌었습니다" 알림을 그날 보냈는지 (lib/push.js daily)
ALTER TABLE push_subscriptions ADD COLUMN IF NOT EXISTS last_daily_push_day INTEGER;
