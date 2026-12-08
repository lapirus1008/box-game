// lib/token.js
// JWT 로그인 토큰 발급/검증을 한곳에서 처리합니다.

const jwt = require('jsonwebtoken');
const db = require('../db');

const TOKEN_ALGORITHM = 'HS256';
// 유효기간 30일. 앱을 열 때마다(/api/auth/me) 새 토큰으로 바꿔주므로, 30일 안에 한 번만 들어오면 로그인이 계속 유지됩니다.
const TOKEN_EXPIRES_IN = '30d';

// tv: 토큰 버전(users.token_version). 비밀번호를 바꾸면 DB 값이 오르고, 예전 버전 토큰은 거절됩니다.
function signToken(user) {
  return jwt.sign(
    { userId: user.id, email: user.email, tv: Number(user.token_version) || 0 },
    process.env.JWT_SECRET,
    { algorithm: TOKEN_ALGORITHM, expiresIn: TOKEN_EXPIRES_IN }
  );
}

// 허용할 서명 알고리즘을 명시적으로 고정합니다. (alg 변조/none 공격 방어)
// 같은 비밀 키로 서명한 다른 용도의 토큰(운영 처리 링크 등, purpose 가 있음)은 로그인 토큰으로 받지 않습니다.
function verifyTokenString(token) {
  const payload = jwt.verify(token, process.env.JWT_SECRET, { algorithms: [TOKEN_ALGORITHM] });
  if (!payload || payload.purpose || !Number.isInteger(payload.userId) || payload.userId < 1) {
    throw new jwt.JsonWebTokenError('not a login token');
  }
  return payload;
}

// 토큰 버전 확인: 계정마다 DB 값을 1분 동안 기억합니다(요청마다 DB를 읽지 않게).
// 같은 서버에서 비밀번호를 바꾸거나 계정을 지우면 forgetTokenVersion 으로 바로 반영됩니다.
const TV_CACHE_MS = 60 * 1000;
const tvCache = new Map(); // userId → { tv, at } (tv = null 이면 없는 계정)
async function currentTokenVersion(userId) {
  const hit = tvCache.get(userId);
  const now = Date.now();
  if (hit && now - hit.at < TV_CACHE_MS) return hit.tv;
  const row = (await db.query('SELECT token_version FROM users WHERE id = $1', [userId])).rows[0];
  const tv = row ? Number(row.token_version) || 0 : null;
  tvCache.set(userId, { tv, at: now });
  if (tvCache.size > 20000) {
    for (const [k, v] of tvCache) if (now - v.at >= TV_CACHE_MS) tvCache.delete(k);
  }
  return tv;
}
function forgetTokenVersion(userId) { tvCache.delete(userId); }

// 서명 · 만료에 더해, 지워진 계정이나 비밀번호를 바꾸기 전 토큰인지 확인합니다.
// DB 오류일 때는 막지 않습니다 (잠깐의 DB 문제로 모든 사람이 로그아웃되지 않게).
async function verifyLoginToken(token) {
  const payload = verifyTokenString(token);
  let tv;
  try { tv = await currentTokenVersion(payload.userId); } catch (err) {
    console.error(`[AUTH] 토큰 버전 확인 실패(통과시킴) user=${payload.userId} · ${err.message}`);
    return payload;
  }
  if (tv === null) throw new jwt.JsonWebTokenError('no such user');
  if ((Number(payload.tv) || 0) !== tv) throw new jwt.JsonWebTokenError('revoked');
  return payload;
}

module.exports = { signToken, verifyTokenString, verifyLoginToken, forgetTokenVersion };
