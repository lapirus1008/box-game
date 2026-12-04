// lib/fcm.js — 앱(Capacitor) 푸시: Firebase Cloud Messaging HTTP v1
// - 환경변수 FIREBASE_SERVICE_ACCOUNT = Firebase 서비스 계정 JSON 전체 (Render Environment에만 둠)
// - 서비스 계정 키로 구글 접근 토큰을 받아(1시간짜리, 50분마다 새로) 보냅니다. 외부 라이브러리 없이 node 기본 기능만 씁니다.
// - 앱 기기는 push_subscriptions.endpoint에 "fcm:토큰"으로 저장됩니다 (웹 푸시와 같은 표를 씀)
const crypto = require('crypto');

const PREFIX = 'fcm:';
let account = null;
try {
  if (process.env.FIREBASE_SERVICE_ACCOUNT) account = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT);
} catch (e) {
  console.error('[FCM] FIREBASE_SERVICE_ACCOUNT를 읽지 못했습니다 (JSON 전체를 넣어 주십시오)');
}

function enabled() { return Boolean(account && account.client_email && account.private_key && account.project_id); }
function isFcm(endpoint) { return typeof endpoint === 'string' && endpoint.startsWith(PREFIX); }

const b64url = (v) => Buffer.from(typeof v === 'string' ? v : JSON.stringify(v)).toString('base64url');

let cached = null; // { token, until }
async function accessToken() {
  if (cached && cached.until > Date.now()) return cached.token;
  const now = Math.floor(Date.now() / 1000);
  const head = b64url({ alg: 'RS256', typ: 'JWT' });
  const claim = b64url({
    iss: account.client_email, scope: 'https://www.googleapis.com/auth/firebase.messaging',
    aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600,
  });
  const sig = crypto.sign('RSA-SHA256', Buffer.from(`${head}.${claim}`), account.private_key).toString('base64url');
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${head}.${claim}.${sig}` }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) throw new Error(`토큰 받기 실패 ${res.status} ${data.error || ''}`);
  cached = { token: data.access_token, until: Date.now() + 50 * 60 * 1000 };
  return cached.token;
}

// 보내기. 결과: 'ok' | 'gone'(기기에서 앱 삭제·토큰 만료 → 구독 지움) | 'fail'
async function send(endpoint, payload) {
  if (!enabled()) return 'fail';
  try {
    const token = await accessToken();
    const res = await fetch(`https://fcm.googleapis.com/v1/projects/${account.project_id}/messages:send`, {
      method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: {
        token: endpoint.slice(PREFIX.length),
        notification: { title: payload.title, body: payload.body },
        data: { url: String(payload.url || './'), tag: String(payload.tag || '') },
        android: { priority: 'high', ttl: '21600s', notification: { tag: payload.tag || undefined, icon: 'ic_stat_notify', color: '#7C4DFF' } },
      } }),
    });
    if (res.ok) return 'ok';
    const text = await res.text().catch(() => '');
    if (res.status === 404 || /UNREGISTERED|registration-token-not-registered/.test(text)) return 'gone';
    console.warn(`[FCM] 보내기 실패 ${res.status} ${text.slice(0, 160)}`);
    return 'fail';
  } catch (err) {
    console.warn(`[FCM] 보내기 실패 ${String(err.message).slice(0, 160)}`);
    return 'fail';
  }
}

module.exports = { PREFIX, enabled, isFcm, send };
