// routes/skills.js
// 광장 스킬 (game/lobbyskills.js)
//   GET  /api/skills             내 스킬 포인트 · 스킬 레벨
//   POST /api/skills/learn {key} 스킬 1레벨 올리기 (포인트 1)
//   POST /api/skills/buy-point   신화 조각(수집모드)으로 스킬 포인트 1 사기 (100 · 200 · 300 … 조각, 초월 횟수까지 · 최대 10)
//   POST /api/skills/reset       배운 스킬 모두 되돌리기 (무료, 포인트 돌려받음)
// 바꾸면 광장에 있는 내 연결에도 바로 반영합니다 (lib/lobby.js refreshPlayer)

const express = require('express');
const db = require('../db');
const verifyToken = require('../middleware/auth');
const { HttpError, handle, withTransaction } = require('../lib/http');
const S = require('../game/lobbyskills');
const { levelOf } = require('../game/hunt');

const router = express.Router();
router.use(verifyToken);

async function loadUser(runner, userId, lock = false) {
  const r = await runner.query(`SELECT transcend_count, lobby_skills, lobby_sp_bought, hunt_xp FROM users WHERE id = $1${lock ? ' FOR UPDATE' : ''}`, [userId]);
  if (!r.rows[0]) throw new HttpError(404, '사용자를 찾을 수 없습니다.');
  return { ...r.rows[0], huntLevel: levelOf(r.rows[0].hunt_xp).level };
}
async function shardsOf(runner, userId) {
  const r = await runner.query(`SELECT mythic_shards FROM box_claims WHERE user_id::text = $1::text AND mode = 'collection'`, [userId]);
  return r.rows[0] ? Number(r.rows[0].mythic_shards) || 0 : 0;
}
function stateOf(u, shards) {
  return { ...S.skillState(u.lobby_skills, u.transcend_count, u.lobby_sp_bought, u.huntLevel), shards };
}
function refreshLobby(userId) {
  require('../lib/lobby').refreshPlayer(userId).catch(err => console.error('[SKILLS] 광장 반영 실패', err.message));
}

router.get('/', handle('스킬을 불러오지 못했습니다.', async (req) => {
  const u = await loadUser(db, req.user.userId);
  return stateOf(u, await shardsOf(db, req.user.userId));
}));

router.post('/learn', handle('스킬을 배우지 못했습니다.', async (req) => {
  const key = req.body.key;
  if (!S.SKILLS[key]) throw new HttpError(400, '없는 스킬입니다.');
  const result = await withTransaction(async (client) => {
    const u = await loadUser(client, req.user.userId, true);
    const skills = S.normalizeSkills(u.lobby_skills);
    if (skills[key] >= S.SKILLS[key].max) throw new HttpError(400, '이미 최고 레벨입니다.');
    const free = S.totalPoints(u.transcend_count, u.lobby_sp_bought, u.huntLevel) - S.spentPoints(skills);
    if (free < 1) throw new HttpError(400, '스킬 포인트가 없습니다. 초월하거나, 사냥 레벨을 올리거나, 신화 조각으로 포인트를 사십시오.');
    skills[key] += 1;
    await client.query('UPDATE users SET lobby_skills = $2 WHERE id = $1', [req.user.userId, JSON.stringify(skills)]);
    return { u: { ...u, lobby_skills: skills }, level: skills[key], shards: await shardsOf(client, req.user.userId) };
  });
  refreshLobby(req.user.userId);
  return { message: `${S.SKILLS[key].name} ${result.level}레벨!`, ...stateOf(result.u, result.shards) };
}));

router.post('/buy-point', handle('스킬 포인트를 사지 못했습니다.', async (req) => {
  const result = await withTransaction(async (client) => {
    const u = await loadUser(client, req.user.userId, true);
    const bought = Number(u.lobby_sp_bought) || 0;
    if (bought >= S.buyCap(u.transcend_count)) {
      throw new HttpError(400, bought >= S.SP_BUY_MAX
        ? `조각으로는 ${S.SP_BUY_MAX}포인트까지만 살 수 있습니다.`
        : `조각으로는 초월 횟수(${Number(u.transcend_count) || 0}회)만큼만 살 수 있습니다. 초월하면 더 살 수 있습니다.`);
    }
    const cost = S.spBuyCost(bought);
    const upd = await client.query(
      `UPDATE box_claims SET mythic_shards = mythic_shards - $2
       WHERE user_id::text = $1::text AND mode = 'collection' AND mythic_shards >= $2 RETURNING mythic_shards`,
      [req.user.userId, cost]);
    if (!upd.rows[0]) throw new HttpError(400, `신화 조각이 부족합니다. (필요 ${cost} · 수집모드 조각)`);
    await client.query('UPDATE users SET lobby_sp_bought = $2 WHERE id = $1', [req.user.userId, bought + 1]);
    return { u: { ...u, lobby_sp_bought: bought + 1 }, shards: Number(upd.rows[0].mythic_shards), cost };
  });
  return { message: `신화 조각 ${result.cost}개로 스킬 포인트 +1`, ...stateOf(result.u, result.shards) };
}));

router.post('/reset', handle('스킬을 되돌리지 못했습니다.', async (req) => {
  const skills = S.normalizeSkills({});
  await db.query('UPDATE users SET lobby_skills = $2 WHERE id = $1', [req.user.userId, JSON.stringify(skills)]);
  const u = await loadUser(db, req.user.userId);
  refreshLobby(req.user.userId);
  return { message: '스킬을 모두 되돌렸습니다. 포인트를 다시 쓸 수 있습니다.', ...stateOf(u, await shardsOf(db, req.user.userId)) };
}));

module.exports = router;
