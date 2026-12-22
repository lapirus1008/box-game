// lib/quests.js
// 퀘스트 저장 · 보상 (표와 계산은 game/quests.js, 이야기는 game/story.js). bump / view 는 열린 트랜잭션 안에서 부릅니다.

const Q = require('../game/quests');
const H = require('../game/hunt');
const LS = require('../game/lobbyskills');
const R = require('./rewards');
const { UPGRADES } = require('../game/config');
const { HttpError, withUserTransaction } = require('./http');

const UPGRADE_SUM = UPGRADES.map(u => `COALESCE(${u.column}, 0)`).join(' + ');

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
    `SELECT u.hunt_xp, u.hunt_best, u.lobby_skills, c.boxes, c.crafts, c.upgrades,
       (SELECT COALESCE(MAX(enhance), 0) FROM hunt_gear WHERE user_id = u.id) AS enh_max,
       (SELECT COUNT(*) FROM hunt_gear WHERE user_id = u.id AND equipped) AS equipped
     FROM users u, LATERAL (
       SELECT COALESCE(SUM((lifetime_stats->>'boxes')::numeric), 0) AS boxes, COALESCE(SUM((lifetime_stats->>'crafts')::numeric), 0) AS crafts,
         COALESCE(SUM(${UPGRADE_SUM}), 0) AS upgrades
       FROM box_claims WHERE user_id::text = u.id::text) c
     WHERE u.id = $1`, [userId])).rows[0];
  return { level: H.levelOf(r.hunt_xp).level, best: r.hunt_best || {}, enhMax: Number(r.enh_max), equipped: Number(r.equipped),
    boxes: Number(r.boxes), crafts: Number(r.crafts), upgrades: Number(r.upgrades),
    skill: Object.values(LS.normalizeSkills(r.lobby_skills)).reduce((a, b) => a + b, 0) };
}
async function view(client, userId) { return Q.view(await load(client, userId), await facts(client, userId)); }
async function story(client, userId) { return Q.story(await load(client, userId)); }
// 횟수 더하기 { kill: 3, wave: 1, ... }
async function bump(client, userId, deltas) {
  if (!Object.values(deltas).some(n => n > 0)) return;
  await save(client, userId, Q.addCounts(await load(client, userId, true), deltas));
}
function bumpSoon(userId, deltas) {
  return withUserTransaction(userId, client => bump(client, userId, deltas)).catch(err => console.error(`[QUEST] 기록 실패 user=${userId} · ${err.message}`));
}
// 들르기 단계(이야기하기 · 랭킹 보기)를 봤다고 표시. 지금 단계가 아니면 아무것도 하지 않음
async function visit(userId, key) {
  return withUserTransaction(userId, async (client) => {
    const q = await load(client, userId, true);
    if (Q.passVisit(q, key)) await save(client, userId, q);
    return Q.view(q, await facts(client, userId));
  });
}
// 운영자 확인용: 지금 메인 단계를 완료한 것으로 (routes/quests.js 에서 운영자인지 확인)
async function pass(userId) {
  return withUserTransaction(userId, async (client) => {
    const q = await load(client, userId, true);
    q.pass = q.main;
    await save(client, userId, q);
    return Q.view(q, await facts(client, userId));
  });
}

async function claim(userId, type, key) {
  return withUserTransaction(userId, async (client) => {
    const q = await load(client, userId, true);
    const f = await facts(client, userId);
    const v = Q.view(q, f);
    const card = [v.main, ...v.sub, ...v.repeat, ...Object.values(v.final)].find(c => c && c.type === type && c.key === String(key));
    if (!card) throw new HttpError(404, '없는 퀘스트이거나 이미 보상을 받았습니다.');
    if (!card.claimable) throw new HttpError(400, card.done ? '이미 보상을 받았습니다.' : '아직 완료하지 않은 퀘스트입니다.');
    const step = type === 'main' ? Q.MAIN[q.main] : null;
    Q.markClaimed(q, type, card.key);
    const got = await R.giveAll(client, userId, card.reward, f.level);
    const after = await facts(client, userId); // 보상으로 연 상자까지 들어간 상태
    if (step) Q.startMain(q, after);
    await save(client, userId, q);
    // 장이 끝났으면 끝 이야기와 다음 장의 첫 이야기를 함께 보냄
    const tale = step && step.last ? Q.story(q).slice(step.chapter, step.chapter + 2) : null;
    return { claimed: { text: card.text, reward: card.reward, title: card.title || null }, ...got, story: tale, quests: Q.view(q, after) };
  });
}

module.exports = { view, story, visit, pass, bump, bumpSoon, claim };
