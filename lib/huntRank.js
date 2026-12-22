// lib/huntRank.js
// 주간 사냥 랭킹 저장 · 순위 · 보상 (점수 계산은 game/huntrank.js). 점수는 사냥 보상을 저장할 때 함께 저장합니다 (lib/hunt.js grant)
// 순위: 점수가 높은 순, 같으면 그 점수에 먼저 닿은 순

const db = require('../db');
const R = require('../game/huntrank');
const H = require('../game/hunt');
const { weekId, resetsIn } = require('../game/quests');
const rewards = require('./rewards');
const { HttpError, withUserTransaction } = require('./http');

const PAGE_SIZE = 10;
const AHEAD = '(o.score > me.score OR (o.score = me.score AND (o.updated_at < me.updated_at OR (o.updated_at = me.updated_at AND o.user_id < me.user_id))))';

// 이번 주 점수 더하기 (열린 트랜잭션 안에서) → { gain, score, rank }
async function addScore(client, userId, gain, now = Date.now()) {
  if (!(gain > 0)) return null;
  const week = weekId(now);
  const row = (await client.query(
    `INSERT INTO hunt_weekly (week, user_id, score) VALUES ($1, $2, $3)
     ON CONFLICT (week, user_id) DO UPDATE SET score = hunt_weekly.score + EXCLUDED.score, updated_at = NOW() RETURNING score`, [week, userId, gain])).rows[0];
  const ahead = (await client.query('SELECT COUNT(*) AS n FROM hunt_weekly WHERE week = $1 AND score > $2', [week, row.score])).rows[0];
  return { gain, score: Number(row.score), rank: Number(ahead.n) + 1 };
}
// 그 주의 내 점수와 순위 (없으면 null)
async function mine(client, week, userId, lock = false) {
  const me = (await client.query(
    `SELECT me.score, me.claimed, (SELECT COUNT(*) FROM hunt_weekly o WHERE o.week = me.week AND ${AHEAD}) + 1 AS rank
     FROM hunt_weekly me WHERE me.week = $1 AND me.user_id = $2 AND me.score > 0${lock ? ' FOR UPDATE OF me' : ''}`, [week, userId])).rows[0];
  return me ? { rank: Number(me.rank), score: Number(me.score), claimed: me.claimed } : null;
}
async function levelOf(client, userId) {
  const row = (await client.query('SELECT hunt_xp FROM users WHERE id = $1', [userId])).rows[0];
  return H.levelOf(row ? row.hunt_xp : 0).level;
}
// 지난주 내 순위와 보상 (받을 것이 없으면 claimable: false)
async function lastWeekOf(client, userId, level, now = Date.now()) {
  const me = await mine(client, weekId(now) - 1, userId);
  if (!me) return null;
  const enough = me.score >= R.MIN_SCORE;
  return { rank: me.rank, score: me.score, claimed: me.claimed, claimable: enough && !me.claimed, reward: enough ? R.rankReward(me.rank, level) : null };
}
// 랭킹 화면: 이번 주 순위 · 지난주 1~3위 · 내 지난주 보상 · 순위별 보상표
async function board(userId, page = 1, now = Date.now()) {
  const week = weekId(now);
  const offset = (page - 1) * PAGE_SIZE;
  const list = (w, limit, off) => db.query(
    `SELECT h.user_id, u.nickname, h.score FROM hunt_weekly h JOIN users u ON u.id = h.user_id
     WHERE h.week = $1 AND h.score > 0 ORDER BY h.score DESC, h.updated_at, h.user_id LIMIT $2 OFFSET $3`, [w, limit, off]);
  const level = await levelOf(db, userId);
  const [total, rows, top, me, last] = await Promise.all([
    db.query('SELECT COUNT(*) AS n FROM hunt_weekly WHERE week = $1 AND score > 0', [week]),
    list(week, PAGE_SIZE, offset), list(week - 1, 3, 0), mine(db, week, userId), lastWeekOf(db, userId, level, now),
  ]);
  const { collectorTitlesFor } = require('../routes/box'); // 순환 참조를 피하려고 쓸 때 불러옴
  const titles = await collectorTitlesFor(rows.rows.map(r => r.user_id));
  const leaderboard = rows.rows.map((r, i) => ({ rank: offset + i + 1, nickname: r.nickname, score: Number(r.score), title: titles[r.user_id], isMe: r.user_id === userId }));
  const totalPlayers = Number(total.rows[0].n);
  return {
    type: 'hunt', leaderboard, page, pageSize: PAGE_SIZE, totalPlayers, totalPages: Math.max(1, Math.ceil(totalPlayers / PAGE_SIZE)),
    myRank: leaderboard.find(r => r.isMe) || (me ? { rank: me.rank, score: me.score, isMe: true, outsideCurrentPage: true } : null),
    endsInMs: resetsIn(now).week, minScore: R.MIN_SCORE, rewards: R.rewardTable(level),
    lastTop: top.rows.map((r, i) => ({ rank: i + 1, nickname: r.nickname, score: Number(r.score), isMe: r.user_id === userId })), lastWeek: last,
  };
}
// 지난주 순위 보상 받기
async function claim(userId, now = Date.now()) {
  return withUserTransaction(userId, async (client) => {
    const week = weekId(now) - 1;
    const me = await mine(client, week, userId, true);
    if (!me || me.score < R.MIN_SCORE) throw new HttpError(400, '지난주에 받을 순위 보상이 없습니다.');
    if (me.claimed) throw new HttpError(400, '지난주 순위 보상을 이미 받았습니다.');
    await client.query('UPDATE hunt_weekly SET claimed = TRUE WHERE week = $1 AND user_id = $2', [week, userId]);
    const level = await levelOf(client, userId);
    const reward = R.rankReward(me.rank, level);
    return { rank: me.rank, reward, ...await rewards.giveAll(client, userId, reward, level) };
  });
}
// 지난주 1위 (광장 이름표 "사냥왕"). 한 주 동안 바뀌지 않으므로 찾으면 기억해 둠
let king = { week: 0, id: null };
async function lastKing(now = Date.now()) {
  const week = weekId(now) - 1;
  if (king.week !== week || !king.id) {
    const row = (await db.query('SELECT user_id FROM hunt_weekly WHERE week = $1 AND score >= $2 ORDER BY score DESC, updated_at, user_id LIMIT 1', [week, R.MIN_SCORE])).rows[0];
    king = { week, id: row ? row.user_id : null };
  }
  return king.id;
}

module.exports = { addScore, board, claim, lastWeekOf, levelOf, lastKing };
