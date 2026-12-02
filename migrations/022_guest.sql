-- 게스트 플레이 (routes/auth.js /guest*): 가입 없이 바로 시작, 나중에 이메일·비밀번호를 연결하면 일반 계정
-- is_guest: 아직 이메일을 연결하지 않은 계정 (email · password_hash 없음)
-- guest_secret_hash: 기기에 저장한 게스트 비밀값의 해시 (토큰이 만료돼도 이 값으로 다시 들어옴). 계정 저장하면 지움
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS is_guest BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS guest_secret_hash TEXT;
-- 게스트는 이메일·비밀번호가 없으므로 비어 있어도 되게 (운영 DB는 이미 그렇지만 다른 DB에서도 같게. 여러 번 실행해도 안전)
ALTER TABLE users ALTER COLUMN email DROP NOT NULL;
ALTER TABLE users ALTER COLUMN password_hash DROP NOT NULL;
