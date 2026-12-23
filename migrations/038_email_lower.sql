-- 이메일은 대소문자를 가리지 않고 찾습니다. (routes/auth.js findByEmail)
-- 빨리 찾기 위한 색인이면서, 대소문자만 바꿔 같은 이메일로 두 번 가입하지 못하게 합니다. (2026-12-23)
DO $$
BEGIN
  CREATE UNIQUE INDEX IF NOT EXISTS users_email_lower_idx ON users (LOWER(email));
EXCEPTION WHEN unique_violation THEN
  -- 이미 대소문자만 다른 계정이 있으면 막지 않고 찾기용으로만 만듭니다. (로그인할 때는 입력한 그대로인 계정을 먼저 고름)
  CREATE INDEX IF NOT EXISTS users_email_lower_idx ON users (LOWER(email));
END $$;
