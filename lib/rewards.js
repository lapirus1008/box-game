// lib/rewards.js
// 사냥(lib/hunt.js) · 퀘스트(lib/quests.js) · 주간 랭킹(lib/huntRank.js)이 함께 쓰는 보상 지급. 모두 이미 열린 트랜잭션(client) 안에서 부릅니다.

const H = require('../game/hunt');
const store = require('../game/store');
const { rollBoxes, toObtainedList } = require('../game/logic');

const GEAR_BAG_MAX = 40;

// 상자 N개를 세이브에서 바로 엶 → 얻은 것 목록
async function openBoxes(client, userId, boxes) {
  if (!(boxes > 0)) return [];
  const mode = await store.getActiveMode(client, userId);
  const save = await store.settle(client, userId, mode);
  if (!save) return [];
  const rolled = rollBoxes(save.claim.mythic_pity, boxes, store.rollContextOf(save));
  await store.updateClaim(client, userId, mode, { mythic_pity: rolled.pity });
  await store.addItems(client, userId, mode, rolled.counts);
  await store.saveStats(client, userId, mode, save.claim, store.boxStatDeltas(boxes, rolled.counts));
  return toObtainedList(rolled.counts);
}
// 신화 조각은 수집모드 세이브에만 있음
async function addShards(client, userId, shards) {
  if (shards > 0) await client.query(`UPDATE box_claims SET mythic_shards = mythic_shards + $2 WHERE user_id::text = $1::text AND mode = 'collection'`, [userId, shards]);
}
async function addStones(client, userId, stones) {
  if (stones > 0) await client.query('UPDATE users SET hunt_stones = hunt_stones + $2 WHERE id = $1', [userId, stones]);
}
// 장비 여러 개를 분해 → 받은 조각 · 강화석 (이미 잠근 계정의 트랜잭션 안에서)
async function dismantle(client, userId, list) {
  const got = { shards: 0, stones: 0 };
  for (const g of list) {
    got.shards += H.dismantleShards(g.level, g.rarity);
    got.stones += H.dismantleStones(g.level, g.rarity, Math.min(g.enhance || 0, H.GEAR_ENHANCE_MAX));
  }
  const ids = list.map(g => g.id).filter(Boolean);
  if (ids.length) await client.query('DELETE FROM hunt_gear WHERE user_id = $1 AND id = ANY($2::int[])', [userId, ids]);
  await addShards(client, userId, got.shards);
  await addStones(client, userId, got.stones);
  return got;
}
// 장비 하나. 40칸이 차 있으면 가장 쓸모없는 장비 하나를 대신 분해합니다.
// (2026-12-23: 예전에는 새로 얻은 것이 신화여도, 이야기를 끝낸 보상이어도 새 장비를 바로 분해했음)
// 결과: better = 지금 낀 것보다 셈 · grow = 지금은 약해도 강화하면 더 셈 · dropped = 대신 분해한 장비 · auto = 새 장비를 분해함
async function giveGear(client, userId, { slot, rarity, level }) {
  const bag = (await client.query('SELECT id, slot, rarity, level, enhance, equipped FROM hunt_gear WHERE user_id = $1', [userId])).rows;
  const fresh = { slot, rarity, level, name: H.GEAR_SLOTS[slot].name };
  let dropped = null;
  if (bag.length >= GEAR_BAG_MAX) {
    const worst = H.weakestGear(bag, fresh);
    const got = await dismantle(client, userId, [worst]);
    if (worst === fresh) return { ...fresh, auto: true, ...got };
    dropped = { slot: worst.slot, rarity: worst.rarity, level: worst.level, name: H.GEAR_SLOTS[worst.slot].name, ...got };
  }
  const row = (await client.query('INSERT INTO hunt_gear (user_id, slot, rarity, level) VALUES ($1, $2, $3, $4) RETURNING id', [userId, slot, rarity, level])).rows[0];
  const stat = H.gearBase(fresh);
  const on = bag.find(g => g.equipped && g.slot === slot);
  const better = !on || stat > H.gearStat(on.slot, on.level, on.rarity, on.enhance);
  return { id: row.id, ...fresh, stat, better, grow: !better && stat > H.gearBase(on), ...(dropped && { dropped }) };
}

// 보상 묶음 { stones, shards, boxes, gear: { slot, rarity } } 을 한 번에 → 얻은 것
async function giveAll(client, userId, reward, level) {
  await addStones(client, userId, reward.stones);
  await addShards(client, userId, reward.shards);
  const obtained = await openBoxes(client, userId, reward.boxes);
  const gear = reward.gear ? await giveGear(client, userId, { ...reward.gear, level }) : null;
  return { obtained, gear };
}

module.exports = { GEAR_BAG_MAX, openBoxes, addShards, addStones, giveGear, dismantle, giveAll };
