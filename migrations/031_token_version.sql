-- 로그인 토큰 무효화 (lib/token.js)
-- 비밀번호를 바꾸면 token_version 이 1 오르고, 그 전에 나간 토큰(다른 기기 · 훔친 토큰)은 더 쓸 수 없습니다.
ALTER TABLE users ADD COLUMN IF NOT EXISTS token_version INTEGER NOT NULL DEFAULT 0;
