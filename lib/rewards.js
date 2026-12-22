// lib/rewards.js
// 사냥(lib/hunt.js) · 퀘스트(lib/quests.js) · 주간 랭킹(lib/huntRank.js)이 함께 쓰는 보상 지급. 모두 이미 열린 트랜잭션(client) 안에서 부릅니다.

const H = require('../game/hunt');
const store = require('../game/store');
const { rollBoxes, toObtainedList } = require('../game/logic');

const GEAR_BAG_MAX = 40;

// 상자 N개를 지금 모드 세이브에서 바로 엶 → 얻은 것 목록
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
// 장비 하나 (가방 40칸이 차면 바로 분해해서 조각 · 강화석)
async function giveGear(client, userId, { slot, rarity, level }) {
  const count = Number((await client.query('SELECT COUNT(*) AS n FROM hunt_gear WHERE user_id = $1', [userId])).rows[0].n);
  if (count >= GEAR_BAG_MAX) {
    const shards = H.dismantleShards(level, rarity);
    const stones = H.dismantleStones(level, rarity);
    await addShards(client, userId, shards);
    await addStones(client, userId, stones);
    return { slot, rarity, level, auto: true, shards, stones };
  }
  const row = (await client.query('INSERT INTO hunt_gear (user_id, slot, rarity, level) VALUES ($1, $2, $3, $4) RETURNING id', [userId, slot, rarity, level])).rows[0];
  return { id: row.id, slot, rarity, level, name: H.GEAR_SLOTS[slot].name, stat: H.gearStat(slot, level, rarity) };
}

// 보상 묶음 { stones, shards, boxes, gear: { slot, rarity } } 을 한 번에 → 얻은 것
async function giveAll(client, userId, reward, level) {
  await addStones(client, userId, reward.stones);
  await addShards(client, userId, reward.shards);
  const obtained = await openBoxes(client, userId, reward.boxes);
  const gear = reward.gear ? await giveGear(client, userId, { ...reward.gear, level }) : null;
  return { obtained, gear };
}

module.exports = { openBoxes, addShards, addStones, giveGear, giveAll };
