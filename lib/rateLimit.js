// lib/rateLimit.js
// 같은 IP에서 짧은 시간에 너무 많은 요청을 보내는 것을 막는 limiter를 만드는 공용 함수입니다.

const { isIP } = require('node:net');
const { rateLimit, ipKeyGenerator } = require('express-rate-limit');
const { verifyTokenString } = require('./token');

// 접속한 사람의 진짜 IP.
// Render로 오는 요청은 Cloudflare → Render 중간 서버를 거칩니다. 그래서 req.ip(trust proxy 1)는 여러 사람이 같이 쓰는 중간 서버 주소입니다.
// 이것으로 세면 모르는 사람들끼리 "1시간에 가입 5번"을 나눠 쓰게 되어, 한 명이 모두를 막을 수 있었습니다. (2026-12-23 운영 서버에서 확인)
// CF-Connecting-IP는 Cloudflare가 붙이는 값이라 보내는 사람이 지어낼 수 없습니다. Render에서 돌 때만 믿습니다 (RENDER는 Render가 넣어 주는 환경변수).
function realIp(req) { // 모르면 null
  if (!process.env.RENDER) return req.ip || (req.socket && req.socket.remoteAddress) || null;
  const ip = String(req.headers['cf-connecting-ip'] || '').trim();
  return isIP(ip) ? ip : null;
}
const clientIp = (req) => realIp(req) || req.ip || 'unknown';
const ipKey = (req) => ipKeyGenerator(clientIp(req)); // IPv6는 한 집이 쓰는 묶음(/56)을 한 사람으로 셈

// 요청 제한(429)에 걸리면 Render 로그에 남깁니다. "게임이 멈췄다"는 제보가 왔을 때
// 서버 오류가 아니라 요청 제한 때문이었는지 확인할 수 있게 합니다.
// 같은 대상(계정/IP)은 1분에 한 줄만 남겨서 로그가 넘치지 않게 합니다.
const RATE_LOG_GAP_MS = 60 * 1000;
const lastRateLog = new Map();
function logRateLimited(name, req) {
  const key = (req.rateLimit && req.rateLimit.key) || clientIp(req);
  const logKey = `${name}|${key}`;
  const now = Date.now();
  if (now - (lastRateLog.get(logKey) || 0) < RATE_LOG_GAP_MS) return;
  lastRateLog.set(logKey, now);
  if (lastRateLog.size > 5000) {
    for (const [k, at] of lastRateLog) if (now - at >= RATE_LOG_GAP_MS) lastRateLog.delete(k);
  }
  const limit = req.rateLimit ? `${req.rateLimit.used}/${req.rateLimit.limit}` : '?';
  console.warn(`[RATE-LIMIT] ${name} ${req.method} ${req.originalUrl} ${key} · 요청 ${limit} (1분에 한 번만 기록)`);
}

function createLimiter({ name = 'limit', windowMs, max, message = '요청이 너무 많습니다. 잠시 후 다시 시도해 주십시오.', ...rest }) {
  return rateLimit({
    windowMs,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: ipKey, // 따로 정하지 않으면 접속한 사람의 IP로 셈
    message: { message },
    handler: (req, res, next, options) => {
      logRateLimited(name, req);
      res.status(options.statusCode).json(options.message);
    },
    ...rest,
  });
}

// 로그인한 요청은 계정마다, 아니면 IP마다 셉니다.
// 모바일 통신망·같은 와이파이는 여러 사람이 IP 하나를 같이 쓰기 때문에, IP로만 세면
// 남의 요청 때문에 내 게임이 막힐 수 있습니다.
function userOrIpKey(req) {
  const header = req.headers.authorization || '';
  if (header.startsWith('Bearer ')) {
    try {
      const payload = verifyTokenString(header.slice(7));
      if (payload && payload.userId) return `user:${payload.userId}`;
    } catch (err) {
      // 잘못된 토큰은 IP로 셉니다
    }
  }
  return ipKey(req);
}

module.exports = { createLimiter, userOrIpKey, realIp, ipKey };
