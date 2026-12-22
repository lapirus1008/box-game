// lib/quests.js
// 퀘스트 저장 · 보상 (표와 계산은 game/quests.js). bump / view 는 열린 트랜잭션 안에서 부릅니다.

const Q = require('../game/quests');
const H = require('../game/hunt');
const LS = require('../game/lobbyskills');
const R = require('./rewards');
const { HttpError, withUserTransaction } = require('./http');

async function load(client, userId, lock = false) {
  const row = (await client.query(`SELECT quests FROM users WHERE id = $1${lock ? ' FOR UPDATE' : ''}`, [userId])).rows[0];
  return Q.normalize(row && row.quests);
}
async function save(client, userId, q) {
  await client.query('UPDATE users SET quests = $2 WHERE id = $1', [userId, JSON.stringify(q)]);
}
// 지금 상태로 판단하는 값들
async function facts(client, userId) {
  const r = (await client.query(
    `SELECT u.hunt_xp, u.hunt_best, u.lobby_skills,
       (SELECT COALESCE(MAX(enhance), 0) FROM hunt_gear WHERE user_id = u.id) AS enh_max,
       (SELECT COUNT(*) FROM hunt_gear WHERE user_id = u.id AND equipped) AS equipped,
       (SELECT COALESCE(SUM((lifetime_stats->>'boxes')::numeric), 0) FROM box_claims WHERE user_id::text = u.id::text) AS boxes
     FROM users u WHERE u.id = $1`, [userId])).rows[0];
  return { level: H.levelOf(r.hunt_xp).level, best: Math.max(0, ...Object.values(r.hunt_best || {}).map(Number)),
    enhMax: Number(r.enh_max), equipped: Number(r.equipped), boxes: Number(r.boxes),
    skill: Object.values(LS.normalizeSkills(r.lobby_skills)).reduce((a, b) => a + b, 0) };
}
async function view(client, userId) { return Q.view(await load(client, userId), await facts(client, userId)); }
// 횟수 더하기 { kill: 3, wave: 1, ... }
async function bump(client, userId, deltas) {
  if (!Object.values(deltas).some(n => n > 0)) return;
  await save(client, userId, Q.addCounts(await load(client, userId, true), deltas));
}
function bumpSoon(userId, deltas) {
  return withUserTransaction(userId, client => bump(client, userId, deltas)).catch(err => console.error(`[QUEST] 기록 실패 user=${userId} · ${err.message}`));
}

async function claim(userId, type, key) {
  return withUserTransaction(userId, async (client) => {
    const q = await load(client, userId, true);
    const f = await facts(client, userId);
    const v = Q.view(q, f);
    const card = [v.main, ...v.sub, ...v.repeat].find(c => c && c.type === type && c.key === String(key));
    if (!card) throw new HttpError(404, '없는 퀘스트이거나 이미 보상을 받았습니다.');
    if (!card.claimable) throw new HttpError(400, card.done ? '이미 보상을 받았습니다.' : '아직 완료하지 않은 퀘스트입니다.');
    await save(client, userId, Q.markClaimed(q, type, card.key));
    const rw = card.reward;
    await R.addStones(client, userId, rw.stones);
    await R.addShards(client, userId, rw.shards);
    const obtained = await R.openBoxes(client, userId, rw.boxes);
    const gear = rw.gear ? await R.giveGear(client, userId, { ...rw.gear, level: f.level }) : null;
    return { claimed: { text: card.text, reward: rw }, obtained, gear, quests: await view(client, userId) };
  });
}

module.exports = { view, bump, bumpSoon, claim };
