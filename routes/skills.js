// routes/skills.js
// 스킬 (game/lobbyskills.js) · 숙련 (game/mastery.js)
//   GET  /api/skills             내 스킬 포인트 · 스킬 레벨 · 숙련 레벨
//   POST /api/skills/learn {key} 스킬 1레벨 올리기 (5단계까지 1점, 6단계부터 2~6점)
//   POST /api/skills/buy-point   신화 조각으로 스킬 포인트 1 사기 (100 · 200 · 300 … 조각, 초월 횟수까지 · 최대 10)
//   POST /api/skills/reset       배운 스킬 모두 되돌리기 (무료, 포인트 돌려받음)
//   POST /api/skills/mastery {key, n}  숙련 포인트 n점(기본 1) 쓰기 (atk 공격력 · reward 사냥 보상 · speed 이동 속도)
//   POST /api/skills/mastery-reset     숙련 포인트 모두 되돌리기 (무료)
// 바꾸면 광장에 있는 내 연결에도 바로 반영합니다 (lib/lobby.js refreshPlayer)

const express = require('express');
const db = require('../db');
const verifyToken = require('../middleware/auth');
const { HttpError, handle, withTransaction } = require('../lib/http');
const S = require('../game/lobbyskills');
const M = require('../game/mastery');

const router = express.Router();
router.use(verifyToken);

async function loadUser(runner, userId, lock = false) {
  const r = await runner.query(`SELECT transcend_count, lobby_skills, lobby_sp_bought, hunt_xp, hunt_mastery FROM users WHERE id = $1${lock ? ' FOR UPDATE' : ''}`, [userId]);
  if (!r.rows[0]) throw new HttpError(404, '사용자를 찾을 수 없습니다.');
  const p = M.progressOf(r.rows[0].hunt_xp);
  return { ...r.rows[0], huntLevel: p.level, masteryPoints: p.mastery ? M.skillPoints(p.mastery.level) : 0 };
}
async function shardsOf(runner, userId) {
  const r = await runner.query(`SELECT mythic_shards FROM box_claims WHERE user_id::text = $1::text AND mode = 'collection'`, [userId]);
  return r.rows[0] ? Number(r.rows[0].mythic_shards) || 0 : 0;
}
function stateOf(u, shards) {
  return { ...S.skillState(u.lobby_skills, u.transcend_count, u.lobby_sp_bought, u.huntLevel, u.masteryPoints), shards, mastery: M.view(u.hunt_xp, u.hunt_mastery) };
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
  if (!S.SKILL_KEYS.includes(key)) throw new HttpError(400, '없는 스킬입니다.');
  const result = await withTransaction(async (client) => {
    const u = await loadUser(client, req.user.userId, true);
    const skills = S.normalizeSkills(u.lobby_skills);
    if (skills[key] >= S.SKILLS[key].max) throw new HttpError(400, '이미 최고 레벨입니다.');
    const free = S.totalPoints(u.transcend_count, u.lobby_sp_bought, u.huntLevel, u.masteryPoints) - S.spentPoints(skills);
    if (free < 1) throw new HttpError(400, '스킬 포인트가 없습니다. 초월하거나, 사냥 레벨을 올리거나, 신화 조각으로 포인트를 사십시오.');
    const cost = S.learnCost(skills[key]);
    if (free < cost) throw new HttpError(400, `스킬 포인트가 ${cost}점 필요합니다. (남은 포인트 ${free}점)`);
    skills[key] += 1;
    await client.query('UPDATE users SET lobby_skills = $2 WHERE id = $1', [req.user.userId, JSON.stringify(skills)]);
    return { u: { ...u, lobby_skills: skills }, level: skills[key], shards: await shardsOf(client, req.user.userId) };
  });
  refreshLobby(req.user.userId);
  const top = S.isTop(result.level) ? ` ${S.SKILL_TOP[key]}.` : '';
  return { message: `${S.SKILLS[key].name} ${result.level}레벨!${top}`, ...stateOf(result.u, result.shards) };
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
    if (!upd.rows[0]) throw new HttpError(400, `신화 조각이 부족합니다. (필요 ${cost})`);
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

// ── 숙련 포인트 (사냥 레벨 50 뒤, 숙련 레벨마다 1점) ──
router.post('/mastery', handle('숙련 포인트를 쓰지 못했습니다.', async (req) => {
  const { key } = req.body;
  if (!M.PERK_KEYS.includes(key)) throw new HttpError(400, '없는 숙련입니다.');
  const result = await withTransaction(async (client) => {
    const u = await loadUser(client, req.user.userId, true);
    const used = M.normalize(u.hunt_mastery);
    const { max, name } = M.PERKS[key];
    const free = M.levelOf(u.hunt_xp) - M.spentOf(used);
    if (max !== null && used[key] >= max) throw new HttpError(400, `${name}: 이미 끝까지 올렸습니다.`);
    if (free < 1) throw new HttpError(400, '숙련 포인트가 없습니다. 사냥 레벨 50부터 사냥 경험치로 숙련 레벨이 오릅니다.');
    const n = Math.min(free, max === null ? Infinity : max - used[key], Math.max(1, Math.floor(Number(req.body.n)) || 1));
    used[key] += n;
    await client.query('UPDATE users SET hunt_mastery = $2 WHERE id = $1', [req.user.userId, JSON.stringify(used)]);
    return { u: { ...u, hunt_mastery: used }, total: used[key] * M.PERKS[key].per, shards: await shardsOf(client, req.user.userId) };
  });
  refreshLobby(req.user.userId);
  return { message: `${M.PERKS[key].name} +${result.total}%`, ...stateOf(result.u, result.shards) };
}));

router.post('/mastery-reset', handle('숙련 포인트를 되돌리지 못했습니다.', async (req) => {
  await db.query(`UPDATE users SET hunt_mastery = '{}'::jsonb WHERE id = $1`, [req.user.userId]);
  const u = await loadUser(db, req.user.userId);
  refreshLobby(req.user.userId);
  return { message: '숙련 포인트를 모두 되돌렸습니다. 다시 쓸 수 있습니다.', ...stateOf(u, await shardsOf(db, req.user.userId)) };
}));

module.exports = router;
