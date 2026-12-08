// routes/push.js — 푸시 알림 구독 (lib/push.js)
//   GET  /api/push/key           VAPID 공개 키
//   POST /api/push/subscribe     { subscription | fcmToken, prefs } 이 기기 구독 · 알림 종류 저장 (fcmToken = 앱)
//   POST /api/push/unsubscribe   { endpoint } 이 기기 구독 해제
//   POST /api/push/test          이 계정의 기기로 시험 알림
const express = require('express');
const db = require('../db');
const verifyToken = require('../middleware/auth');
const { HttpError, handle } = require('../lib/http');
const push = require('../lib/push');
const fcm = require('../lib/fcm');

const router = express.Router();
router.use(verifyToken);

function cleanPrefs(p) {
  const o = p && typeof p === 'object' ? p : {};
  return { storage: o.storage !== false, charges: o.charges !== false, raid: o.raid !== false, daily: o.daily !== false };
}

router.get('/key', handle('알림 설정을 불러오지 못했습니다.', async () => ({ publicKey: await push.publicKey() })));

router.post('/subscribe', handle('알림을 켜지 못했습니다.', async (req) => {
  // 앱(Capacitor)은 Firebase 기기 토큰을 보냄 → endpoint "fcm:토큰"으로 같은 표에 저장 (lib/fcm.js)
  if (typeof req.body.fcmToken === 'string') {
    const token = req.body.fcmToken;
    if (!/^[A-Za-z0-9_:\-.]{20,900}$/.test(token)) throw new HttpError(400, '알림 구독 정보가 올바르지 않습니다.');
    req.body.subscription = { endpoint: `${fcm.PREFIX}${token}`, keys: { p256dh: '', auth: '' } };
  }
  const sub = req.body.subscription || {};
  const endpoint = typeof sub.endpoint === 'string' ? sub.endpoint : '';
  const k = sub.keys || {};
  if (!(push.isPushEndpoint(endpoint) || fcm.isFcm(endpoint)) || endpoint.length > 1000 || typeof k.p256dh !== 'string' || typeof k.auth !== 'string') {
    throw new HttpError(400, '알림 구독 정보가 올바르지 않습니다.');
  }
  // 한 계정 기기 10대까지 (오래된 것부터 정리)
  await db.query(
    `INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth, prefs) VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (endpoint) DO UPDATE SET user_id = EXCLUDED.user_id, p256dh = EXCLUDED.p256dh, auth = EXCLUDED.auth, prefs = EXCLUDED.prefs`,
    [req.user.userId, endpoint, k.p256dh.slice(0, 200), k.auth.slice(0, 100), JSON.stringify(cleanPrefs(req.body.prefs))]
  );
  await db.query(
    `DELETE FROM push_subscriptions WHERE user_id = $1 AND id NOT IN
       (SELECT id FROM push_subscriptions WHERE user_id = $1 ORDER BY created_at DESC LIMIT 10)`, [req.user.userId]);
  return { message: '알림을 켰습니다.' };
}));

router.post('/unsubscribe', handle('알림을 끄지 못했습니다.', async (req) => {
  const endpoint = typeof req.body.endpoint === 'string' ? req.body.endpoint : '';
  await db.query('DELETE FROM push_subscriptions WHERE user_id = $1 AND endpoint = $2', [req.user.userId, endpoint]);
  return { message: '알림을 껐습니다.' };
}));

router.post('/test', handle('시험 알림을 보내지 못했습니다.', async (req) => {
  const subs = (await db.query('SELECT id, endpoint, p256dh, auth FROM push_subscriptions WHERE user_id = $1', [req.user.userId])).rows;
  // endpoint를 주면 그 기기(지금 쓰는 기기)로만 보냄. 다른 기기(PC 등)로 가서 "보냈다"고 착각하지 않게
  const endpoint = typeof req.body.endpoint === 'string' ? req.body.endpoint : '';
  const mine = endpoint ? subs.filter(s => s.endpoint === endpoint) : subs;
  if (!mine.length) {
    throw new HttpError(400, subs.length
      ? `이 기기는 아직 알림이 켜져 있지 않습니다. (다른 기기 ${subs.length}대에는 켜져 있음) "이 기기에서 알림 받기"를 먼저 눌러 주십시오.`
      : '이 계정에 알림을 켠 기기가 없습니다. "이 기기에서 알림 받기"를 먼저 눌러 주십시오.');
  }
  if (mine.every(s => fcm.isFcm(s.endpoint)) && !fcm.enabled()) {
    throw new HttpError(502, '서버에 앱 알림(Firebase) 설정이 아직 없습니다. 운영자가 설정하면 알림이 옵니다.');
  }
  let ok = 0;
  for (const s of mine) if (await push.send(s, { title: '시간의 상자', body: '알림이 잘 도착합니다.', tag: 'test', url: './' })) ok++;
  if (!ok) throw new HttpError(502, '알림 서버가 이 기기로 보내기를 거절했습니다. 알림을 껐다가 다시 켜 주십시오.');
  return { message: endpoint ? '이 기기로 시험 알림을 보냈습니다. 몇 초 안에 오지 않으면 휴대폰 설정에서 이 앱의 알림이 켜져 있는지 확인해 주십시오.'
    : `시험 알림을 보냈습니다 (${ok}대).` };
}));

module.exports = router;
