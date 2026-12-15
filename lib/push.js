// lib/push.js
// 푸시 알림: 창고(골드 보관 시간) 가득 · 상자 충전 가득 · 광장 레이드 시작
// - VAPID 키는 환경변수(VAPID_PUBLIC_KEY · VAPID_PRIVATE_KEY)가 있으면 그것, 없으면 처음 켜질 때 만들어 DB(push_keys)에 보관
// - "가득" 알림은 상태(/api/box/status)를 받을 때마다 다음 시각을 다시 계산해 두고, 1분마다 때가 된 것을 보냅니다
//   (게임을 하고 있으면 계속 뒤로 밀려서 보내지 않음)
// - 매일 오전 9시~10시: "오늘의 신화가 바뀌었습니다" (그날 한 번, 최근 3시간 안에 게임을 했으면 안 보냄)
// - 밤 11시~아침 8시(한국 시간)에는 보내지 않고 아침 8시로 미룹니다
// - 기기에서 구독이 끊기면(404·410) 그 구독을 지웁니다
// - 앱(Capacitor) 기기는 endpoint가 "fcm:토큰"이고 Firebase로 보냅니다 (lib/fcm.js)

const webpush = require('web-push');
const fcm = require('./fcm');
// DB는 처음 쓸 때 불러옵니다 (계산 시험에서 시간 계산만 쓸 때 DB에 접속하지 않게)
const db = { query: (...args) => require('../db').query(...args) };

const SUBJECT = process.env.VAPID_SUBJECT || 'https://box-game-eight-jade.vercel.app';
const TICK_MS = 60 * 1000;
const RAID_PUSH_GAP_MS = 2 * 60 * 60 * 1000; // 레이드 알림은 같은 기기에 2시간에 한 번
const QUIET_START = 23;
const QUIET_END = 8;

let keysPromise = null;
function keys() {
  if (!keysPromise) {
    keysPromise = (async () => {
      if (process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY) {
        return { publicKey: process.env.VAPID_PUBLIC_KEY, privateKey: process.env.VAPID_PRIVATE_KEY };
      }
      const row = (await db.query('SELECT public_key, private_key FROM push_keys WHERE id = 1')).rows[0];
      if (row) return { publicKey: row.public_key, privateKey: row.private_key };
      const k = webpush.generateVAPIDKeys();
      await db.query('INSERT INTO push_keys (id, public_key, private_key) VALUES (1, $1, $2) ON CONFLICT (id) DO NOTHING', [k.publicKey, k.privateKey]);
      const saved = (await db.query('SELECT public_key, private_key FROM push_keys WHERE id = 1')).rows[0];
      return { publicKey: saved.public_key, privateKey: saved.private_key };
    })().catch(err => { keysPromise = null; throw err; });
  }
  return keysPromise;
}

async function publicKey() {
  return (await keys()).publicKey;
}

// 한국 시간으로 조용한 시간이면 아침 8시로 미룸
function outsideQuietHours(date) {
  const kst = new Date(date.getTime() + 9 * 3600 * 1000);
  const hour = kst.getUTCHours();
  if (hour >= QUIET_START || hour < QUIET_END) {
    const next = new Date(Date.UTC(kst.getUTCFullYear(), kst.getUTCMonth(), kst.getUTCDate(), QUIET_END) - 9 * 3600 * 1000);
    if (hour >= QUIET_START) next.setUTCDate(next.getUTCDate() + 1);
    return next;
  }
  return date;
}

// 웹 푸시 주소는 브라우저 회사의 알림 서버만 받습니다.
// 아무 주소나 받으면 서버가 그 주소로 요청을 보내게 되어(SSRF) 내부망 탐색 · 남의 서버 공격에 쓰일 수 있습니다.
const PUSH_HOSTS = [
  'fcm.googleapis.com', 'android.googleapis.com',      // Chrome · 삼성 인터넷 · 엣지(안드로이드)
  'updates.push.services.mozilla.com',                 // Firefox
  'web.push.apple.com',                                // Safari
];
const PUSH_HOST_SUFFIXES = ['.push.services.mozilla.com', '.notify.windows.com', '.push.apple.com'];
function isPushEndpoint(endpoint) {
  let u;
  try { u = new URL(endpoint); } catch (e) { return false; }
  if (u.protocol !== 'https:' || u.port || u.username || u.password) return false;
  const host = u.hostname.toLowerCase();
  return PUSH_HOSTS.includes(host) || PUSH_HOST_SUFFIXES.some(s => host.endsWith(s));
}

async function send(sub, payload) {
  // 앱(Capacitor) 기기는 Firebase로 (lib/fcm.js)
  if (fcm.isFcm(sub.endpoint)) {
    const r = await fcm.send(sub.endpoint, payload);
    if (r === 'gone') await db.query('DELETE FROM push_subscriptions WHERE id = $1', [sub.id]);
    return r === 'ok';
  }
  if (!isPushEndpoint(sub.endpoint)) { // 예전에 검사 없이 저장된 이상한 주소로는 보내지 않고 지움
    await db.query('DELETE FROM push_subscriptions WHERE id = $1', [sub.id]);
    return false;
  }
  const k = await keys();
  try {
    await webpush.sendNotification(
      { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
      JSON.stringify(payload),
      { vapidDetails: { subject: SUBJECT, publicKey: k.publicKey, privateKey: k.privateKey }, TTL: 6 * 3600 }
    );
    return true;
  } catch (err) {
    if (err.statusCode === 404 || err.statusCode === 410) {
      await db.query('DELETE FROM push_subscriptions WHERE id = $1', [sub.id]);
    } else {
      console.warn(`[PUSH] 보내기 실패 ${err.statusCode || ''} ${String(err.message).slice(0, 120)}`);
    }
    return false;
  }
}

// 상태를 받을 때마다: 다음 "가득" 알림 시각 다시 계산
// storageFullAt: 골드 보관 시간이 차는 시각 / chargesFullAt: 상자 충전이 가득 차는 시각 (자동 개봉 중이면 null)
async function scheduleFull(userId, { storageFullAt, chargesFullAt }) {
  const subs = (await db.query('SELECT id, prefs FROM push_subscriptions WHERE user_id = $1', [userId])).rows;
  for (const s of subs) {
    const prefs = s.prefs || {};
    const candidates = [];
    if (prefs.storage !== false && storageFullAt) candidates.push(['storage', storageFullAt]);
    if (prefs.charges !== false && chargesFullAt) candidates.push(['charges', chargesFullAt]);
    candidates.sort((a, b) => a[1] - b[1]);
    const next = candidates[0];
    const at = next ? outsideQuietHours(next[1]) : null;
    await db.query('UPDATE push_subscriptions SET notify_at = $2, notify_kind = $3 WHERE id = $1',
      [s.id, at, next ? next[0] : null]);
    if (at) nextDueAt = Math.min(nextDueAt, new Date(at).getTime());
  }
}

const FULL_TEXT = {
  storage: { title: '골드 창고가 가득 찼습니다', body: '보관 시간이 다 차서 골드가 더 쌓이지 않습니다. 들어와서 받으십시오.' },
  charges: { title: '상자가 가득 찼습니다', body: '충전된 상자가 가득 찼습니다. 열어서 아이템을 모으십시오.' },
};

// Neon 무료 사용 시간 절약 (2026-12-15: 1분마다 DB를 불러 DB가 한 번도 잠들지 못해 한 달 사용량 80%를 보름 만에 씀)
// 다음 알림 시각을 메모리에 들고 있다가 그때만 DB를 부릅니다. Neon은 5분 동안 조용하면 잠들어 사용 시간이 안 늘어남.
// 0 = 모름(서버가 막 켜짐) → 첫 확인 때 한 번 DB에서 가장 이른 시각을 읽음
let nextDueAt = 0;
async function tick(now = Date.now()) {
  if (now < nextDueAt) return;
  const due = (await db.query(
    `UPDATE push_subscriptions SET notify_at = NULL
     WHERE notify_at IS NOT NULL AND notify_at <= NOW()
     RETURNING id, endpoint, p256dh, auth, notify_kind`)).rows;
  for (const sub of due) {
    const text = FULL_TEXT[sub.notify_kind];
    if (text) await send(sub, { ...text, tag: sub.notify_kind, url: './' });
  }
  const min = (await db.query('SELECT MIN(notify_at) AS at FROM push_subscriptions WHERE notify_at IS NOT NULL')).rows[0].at;
  nextDueAt = min ? new Date(min).getTime() : Infinity; // 새로 잡히면 scheduleFull 이 앞당김
}

// 매일 오전 9시(오늘의 신화 교체) 뒤 한 시간 안에, 그날 아직 안 보낸 기기에 한 번
const DAILY_IDLE_MS = 3 * 60 * 60 * 1000;
// 9시대 안에서도 20분에 한 번만 DB를 부름 (위 nextDueAt 과 같은 이유. 예전엔 1분마다)
const DAILY_RECHECK_MS = 20 * 60 * 1000;
let dailyLastRun = 0;
async function daily(now = new Date()) {
  const kstHour = new Date(now.getTime() + 9 * 3600 * 1000).getUTCHours();
  if (kstHour !== 9) return;
  const { getDay } = require('../game/season');
  const today = getDay(now);
  if (now.getTime() - dailyLastRun < DAILY_RECHECK_MS) return;
  dailyLastRun = now.getTime();
  const subs = (await db.query(
    `UPDATE push_subscriptions s SET last_daily_push_day = $1
     WHERE COALESCE((s.prefs->>'daily')::boolean, true)
       AND (s.last_daily_push_day IS NULL OR s.last_daily_push_day < $1)
       AND NOT EXISTS (SELECT 1 FROM box_claims c WHERE c.user_id::text = s.user_id::text AND c.last_active_at > NOW() - ($2 || ' milliseconds')::interval)
     RETURNING s.id, s.endpoint, s.p256dh, s.auth`, [today, String(DAILY_IDLE_MS)])).rows;
  for (const sub of subs) {
    await send(sub, { title: '오늘의 신화 10종이 바뀌었습니다', body: '새 신화를 찾으러 오십시오. 오늘의 출석 보상도 기다리고 있습니다.', tag: 'daily', url: './' });
  }
}

// 광장에 레이드가 나타나면: 광장에 없는 사람 중 레이드 알림을 켠 기기 (2시간에 한 번)
async function notifyRaid(roomNo, connectedUserIds) {
  if (process.env.NODE_ENV === 'test') return;
  const now = new Date();
  if (outsideQuietHours(now) > now) return; // 밤에는 레이드 알림 안 보냄
  const subs = (await db.query(
    `UPDATE push_subscriptions SET last_raid_push_at = NOW()
     WHERE COALESCE((prefs->>'raid')::boolean, true)
       AND (last_raid_push_at IS NULL OR last_raid_push_at < NOW() - ($1 || ' milliseconds')::interval)
       AND NOT (user_id = ANY($2::int[]))
     RETURNING id, endpoint, p256dh, auth`, [String(RAID_PUSH_GAP_MS), connectedUserIds])).rows;
  for (const sub of subs) {
    await send(sub, { title: '거대 황금 상자 출현!', body: `광장 ${roomNo}번 방에 레이드가 시작됐습니다. 90초 안에 함께 여십시오.`, tag: 'raid', url: './#lobby' });
  }
}

let timer = null;
function start() {
  if (timer || process.env.NODE_ENV === 'test') return;
  keys().catch(err => console.error('[PUSH] 키 준비 실패', err.message));
  timer = setInterval(() => {
    tick().catch(err => console.error('[PUSH] 보내기 작업 실패', err.message));
    daily().catch(err => console.error('[PUSH] 오늘의 신화 알림 실패', err.message));
  }, TICK_MS);
  timer.unref();
}

module.exports = { publicKey, scheduleFull, notifyRaid, send, start, tick, daily, outsideQuietHours, isPushEndpoint };
