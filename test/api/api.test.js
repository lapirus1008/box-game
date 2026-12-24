// 서버 API 시험: 진짜 서버를 띄우고 시험용 DB에 붙여서 핵심 흐름을 확인합니다.
// 실행: npm run test:api  (TEST_DATABASE_URL 필요 — 시험용 빈 DB. 운영 DB 주소를 넣지 마십시오!)
//   예) TEST_DATABASE_URL=postgresql://postgres:pg@localhost:5432/boxgame_test DB_SSL=0 npm run test:api
// 다루는 것: 회원가입 · 정산(시간당 골드) · 상자 열기 · 상자 강화 · 초월 초기화 · 출석/선택 상자 보상 지급
const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const path = require('node:path');
const fs = require('node:fs');
const { Pool } = require('pg');

const DB_URL = process.env.TEST_DATABASE_URL;
const PORT = 12000 + Math.floor(Math.random() * 15000); // 넓게 골라 여러 시험을 동시에 돌려도 겹치지 않게
const BASE = `http://127.0.0.1:${PORT}`;
const ROOT = path.join(__dirname, '..', '..');

if (!DB_URL) {
  test('API 시험 (TEST_DATABASE_URL 없음 → 건너뜀)', { skip: true }, () => {});
  return;
}
if (/neon\.tech|render\.com/.test(DB_URL)) throw new Error('운영 DB로 보이는 주소입니다. 시험용 DB를 쓰십시오.');

const pool = new Pool({ connectionString: DB_URL, ssl: process.env.DB_SSL === '0' ? false : { rejectUnauthorized: false } });
let server;
let serverLog = '';

async function waitForServer() {
  for (let i = 0; i < 60; i++) {
    try { if ((await fetch(`${BASE}/ping`)).ok) return; } catch (e) { /* 아직 */ }
    await new Promise(r => setTimeout(r, 500));
  }
  throw new Error(`서버가 뜨지 않았습니다\n${serverLog}`);
}

test.before(async () => {
  // 빈 시험 DB면 운영과 같은 기본 표를 먼저 만듭니다 (나머지는 서버가 migrations/로 적용)
  const exists = await pool.query("SELECT to_regclass('public.users') AS t");
  if (!exists.rows[0].t) await pool.query(fs.readFileSync(path.join(__dirname, '..', 'fixtures', 'base_schema.sql'), 'utf8'));
  server = spawn(process.execPath, ['server.js'], {
    cwd: ROOT,
    env: { ...process.env, DATABASE_URL: DB_URL, PORT: String(PORT), JWT_SECRET: 'test-secret', MAIL_DEV_LOG: '1', NODE_ENV: 'test', HUNT_WAVE_GAP_MS: '600', APP_ONLY: '1', ADMIN_EMAIL: 'Admin@Test.invalid',
      EVENT_FORCE: 'off', // 주말 이벤트(두드리기 피버 등)가 열린 날에도 같은 결과가 나오도록
      HUNT_SETTLE_MS: '1500', // 자유 사냥터 보상을 금방 정산
      LOBBY_GOLDEN_GAP_MS: '1500' }, // 광장 황금 상자가 금방 나오게 (강타 시험)
  });
  server.stdout.on('data', d => { serverLog += d; });
  server.stderr.on('data', d => { serverLog += d; });
  await waitForServer();
});

test.after(async () => {
  if (server) server.kill();
  await pool.end();
});

async function api(method, url, token, body) {
  const res = await fetch(`${BASE}/api${url}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

let seq = 0;
async function newUser() {
  seq += 1;
  const email = `t${Date.now()}_${seq}@test.invalid`;
  const { status, data } = await api('POST', '/auth/signup', null, { email, password: 'test1234', nickname: `시험${seq}` });
  assert.ok(status === 200 || status === 201, JSON.stringify(data));
  assert.ok(data.token, `가입 실패: ${JSON.stringify(data)}`);
  return { token: data.token, id: data.user.id };
}
const claim = async (id, mode) => (await pool.query('SELECT * FROM box_claims WHERE user_id = $1 AND mode = $2', [id, mode])).rows[0];
const setClaim = (id, mode, sql, params = []) => pool.query(`UPDATE box_claims SET ${sql} WHERE user_id = $1 AND mode = $2`, [id, mode, ...params]);

test('가입하면 세이브가 생기고 상태를 받을 수 있음', async () => {
  const u = await newUser();
  const { status, data } = await api('GET', '/box/status', u.token);
  assert.equal(status, 200);
  assert.equal(data.mode, 'collection');
  assert.ok(await claim(u.id, 'collection'));
  assert.ok(await claim(u.id, 'collection'));
});

test('정산: 10분 지나면 분당 수입 × 10만큼 골드가 늘어남', async () => {
  const u = await newUser();
  const first = (await api('GET', '/box/status', u.token)).data;
  const perMin = first.income.perMinuteIncome;
  assert.ok(perMin > 0);
  const before = Number((await claim(u.id, 'collection')).total_treasure);
  await setClaim(u.id, 'collection', "last_income_collected_at = NOW() - INTERVAL '10 minutes'");
  const after = Number((await api('GET', '/box/status', u.token)).data.totalTreasure);
  const gained = after - before;
  assert.ok(Math.abs(gained - perMin * 10) <= perMin * 0.05 + 1, `늘어난 골드 ${gained}, 예상 ${perMin * 10}`);
});

test('상자 열기: 충전된 만큼 열리고, 연 개수만큼 아이템이 들어옴', async () => {
  const u = await newUser();
  await setClaim(u.id, 'collection', 'box_charges = 12, last_charge_calculated_at = NOW(), auto_open_enabled = FALSE');
  const { status, data } = await api('POST', '/box/open-all', u.token);
  assert.equal(status, 200, JSON.stringify(data));
  assert.equal(data.quantity, 12);
  const items = await pool.query("SELECT COALESCE(SUM(count), 0)::int AS n FROM user_items WHERE user_id = $1 AND mode = 'collection'", [u.id]);
  assert.equal(items.rows[0].n, 12);
  assert.equal((await claim(u.id, 'collection')).box_charges, 0);
  const again = await api('POST', '/box/open-all', u.token);
  assert.notEqual(again.status, 200, '충전이 없으면 열 수 없음');
});

test('상자 강화: 조각을 쓰고 단계가 +1 또는 유지 (+10 이상 실패는 -1)', async () => {
  const u = await newUser();
  for (const start of [0, 12]) {
    await setClaim(u.id, 'collection', 'mythic_shards = 1000, box_enhance = $3', [start]);
    const { status, data } = await api('POST', '/box/enhance', u.token);
    assert.equal(status, 200, JSON.stringify(data));
    const c = await claim(u.id, 'collection');
    assert.equal(Number(c.mythic_shards), 1000 - require('../../game/transcend').ENHANCE_COSTS[start]);
    const allowed = start >= require('../../game/transcend').ENHANCE_DROP_FROM ? [start + 1, start - 1] : [start + 1, start];
    assert.ok(allowed.includes(Number(c.box_enhance)), `+${start} → +${c.box_enhance}`);
  }
  await setClaim(u.id, 'collection', 'mythic_shards = 0, box_enhance = 3');
  assert.equal((await api('POST', '/box/enhance', u.token)).status, 400, '조각이 없으면 강화 불가');
});

test('초월: 골드·아이템·강화·조각은 초기화, 도감·각성은 유지, 초월 횟수 +1', async () => {
  const u = await newUser();
  assert.equal((await api('POST', '/box/transcend', u.token)).status, 400, '+20 전에는 초월 불가');

  await setClaim(u.id, 'collection', `box_enhance = 20, total_treasure = 999999999, mythic_shards = 500,
    upgrade_income = 10, mythic_awaken = '{"frost_crown": 3}'::jsonb`);
  await pool.query("INSERT INTO user_items (user_id, mode, item_key, count) VALUES ($1, 'collection', 'frost_crown', 2), ($1, 'collection', 'rusty_coin', 50)", [u.id]);
  await pool.query("INSERT INTO user_discoveries (user_id, mode, item_key) VALUES ($1, 'collection', 'frost_crown') ON CONFLICT DO NOTHING", [u.id]);

  const { status, data } = await api('POST', '/box/transcend', u.token);
  assert.equal(status, 200, JSON.stringify(data));
  assert.equal(data.count, 1);

  const c = await claim(u.id, 'collection');
  assert.equal(Number(c.box_enhance), 0);
  assert.equal(Number(c.mythic_shards), 0);
  assert.equal(Number(c.upgrade_income), 0);
  assert.ok(Number(c.total_treasure) < 999999999);
  assert.deepEqual(c.mythic_awaken, { frost_crown: 3 }, '각성 유지');
  const items = await pool.query("SELECT COUNT(*)::int AS n FROM user_items WHERE user_id = $1 AND mode = 'collection'", [u.id]);
  assert.equal(items.rows[0].n, 0, '아이템 초기화');
  const codex = await pool.query("SELECT item_key FROM user_discoveries WHERE user_id = $1 AND mode = 'collection'", [u.id]);
  assert.ok(codex.rows.some(r => r.item_key === 'frost_crown'), '도감 유지');
  const user = await pool.query('SELECT transcend_count FROM users WHERE id = $1', [u.id]);
  assert.equal(Number(user.rows[0].transcend_count), 1);
});

test('보상 지급: 출석은 하루 한 번, 7일차는 선택 상자·조각', async () => {
  const u = await newUser();
  const r1 = await api('POST', '/box/attendance', u.token);
  assert.equal(r1.status, 200, JSON.stringify(r1.data));
  assert.equal(r1.data.cycleDay, 1);
  assert.equal((await api('POST', '/box/attendance', u.token)).status, 400, '같은 날 두 번 불가');

  const today = require('../../game/season').getDay();
  await pool.query('UPDATE users SET attendance = $2 WHERE id = $1', [u.id, JSON.stringify({ collection: { lastDay: today - 1, streak: 6, total: 6 } })]);
  const before = await claim(u.id, 'collection');
  const r7 = await api('POST', '/box/attendance', u.token);
  assert.equal(r7.data.cycleDay, 7);
  const after = await claim(u.id, 'collection');
  assert.equal(after.mythic_choice_boxes, before.mythic_choice_boxes + 1);
  assert.equal(Number(after.mythic_shards), Number(before.mythic_shards) + 30);
});

test('보상 지급: 신화 선택 상자는 고른 신화를 도감에 넣고 상자를 1개 씀', async () => {
  const u = await newUser();
  await setClaim(u.id, 'collection', 'mythic_choice_boxes = 1');
  const { status, data } = await api('POST', '/box/choose-mythic', u.token, { key: 'galaxy_orb' });
  assert.equal(status, 200, JSON.stringify(data));
  const codex = await pool.query("SELECT 1 FROM user_discoveries WHERE user_id = $1 AND mode = 'collection' AND item_key = 'galaxy_orb'", [u.id]);
  assert.equal(codex.rowCount, 1);
  assert.equal((await claim(u.id, 'collection')).mythic_choice_boxes, 0);
  assert.equal((await api('POST', '/box/choose-mythic', u.token, { key: 'frost_crown' })).status, 400, '상자가 없으면 불가');
});

test('계정 삭제: 비밀번호가 맞으면 세이브·아이템·기록까지 모두 지워짐', async () => {
  const u = await newUser();
  const me = await pool.query('SELECT email FROM users WHERE id = $1', [u.id]);
  await pool.query("INSERT INTO user_items (user_id, mode, item_key, count) VALUES ($1, 'collection', 'rusty_coin', 3)", [u.id]);
  assert.notEqual((await api('POST', '/auth/delete-account', u.token, { email: me.rows[0].email, password: 'wrong-pass' })).status, 200);
  const { status, data } = await api('POST', '/auth/delete-account', u.token, { email: me.rows[0].email, password: 'test1234' });
  assert.equal(status, 200, JSON.stringify(data));
  for (const [table, col] of [['users', 'id'], ['box_claims', 'user_id'], ['user_items', 'user_id']]) {
    const r = await pool.query(`SELECT count(*)::int AS n FROM ${table} WHERE ${col}::text = $1::text`, [String(u.id)]);
    assert.equal(r.rows[0].n, 0, `${table}에 남음`);
  }
});

test('강화 구매: 골드가 줄고 단계가 오르며, 바뀐 강화 목록이 같이 옴', async () => {
  const u = await newUser();
  await setClaim(u.id, 'collection', 'total_treasure = 1000000');
  const r = await api('POST', '/box/upgrade', u.token, { key: 'capacity' });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.level, 1);
  assert.ok(r.data.totalTreasure < 1000000);
  assert.equal(r.data.upgrades.find(x => x.key === 'capacity').level, 1);
  assert.equal((await claim(u.id, 'collection')).upgrade_capacity, 1);
  await setClaim(u.id, 'collection', 'total_treasure = 0');
  assert.equal((await api('POST', '/box/upgrade', u.token, { key: 'capacity' })).status, 400, '골드 부족');
  // 자동 개봉 · 자동 합성 구매와 황금 상자도 오류 없이 동작
  await setClaim(u.id, 'collection', "total_treasure = 10000000, golden_box_next_at = NOW() - INTERVAL '5 seconds'");
  assert.equal((await api('POST', '/box/auto-open', u.token, { hours: 1 })).status, 200);
  assert.equal((await api('POST', '/box/auto-craft', u.token, { enabled: true })).status, 200);
  const g = await api('POST', '/box/golden-box', u.token);
  assert.equal(g.status, 200, JSON.stringify(g.data));
});

test('상자방 기능: 구매 · 합성 · 잠금 · 스킬 · 조각 상점 · 미션 · 업적 · 도감이 모두 동작', async () => {
  const u = await newUser();
  const { MYTHICS } = require('../../game/mythics');
  const ok = async (m, p, body) => {
    const r = await api(m, p, u.token, body);
    assert.equal(r.status, 200, `${p}: ${JSON.stringify(r.data)}`);
    return r.data;
  };
  // 준비: 골드 · 조각 · 재료 · 모든 종류의 스킬이 열리도록 신화 도감 전부
  await setClaim(u.id, 'collection', `total_treasure = 10000000, mythic_shards = 5000, box_charges = 50, last_charge_calculated_at = NOW(),
    lifetime_stats = '{"boxes":100}', sealed_mythics = '[{"key":"galaxy_orb","at":"2026-12-01T00:00:00Z"}]'`);
  await pool.query("INSERT INTO user_discoveries (user_id, mode, item_key) SELECT $1, 'collection', unnest($2::text[]) ON CONFLICT DO NOTHING", [u.id, MYTHICS.slice(0, 99).map(m => m.key)]);
  await pool.query("INSERT INTO user_items (user_id, mode, item_key, count) VALUES ($1, 'collection', 'rusty_coin', 30)", [u.id]);
  await ok('GET', '/box/codex');
  await ok('GET', '/box/collection');
  await ok('POST', '/box/collect-income');
  await ok('POST', '/box/open');
  await ok('POST', '/box/bulk-open', { quantity: 5 });
  await ok('POST', '/box/buy-boxes', { quantity: 3 });
  await ok('POST', '/box/craft', { itemKey: 'rusty_coin' });
  await ok('POST', '/box/lock', { itemKey: 'small_gem', locked: true });
  await ok('POST', '/box/craft-all');
  await ok('POST', '/box/open-sealed');
  const list = (await ok('GET', '/box/status')).skills.list;
  assert.ok(list.length > 0 && list.every(s => s.unlocked), '도감에 있으면 스킬이 열림');
  for (const s of list) await ok('POST', '/box/skill', { type: s.type });
  await ok('POST', '/box/shard-shop', { item: 'choiceBox' });
  await ok('POST', '/box/achievement', { key: 'boxes_1' });
  // 이미 받았거나 채우지 못한 것은 오류가 아니라 안내
  assert.equal((await api('POST', '/box/achievement', u.token, { key: 'boxes_1' })).status, 400);
  assert.equal((await api('POST', '/box/mission', u.token, { key: 'allClear' })).status, 400);
});

test('기록모드 없앰: 예전 기록모드 계정도 수집모드로 플레이하고, 기록모드 데이터는 그대로 남음', async () => {
  const u = await newUser();
  await pool.query("UPDATE users SET active_mode = 'record' WHERE id = $1", [u.id]);
  await pool.query("INSERT INTO box_claims (user_id, mode, last_opened_at, total_treasure) VALUES ($1, 'record', '1970-01-01', 777)", [u.id]);
  await setClaim(u.id, 'collection', 'total_treasure = 5000');
  const s = await api('GET', '/box/status', u.token);
  assert.equal(s.status, 200);
  assert.equal(s.data.mode, 'collection');
  assert.ok(s.data.totalTreasure >= 5000);
  assert.equal(s.data.daily.mythics.length, 10);
  assert.ok(s.data.codex.total === 100 && !('season' in s.data));
  assert.equal(Number((await claim(u.id, 'record')).total_treasure), 777, '기록모드 세이브는 건드리지 않음');
  for (const [m, p] of [['POST', '/box/mode'], ['POST', '/box/rebirth'], ['POST', '/box/reset-run'], ['POST', '/box/prestige-shop'], ['GET', '/box/leaderboard'], ['GET', '/box/rebirth/history']]) {
    assert.equal((await api(m, p, u.token, m === 'POST' ? { mode: 'record' } : undefined)).status, 404, p);
  }
  // 서버를 다시 켜면 마이그레이션이 계정을 수집모드로 맞추고, 수집모드 세이브가 없는 계정에는 만들어 줌
  const old = await newUser();
  await pool.query("DELETE FROM box_claims WHERE user_id = $1", [old.id]);
  const sql = fs.readFileSync(path.join(ROOT, 'migrations', '037_collection_only.sql'), 'utf8');
  await pool.query(sql);
  await pool.query(sql);
  assert.equal((await pool.query('SELECT active_mode FROM users WHERE id = $1', [u.id])).rows[0].active_mode, 'collection');
  assert.equal((await api('GET', '/box/status', old.token)).data.totalTreasure >= 2000, true);
});

test('운영: 방명록 욕설은 기록되고, 제재 중이면 글을 못 쓰며, 운영자 링크로 적용·해제', async () => {
  const moderation = require('../../lib/moderation');
  const u = await newUser();
  const w = await api('POST', '/guestbook', u.token, { message: '이 개새끼야 시발' });
  assert.equal(w.status, 200, JSON.stringify(w.data));
  await new Promise(r => setTimeout(r, 300));
  const ev = await pool.query('SELECT level FROM moderation_events WHERE user_id = $1', [u.id]);
  assert.equal(ev.rowCount, 1);
  assert.equal(ev.rows[0].level, 2);

  // 운영자 링크: GET은 확인 화면만(적용 안 됨), POST로 적용
  const prev = process.env.JWT_SECRET; process.env.JWT_SECRET = 'test-secret';
  const token = moderation.actionToken(u.id, 3);
  process.env.JWT_SECRET = prev;
  const get = await fetch(`${BASE}/api/admin/moderate?t=${encodeURIComponent(token)}`);
  assert.equal(get.status, 200);
  assert.match(await get.text(), /채팅 7일 제한/);
  assert.equal((await pool.query('SELECT 1 FROM user_sanctions WHERE user_id = $1', [u.id])).rowCount, 0, 'GET만으로는 적용 안 됨');
  const post = await fetch(`${BASE}/api/admin/moderate`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: `t=${encodeURIComponent(token)}` });
  assert.equal(post.status, 200);
  assert.equal((await pool.query('SELECT 1 FROM user_sanctions WHERE user_id = $1 AND level = 3', [u.id])).rowCount, 1);

  // 다른 서버 프로세스라 캐시가 1분 → 새 사용자 요청은 바로 DB를 봄
  const blocked = await api('POST', '/guestbook', u.token, { message: '안녕하세요' });
  assert.equal(blocked.status, 403, JSON.stringify(blocked.data));
  assert.match(blocked.data.message, /운영 정책/);

  assert.equal((await fetch(`${BASE}/api/admin/moderate?t=forged`)).status, 400, '위조 링크 거부');
});

test('푸시: 구독하면 상태를 받을 때 다음 "가득" 알림 시각이 잡히고, 해제하면 지워짐', async () => {
  const u = await newUser();
  const key = await api('GET', '/push/key', u.token);
  assert.equal(key.status, 200);
  assert.ok(key.data.publicKey.length > 60);
  const sub = { endpoint: `https://fcm.googleapis.com/fcm/send/t${Date.now()}`, keys: { p256dh: 'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM', auth: 'tBHItJI5svbpez7KI4CCXg' } };
  assert.equal((await api('POST', '/push/subscribe', u.token, { subscription: sub, prefs: { raid: false } })).status, 200);
  assert.equal((await api('POST', '/push/subscribe', u.token, { subscription: { endpoint: 'http://bad' } })).status, 400);
  // 브라우저 알림 서버가 아닌 주소는 거절 (서버가 아무 곳에나 요청을 보내게 되는 것 방지)
  for (const endpoint of ['https://push.example.invalid/x', 'https://127.0.0.1/x', 'https://fcm.googleapis.com.evil.invalid/x', 'https://fcm.googleapis.com:8443/x']) {
    assert.equal((await api('POST', '/push/subscribe', u.token, { subscription: { ...sub, endpoint } })).status, 400, endpoint);
  }
  await api('GET', '/box/status', u.token);
  await new Promise(r => setTimeout(r, 300));
  const row = (await pool.query('SELECT notify_at, notify_kind, prefs FROM push_subscriptions WHERE user_id = $1', [u.id])).rows[0];
  assert.ok(row.notify_at, '다음 알림 시각');
  assert.ok(['storage', 'charges'].includes(row.notify_kind));
  assert.equal(row.prefs.raid, false);
  assert.equal((await api('POST', '/push/unsubscribe', u.token, { endpoint: sub.endpoint })).status, 200);
  assert.equal((await pool.query('SELECT 1 FROM push_subscriptions WHERE user_id = $1', [u.id])).rowCount, 0);
});

test('푸시: 앱(Capacitor)은 FCM 토큰으로 구독 → "fcm:토큰"으로 저장, Firebase 설정이 없으면 시험 알림은 502', async () => {
  const u = await newUser();
  const token = `fcmTok_${Date.now()}:APA91b-abcdefghijklmnop`;
  assert.equal((await api('POST', '/push/subscribe', u.token, { fcmToken: token, prefs: {} })).status, 200);
  assert.equal((await api('POST', '/push/subscribe', u.token, { fcmToken: 'bad token!' })).status, 400);
  const row = (await pool.query('SELECT endpoint FROM push_subscriptions WHERE user_id = $1', [u.id])).rows[0];
  assert.equal(row.endpoint, `fcm:${token}`);
  const t = await api('POST', '/push/test', u.token, { endpoint: `fcm:${token}` });
  assert.equal(t.status, 502); // 시험 환경에는 FIREBASE_SERVICE_ACCOUNT가 없음
  assert.equal((await api('POST', '/push/unsubscribe', u.token, { endpoint: `fcm:${token}` })).status, 200);
  assert.equal((await pool.query('SELECT 1 FROM push_subscriptions WHERE user_id = $1', [u.id])).rowCount, 0);
});

test('게스트: 가입 없이 시작 → 비밀값으로 다시 들어옴 → 계정 저장 → 이메일로 로그인', async () => {
  const g = await api('POST', '/auth/guest', null, {});
  assert.equal(g.status, 201, JSON.stringify(g.data));
  assert.ok(g.data.token && g.data.guest.secret);
  assert.equal(g.data.user.is_guest, true);
  const id = g.data.guest.id;
  // 게임 진행 가능
  assert.equal((await api('GET', '/box/status', g.data.token)).status, 200);
  await setClaim(id, 'collection', 'total_treasure = 12345');
  // 비밀값으로 재로그인 / 틀린 비밀값 거부
  const re = await api('POST', '/auth/guest/login', null, { id, secret: g.data.guest.secret });
  assert.equal(re.status, 200);
  assert.equal((await api('POST', '/auth/guest/login', null, { id, secret: 'wrong' })).status, 401);
  // 이메일 인증은 계정 저장 전엔 불가
  assert.equal((await api('POST', '/auth/email/verify/send', re.data.token)).status, 400);
  // 욕설 닉네임 거부
  const email = `g${Date.now()}@test.invalid`;
  assert.equal((await api('POST', '/auth/guest/upgrade', re.data.token, { email, password: 'pass1234', nickname: '시발놈' })).status, 400);
  // 계정 저장 → 기록 유지 · 게스트 비밀값 무효
  const up = await api('POST', '/auth/guest/upgrade', re.data.token, { email, password: 'pass1234', nickname: '저장한손님' });
  assert.equal(up.status, 200, JSON.stringify(up.data));
  assert.equal(up.data.user.is_guest, false);
  assert.equal((await api('POST', '/auth/guest/login', null, { id, secret: g.data.guest.secret })).status, 401);
  const login = await api('POST', '/auth/login', null, { email, password: 'pass1234' });
  assert.equal(login.status, 200);
  assert.equal(Number((await claim(id, 'collection')).total_treasure) >= 12345, true, '기록 유지');
  assert.equal((await api('POST', '/auth/guest/upgrade', login.data.token, { email: `x${email}`, password: 'pass1234' })).status, 400, '이미 저장된 계정');
});

test('게스트: 계정 삭제는 비밀번호 없이 (게스트만)', async () => {
  const g = await api('POST', '/auth/guest', null, {});
  const del = await api('POST', '/auth/guest/delete', g.data.token);
  assert.equal(del.status, 200);
  assert.equal((await pool.query('SELECT 1 FROM users WHERE id = $1', [g.data.guest.id])).rowCount, 0);
  const u = await newUser();
  assert.equal((await api('POST', '/auth/guest/delete', u.token)).status, 400, '일반 계정은 이 경로로 삭제 불가');
});

test('의견 보내기: 저장되고 하루 5번까지', async () => {
  const u = await newUser();
  assert.equal((await api('POST', '/feedback', u.token, { message: ' ' })).status, 400);
  for (let i = 0; i < 5; i++) assert.equal((await api('POST', '/feedback', u.token, { message: `강화 버튼이 안 눌립니다 ${i}`, appVersion: 'test' })).status, 200);
  assert.equal((await api('POST', '/feedback', u.token, { message: '여섯 번째' })).status, 429);
  const r = await pool.query('SELECT COUNT(*)::int AS n FROM feedback WHERE user_id = $1', [u.id]);
  assert.equal(r.rows[0].n, 5);
});

test('앱 전용: 설정을 로그인 없이 받고, 운영자 이메일 계정만 웹 허용(web_ok)', async () => {
  const cfg = await api('GET', '/config');
  assert.equal(cfg.status, 200);
  assert.equal(cfg.data.appOnly, true);
  assert.match(cfg.data.playUrl, /^https:\/\/play\.google\.com\//);
  const u = await newUser();
  assert.equal((await api('GET', '/auth/me', u.token)).data.user.web_ok, false);
  const a = await api('POST', '/auth/signup', null, { email: 'admin@test.invalid', password: 'test1234', nickname: '운영자시험' });
  assert.ok(a.data.token, JSON.stringify(a.data));
  assert.equal((await api('GET', '/auth/me', a.data.token)).data.user.web_ok, true); // 대소문자 무시
  const g = await api('POST', '/auth/guest', null, {});
  assert.equal((await api('GET', '/auth/me', g.data.token)).data.user.web_ok, false);
});

test('두드리기: 쌓인 상자는 1번에 1개, 없으면 20번마다 1개, 너무 빠르면 잘림', async () => {
  const u = await newUser();
  // 쌓인 상자 5개 → 3번 두드리면 3개 열림
  await setClaim(u.id, 'collection', 'box_charges = 5, last_charge_calculated_at = NOW(), tap_progress = 0, last_tap_at = NULL');
  let r = await api('POST', '/box/tap', u.token, { taps: 3 });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.quantity, 3);
  assert.equal(r.data.charges, 2);
  assert.equal(r.data.obtained.reduce((n, o) => n + o.count, 0), 3);
  // 쌓인 상자 없음 → 22번 두드리면 1개 열리고 게이지 2 (쉬었다 오면 24번까지 몰아서 인정)
  // (처음 가속이 끝난 계정 기준: 연 상자 500개)
  await setClaim(u.id, 'collection', "box_charges = 0, last_charge_calculated_at = NOW(), tap_progress = 0, last_tap_at = NOW() - interval '1 minute', lifetime_stats = '{\"boxes\":500}'");
  r = await api('POST', '/box/tap', u.token, { taps: 22, testJackpot: false });
  assert.equal(r.data.quantity, 1);
  assert.equal(r.data.tapProgress, 2);
  assert.equal((await api('GET', '/box/status', u.token)).data.tapProgress, 2);
  // 몰아친 몫을 다 쓴 직후 60번 → 거의 인정 안 됨 (게이지 쪽만 제한)
  r = await api('POST', '/box/tap', u.token, { taps: 60 });
  assert.ok(r.data.accepted <= 4, `인정 ${r.data.accepted}`);
  // 쌓인 상자를 여는 두드리기는 제한 없음: 방금 막혔어도 쌓인 30개는 30번에 다 열림
  await setClaim(u.id, 'collection', 'box_charges = 30, last_charge_calculated_at = NOW()');
  r = await api('POST', '/box/tap', u.token, { taps: 30 });
  assert.equal(r.data.quantity, 30);
  assert.equal(r.data.charges, 0);
  assert.equal((await api('POST', '/box/tap', u.token, { taps: 0 })).status, 400);
});

test('자동 개봉은 자리를 비웠을 때만: 접속 중이면 충전이 쌓이고, 비웠다 오면 대신 열림', async () => {
  const u = await newUser();
  const past = "NOW() - interval '10 minutes'";
  // 접속 중 (30초 전 동기화): 자동 개봉 시간이 있어도 열지 않음
  await setClaim(u.id, 'collection', `auto_open_remaining_ms = 3600000, auto_open_enabled = FALSE, box_charges = 0, last_charge_calculated_at = NOW() - interval '30 seconds', last_income_collected_at = NOW() - interval '30 seconds', last_active_at = NOW() - interval '30 seconds'`);
  let s = await api('GET', '/box/status', u.token);
  assert.equal(s.status, 200);
  assert.ok(!s.data.autoOpened, '접속 중엔 자동 개봉 없음');
  assert.equal((await claim(u.id, 'collection')).box_charges, 2);
  // 10분 자리 비움 (꺼 둔 상태였어도 자동 개봉은 늘 켜짐)
  await setClaim(u.id, 'collection', `box_charges = 0, last_charge_calculated_at = ${past}, last_income_collected_at = ${past}, last_active_at = ${past}`);
  s = await api('GET', '/box/status', u.token);
  assert.ok(s.data.autoOpened && s.data.autoOpened.count >= 39, JSON.stringify(s.data.autoOpened));
  assert.ok(Number((await claim(u.id, 'collection')).auto_open_remaining_ms) <= 3600000 - 590000);
});

test('수집모드: 같은 신화 2개째부터는 정산 때 저절로 조각이 되고, 각성하면 그 신화 효과가 커짐', async () => {
  const u = await newUser();
  await api('GET', '/box/status', u.token);
  await pool.query("INSERT INTO user_items (user_id, mode, item_key, count) VALUES ($1, 'collection', 'frost_crown', 3) ON CONFLICT (user_id, mode, item_key) DO UPDATE SET count = 3", [u.id]);
  await pool.query("INSERT INTO user_discoveries (user_id, mode, item_key) VALUES ($1, 'collection', 'frost_crown') ON CONFLICT DO NOTHING", [u.id]);
  const before = Number((await claim(u.id, 'collection')).mythic_shards) || 0;
  const s = await api('GET', '/box/status', u.token);
  assert.equal(s.status, 200, JSON.stringify(s.data));
  assert.equal(s.data.autoDismantled && s.data.autoDismantled.count, 2, JSON.stringify(s.data.autoDismantled));
  const items = await pool.query("SELECT count FROM user_items WHERE user_id = $1 AND mode = 'collection' AND item_key = 'frost_crown'", [u.id]);
  assert.equal(items.rows[0].count, 1);
  const after = Number((await claim(u.id, 'collection')).mythic_shards);
  assert.equal(after, before + s.data.autoDismantled.shards);
  // 각성 ★1 → 효과 +20%
  await setClaim(u.id, 'collection', 'mythic_shards = 1000');
  const a = await api('POST', '/box/awaken', u.token, { key: 'frost_crown' });
  assert.equal(a.status, 200, JSON.stringify(a.data));
  assert.match(a.data.message, /★1/);
});

test('닉네임 바꾸기: 검사 통과하면 바뀌고, 하루 한 번만', async () => {
  const u = await newUser();
  assert.equal((await api('POST', '/auth/nickname', u.token, { nickname: 'a' })).status, 400, '너무 짧음');
  assert.equal((await api('POST', '/auth/nickname', u.token, { nickname: '<b>' })).status, 400, '특수문자');
  const r = await api('POST', '/auth/nickname', u.token, { nickname: '새이름 테스트' });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal((await api('GET', '/auth/me', u.token)).data.user.nickname, '새이름 테스트');
  const again = await api('POST', '/auth/nickname', u.token, { nickname: '또다른이름' });
  assert.equal(again.status, 400);
  assert.match(again.data.message, /하루에 한 번/);
  // 손님도 가능
  const g = await api('POST', '/auth/guest', null, {});
  assert.equal((await api('POST', '/auth/nickname', g.data.token, { nickname: '손님새이름' })).status, 200);
});

test('처음 온 사람은 수집모드로 시작 (가입 · 손님 모두)', async () => {
  const email = `m${Date.now()}@test.invalid`;
  const su = await api('POST', '/auth/signup', null, { email, password: 'test1234', nickname: '모드시험' });
  assert.equal(su.data.user.active_mode, 'collection');
  assert.equal((await api('GET', '/box/status', su.data.token)).data.mode, 'collection');
  const g = await api('POST', '/auth/guest', null, {});
  assert.equal(g.data.user.active_mode, 'collection');
});

test('닉네임 바꾼 기록이 프로필에 보임', async () => {
  const a = await newUser();
  const b = await newUser();
  const before = (await api('GET', `/social/profile/${a.id}`, b.token)).data;
  assert.deepEqual(before.nicknameHistory, []);
  await api('POST', '/auth/nickname', a.token, { nickname: '바뀐이름' });
  const after = (await api('GET', `/social/profile/${a.id}`, b.token)).data;
  assert.equal(after.nickname, '바뀐이름');
  assert.equal(after.nicknameHistory.length, 1);
  assert.equal(after.nicknameHistory[0].to, '바뀐이름');
  assert.equal((await api('GET', '/social/profile/abc', b.token)).status, 400);
});

test('돌아온 선물: 2일 넘게 쉬었다 오면 상자 30개를 열어 주고, 한 번만', async () => {
  const u = await newUser();
  await setClaim(u.id, 'collection', "last_active_at = NOW() - interval '3 days', last_income_collected_at = NOW() - interval '3 days', last_charge_calculated_at = NOW() - interval '3 days'");
  const s = await api('GET', '/box/status', u.token);
  assert.equal(s.status, 200, JSON.stringify(s.data));
  assert.equal(s.data.comeback && s.data.comeback.quantity, 30);
  assert.equal(s.data.comeback.obtained.reduce((n, o) => n + o.count, 0), 30);
  const again = await api('GET', '/box/status', u.token);
  assert.equal(again.data.comeback, null);
});

test('매크로 감지: 바로 막지 않고 진행, 3분 뒤 감지 시점으로 되돌리고 경고', async () => {
  const u = await newUser();
  await setClaim(u.id, 'collection', "box_charges = 0, last_charge_calculated_at = NOW(), tap_progress = 0, last_tap_at = NOW() - interval '10 minutes', tap_guard = '{}'::jsonb");
  const robotic = { n: 9, mean: 100, sd: 1 };
  for (let i = 0; i < 4; i++) {
    const r = await api('POST', '/box/tap', u.token, { taps: 10, iv: robotic });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.ok(!r.data.tapWarning, '바로 막지 않음');
  }
  let c = await claim(u.id, 'collection');
  assert.ok(c.tap_guard.flaggedAt, '감지됨');
  // 감지 뒤에 얻은 상자 (게이지 20번 = 상자 1개)
  await setClaim(u.id, 'collection', "box_charges = 5, last_charge_calculated_at = NOW()");
  const got = await api('POST', '/box/tap', u.token, { taps: 5, iv: robotic });
  assert.equal(got.data.quantity, 5);
  const itemsBefore = (await pool.query("SELECT COALESCE(SUM(count),0)::int AS n FROM user_items WHERE user_id = $1 AND mode = 'collection'", [u.id])).rows[0].n;
  c = await claim(u.id, 'collection');
  const ledgerBoxes = c.tap_guard.ledger.boxes;
  assert.ok(ledgerBoxes >= 5);
  // 3분이 지난 것으로 → 다음 두드리기에서 되돌림 + 경고
  await pool.query(`UPDATE box_claims SET tap_guard = jsonb_set(tap_guard, '{flaggedAt}', to_jsonb((extract(epoch from now()) * 1000 - 200000)::bigint)) WHERE user_id = $1 AND mode = 'collection'`, [u.id]);
  const w = await api('POST', '/box/tap', u.token, { taps: 1, iv: { n: 0 } });
  assert.ok(w.data.tapWarning, JSON.stringify(w.data));
  assert.equal(w.data.tapWarning.boxes, ledgerBoxes);
  const itemsAfter = (await pool.query("SELECT COALESCE(SUM(count),0)::int AS n FROM user_items WHERE user_id = $1 AND mode = 'collection'", [u.id])).rows[0].n;
  assert.equal(itemsBefore - itemsAfter, ledgerBoxes);
  c = await claim(u.id, 'collection');
  assert.equal(c.tap_guard.warns, 1);
  assert.ok(!c.tap_guard.flaggedAt);
});

test('광장 스킬: 포인트로 배우고, 모자라면 거절, 조각으로 포인트 사기, 되돌리기', async () => {
  const u = await newUser();
  let r = await api('GET', '/skills', u.token);
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.points.total, 1);
  assert.equal(r.data.skills.find(s => s.key === 'smash').level, 1, '강타는 처음부터 1');
  r = await api('POST', '/skills/learn', u.token, { key: 'whirl' });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.points.free, 0);
  assert.equal((await api('POST', '/skills/learn', u.token, { key: 'freeze' })).status, 400, '포인트 없음');
  // 조각(수집모드)으로 포인트 사기: 100개
  assert.equal((await api('POST', '/skills/buy-point', u.token)).status, 400, '조각 없음');
  await setClaim(u.id, 'collection', 'mythic_shards = 150');
  // 조각이 있어도 초월 횟수만큼만 살 수 있음
  r = await api('POST', '/skills/buy-point', u.token);
  assert.equal(r.status, 400, '초월 0회면 못 삼');
  assert.match(r.data.message, /초월/);
  await pool.query('UPDATE users SET transcend_count = 1 WHERE id = $1', [u.id]);
  r = await api('POST', '/skills/buy-point', u.token);
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.points.total, 3, '기본 1 + 초월 1 + 산 1');
  assert.equal(r.data.points.buyCost, null, '초월 1회면 1포인트까지');
  assert.equal(r.data.shards, 50);
  assert.equal((await claim(u.id, 'collection')).mythic_shards, 50);
  r = await api('POST', '/skills/learn', u.token, { key: 'freeze' });
  assert.equal(r.status, 200);
  r = await api('POST', '/skills/reset', u.token);
  assert.equal(r.data.points.free, 3);
  assert.equal(r.data.skills.find(s => s.key === 'whirl').level, 0);
  assert.equal((await api('POST', '/skills/learn', u.token, { key: 'nope' })).status, 400);
});

test('사냥 장비: 착용 · 강화석+가방 재료로 강화(성공률 · 장인의 기운) · 분해하면 강화석과 조각', async () => {
  const u = await newUser();
  let r = await api('GET', '/gear', u.token);
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.hunter.level, 1);
  assert.equal(r.data.gear.length, 0);
  assert.equal(r.data.stones, 0);
  const ins = (slot, rarity) => pool.query('INSERT INTO hunt_gear (user_id, slot, rarity, level) VALUES ($1, $2, $3, 10) RETURNING id', [u.id, slot, rarity]);
  const a = (await ins('weapon', 'rare')).rows[0].id;
  const b = (await ins('weapon', 'common')).rows[0].id;
  r = await api('POST', '/gear/equip', u.token, { id: a });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  r = await api('POST', '/gear/equip', u.token, { id: b });
  assert.deepEqual(r.data.gear.filter(g => g.equipped).map(g => g.id), [b], '같은 부위는 하나만');
  // +1 (장비 레벨 10): 강화석 12 · 재료 24점
  const cost = r.data.gear.find(g => g.id === b).enhanceCost;
  assert.deepEqual(cost, { rate: 100, stones: 12, mats: 24 });
  assert.equal((await api('POST', '/gear/enhance', u.token, { id: b })).status, 400, '강화석 없음');
  await pool.query('UPDATE users SET hunt_stones = 100 WHERE id = $1', [u.id]);
  assert.equal((await api('POST', '/gear/enhance', u.token, { id: b })).status, 400, '재료 없음');
  // 재료: 일반 20개(20점) + 희귀 2개(6점). 잠근 아이템 · 효과 있는 아이템(별의 파편)은 쓰지 않음
  await pool.query(`INSERT INTO user_items (user_id, mode, item_key, count) VALUES ($1, 'collection', 'rusty_coin', 20), ($1, 'collection', 'silver_pouch', 2),
    ($1, 'collection', 'small_gem', 50), ($1, 'collection', 'star_fragment', 30)
    ON CONFLICT (user_id, mode, item_key) DO UPDATE SET count = EXCLUDED.count`, [u.id]);
  await pool.query(`UPDATE box_claims SET locked_items = '["small_gem"]' WHERE user_id::text = $1::text AND mode = 'collection'`, [u.id]);
  r = await api('GET', '/gear', u.token);
  assert.equal(r.data.materials.points, 26, '잠금 · 효과 아이템 제외');
  r = await api('POST', '/gear/enhance', u.token, { id: b, testRoll: 0.5 });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.success, true);
  assert.equal(r.data.gear.find(g => g.id === b).enhance, 1);
  assert.equal(r.data.stones, 88);
  assert.equal(r.data.materials.common, 0, '일반부터 씀');
  assert.equal(r.data.materials.rare, 0, '모자란 4점은 희귀 2개로');
  // 실패: 단계는 그대로, 재료는 쓰고, 장인의 기운이 (성공률 × 0.5) 참. 100%면 확정 성공
  await pool.query('UPDATE hunt_gear SET enhance = 9 WHERE id = $1', [b]);
  await pool.query('UPDATE users SET hunt_stones = 10000 WHERE id = $1', [u.id]);
  await pool.query(`UPDATE user_items SET count = 5000 WHERE user_id = $1 AND item_key = 'rusty_coin'`, [u.id]);
  r = await api('POST', '/gear/enhance', u.token, { id: b, testRoll: 0.99 });
  assert.equal(r.data.success, false, JSON.stringify(r.data));
  let g = r.data.gear.find(x => x.id === b);
  assert.equal(g.enhance, 9);
  assert.equal(g.gauge, 15);
  assert.equal(r.data.stones, 10000 - 200);
  await pool.query('UPDATE hunt_gear SET enhance_gauge = 100 WHERE id = $1', [b]);
  r = await api('POST', '/gear/enhance', u.token, { id: b, testRoll: 0.99 });
  assert.equal(r.data.success, true);
  assert.equal(r.data.guaranteed, true);
  g = r.data.gear.find(x => x.id === b);
  assert.equal(g.enhance, 10);
  assert.equal(g.gauge, 0);
  // 최고 +15
  await pool.query('UPDATE hunt_gear SET enhance = 15 WHERE id = $1', [b]);
  assert.equal((await api('POST', '/gear/enhance', u.token, { id: b })).status, 400);
  // 착용 중이면 분해 못 함, 벗으면 분해 → 조각 + 강화석
  assert.equal((await api('POST', '/gear/dismantle', u.token, { id: b })).status, 400);
  const before = (await claim(u.id, 'collection')).mythic_shards;
  const stonesBefore = (await api('GET', '/gear', u.token)).data.stones;
  r = await api('POST', '/gear/dismantle', u.token, { id: a });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal((await claim(u.id, 'collection')).mythic_shards, before + r.data.shards);
  assert.ok(r.data.gotStones > 0);
  assert.equal(r.data.stones, stonesBefore + r.data.gotStones);
  assert.equal(r.data.gear.length, 1);
  // 남의 장비는 건드릴 수 없음
  const v = await newUser();
  assert.equal((await api('POST', '/gear/equip', v.token, { id: b })).status, 404);
});

test('장비 칸: 40칸이 차면 새 장비 대신 가장 약한 장비를 분해하고, 약한 장비는 한꺼번에 분해', async () => {
  const u = await newUser();
  const add = async (rarity, enhance = 0, equipped = false) => (await pool.query(
    `INSERT INTO hunt_gear (user_id, slot, rarity, level, enhance, equipped) VALUES ($1, 'weapon', $2, 1, $3, $4) RETURNING id`, [u.id, rarity, enhance, equipped])).rows[0].id;
  const keep = [await add('common', 0, true), await add('common', 2), await add('mythic')]; // 낀 것 · 강화한 것 · 기본 능력치가 더 센 것
  for (let i = 0; i < 37; i++) await add('common');
  // 퀘스트 보상으로 희귀 무기를 받음 → 예전에는 칸이 차 있으면 받은 무기가 바로 분해됐음
  await api('POST', '/quests/visit', u.token, { key: 'talk' });
  await api('POST', '/quests/claim', u.token, { type: 'main', key: '0' });
  await pool.query(`UPDATE users SET quests = jsonb_set(quests, '{s,kill}', '3') WHERE id = $1`, [u.id]);
  const { gear } = (await api('POST', '/quests/claim', u.token, { type: 'main', key: '1' })).data;
  assert.ok(gear.id && !gear.auto && gear.better, JSON.stringify(gear));
  assert.equal(gear.dropped.rarity, 'common');
  let s = (await api('GET', '/gear', u.token)).data;
  assert.deepEqual([s.gear.length, s.bagMax, s.weak.count], [40, 40, 36]);
  const stones = s.stones;
  const r = await api('POST', '/gear/dismantle-weak', u.token);
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.deepEqual([r.data.count, r.data.stones - stones, r.data.weak.count], [36, s.weak.stones, 0]);
  assert.deepEqual(r.data.gear.map(g => g.id).sort((a, b) => a - b), [...keep, gear.id].sort((a, b) => a - b), '남길 것은 모두 남음');
  assert.equal((await pool.query('SELECT quests FROM users WHERE id = $1', [u.id])).rows[0].quests.s.dis, 36, '분해 퀘스트도 셈');
  assert.equal((await api('POST', '/gear/dismantle-weak', u.token)).status, 400);
});

test('사냥터: 방을 만들면 들어가지고 웨이브가 시작됨, 멀면 못 때리고 걸어가면 때림, 나갔다 오면 이어서 함', async () => {
  const WebSocket = require('ws');
  const u = await newUser();
  const ws = new WebSocket(`ws://127.0.0.1:${PORT}/lobby?token=${encodeURIComponent(u.token)}`);
  const msgs = [];
  ws.on('message', d => msgs.push(JSON.parse(d)));
  await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
  const waitFor = async (t, ms = 5000) => {
    const end = Date.now() + ms;
    while (Date.now() < end) { const m = msgs.find(x => x.t === t); if (m) return m; await new Promise(r => setTimeout(r, 50)); }
    throw new Error(`${t} 안 옴`);
  };
  await waitFor('init'); // 광장에 들어간 뒤부터 메시지를 받음
  ws.send(JSON.stringify({ t: 'hcreate', level: 9 }));
  assert.match((await waitFor('hnotice')).text, /방 수준/, '레벨 1은 3까지만');
  ws.send(JSON.stringify({ t: 'hcreate', level: 2 }));
  const init = await waitFor('hinit');
  assert.equal(init.room.level, 2);
  const wave = await waitFor('hwave');
  assert.equal(wave.wave, 1);
  assert.ok(wave.monsters.length >= 3);
  // 멀리서 때리면 hfar, 걸어가서 가까이에서 때리면 맞음 (몬스터가 움직이므로 따라가며 계속 시도)
  const target = wave.monsters.find(m => Math.hypot((m.x - init.room.members[0].x) * 1500, (m.y - init.room.members[0].y) * 1100) > 200) || null;
  if (target) {
    ws.send(JSON.stringify({ t: 'htap', mid: target.id }));
    await waitFor('hfar');
  }
  const mid = wave.monsters[0].id;
  let pos = { x: wave.monsters[0].x, y: wave.monsters[0].y };
  let hit = null;
  const end = Date.now() + 15000;
  while (!hit && Date.now() < end) {
    const mv = msgs.filter(x => x.t === 'hmove' && x.id === mid).pop();
    if (mv) pos = { x: mv.x, y: mv.y };
    ws.send(JSON.stringify({ t: 'hwalk', x: pos.x, y: pos.y }));
    await new Promise(r => setTimeout(r, 300));
    ws.send(JSON.stringify({ t: 'htap', mid }));
    await new Promise(r => setTimeout(r, 100));
    hit = msgs.find(x => x.t === 'hhit');
  }
  assert.ok(hit && hit.dmg >= 1, '가까이 가서 때리면 맞음');
  // 두 번째 사람이 들어와서 걸으면 첫 사람에게 위치가 보임 (광장처럼 함께 움직임)
  const v = await newUser();
  const ws2 = new WebSocket(`ws://127.0.0.1:${PORT}/lobby?token=${encodeURIComponent(v.token)}`);
  const msgs2 = [];
  ws2.on('message', d => msgs2.push(JSON.parse(d)));
  await new Promise((res, rej) => { ws2.on('open', res); ws2.on('error', rej); });
  while (!msgs2.some(x => x.t === 'init')) await new Promise(r => setTimeout(r, 50));
  ws2.send(JSON.stringify({ t: 'hjoin', id: init.room.id }));
  while (!msgs2.some(x => x.t === 'hinit')) await new Promise(r => setTimeout(r, 50));
  const init2 = msgs2.find(x => x.t === 'hinit');
  assert.equal(init2.room.members.length, 2);
  assert.ok(init2.room.members.every(m => typeof m.x === 'number' && m.speed > 0));
  for (let i = 0; i < 40 && !msgs.some(x => x.t === 'hjoin' && x.member.id === v.id); i++) await new Promise(r => setTimeout(r, 50));
  assert.ok(msgs.some(x => x.t === 'hjoin' && x.member.id === v.id), '첫 사람에게 들어온 사람이 보임');
  ws2.send(JSON.stringify({ t: 'hwalk', x: 0.3, y: 0.4 }));
  const pm = await waitFor('hpm');
  assert.equal(pm.id, v.id);
  assert.equal(pm.x, 0.3);
  ws2.close();
  // 다 나가면 던전은 멈춰 있고(목록에는 안 보임), 돌아오면 웨이브가 다시 시작됨
  ws.send(JSON.stringify({ t: 'hleave' }));
  await new Promise(r => setTimeout(r, 200));
  msgs.length = 0;
  ws.send(JSON.stringify({ t: 'hlist' }));
  assert.ok(!(await waitFor('hrooms')).rooms.some(r => r.id === init.room.id), '빈 방은 목록에 없음');
  ws.send(JSON.stringify({ t: 'hjoin', id: init.room.id, back: true }));
  assert.equal((await waitFor('hinit')).room.monsters.length, 0);
  assert.equal((await waitFor('hwave')).wave, 1);
  ws.close();
});

test('광장: 레이드가 없어도 황금 상자에 강타를 쓰면 3번 두드린 만큼 줄고, 대기시간 동안은 다시 안 됨', async () => {
  const WebSocket = require('ws');
  const u = await newUser();
  await pool.query(`UPDATE users SET lobby_skills = '{"smash":1}'::jsonb WHERE id = $1`, [u.id]);
  const ws = new WebSocket(`ws://127.0.0.1:${PORT}/lobby?token=${encodeURIComponent(u.token)}`);
  const msgs = [];
  ws.on('message', d => msgs.push(JSON.parse(d)));
  await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
  const end = Date.now() + 20000;
  let golden = null;
  while (!golden && Date.now() < end) {
    const init = msgs.find(x => x.t === 'init');
    const sp = msgs.filter(x => x.t === 'gspawn').pop();
    golden = (sp && sp.g) || (init && init.golden);
    if (!golden) await new Promise(r => setTimeout(r, 100));
  }
  assert.ok(golden, '황금 상자가 나옴');
  const hp0 = golden.hp;
  // 상자를 따라가며 강타 (상자가 천천히 움직임)
  let hit = null;
  let pos = { x: golden.tx ?? golden.x, y: golden.ty ?? golden.y };
  while (!hit && Date.now() < end) {
    const gm = msgs.filter(x => x.t === 'gmove').pop();
    if (gm) pos = { x: gm.x ?? gm.tx, y: gm.y ?? gm.ty };
    ws.send(JSON.stringify({ t: 'move', x: pos.x, y: pos.y + 0.02 }));
    await new Promise(r => setTimeout(r, 400));
    ws.send(JSON.stringify({ t: 'skill', key: 'smash' }));
    await new Promise(r => setTimeout(r, 150));
    hit = msgs.find(x => x.t === 'ghit' && x.skill === 'smash');
  }
  assert.ok(hit, '강타가 황금 상자에 맞음');
  assert.equal(hit.hp, hp0 - 3);
  assert.ok(msgs.some(x => x.t === 'skillok' && x.key === 'smash'));
  // 대기시간 중에는 다시 쓸 수 없음
  ws.send(JSON.stringify({ t: 'skill', key: 'smash' }));
  await new Promise(r => setTimeout(r, 300));
  assert.equal(msgs.filter(x => x.t === 'ghit' && x.skill === 'smash').length, 1);
  // 끝까지 두드려 열면 오늘의 미션 "황금 상자 열기"에도 셈
  while (!msgs.some(x => x.t === 'greward') && Date.now() < end) {
    const gm = msgs.filter(x => x.t === 'gmove').pop();
    if (gm) ws.send(JSON.stringify({ t: 'move', x: gm.x, y: gm.y + 0.02 }));
    ws.send(JSON.stringify({ t: 'gtap' }));
    await new Promise(r => setTimeout(r, 150));
  }
  assert.ok(msgs.some(x => x.t === 'greward' && x.gold > 0), '보상을 받음');
  const st = (await api('GET', '/box/status', u.token)).data;
  assert.equal(st.collection.missions.list.find(m => m.key === 'golden').progress, 1);
  ws.close();
});

test('사냥터 반격: 몬스터가 위험 범위를 예고한 뒤, 범위 안에 있던 사람은 잠깐 기절해서 공격이 안 됨', async () => {
  const WebSocket = require('ws');
  const u = await newUser();
  const ws = new WebSocket(`ws://127.0.0.1:${PORT}/lobby?token=${encodeURIComponent(u.token)}`);
  const msgs = [];
  ws.on('message', d => msgs.push(JSON.parse(d)));
  await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
  const waitFor = async (pred, ms = 8000) => {
    const end = Date.now() + ms;
    while (Date.now() < end) { const m = msgs.find(pred); if (m) return m; await new Promise(r => setTimeout(r, 50)); }
    throw new Error('메시지 안 옴');
  };
  await waitFor(x => x.t === 'init');
  ws.send(JSON.stringify({ t: 'hcreate', level: 1 }));
  const wave = await waitFor(x => x.t === 'hwave');
  // 시험 전용 명령: 가장 가까운 몬스터가 내 자리로 와서 바로 반격 예고
  ws.send(JSON.stringify({ t: 'htestslam' }));
  const warn = await waitFor(x => x.t === 'hwarn');
  assert.ok(warn.radius > 0 && warn.ms > 0);
  const slam = await waitFor(x => x.t === 'hslam', 5000);
  assert.ok(slam.stunned.some(s => s.id === u.id), '범위 안에 있으면 기절');
  // 기절 중에는 때려도 맞지 않음
  const hitsBefore = msgs.filter(x => x.t === 'hhit').length;
  ws.send(JSON.stringify({ t: 'htap', mid: warn.id }));
  await new Promise(r => setTimeout(r, 300));
  assert.equal(msgs.filter(x => x.t === 'hhit').length, hitsBefore, '기절 중 공격 막힘');
  ws.send(JSON.stringify({ t: 'hleave' }));
  ws.close();
});

// 사냥 시험용: 광장에 붙어서 메시지를 모으고 기다리는 도우미
async function huntSocket(u) {
  const WebSocket = require('ws');
  const ws = new WebSocket(`ws://127.0.0.1:${PORT}/lobby?token=${encodeURIComponent(u.token)}`);
  const msgs = [];
  ws.on('message', d => msgs.push(JSON.parse(d)));
  await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
  const waitFor = async (pred, ms = 8000) => {
    const end = Date.now() + ms;
    while (Date.now() < end) { const m = msgs.find(pred); if (m) return m; await new Promise(r => setTimeout(r, 40)); }
    throw new Error('메시지 안 옴');
  };
  const send = (d) => ws.send(JSON.stringify(d));
  // 몬스터를 따라가며 잡을 때까지 공격
  const kill = async (mon, ms = 20000) => {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      const dead = msgs.find(x => x.t === 'hdead' && x.id === mon.id);
      if (dead) return dead;
      const mv = msgs.filter(x => (x.t === 'hmove' || x.t === 'hwarn') && x.id === mon.id).pop() || mon;
      send({ t: 'hwalk', x: mv.x, y: mv.y });
      await new Promise(r => setTimeout(r, 125));
      send({ t: 'htap', mid: mon.id });
    }
    throw new Error('못 잡음');
  };
  await waitFor(x => x.t === 'init');
  return { user: u, ws, msgs, waitFor, send, kill };
}

test('자유 사냥터: 구역마다 수준이 다른 몬스터가 바로 있고, 안 때리면 반격 없음, 잡으면 경험치 · 보상이 정산되고 다시 나옴', async () => {
  const u = await newUser();
  await pool.query(`INSERT INTO hunt_gear (user_id, slot, rarity, level, equipped) VALUES ($1, 'weapon', 'mythic', 50, TRUE)`, [u.id]);
  const c = await huntSocket(u);
  c.send({ t: 'hcreate', level: 1, mode: 'field' });
  const init = await c.waitFor(x => x.t === 'hinit');
  assert.equal(init.room.mode, 'field');
  assert.deepEqual(init.room.zones.map(z => z.level), [1, 3, 5]);
  assert.equal(init.room.monsters.length, 15);
  await new Promise(r => setTimeout(r, 2500));
  assert.ok(!c.msgs.some(x => x.t === 'hwarn' || x.t === 'hwave' || x.t === 'hfail'), '가만히 있으면 아무 일도 없음');
  const mon = init.room.monsters.find(m => m.kind === 'tank' && m.level === 5);
  const dead = await c.kill(mon);
  assert.ok(dead.xp > 0);
  const rw = await c.waitFor(x => x.t === 'hreward');
  assert.equal(rw.wave, 0);
  assert.ok(rw.xp >= dead.xp && rw.stones >= 1, JSON.stringify(rw));
  const row = (await pool.query('SELECT hunt_xp, hunt_stones, hunt_best FROM users WHERE id = $1', [u.id])).rows[0];
  assert.ok(Number(row.hunt_xp) >= dead.xp && row.hunt_stones >= 1);
  assert.deepEqual(row.hunt_best, {}, '자유 사냥터는 던전 기록에 안 들어감');
  const sp = await c.waitFor(x => x.t === 'hspawn', 12000);
  assert.equal(sp.monster.kind, 'tank');
  assert.equal(sp.monster.level, 5);
  // 잡은 몬스터가 퀘스트에 세어짐
  const qv = (await api('GET', '/quests', u.token)).data.quests;
  assert.equal(qv.sub.find(q => q.key === 'tank').progress, 1);
  assert.ok(rw.quests.main, '보상 알림에 퀘스트 진행이 함께 옴');
  // 연결이 끊겨도 잠시 동안은 방이 남아 돌아올 수 있음
  c.ws.close();
  await new Promise(r => setTimeout(r, 300));
  const d = await huntSocket(u);
  d.send({ t: 'hjoin', id: init.room.id, back: true });
  assert.equal((await d.waitFor(x => x.t === 'hinit')).room.id, init.room.id);
  d.ws.close();
});

test('퀘스트: 못 채우면 거절, 채우면 보상과 장비를 받고 다음 이야기로, 같은 보상은 한 번만', async () => {
  const u = await newUser();
  const claimMain = (key) => api('POST', '/quests/claim', u.token, { type: 'main', key: String(key) });
  assert.equal((await claimMain(0)).status, 400);
  assert.equal((await api('POST', '/quests/claim', u.token, { type: 'zzz', key: '0' })).status, 404);
  // 1단계: 촌장과 이야기하기 (다른 곳을 봤다고 해서는 통과하지 않음)
  assert.equal((await api('POST', '/quests/visit', u.token, { key: 'rank' })).data.quests.main.claimable, false);
  assert.equal((await api('POST', '/quests/visit', u.token, { key: 'talk' })).data.quests.main.claimable, true);
  // 동시에 두 번 눌러도 한 번만
  const rs = await Promise.all([0, 1].map(() => claimMain(0)));
  assert.deepEqual(rs.map(r => r.status).sort(), [200, 404]);
  const first = rs.find(r => r.status === 200).data;
  assert.equal(first.quests.main.step, 2);
  assert.equal(first.story, null);
  assert.equal(Number((await pool.query('SELECT hunt_stones FROM users WHERE id = $1', [u.id])).rows[0].hunt_stones), 10);
  // 2단계: 몬스터 3마리 → 무기, 3단계: 착용
  await pool.query(`UPDATE users SET quests = jsonb_set(quests, '{s,kill}', '3') WHERE id = $1`, [u.id]);
  const ok = (await claimMain(1)).data;
  assert.equal(ok.gear.slot, 'weapon');
  assert.equal((await api('POST', '/gear/equip', u.token, { id: ok.gear.id })).status, 200);
  const r3 = await claimMain(2);
  assert.equal(r3.status, 200);
  assert.ok(r3.data.obtained.length > 0, '상자 보상이 열림');
  // 상자 열기 단계는 보상으로 연 상자를 빼고 그때부터 셈
  await pool.query(`UPDATE users SET quests = jsonb_set(quests, '{s,cast}', '1'), lobby_skills = '{"smash":2}' WHERE id = $1`, [u.id]);
  assert.equal((await claimMain(3)).status, 200);
  const r5 = await claimMain(4);
  assert.deepEqual([r5.data.quests.main.stat, r5.data.quests.main.progress], ['boxes', 0]);
  await setClaim(u.id, 'collection', 'box_charges = 3');
  assert.equal((await api('POST', '/box/open-all', u.token)).status, 200);
  assert.equal((await api('GET', '/quests', u.token)).data.quests.main.progress, 3);
});

test('메인 이야기: 장이 끝나면 이야기와 조각이 오고, 다 끝내면 완주 보상과 이름표, 단계 건너뛰기는 운영자만', async () => {
  const Q = require('../../game/quests');
  const u = await newUser();
  const last = Q.CHAPTERS[0].steps.length - 1;
  await pool.query(`UPDATE users SET hunt_xp = 5000, quests = $2 WHERE id = $1`, [u.id, JSON.stringify({ mv: 2, main: last })]);
  const r = await api('POST', '/quests/claim', u.token, { type: 'main', key: String(last) });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.deepEqual(r.data.story.map(c => [c.no, Boolean(c.close)]), [[1, true], [2, false]]);
  assert.equal(r.data.quests.shards, 1);
  assert.equal((await api('GET', '/quests/story', u.token)).data.story.length, 2);
  assert.equal((await api('POST', '/quests/claim', u.token, { type: 'final', key: 'main' })).status, 400, '아직 완주 전');
  assert.equal((await api('POST', '/quests/pass', u.token)).status, 404, '일반 계정은 건너뛸 수 없음');

  await pool.query(`UPDATE users SET quests = $2 WHERE id = $1`, [u.id, JSON.stringify({ mv: 2, main: Q.MAIN.length })]);
  const f = await api('POST', '/quests/claim', u.token, { type: 'final', key: 'main' });
  assert.equal(f.status, 200, JSON.stringify(f.data));
  assert.deepEqual([f.data.gear.rarity, f.data.claimed.title, f.data.quests.main], ['mythic', '시간의 수호자', null]);
  assert.equal((await api('POST', '/quests/claim', u.token, { type: 'final', key: 'main' })).status, 400, '한 번만');
  const c = await huntSocket(u);
  const init = c.msgs.find(x => x.t === 'init') || await c.waitFor(x => x.t === 'init');
  assert.deepEqual(init.players.find(p => p.id === u.id).tags, ['guardian']);
  c.ws.close();

  // 운영자: 이메일 인증까지 마친 ADMIN_EMAIL 계정만
  const email = 'admin@test.invalid';
  const a = (await api('POST', '/auth/login', null, { email, password: 'test1234' })).data.token
    ? await api('POST', '/auth/login', null, { email, password: 'test1234' }) : await api('POST', '/auth/signup', null, { email, password: 'test1234', nickname: '운영자시험' });
  await pool.query('UPDATE users SET email_verified_at = NULL WHERE email = $1', [email]);
  assert.equal((await api('POST', '/quests/pass', a.data.token)).status, 404, '인증 전에는 안 됨');
  await pool.query('UPDATE users SET email_verified_at = NOW() WHERE email = $1', [email]);
  assert.equal((await api('POST', '/quests/pass', a.data.token)).data.quests.main.claimable, true);
});

test('주간 랭킹: 사냥하면 점수가 쌓여 순위에 오르고, 지난주 순위 보상은 한 번만, 1위는 이름표', async () => {
  const { weekId } = require('../../game/quests');
  const u = await newUser();
  let r = await api('GET', '/hunt-rank', u.token);
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.myRank, null);
  assert.equal((await api('POST', '/hunt-rank/claim', u.token)).status, 400, '받을 것이 없음');
  await pool.query(`INSERT INTO hunt_gear (user_id, slot, rarity, level, equipped) VALUES ($1, 'weapon', 'mythic', 50, TRUE)`, [u.id]);
  const c = await huntSocket(u);
  c.send({ t: 'hcreate', level: 1 });
  const w1 = await c.waitFor(x => x.t === 'hwave');
  for (const m of w1.monsters) await c.kill(m);
  const rw = await c.waitFor(x => x.t === 'hreward');
  assert.equal(rw.week.score, 27, '보통 2 · 날쌘 1마리 = 10 + 10 + 7');
  c.ws.close();
  r = await api('GET', '/hunt-rank', u.token);
  const mine = r.data.leaderboard.find(x => x.isMe);
  assert.deepEqual([mine.score, r.data.myRank.rank, mine.rank], [27, rw.week.rank, rw.week.rank]);
  assert.ok(r.data.endsInMs > 0 && r.data.rewards.length === 5);

  // 지난주: 나 1위 · 같은 점수면 먼저 닿은 사람이 위
  const v = await newUser();
  const week = weekId() - 1;
  await pool.query('DELETE FROM hunt_weekly WHERE week = $1', [week]);
  await pool.query(`INSERT INTO hunt_weekly (week, user_id, score, updated_at) VALUES ($1, $2, 9000, NOW() - INTERVAL '8 days'), ($1, $3, 9000, NOW() - INTERVAL '7 days 1 hour')`, [week, u.id, v.id]);
  const q = await api('GET', '/quests', u.token);
  assert.deepEqual([q.data.rankReward.rank, q.data.rankReward.score], [1, 9000]);
  assert.equal((await api('GET', '/hunt-rank', v.token)).data.lastWeek.rank, 2);
  const rs = await Promise.all([0, 1].map(() => api('POST', '/hunt-rank/claim', u.token)));
  assert.deepEqual(rs.map(x => x.status).sort(), [200, 400], '동시에 눌러도 한 번만');
  const got = rs.find(x => x.status === 200).data;
  assert.deepEqual([got.rank, got.gear.rarity], [1, 'legendary']);
  assert.equal((await api('GET', '/quests', u.token)).data.rankReward, null);
  const d = await huntSocket(u);
  const init = d.msgs.find(x => x.t === 'init') || await d.waitFor(x => x.t === 'init');
  assert.deepEqual(init.players.find(p => p.id === u.id).tags, ['king']);
  d.ws.close();
});

test('던전: 웨이브를 깨면 수준별 최고 기록이 남고, 깨지 않고 나가면 웨이브 보상은 없음', async () => {
  const u = await newUser();
  await pool.query(`INSERT INTO hunt_gear (user_id, slot, rarity, level, equipped) VALUES ($1, 'weapon', 'mythic', 50, TRUE)`, [u.id]);
  const c = await huntSocket(u);
  c.send({ t: 'hcreate', level: 1 });
  const w1 = await c.waitFor(x => x.t === 'hwave');
  for (const m of w1.monsters) await c.kill(m);
  const r1 = await c.waitFor(x => x.t === 'hreward');
  assert.equal(r1.best, 1);
  assert.ok(r1.boxes >= 1 && r1.stones >= 1);
  assert.deepEqual((await pool.query('SELECT hunt_best FROM users WHERE id = $1', [u.id])).rows[0].hunt_best, { 1: 1 });
  const w2 = await c.waitFor(x => x.t === 'hwave' && x.wave === 2);
  await c.kill(w2.monsters[0]);
  c.send({ t: 'hleave' });
  const out = await c.waitFor(x => x.t === 'hreward' && x.wave === 0);
  assert.ok(out.xp > 0);
  assert.deepEqual([out.boxes, out.shards, out.stones], [0, 0, 0]);
  c.ws.close();
});

test('던전 시작 층: 최고 기록의 절반까지 고를 수 있고, 넘게 보내면 그 끝으로', async () => {
  // 방 만들기는 10초에 한 번이라 사람마다 하나씩 동시에
  const enter = async (msg) => {
    const u = await newUser();
    await pool.query(`UPDATE users SET hunt_best = '{"1": 34}' WHERE id = $1`, [u.id]);
    const c = await huntSocket(u);
    c.send({ t: 'hlist' });
    assert.deepEqual((await c.waitFor(x => x.t === 'hrooms')).starts, [4, 3, 3], '수준 1 · 2 · 3: 34 → 29 → 24웨이브의 절반');
    c.send({ t: 'hcreate', level: 1, ...msg });
    const { wave } = (await c.waitFor(x => x.t === 'hinit')).room;
    if (msg.floor === 3) assert.equal((await c.waitFor(x => x.t === 'hwave')).wave, 11, '첫 웨이브도 고른 층에서');
    c.ws.close();
    return wave;
  };
  const waves = await Promise.all([{ floor: 3 }, { floor: 999 }, { floor: 'x' }, { floor: -5 }, {}, { mode: 'field', floor: 4 }].map(enter));
  assert.deepEqual(waves, [11, 16, 1, 1, 1, 1], '3층 · 끝을 넘으면 4층 · 이상한 값과 안 보낸 예전 화면은 1층 · 자유 사냥터에는 층이 없음');
});

test('던전: 둘이 함께 깨면 보상 +20%, 대장 장비는 각자 하나씩, 광장에는 열린 방 수가 보임', async () => {
  const people = [await newUser(), await newUser()];
  for (const u of people) await pool.query(`INSERT INTO hunt_gear (user_id, slot, rarity, level, equipped) VALUES ($1, 'weapon', 'mythic', 50, TRUE)`, [u.id]);
  const [a, b] = [await huntSocket(people[0]), await huntSocket(people[1])];
  const watcher = await huntSocket(await newUser());
  const before = (await watcher.waitFor(x => x.t === 'rooms')).hunt;
  watcher.msgs.length = 0;
  a.send({ t: 'hcreate', level: 1 });
  const room = (await a.waitFor(x => x.t === 'hinit')).room;
  await watcher.waitFor(x => x.t === 'rooms' && x.hunt === before + 1);
  b.send({ t: 'hjoin', id: room.id });
  await b.waitFor(x => x.t === 'hinit');
  await a.waitFor(x => x.t === 'hwave');
  a.send({ t: 'htestwave', wave: 5 }); // 대장 웨이브로 건너뜀
  const wave = await a.waitFor(x => x.t === 'hwave' && x.wave === 5);
  assert.equal(wave.monsters[0].kind, 'boss');
  const half = (c, k) => wave.monsters.filter((_, i) => i % 2 === k).reduce((p, m) => p.then(() => c.kill(m)), Promise.resolve());
  await half(b, 1); // 한 번이라도 싸운 사람만 받으므로 b가 먼저 싸움
  await half(a, 0); // 대장은 a만 잡지만 장비는 b도 받음
  const [ra, rb] = [await a.waitFor(x => x.t === 'hreward' && x.wave === 5), await b.waitFor(x => x.t === 'hreward' && x.wave === 5)];
  const H = require('../../game/hunt');
  for (const r of [ra, rb]) {
    assert.equal(r.party, 2);
    assert.deepEqual([r.boxes, r.shards, r.stones], [H.waveReward(1, 5, 0, 2).boxes, H.waveReward(1, 5, 0, 2).shards, H.waveStones(1, 5, 0, 2)]);
    assert.ok(r.gear.length >= 1, '대장 장비를 각자 받음');
  }
  watcher.msgs.length = 0;
  a.ws.close(); b.ws.close(); // 사냥방에서 바로 끊겨도 광장의 열린 방 수가 줄어듦
  await watcher.waitFor(x => x.t === 'rooms' && x.hunt === before);
  watcher.ws.close();
});

// ── 레벨 50 이후 (docs/ENDGAME_DESIGN.md) ──
const HX = require('../../game/hunt');
const XP50 = Array.from({ length: HX.LEVEL_MAX - 1 }, (_, i) => HX.xpToNext(i + 1)).reduce((a, b) => a + b, 0);

test('추가 능력: 레벨 40부터 강화석으로 뽑고, 더 좋은 등급이 나올 때만 바뀌며 거기서 멈춤', async () => {
  const u = await newUser();
  const roll = (body) => api('POST', '/gear/extra', u.token, { slot: 'weapon', line: 0, ...body });
  assert.equal((await roll({})).status, 400, '레벨 1은 못 뽑음');
  const xp40 = Array.from({ length: 39 }, (_, i) => HX.xpToNext(i + 1)).reduce((a, b) => a + b, 0);
  await pool.query('UPDATE users SET hunt_xp = $2, hunt_stones = 1999 WHERE id = $1', [u.id, xp40]);
  assert.match((await roll({})).data.message, /강화석이 부족/);
  await pool.query('UPDATE users SET hunt_stones = 100000 WHERE id = $1', [u.id]);
  assert.match((await roll({ line: 1 })).data.message, /레벨 45/);
  for (const bad of [{ slot: 'hat' }, { slot: '__proto__' }, { slot: null }, { line: 3 }, { line: -1 }, { line: 'x' }]) assert.equal((await roll(bad)).status, 400, JSON.stringify(bad));
  // 처음 뽑으면 무엇이든 얻음 → 희귀
  let r = await roll({ testRoll: 0.5 });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.deepEqual([r.data.up, r.data.rolls, r.data.used, r.data.stones], [true, ['rare'], 2000, 98000]);
  assert.deepEqual([r.data.extra.slots.weapon[0].value, r.data.extra.slots.weapon[0].left], ['+8%', 149]);
  // 10번: 나쁜 등급만 나오면 그대로, 강화석은 10번어치. 1000번을 보내도 10번까지
  r = await roll({ times: 1000, testRoll: 0.1 });
  assert.deepEqual([r.data.up, r.data.rolls.length, r.data.stones, r.data.extra.slots.weapon[0].value], [false, 10, 78000, '+8%']);
  // 더 좋은 등급이 나오면 그 자리에서 멈춤
  r = await roll({ times: 10, testRoll: 0.95 });
  assert.deepEqual([r.data.up, r.data.rolls, r.data.stones, r.data.extra.slots.weapon[0].rarity], [true, ['legendary'], 76000, 'legendary']);
  // 강화석이 모자라면 되는 만큼만
  await pool.query('UPDATE users SET hunt_stones = 5000 WHERE id = $1', [u.id]);
  r = await roll({ times: 10, testRoll: 0.1 });
  assert.deepEqual([r.data.rolls.length, r.data.stones], [2, 1000]);
  // 150번째는 반드시 신화, 신화가 되면 더 못 뽑음. 동시에 눌러도 강화석이 두 번 빠지지 않음
  await pool.query(`UPDATE users SET hunt_stones = 2000, hunt_extra = '{"weapon":[{"g":4,"n":149}]}' WHERE id = $1`, [u.id]);
  const both = await Promise.all([0, 1].map(() => roll({ testRoll: 0 })));
  assert.deepEqual(both.map(x => x.status).sort(), [200, 400]);
  r = both.find(x => x.status === 200);
  assert.deepEqual([r.data.extra.slots.weapon[0].done, r.data.stones], [true, 0]);
  await pool.query('UPDATE users SET hunt_stones = 9000 WHERE id = $1', [u.id]);
  assert.match((await roll({})).data.message, /가장 좋은/);
  assert.equal((await api('GET', '/gear', u.token)).data.stones, 9000);
  // 장비를 바꿔도(없어도) 부위에 그대로 남음
  assert.equal((await api('GET', '/gear', u.token)).data.extra.slots.weapon[0].value, '+20%');
});

test('숙련: 레벨 50 뒤 경험치로 오르고 포인트를 나눠 쓰며 무료로 되돌림. 스킬은 6단계부터 2점 이상', async () => {
  const u = await newUser();
  const add = (key, n) => api('POST', '/skills/mastery', u.token, { key, n });
  assert.equal((await api('GET', '/skills', u.token)).data.mastery.open, false);
  assert.equal((await add('atk')).status, 400, '레벨 50 전');
  // 숙련 레벨 12 → 숙련 포인트 12점, 스킬 포인트 +2
  const M = require('../../game/mastery');
  const xp = XP50 + Array.from({ length: 12 }, (_, i) => M.needXp(i)).reduce((a, b) => a + b, 0);
  await pool.query('UPDATE users SET hunt_xp = $2 WHERE id = $1', [u.id, xp]);
  let r = await api('GET', '/skills', u.token);
  assert.deepEqual([r.data.mastery.level, r.data.mastery.free, r.data.points.fromMastery, r.data.points.total], [12, 12, 2, 1 + 10 + 2]);
  assert.equal((await add('zzz')).status, 400);
  assert.equal((await add('__proto__')).status, 400);
  r = await add('atk', 3);
  assert.deepEqual([r.status, r.data.mastery.free, r.data.mastery.perks.find(p => p.key === 'atk').now], [200, 9, 3]);
  assert.equal((await add('speed', -5)).data.mastery.perks.find(p => p.key === 'speed').used, 1, '이상한 수는 1점');
  assert.equal((await add('reward', 999)).data.mastery.free, 0, '남은 만큼만');
  assert.equal((await add('atk')).status, 400, '포인트 없음');
  r = await api('POST', '/skills/mastery-reset', u.token);
  assert.deepEqual([r.data.mastery.free, r.data.mastery.spent], [12, 0]);
  const rs = await Promise.all(Array.from({ length: 15 }, () => add('atk')));
  assert.equal(rs.filter(x => x.status === 200).length, 12, '한꺼번에 보내도 가진 만큼만');
  // 스킬: 5단계까지 1점씩, 6단계는 2점
  for (let lv = 2; lv <= 5; lv++) assert.equal((await api('POST', '/skills/learn', u.token, { key: 'smash' })).data.skills[0].level, lv);
  r = await api('GET', '/skills', u.token);
  assert.deepEqual([r.data.points.free, r.data.skills[0].cost], [9, 2]);
  r = await api('POST', '/skills/learn', u.token, { key: 'smash' });
  assert.deepEqual([r.data.skills[0].level, r.data.points.free, r.data.skills[0].cost], [6, 7, 3]);
  await pool.query(`UPDATE users SET lobby_skills = '{"smash":9,"whirl":3}' WHERE id = $1`, [u.id]); // 남은 포인트 0
  assert.equal((await api('POST', '/skills/learn', u.token, { key: 'smash' })).status, 400);
  await pool.query(`UPDATE users SET lobby_skills = '{"smash":7,"whirl":1}' WHERE id = $1`, [u.id]); // 4 + 2 + 3 + 1 = 10 → 3점 남음, 다음은 4점
  assert.match((await api('POST', '/skills/learn', u.token, { key: 'smash' })).data.message, /4점 필요/);
});

test('사냥: 추가 능력 · 숙련 · 스킬 10단계가 실제로 적용되고, 방 안에서 바꾸면 바로 반영', async () => {
  const u = await newUser();
  const mythic = (k) => Array.from({ length: 3 }, () => ({ g: k, n: 1 }));
  await pool.query(`UPDATE users SET hunt_xp = $2, hunt_stones = 6000, hunt_mastery = '{"atk":0,"speed":20}', lobby_skills = '{"smash":10,"whirl":10,"freeze":10,"haste":10}', hunt_extra = $3 WHERE id = $1`,
    [u.id, XP50 + 1e8, JSON.stringify({ gloves: mythic(5), boots: mythic(5), weapon: [{ g: 5, n: 1 }, { g: 5, n: 1 }, { g: 0, n: 0 }] })]);
  const c = await huntSocket(u);
  const plaza = c.msgs.find(x => x.t === 'init').players.find(p => p.id === u.id);
  c.send({ t: 'hcreate', level: 50 }); // 레벨 50 몬스터는 맨손으로 한 번에 죽지 않음
  const init = await c.waitFor(x => x.t === 'hinit');
  const base = HX.tapDamage(50, 10);
  assert.ok(Math.abs(init.hunter.tapDmg - base * 1.2) < 1e-6, '공격력 +20%');
  assert.deepEqual([init.skills.smash.cooldownMs, init.skills.whirl.mult, init.skills.whirl.radiusPx, init.perks.rangePx, init.hunter.mastery.level > 30], [9600, 9.5, 300, 30, true]);
  const slow = (await (async () => { const v = await huntSocket(await newUser()); const p = v.msgs.find(x => x.t === 'init').players.find(q => q.id === v.user.id); v.ws.close(); return p; })()).speed;
  assert.deepEqual([plaza.speed / slow, init.speed / slow].map(x => Math.round(x * 100)), [165, 165], '질주 40 + 장화 15 + 숙련 10%, 광장과 사냥방 모두');
  // 방 안에서 숙련 포인트를 쓰면 바로 반영
  assert.equal((await api('POST', '/skills/mastery', u.token, { key: 'atk', n: 20 })).status, 200);
  const stat = await c.waitFor(x => x.t === 'hstat');
  assert.ok(Math.abs(stat.hunter.tapDmg - base * 1.4) < 1e-6, '20% + 20%');
  const wave = await c.waitFor(x => x.t === 'hwave');
  const mon = wave.monsters[0];
  // 반격: 질주 10단계는 30초마다 한 번 막고, 그다음은 장화 능력만큼 짧게 기절
  c.send({ t: 'htestslam' });
  const s1 = await c.waitFor(x => x.t === 'hslam' && !x.canceled);
  assert.deepEqual([s1.guarded, s1.stunned.length], [[u.id], 0]);
  c.send({ t: 'htestslam' });
  const s2 = await c.waitFor(x => x.t === 'hslam' && !x.canceled && x !== s1);
  assert.deepEqual([s2.guarded.length, s2.stunned[0].ms], [0, Math.round(s2.ms / 2)]);
  await new Promise(r => setTimeout(r, s2.ms / 2 + 100));
  // 몬스터 곁으로 가서 강타 · 얼음 · 회오리
  const cast = async (key, pred) => {
    const end = Date.now() + 12000;
    while (Date.now() < end) {
      const mv = c.msgs.filter(x => (x.t === 'hmove' || x.t === 'hwarn') && x.id === mon.id).pop() || mon;
      c.send({ t: 'hwalk', x: mv.x, y: mv.y });
      await new Promise(r => setTimeout(r, 250));
      c.send({ t: 'hskill', key, mid: mon.id });
      await new Promise(r => setTimeout(r, 60));
      if (c.msgs.some(x => x.t === 'hskillok' && x.key === key)) return c.waitFor(pred);
    }
    throw new Error(`${key} 못 씀`);
  };
  const smash = await cast('smash', x => x.t === 'hhit' && x.skill === 'smash');
  assert.equal(smash.crit, true, '강타 10단계는 반드시 치명타');
  const want = base * 1.4 * 1.4 * 19 * 2.5; // 공격력 +40% · 스킬 피해 +40% · ×19 · 치명타 2배 + 50%
  assert.ok(smash.hp === 0 || Math.abs(smash.dmg / want - 1) < 0.01, `${smash.dmg} / ${want}`);
  const fr = await cast('freeze', x => x.t === 'hfreeze');
  assert.deepEqual([fr.weak, fr.ms], [true, 5000]);
  await cast('whirl', x => x.t === 'hskillfx' && x.key === 'whirl');
  await new Promise(r => setTimeout(r, 700));
  assert.equal(c.msgs.filter(x => x.t === 'hskillfx' && x.key === 'whirl').length, 2, '회오리 10단계는 두 번');
  // 추가 능력을 뽑으면 방 안에서도 바로 (무기 3번째 줄: 대장에게 주는 피해)
  c.msgs.length = 0;
  assert.equal((await api('POST', '/gear/extra', u.token, { slot: 'weapon', line: 2, testRoll: 0.999 })).data.up, true);
  assert.equal((await c.waitFor(x => x.t === 'hstat')).hunter.bossPct, 30);
  c.ws.close();
});

test('깊은 층: 레벨 50 던전 기록으로 층마다 한 번 받고, 30층부터 광장 이름표', async () => {
  const u = await newUser();
  const claimDepth = () => api('POST', '/quests/claim', u.token, { type: 'sub', key: 'depth' });
  await pool.query(`UPDATE users SET hunt_best = '{"50": 152, "10": 900}' WHERE id = $1`, [u.id]);
  assert.equal((await claimDepth()).status, 404, '레벨 48 전에는 없음');
  await pool.query('UPDATE users SET hunt_xp = $2 WHERE id = $1', [u.id, XP50]);
  let r = await claimDepth();
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.deepEqual([r.data.claimed.reward.stones, r.data.claimed.title], [5000, null]);
  r = await claimDepth();
  assert.deepEqual([r.data.claimed.reward.stones, r.data.claimed.title], [10000, '깊은 층의 탐험가']);
  assert.equal(Number((await pool.query('SELECT hunt_stones FROM users WHERE id = $1', [u.id])).rows[0].hunt_stones), 15000);
  assert.equal((await claimDepth()).status, 400, '35층은 아직');
  let c = await huntSocket(u);
  assert.deepEqual(c.msgs.find(x => x.t === 'init').players.find(p => p.id === u.id).tags, ['explorer']);
  await pool.query(`UPDATE users SET hunt_best = '{"50": 200}' WHERE id = $1`, [u.id]);
  for (let i = 0; i < 2; i++) assert.equal((await claimDepth()).status, 200);
  assert.equal((await claimDepth()).status, 400, '끝');
  await c.waitFor(x => x.t === 'update' && x.p.id === u.id && x.p.tags.includes('abyss'));
  c.ws.close();
});

test('보안: 비밀번호를 바꾸면 예전 로그인 토큰은 거절되고, 지운 계정 · 다른 용도 서명은 로그인으로 못 씀', async () => {
  const crypto = require('crypto');
  const jwt = require('jsonwebtoken');
  const u = await newUser();
  const other = (await api('POST', '/auth/login', null, { email: (await pool.query('SELECT email FROM users WHERE id = $1', [u.id])).rows[0].email, password: 'test1234' })).data.token;
  assert.equal((await api('GET', '/box/status', u.token)).status, 200);
  // 비밀번호 찾기 코드를 직접 넣고(메일 대신) 재설정
  const code = '123456';
  const hash = crypto.createHmac('sha256', 'test-secret').update(`${u.id}:${code}`).digest('hex');
  await pool.query("INSERT INTO password_resets (user_id, code_hash, expires_at) VALUES ($1, $2, NOW() + INTERVAL '10 minutes')", [u.id, hash]);
  const email = (await pool.query('SELECT email FROM users WHERE id = $1', [u.id])).rows[0].email;
  const reset = await api('POST', '/auth/reset', null, { email, code, newPassword: 'newpass99' });
  assert.equal(reset.status, 200, JSON.stringify(reset.data));
  assert.equal((await api('GET', '/box/status', u.token)).status, 401, '바꾸기 전 토큰');
  assert.equal((await api('GET', '/box/status', other)).status, 401, '다른 기기 토큰');
  assert.equal((await api('GET', '/box/status', reset.data.token)).status, 200, '새 토큰');
  const me = await api('GET', '/auth/me', reset.data.token);
  assert.equal(me.status, 200);
  assert.equal((await api('GET', '/box/status', me.data.token)).status, 200, '/me 로 갱신한 토큰도 됨');
  // 운영 처리 링크 서명(같은 비밀 키)은 로그인 토큰이 아님
  const action = jwt.sign({ purpose: 'moderate', uid: u.id, level: 1, userId: u.id }, 'test-secret', { expiresIn: '1h' });
  assert.equal((await api('GET', '/box/status', action)).status, 401);
  // 지운 계정의 토큰
  const g = await api('POST', '/auth/guest', null, {});
  assert.equal((await api('POST', '/auth/guest/delete', g.data.token, {})).status, 200);
  assert.equal((await api('GET', '/box/status', g.data.token)).status, 401);
});

test('두드리기 재미: 처음엔 5번에 1개, 두드려서 상자 8개를 열면 피버 타임(2배 빠름), 쉬면 칸이 사라짐', async () => {
  const u = await newUser();
  const fresh = "box_charges = 0, last_charge_calculated_at = NOW(), tap_progress = 0, last_tap_at = NOW() - interval '1 minute'";
  await setClaim(u.id, 'collection', `${fresh}, lifetime_stats = '{}', tap_fever = '{}'`);
  let st = await api('GET', '/box/status', u.token);
  assert.equal(st.data.tapsPerBox, 5, '처음 가속');
  assert.equal(st.data.fever.gauge, 0);
  let r = await api('POST', '/box/tap', u.token, { taps: 24, testJackpot: false });
  assert.equal(r.data.quantity, 4);
  assert.equal(r.data.tapProgress, 4);
  assert.equal(r.data.fever.gauge, 4);
  assert.equal(r.data.fever.active, false);
  // 몰아친 몫을 다시 채우고 24번 더 → 상자 5개, 칸 4+5 ≥ 8 → 피버 시작
  await setClaim(u.id, 'collection', "last_tap_at = NOW() - interval '1 minute', box_charges = 0, last_charge_calculated_at = NOW()");
  r = await api('POST', '/box/tap', u.token, { taps: 24, testJackpot: false });
  assert.equal(r.data.quantity, 5);
  assert.equal(r.data.fever.started, true);
  assert.equal(r.data.fever.active, true);
  assert.ok(r.data.fever.endsInMs > 15000);
  assert.equal(r.data.tapsPerBox, 3, '피버: 5번 → 3번');
  assert.equal(r.data.tapsPerBoxNormal, 5);
  assert.ok(r.data.tapProgress < 3);
  st = await api('GET', '/box/status', u.token);
  assert.equal(st.data.fever.active, true);
  assert.equal(st.data.tapsPerBox, 3);
  // 피버가 끝나면 원래대로
  await setClaim(u.id, 'collection', `tap_fever = '{"gauge":0,"until":${Date.now() - 1000},"lastAt":${Date.now() - 2000}}'`);
  st = await api('GET', '/box/status', u.token);
  assert.equal(st.data.fever.active, false);
  assert.equal(st.data.tapsPerBox, 5);
  // 1분 넘게 쉬면 모은 칸은 사라짐
  await setClaim(u.id, 'collection', `tap_fever = '{"gauge":6,"until":0,"lastAt":${Date.now() - 2 * 60 * 1000}}'`);
  assert.equal((await api('GET', '/box/status', u.token)).data.fever.gauge, 0);
  // 처음 가속은 연 상자 수에 따라: 30개부터 10번, 100개부터 20번
  await setClaim(u.id, 'collection', "tap_fever = '{}', lifetime_stats = '{\"boxes\":40}'");
  assert.equal((await api('GET', '/box/status', u.token)).data.tapsPerBox, 10);
  await setClaim(u.id, 'collection', "lifetime_stats = '{\"boxes\":100}'");
  assert.equal((await api('GET', '/box/status', u.token)).data.tapsPerBox, 20);
});

test('대박 상자: 두드려서 연 상자가 대박이면 상자 5개를 한 번에 (쌓인 상자를 연 것은 해당 없음)', async () => {
  const u = await newUser();
  await setClaim(u.id, 'collection', "box_charges = 0, last_charge_calculated_at = NOW(), tap_progress = 0, last_tap_at = NOW() - interval '1 minute', lifetime_stats = '{}', tap_fever = '{}'");
  // 시험 전용 testJackpot: 대박 확정 → 게이지로 4개 열림 → 4개 모두 대박 → 4 × 5 = 20개
  const r = await api('POST', '/box/tap', u.token, { taps: 24, testJackpot: true });
  assert.equal(r.data.jackpots, 4);
  assert.equal(r.data.quantity, 20);
  assert.equal(r.data.obtained.reduce((n, o) => n + o.count, 0), 20);
  const c = await claim(u.id, 'collection');
  assert.equal(Number(c.lifetime_stats.boxes), 20);
  // 쌓인 상자 열기는 대박 없음
  await setClaim(u.id, 'collection', 'box_charges = 3, last_charge_calculated_at = NOW()');
  const r2 = await api('POST', '/box/tap', u.token, { taps: 3, testJackpot: true });
  assert.equal(r2.data.quantity, 3);
  assert.equal(r2.data.jackpots, 0);
});

// ── 2026-12-23 보안 점검에서 재현한 문제들 ──
test('보안: 방 만들기 · 들어가기를 한꺼번에 보내도 방은 하나, 다시 이어지면 유령이 남지 않음', async () => {
  const a = await huntSocket(await newUser());
  for (let i = 0; i < 20; i++) a.send({ t: 'hcreate', level: 1, mode: 'field' });
  await a.waitFor(x => x.t === 'hinit');
  await new Promise(r => setTimeout(r, 400));
  assert.equal(a.msgs.filter(x => x.t === 'hinit').length, 1, '한 번만 들어감');
  const b = await huntSocket(await newUser());
  const mine = async () => {
    await new Promise(r => setTimeout(r, 450)); // 목록은 0.4초에 한 번
    b.msgs.length = 0;
    b.send({ t: 'hlist' });
    return (await b.waitFor(x => x.t === 'hrooms')).rooms.filter(r => r.host.startsWith('시험') && r.level === 1 && r.mode === 'field');
  };
  const list = await mine();
  assert.equal(list.length, 1, '방도 하나');
  // 연결이 바뀌면(와이파이 → 데이터) 예전 자리는 비고, 새 연결로 바로 다시 들어갈 수 있음
  const again = await huntSocket(a.user);
  again.send({ t: 'hjoin', id: list[0].id, back: true });
  const back = await again.waitFor(x => x.t === 'hinit');
  assert.equal(back.room.members.length, 1, '예전 자리가 남아 있지 않음');
  b.ws.close(); again.ws.close(); a.ws.close();
});

test('보안: 새 계정 여럿이 신고해도 채팅이 막히지 않고, 사냥방 채팅도 신고할 수 있음', async () => {
  const target = await huntSocket(await newUser());
  target.send({ t: 'hcreate', level: 1, mode: 'field' });
  const room = (await target.waitFor(x => x.t === 'hinit')).room;
  const helpers = [];
  for (let i = 0; i < 3; i++) {
    const h = await huntSocket(await newUser());
    h.send({ t: 'hjoin', id: room.id });
    await h.waitFor(x => x.t === 'hinit');
    helpers.push(h);
  }
  target.send({ t: 'hchat', text: '안녕\u0000하십니까' });
  const chat = (await helpers[0].waitFor(x => x.t === 'hchat')).c;
  assert.equal(chat.text, '안녕 하십니까', '제어 문자는 지움');
  const reportedAt = Date.now();
  for (const h of helpers) h.send({ t: 'report', cid: chat.cid });
  for (const h of helpers) assert.match((await h.waitFor(x => x.t === 'notice')).text, /신고했습니다/);
  const rows = (await pool.query('SELECT context, message FROM user_reports WHERE target_id = $1', [target.user.id])).rows;
  assert.equal(rows.length, 3);
  assert.deepEqual(rows[0], { context: 'hunt_chat', message: '안녕 하십니까' });
  await new Promise(r => setTimeout(r, 1500)); // 채팅 간격
  target.send({ t: 'hchat', text: '아직 말할 수 있습니다' });
  await helpers[0].waitFor(x => x.t === 'hchat' && x.c.text === '아직 말할 수 있습니다');
  // 만든 지 하루가 지난 계정들의 신고는 셈
  await pool.query("UPDATE users SET created_at = (NOW() - INTERVAL '2 days')::text WHERE id = ANY($1::int[])", [helpers.map(h => h.user.id)]);
  await new Promise(r => setTimeout(r, reportedAt + 3100 - Date.now())); // 신고는 3초에 한 번
  helpers[0].send({ t: 'report', id: target.user.id }); // 새 신고가 오면 기억해 둔 결과를 버리고 다시 셈
  await new Promise(r => setTimeout(r, 500));
  target.send({ t: 'hchat', text: '이제 막힘' });
  assert.match((await target.waitFor(x => x.t === 'hnotice')).text, /신고가 여러 번/);
  for (const c of [target, ...helpers]) c.ws.close();
});

test('보안: 이메일은 대소문자를 가리지 않고, 너무 길거나 이상한 값에도 500이 나지 않음', async () => {
  const name = `Case${Date.now()}@Test.invalid`;
  const first = await api('POST', '/auth/signup', null, { email: ` ${name} `, password: 'test1234', nickname: '대문자' });
  assert.equal(first.status, 201, JSON.stringify(first.data));
  assert.equal(first.data.user.email, name.toLowerCase());
  assert.equal((await api('POST', '/auth/signup', null, { email: name.toLowerCase(), password: 'test1234', nickname: '소문자' })).status, 409);
  assert.equal((await api('POST', '/auth/login', null, { email: name.toUpperCase(), password: 'test1234' })).status, 200);
  assert.equal((await api('POST', '/auth/signup', null, { email: `${'a'.repeat(300)}@test.invalid`, password: 'test1234', nickname: '긴주소' })).status, 400);
  const token = first.data.token;
  for (const [method, url, body, status] of [
    ['POST', '/box/skill', { type: '__proto__' }, 400],
    ['POST', '/skills/learn', { key: 'constructor' }, 400],
    ['POST', '/auth/guest/login', { id: 99999999999, secret: 'x' }, 400],
    ['POST', '/feedback', { message: '의견\u0000입니다' }, 200],
  ]) assert.equal((await api(method, url, token, body)).status, status, `${url} ${JSON.stringify(body)}`);
});

test('보안: 방명록을 한꺼번에 여러 번 보내도 글은 하나, 계정을 지우면 광장 연결도 끊김', async () => {
  const u = await newUser();
  const posts = await Promise.all(Array.from({ length: 8 }, (_, i) => api('POST', '/guestbook', u.token, { message: `동시 ${i}` })));
  assert.equal(posts.filter(p => p.status === 200).length, 1);
  assert.ok(posts.filter(p => p.status !== 200).every(p => p.status === 429));
  assert.equal(Number((await pool.query('SELECT COUNT(*) AS n FROM guestbook_entries WHERE user_id = $1', [u.id])).rows[0].n), 1);
  const g = await api('POST', '/auth/guest', null, {});
  const c = await huntSocket({ id: g.data.user.id, token: g.data.token });
  const closed = new Promise(r => c.ws.on('close', r));
  assert.equal((await api('POST', '/auth/guest/delete', g.data.token, {})).status, 200);
  assert.equal(await Promise.race([closed, new Promise(r => setTimeout(() => r('열려 있음'), 2000))]), 4001);
});

test('보안: 이메일 인증 코드는 한꺼번에 보내도 5번까지만 시도, 첫 인증 보상은 한 번만', async () => {
  const crypto = require('crypto');
  const u = await newUser();
  const email = (await pool.query('SELECT email FROM users WHERE id = $1', [u.id])).rows[0].email;
  const putCode = (code) => pool.query("INSERT INTO email_codes (user_id, purpose, email, code_hash, expires_at) VALUES ($1, 'verify', $2, $3, NOW() + INTERVAL '10 minutes')",
    [u.id, email, crypto.createHmac('sha256', 'test-secret').update(`verify:${u.id}:${code}`).digest('hex')]);
  await putCode('111111');
  const wrong = await Promise.all(Array.from({ length: 8 }, () => api('POST', '/auth/email/verify/confirm', u.token, { code: '222222' })));
  assert.ok(wrong.every(w => w.status === 400));
  assert.equal((await pool.query('SELECT attempts FROM email_codes WHERE user_id = $1', [u.id])).rows[0].attempts, 5);
  assert.equal((await api('POST', '/auth/email/verify/confirm', u.token, { code: '111111' })).status, 400, '5번 틀린 코드는 맞아도 안 됨');
  await putCode('333333');
  const before = (await claim(u.id, 'collection')).mythic_shards;
  await Promise.all(Array.from({ length: 3 }, () => api('POST', '/auth/email/verify/confirm', u.token, { code: '333333' })));
  assert.equal((await claim(u.id, 'collection')).mythic_shards, before + 20);
});

test('던전: 가만히 있는 사람은 경험치 · 보상이 없고, 아무도 싸우지 않은 지 오래되면 방이 닫힘', async () => {
  const u = await newUser();
  await pool.query(`INSERT INTO hunt_gear (user_id, slot, rarity, level, equipped) VALUES ($1, 'weapon', 'mythic', 50, TRUE)`, [u.id]);
  const a = await huntSocket(u);
  a.send({ t: 'hcreate', level: 1 });
  const room = (await a.waitFor(x => x.t === 'hinit')).room;
  const b = await huntSocket(await newUser());
  b.send({ t: 'hjoin', id: room.id });
  await b.waitFor(x => x.t === 'hinit');
  const wave = await a.waitFor(x => x.t === 'hwave');
  b.send({ t: 'htestidle', ms: 60 * 1000 }); // 1분 동안 가만히 있었던 것으로
  for (const m of wave.monsters) await a.kill(m);
  assert.ok((await a.waitFor(x => x.t === 'hreward')).boxes >= 1);
  assert.match((await b.waitFor(x => x.t === 'hnotice')).text, /싸우지 않아 보상이 없습니다/);
  assert.ok(b.msgs.filter(x => x.t === 'hdead').every(x => x.xp === 0), '경험치도 없음');
  assert.ok(!b.msgs.some(x => x.t === 'hreward'));
  for (const c of [a, b]) c.send({ t: 'htestidle', ms: 10 * 60 * 1000 });
  await a.waitFor(x => x.t === 'hclosed');
  assert.ok(a.msgs.some(x => x.t === 'hnotice' && /싸우는 사람이 없어/.test(x.text)));
  a.ws.close(); b.ws.close();
});
