// routes/gear.js
// 사냥 장비 (사냥으로만 얻음, game/hunt.js · lib/hunt.js)
//   GET  /api/gear                  사냥 레벨 · 오늘 받은 보상 · 장비 목록 · 강화 재료(가방의 일반~전설)
//   POST /api/gear/equip {id}       착용 (같은 부위는 벗음)
//   POST /api/gear/unequip {id}     벗기
//   POST /api/gear/dismantle {id}   분해 → 신화 조각 + 강화석
//   POST /api/gear/dismantle-weak   필요 없는 장비(지금 낀 것보다 기본 능력치가 낮고 강화하지 않은 것)를 한꺼번에 분해
//   POST /api/gear/enhance {id}     강화 시도: 강화석 + 가방 재료 점수(일반 1 · 희귀 3 · 영웅 9 · 전설 27)를 쓰고 성공률대로 +1
//                                   실패하면 장인의 기운이 차고, 100%면 다음은 확정 (표 · 식은 game/hunt.js ENHANCE_TABLE)
//   POST /api/gear/extra {slot, line, times}  부위의 추가 능력 뽑기 (game/extra.js): 강화석을 쓰고 더 좋은 등급이 나올 때만 바뀜.
//                                   times 번까지(최대 10) 뽑고, 더 좋은 등급이 나오거나 강화석이 모자라면 멈춤
// 가방 재료는 잠근 아이템 · 효과가 있는 아이템(별의 파편 · 시간의 모래)은 쓰지 않습니다.

const express = require('express');
const db = require('../db');
const verifyToken = require('../middleware/auth');
const { HttpError, handle, withUserTransaction } = require('../lib/http');
const H = require('../game/hunt');
const E = require('../game/extra');
const M = require('../game/mastery');
const store = require('../game/store');
const quests = require('../lib/quests');
const rewards = require('../lib/rewards');
const { TREASURES, ITEM_EFFECTS } = require('../game/config');
const { getDay } = require('../game/season');

const router = express.Router();
router.use(verifyToken);

function gearPublic(g) {
  const enhance = Math.min(g.enhance, H.GEAR_ENHANCE_MAX);
  return { id: g.id, slot: g.slot, slotName: H.GEAR_SLOTS[g.slot].name, statName: H.GEAR_SLOTS[g.slot].stat, rarity: g.rarity, level: g.level,
    enhance, equipped: g.equipped, stat: H.gearStat(g.slot, g.level, g.rarity, enhance), base: H.gearBase(g), // base = 강화를 뺀 능력치 (장비끼리 견줄 때)
    nextStat: enhance < H.GEAR_ENHANCE_MAX ? H.gearStat(g.slot, g.level, g.rarity, enhance + 1) : null,
    enhanceCost: enhance < H.GEAR_ENHANCE_MAX ? H.enhanceCost(enhance + 1, g.level) : null, // { rate, stones, mats }
    gauge: Number(g.enhance_gauge) || 0, // 장인의 기운 %
    shards: H.dismantleShards(g.level, g.rarity), stones: H.dismantleStones(g.level, g.rarity, enhance) };
}
// 가방(지금 모드)의 강화 재료: 일반~전설 중 잠그지 않았고 효과가 없는 아이템. 점수 = 개수 × MAT_VALUE
async function materials(client, userId) {
  const mode = await store.getActiveMode(client, userId);
  const claim = (await client.query(`SELECT locked_items FROM box_claims WHERE user_id::text = $1::text AND mode = $2`, [userId, mode])).rows[0];
  const locked = new Set(claim && Array.isArray(claim.locked_items) ? claim.locked_items : []);
  const rows = (await client.query(`SELECT item_key, count FROM user_items WHERE user_id::text = $1::text AND mode = $2 AND count > 0`, [userId, mode])).rows;
  const byKey = Object.fromEntries(TREASURES.map(t => [t.key, t.rarity]));
  const counts = { common: 0, rare: 0, epic: 0, legendary: 0 };
  const usable = rows.filter(r => byKey[r.item_key] in counts && !locked.has(r.item_key) && !ITEM_EFFECTS[r.item_key])
    .map(r => ({ key: r.item_key, rarity: byKey[r.item_key], count: Number(r.count) }));
  for (const r of usable) counts[r.rarity] += r.count;
  const points = Object.entries(counts).reduce((a, [k, n]) => a + n * H.MAT_VALUE[k], 0);
  return { mode, counts, points, rows: usable };
}
// 재료 점수 need만큼 쓸 아이템 고르기: 낮은 등급부터, 같은 등급은 많이 가진 것부터 (모자라면 null)
function pickMaterials(rows, need) {
  const deltas = {};
  let left = need;
  for (const rar of ['common', 'rare', 'epic', 'legendary']) {
    const v = H.MAT_VALUE[rar];
    for (const r of rows.filter(x => x.rarity === rar).sort((a, b) => b.count - a.count)) {
      if (left <= 0) break;
      const take = Math.min(r.count, Math.ceil(left / v));
      if (take > 0) { deltas[r.key] = -take; left -= take * v; }
    }
  }
  return left > 0 ? null : deltas;
}
async function state(client, userId) {
  const u = (await client.query('SELECT hunt_xp, hunt_daily, hunt_stones, hunt_extra FROM users WHERE id = $1', [userId])).rows[0];
  const gear = (await client.query('SELECT * FROM hunt_gear WHERE user_id = $1 ORDER BY equipped DESC, level DESC, id DESC', [userId])).rows;
  const day = getDay();
  const daily = u.hunt_daily && u.hunt_daily.day === day ? u.hunt_daily : { boxes: 0, shards: 0 };
  const mat = await materials(client, userId);
  const spare = H.spareGear(gear);
  const weak = { count: spare.length, stones: spare.reduce((a, g) => a + H.dismantleStones(g.level, g.rarity), 0), shards: spare.reduce((a, g) => a + H.dismantleShards(g.level, g.rarity), 0) };
  return { weak, bagMax: rewards.GEAR_BAG_MAX, hunter: M.progressOf(u.hunt_xp), extra: E.view(u.hunt_extra, H.levelOf(u.hunt_xp).level), daily: { boxes: daily.boxes, shards: daily.shards, cap: H.DAILY_CAP },
    gear: gear.map(gearPublic), stones: Number(u.hunt_stones) || 0, materials: { ...mat.counts, points: mat.points }, slots: H.GEAR_SLOTS };
}
function refresh(userId) {
  require('../lib/hunt').refreshHunter(userId).catch(() => {});
}
// 장비 번호: 1 이상 정수(DB integer 범위)만. 소수 · 거대한 수는 DB 오류(500) 대신 "없음"으로
function parseGearId(id) {
  const n = Number(id);
  return Number.isInteger(n) && n >= 1 && n <= 2147483647 ? n : 0;
}
async function ownGear(client, userId, id, lock = true) {
  const g = (await client.query(`SELECT * FROM hunt_gear WHERE id = $1 AND user_id = $2${lock ? ' FOR UPDATE' : ''}`, [parseGearId(id), userId])).rows[0];
  if (!g) throw new HttpError(404, '장비를 찾을 수 없습니다.');
  return g;
}

router.get('/', handle('장비를 불러오지 못했습니다.', async (req) => state(db, req.user.userId)));

router.post('/equip', handle('장비를 착용하지 못했습니다.', async (req) => {
  const out = await withUserTransaction(req.user.userId, async (client) => {
    const g = await ownGear(client, req.user.userId, req.body.id);
    await client.query('UPDATE hunt_gear SET equipped = FALSE WHERE user_id = $1 AND slot = $2', [req.user.userId, g.slot]);
    await client.query('UPDATE hunt_gear SET equipped = TRUE WHERE id = $1', [g.id]);
    return state(client, req.user.userId);
  });
  refresh(req.user.userId);
  return { message: '장비를 착용했습니다.', ...out };
}));

router.post('/unequip', handle('장비를 벗지 못했습니다.', async (req) => {
  const out = await withUserTransaction(req.user.userId, async (client) => {
    const g = await ownGear(client, req.user.userId, req.body.id);
    await client.query('UPDATE hunt_gear SET equipped = FALSE WHERE id = $1', [g.id]);
    return state(client, req.user.userId);
  });
  refresh(req.user.userId);
  return { message: '장비를 벗었습니다.', ...out };
}));

router.post('/dismantle', handle('분해하지 못했습니다.', async (req) => {
  const out = await withUserTransaction(req.user.userId, async (client) => {
    const g = await ownGear(client, req.user.userId, req.body.id);
    if (g.equipped) throw new HttpError(400, '착용 중인 장비는 분해할 수 없습니다. 먼저 벗으십시오.');
    const got = await rewards.dismantle(client, req.user.userId, [g]);
    await quests.bump(client, req.user.userId, { dis: 1 });
    return { shards: got.shards, gotStones: got.stones, ...(await state(client, req.user.userId)) };
  });
  return { message: `분해해서 강화석 ${out.gotStones}개 · 신화 조각 ${out.shards}개를 얻었습니다.`, ...out };
}));

// 한 달 해 보면 장비가 하루 40~140개 떨어지는데 하나씩만 분해할 수 있었음 (2026-12-23)
router.post('/dismantle-weak', handle('분해하지 못했습니다.', async (req) => {
  const out = await withUserTransaction(req.user.userId, async (client) => {
    const bag = (await client.query('SELECT id, slot, rarity, level, enhance, equipped FROM hunt_gear WHERE user_id = $1 FOR UPDATE', [req.user.userId])).rows;
    const spare = H.spareGear(bag);
    if (!spare.length) throw new HttpError(400, '분해할 약한 장비가 없습니다.');
    const got = await rewards.dismantle(client, req.user.userId, spare);
    await quests.bump(client, req.user.userId, { dis: spare.length });
    return { count: spare.length, shards: got.shards, gotStones: got.stones, ...(await state(client, req.user.userId)) };
  });
  return { message: `장비 ${out.count}개를 분해해서 강화석 ${out.gotStones.toLocaleString('ko-KR')}개 · 신화 조각 ${out.shards.toLocaleString('ko-KR')}개를 얻었습니다.`, ...out };
}));

router.post('/enhance', handle('강화하지 못했습니다.', async (req) => {
  const userId = req.user.userId;
  // 시험에서만: 성공 · 실패를 정함 (NODE_ENV=test)
  const forced = process.env.NODE_ENV === 'test' && typeof req.body.testRoll === 'number' ? () => req.body.testRoll : Math.random;
  const out = await withUserTransaction(userId, async (client) => {
    const g = await ownGear(client, userId, req.body.id);
    if (g.enhance >= H.GEAR_ENHANCE_MAX) throw new HttpError(400, '최고 강화 단계입니다.');
    const next = g.enhance + 1;
    const cost = H.enhanceCost(next, g.level);
    const u = (await client.query('SELECT hunt_stones FROM users WHERE id = $1 FOR UPDATE', [userId])).rows[0];
    const have = Number(u.hunt_stones) || 0;
    if (have < cost.stones) throw new HttpError(400, `강화석이 부족합니다. ${cost.stones}개가 필요합니다. (보유 ${have}). 강화석은 사냥터 웨이브와 장비 분해로 얻습니다.`);
    const mat = await materials(client, userId);
    const deltas = pickMaterials(mat.rows, cost.mats);
    if (!deltas) throw new HttpError(400, `가방 재료가 부족합니다. 재료 점수 ${cost.mats}점이 필요합니다. (보유 ${mat.points}점). 상자를 열면 재료가 모입니다.`);
    await store.addItems(client, userId, mat.mode, deltas);
    await client.query('UPDATE users SET hunt_stones = hunt_stones - $2 WHERE id = $1', [userId, cost.stones]);
    const roll = H.rollEnhance(next, Number(g.enhance_gauge) || 0, forced);
    if (roll.ok) await client.query('UPDATE hunt_gear SET enhance = $2, enhance_gauge = 0 WHERE id = $1', [g.id, next]);
    else await client.query('UPDATE hunt_gear SET enhance_gauge = $2 WHERE id = $1', [g.id, roll.gauge]);
    await quests.bump(client, userId, { enh: 1 });
    return { success: roll.ok, guaranteed: roll.guaranteed, enhance: roll.ok ? next : g.enhance, gaugeNow: roll.gauge, ...(await state(client, userId)) };
  });
  if (out.success) refresh(userId);
  const message = out.success
    ? `강화 성공! +${out.enhance}${out.guaranteed ? ' (장인의 기운)' : ''}`
    : `강화 실패. 장인의 기운 ${out.gaugeNow}%${out.gaugeNow >= 100 ? ' · 다음 강화는 반드시 성공합니다' : ''}`;
  return { message, ...out };
}));

const GRADE_NAMES = ['일반', '희귀', '영웅', '전설', '신화']; // game/extra.js GRADES 순서
router.post('/extra', handle('추가 능력을 뽑지 못했습니다.', async (req) => {
  const userId = req.user.userId;
  const { slot } = req.body;
  const i = Number(req.body.line);
  const def = typeof slot === 'string' && H.SLOT_KEYS.includes(slot) ? E.LINES[slot][i] : null;
  if (!def) throw new HttpError(400, '없는 능력입니다.');
  const times = Math.min(E.TIMES_MAX, Math.max(1, Math.floor(Number(req.body.times)) || 1));
  // 시험에서만: 나올 등급을 정함 (NODE_ENV=test, 0~1)
  const rand = process.env.NODE_ENV === 'test' && typeof req.body.testRoll === 'number' ? () => req.body.testRoll : Math.random;
  const out = await withUserTransaction(userId, async (client) => {
    const u = (await client.query('SELECT hunt_xp, hunt_stones, hunt_extra FROM users WHERE id = $1 FOR UPDATE', [userId])).rows[0];
    if (H.levelOf(u.hunt_xp).level < E.LINE_LEVELS[i]) throw new HttpError(400, `사냥 레벨 ${E.LINE_LEVELS[i]}부터 뽑을 수 있습니다.`);
    const extra = E.normalize(u.hunt_extra);
    const before = extra[slot][i];
    if (before.g >= E.TOP) throw new HttpError(400, '이미 가장 좋은 등급입니다.');
    const cost = E.LINE_COSTS[i], have = Number(u.hunt_stones) || 0;
    if (have < cost) throw new HttpError(400, `강화석이 부족합니다. ${cost.toLocaleString('ko-KR')}개가 필요합니다. (보유 ${have.toLocaleString('ko-KR')})`);
    const { line, rolls } = E.rollMany(before, Math.min(times, Math.floor(have / cost)), rand);
    extra[slot][i] = line;
    await client.query('UPDATE users SET hunt_extra = $2, hunt_stones = hunt_stones - $3 WHERE id = $1', [userId, JSON.stringify(extra), cost * rolls.length]);
    return { slot, line: i, up: line.g > before.g, rolls: rolls.map(g => E.GRADES[g - 1]), used: cost * rolls.length,
      result: `${GRADE_NAMES[line.g - 1]} · ${def.name} ${E.textOf(def, line.g)}`, ...(await state(client, userId)) };
  });
  if (out.up) require('../lib/lobby').refreshPlayer(userId).catch(err => console.error('[GEAR] 광장 반영 실패', err.message)); // 걷는 속도는 광장에서도 바뀜
  return { message: out.up ? out.result : '더 좋은 등급이 나오지 않았습니다.', ...out };
}));

module.exports = router;
