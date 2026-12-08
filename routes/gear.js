// routes/gear.js
// 사냥 장비 (사냥으로만 얻음, game/hunt.js · lib/hunt.js)
//   GET  /api/gear                  사냥 레벨 · 오늘 받은 보상 · 장비 목록 · 강화 재료(가방의 일반~전설)
//   POST /api/gear/equip {id}       착용 (같은 부위는 벗음)
//   POST /api/gear/unequip {id}     벗기
//   POST /api/gear/dismantle {id}   분해 → 신화 조각 (수집모드)
//   POST /api/gear/enhance {id}     강화 +1: 지금 모드 가방의 일반~전설 아이템을 재료로 씀 (+1~3 일반 · +4~6 희귀 · +7~8 영웅 · +9~10 전설)
// 가방의 일반~전설 아이템이 장비 강화 재료가 되어 의미가 생깁니다.

const express = require('express');
const db = require('../db');
const verifyToken = require('../middleware/auth');
const { HttpError, handle, withUserTransaction } = require('../lib/http');
const H = require('../game/hunt');
const store = require('../game/store');
const { TREASURES } = require('../game/config');
const { getDay } = require('../game/season');

const router = express.Router();
router.use(verifyToken);

function gearPublic(g) {
  return { id: g.id, slot: g.slot, slotName: H.GEAR_SLOTS[g.slot].name, statName: H.GEAR_SLOTS[g.slot].stat, rarity: g.rarity, level: g.level,
    enhance: g.enhance, equipped: g.equipped, stat: H.gearStat(g.slot, g.level, g.rarity, g.enhance),
    nextStat: g.enhance < H.GEAR_ENHANCE_MAX ? H.gearStat(g.slot, g.level, g.rarity, g.enhance + 1) : null,
    enhanceCost: g.enhance < H.GEAR_ENHANCE_MAX ? H.enhanceCost(g.enhance + 1) : null,
    shards: H.dismantleShards(g.level, g.rarity) };
}
// 가방(지금 모드)의 등급별 재료 수
async function materials(client, userId) {
  const mode = await store.getActiveMode(client, userId);
  const rows = (await client.query(`SELECT item_key, count FROM user_items WHERE user_id::text = $1::text AND mode = $2 AND count > 0`, [userId, mode])).rows;
  const byKey = Object.fromEntries(TREASURES.map(t => [t.key, t.rarity]));
  const counts = { common: 0, rare: 0, epic: 0, legendary: 0 };
  for (const r of rows) { const rar = byKey[r.item_key]; if (rar in counts) counts[rar] += Number(r.count); }
  return { mode, counts, rows: rows.filter(r => byKey[r.item_key] in counts).map(r => ({ key: r.item_key, rarity: byKey[r.item_key], count: Number(r.count) })) };
}
async function state(client, userId) {
  const u = (await client.query('SELECT hunt_xp, hunt_daily FROM users WHERE id = $1', [userId])).rows[0];
  const gear = (await client.query('SELECT * FROM hunt_gear WHERE user_id = $1 ORDER BY equipped DESC, level DESC, id DESC', [userId])).rows;
  const day = getDay();
  const daily = u.hunt_daily && u.hunt_daily.day === day ? u.hunt_daily : { boxes: 0, shards: 0 };
  return { hunter: H.levelOf(u.hunt_xp), daily: { boxes: daily.boxes, shards: daily.shards, cap: H.DAILY_CAP },
    gear: gear.map(gearPublic), materials: (await materials(client, userId)).counts, slots: H.GEAR_SLOTS };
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
    const shards = H.dismantleShards(g.level, g.rarity);
    await client.query('DELETE FROM hunt_gear WHERE id = $1', [g.id]);
    await client.query(`UPDATE box_claims SET mythic_shards = mythic_shards + $2 WHERE user_id::text = $1::text AND mode = 'collection'`, [req.user.userId, shards]);
    return { shards, ...(await state(client, req.user.userId)) };
  });
  return { message: `분해해서 신화 조각 ${out.shards}개를 얻었습니다.`, ...out };
}));

router.post('/enhance', handle('강화하지 못했습니다.', async (req) => {
  const userId = req.user.userId;
  const out = await withUserTransaction(userId, async (client) => {
    const g = await ownGear(client, userId, req.body.id);
    if (g.enhance >= H.GEAR_ENHANCE_MAX) throw new HttpError(400, '최고 강화 단계입니다.');
    const cost = H.enhanceCost(g.enhance + 1);
    const mat = await materials(client, userId);
    if (mat.counts[cost.rarity] < cost.count) {
      const names = { common: '일반', rare: '희귀', epic: '영웅', legendary: '전설' };
      throw new HttpError(400, `재료가 부족합니다. 가방의 ${names[cost.rarity]} 아이템 ${cost.count}개가 필요합니다. (보유 ${mat.counts[cost.rarity]})`);
    }
    // 많이 가진 아이템부터 씀
    const deltas = {};
    let left = cost.count;
    for (const r of mat.rows.filter(x => x.rarity === cost.rarity).sort((a, b) => b.count - a.count)) {
      const take = Math.min(left, r.count);
      if (take > 0) { deltas[r.key] = -take; left -= take; }
      if (left === 0) break;
    }
    await store.addItems(client, userId, mat.mode, deltas);
    await client.query('UPDATE hunt_gear SET enhance = enhance + 1 WHERE id = $1', [g.id]);
    return { enhance: g.enhance + 1, ...(await state(client, userId)) };
  });
  refresh(userId);
  return { message: `강화 성공! +${out.enhance}`, ...out };
}));

module.exports = router;
