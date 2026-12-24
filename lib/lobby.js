// lib/lobby.js
// 광장(대기실): 로그인한 사람끼리 넓은 지형 위를 상자 캐릭터로 돌아다니며 짧게 채팅합니다.
// - WebSocket 주소: wss://<서버>/lobby?token=<로그인 토큰>
// - 방은 1~ROOM_COUNT번. 들어오면 1번방부터 자리가 있는 방에 자동으로 들어갑니다.
//   모든 방이 차 있으면 연결은 유지한 채 방 목록만 받고, 자리가 나면 목록에서 골라 들어갑니다.
//   방마다 사람·채팅·황금 상자가 따로입니다.
// - 상태는 서버 메모리에만 둡니다. (DB에 저장하지 않음, 서버가 재시작되면 비워짐 · Render 서버 한 대 기준)
// - 위치는 0~1 비율로 주고받습니다. 지형 크기(WORLD_W × WORLD_H)는 화면(public/app.js)과 같아야 합니다.
// - 걷는 속도도 화면과 같아서, 서버가 "지금 어디쯤 걷고 있는지"를 계산할 수 있습니다. (황금 상자 거리 판정)
//
// [황금 상자] 접속자가 있으면 3~6분마다 지형 어딘가에 황금 상자가 나타나 70초 동안 돌아다닙니다.
//   가까이 가서 톡톡 두드리면(여럿이 같이 두드려도 됨) 열리고, 두드린 사람 모두 보상을 받습니다.
//   보상: 분당 수입 × 15분 골드(최소 3,000G) · 신화 조각 +5
//   거리와 두드린 횟수는 서버가 판정합니다.
//
// 받는 메시지(화면 → 서버)
//   { t: 'move', x, y }   이동할 자리      { t: 'chat', text }   채팅      { t: 'gtap' }   황금 상자 두드리기
//   { t: 'room', no }     그 방으로 옮기기 (가득 차 있으면 notice)
//   { t: 'report', cid }  채팅 신고 (서버가 가진 채팅 기록에서 찾아 저장)   { t: 'report', id }  같은 방 사용자 신고
// 보내는 메시지(서버 → 화면)
//   { t: 'rooms', rooms: [{ no, count, max }], current, hunt }   방 목록 (인원이 바뀌면 다시 보냄). hunt = 지금 들어갈 수 있는 사냥방 수
//   { t: 'allfull' }                             모든 방이 가득 참 (목록 화면에서 대기)
//   { t: 'init', room, me, players, chats, golden }   방에 들어간 직후 그 방의 전체 상태
//   { t: 'join', p } / { t: 'leave', id } / { t: 'update', p } / { t: 'move', id, x, y, dur }
//   { t: 'chat', c } / { t: 'notice', text } / { t: 'questdirty' }   퀘스트를 다시 받을 때
//   { t: 'gspawn', g } / { t: 'gmove', x, y, dur } / { t: 'ghit', by, hp } / { t: 'gfar' }
//   { t: 'gopen', by: [id...] } / { t: 'ggone' } / { t: 'greward', gold, shards }
//
// [거대 황금 상자 레이드] 8~12분마다(빈 방에 처음 들어오면 1~2분 뒤) 분수 광장에 나타나 90초 동안 버팁니다. 방 사람들이 함께 두드려 체력을 깎고,
//   체력이 60%·25% 아래로 내려가면 섬 다른 곳으로 도망갑니다. 두드릴 때 12% 확률로 치명타(피해 2배).
//   미믹(작은 상자) 3~6마리가 둘레를 빠르게 돌아다니고, 살아 있는 동안 거대 상자는 피해 절반. 스킬(game/lobbyskills.js)로 상대.
//   성공하면 RAID_MIN_TAPS번 이상 두드린 사람 모두 보상 (참가자 1명 늘 때마다 +10%, 최대 2배) · 피해 1등(MVP)은 조각 추가.
//   받는 메시지 rtap · mtap{id} · skill{key} / 보내는 메시지 rspawn · rhit · mhit · mdead · mmove · freeze · skillfx · skillok · rmove · rend · rreward
// [초월 사냥 혜택] 초월 횟수만큼 이동 속도·두드리는 사거리·한 번에 주는 피해가 늘어납니다. (huntPerks)

const { WebSocketServer } = require('ws');
const { activeEventKey } = require('../game/events');
const LS = require('../game/lobbyskills');
const E = require('../game/extra');
const M = require('../game/mastery');
const quests = require('./quests');
const { depthTag } = require('../game/quests');
const huntRank = require('./huntRank');
const hunt = require('./hunt'); // 사냥방 지형 크기는 광장(WORLD_W × WORLD_H)과 같아야 함
const db = require('../db');
const { verifyLoginToken } = require('./token');
const { withUserTransaction, describeError } = require('./http');
const store = require('../game/store');
const moderation = require('./moderation');
const { cleanText } = require('./text');
const { realIp, ipKey } = require('./rateLimit');

const ROOM_COUNT = 9;
const ROOM_CAPACITY = Number(process.env.LOBBY_ROOM_CAPACITY) || 20; // 환경변수는 로컬 시험용
const MAX_SOCKETS = ROOM_COUNT * ROOM_CAPACITY + 60; // 방이 다 찼을 때 목록에서 기다리는 연결까지
const MAX_SOCKETS_PER_IP = 40;                       // 한 곳에서 계정을 여러 개 만들어 자리를 다 차지하지 못하게 (같은 와이파이 · 통신사 망을 생각해 넉넉하게)
const ROOMS_BROADCAST_MS = 1000;                     // 방 인원 목록은 1초에 한 번까지만 알림
const CHAT_MAX_LENGTH = 60;
const CHAT_HISTORY = 30;
const CHAT_GAP_MS = 1500;        // 채팅은 1.5초에 한 번
const MOVE_GAP_MS = 120;         // 이동은 0.12초에 한 번
const PING_INTERVAL_MS = 30000;  // 끊긴 연결 정리 (응답 없는 연결은 다음 확인 때 닫음)
const MAX_MESSAGE_BYTES = 512;
const MAX_MSGS_PER_SEC = 60; // 걷기(조이스틱 0.12초 간격) · 두드리기 · 스킬을 다 합쳐도 사람은 초당 20개 남짓

// 신고: 하루 동안 서로 다른 MUTE_REPORTERS명 이상에게 신고받으면 광장 채팅을 막습니다.
// 만든 지 하루가 안 된 계정의 신고는 세지 않습니다. (lib/moderation.js trustedReporter)
const MUTE_REPORTERS = 3;
const MUTE_WINDOW = '24 hours';
const MUTE_CACHE_MS = 60 * 1000;     // 채팅마다 DB를 보지 않도록 1분 동안 결과를 기억
const REPORT_GAP_MS = 3000;
const REPORTS_PER_TARGET = 5;        // 한 사람이 같은 사람을 하루에 신고할 수 있는 횟수
const REPORTS_PER_DAY = 30;          // 한 사람이 하루에 신고할 수 있는 횟수

// 지형 크기와 걷는 속도 (public/app.js 의 LOBBY_WORLD_W / H, LOBBY_WALK_PX_PER_SEC 와 같아야 함)
const WORLD_W = 1500;
const WORLD_H = 1100;
const WALK_PX_PER_SEC = 160;
// 걸어 다닐 수 있는 섬 안쪽 (비율)
const WALK_MIN_X = 0.05, WALK_MAX_X = 0.95, WALK_MIN_Y = 0.07, WALK_MAX_Y = 0.95;

// 황금 상자
// LOBBY_GOLDEN_GAP_MS 환경변수가 있으면 그 간격으로 (로컬 시험용, 운영에서는 넣지 마세요)
const GOLDEN_TEST_GAP_MS = Number(process.env.LOBBY_GOLDEN_GAP_MS) || 0;
const GOLDEN_MIN_GAP_MS = GOLDEN_TEST_GAP_MS || 3 * 60 * 1000;
const GOLDEN_MAX_GAP_MS = GOLDEN_TEST_GAP_MS || 6 * 60 * 1000;
const GOLDEN_LIFE_MS = 70 * 1000;
// 빈 방에 처음 들어오면 혼자라도 금방 맛볼 수 있게 첫 황금 상자 · 첫 레이드를 빨리 띄웁니다
const GOLDEN_FIRST_MIN_MS = GOLDEN_TEST_GAP_MS || 15 * 1000;
const GOLDEN_FIRST_MAX_MS = GOLDEN_TEST_GAP_MS || 30 * 1000;
const GOLDEN_HP = 8;                    // 두드려야 하는 횟수 (같이 두드리면 빨리 열림)
const GOLDEN_SMASH_HITS = 3;            // 강타 한 번 = 황금 상자 3번 두드린 만큼 (2026-12-04, 레이드가 없을 때도 강타를 쓸 수 있게)
const GOLDEN_STEP_MS = 3500;            // 이 간격마다 다음 자리로 걸어감
const GOLDEN_SPEED_PX_PER_SEC = 60;     // 사람보다 느리게 (따라잡을 수 있게)
const GOLDEN_WANDER_PX = 220;
const GOLDEN_TAP_RANGE_PX = 150;        // 이 거리 안에서만 두드릴 수 있음 (지연을 감안해 화면보다 조금 넉넉하게)
const GOLDEN_TAP_GAP_MS = 120;
const GOLDEN_GOLD_MINUTES = 15;
const GOLDEN_GOLD_MIN = 3000;
const GOLDEN_SHARDS = 5;

// 거대 황금 상자 레이드 (LOBBY_RAID_GAP_MS 환경변수는 로컬 시험용)
const RAID_TEST_GAP_MS = Number(process.env.LOBBY_RAID_GAP_MS) || 0;
const RAID_FIRST_MIN_MS = RAID_TEST_GAP_MS || 60 * 1000;   // 빈 방에 누가 들어오고 첫 레이드까지 (혼자여도 맛볼 수 있게)
const RAID_FIRST_MAX_MS = RAID_TEST_GAP_MS || 120 * 1000;
const RAID_MIN_GAP_MS = RAID_TEST_GAP_MS || 8 * 60 * 1000;
const RAID_MAX_GAP_MS = RAID_TEST_GAP_MS || 12 * 60 * 1000;
const RAID_LIFE_MS = Number(process.env.LOBBY_RAID_LIFE_MS) || 90 * 1000; // 환경변수는 로컬 시험용
const RAID_HP_BASE = 30;
const RAID_HP_PER_PLAYER = 25;          // 방 인원이 많을수록 체력이 큼
const RAID_JUMPS = [0.6, 0.25];         // 체력이 이 비율 아래로 내려가면 도망
const RAID_JUMP_MS = 900;
const RAID_RANGE_BONUS_PX = 60;         // 큰 상자라 조금 멀리서도 닿음
const RAID_TAP_GAP_MS = 150;
const RAID_CRIT_CHANCE = 0.12;
const RAID_MIN_TAPS = 3;
// 미믹: 레이드 때 거대 상자 둘레를 빠르게 돌아다니는 작은 상자들. 살아 있는 동안 거대 상자는 피해를 절반만 받음
// → 회오리(범위)·얼음 결박(멈춤) 스킬이 쓸모 있게. 미믹을 잡은 피해도 레이드 피해로 셈
const MINION_BASE = 3;                  // 3마리 + 방 인원 2명마다 1마리 (최대 6)
const MINION_MAX = 6;
const MINION_HP_BASE = 4;
const MINION_HP_PER_PLAYER = 1;
const MINION_SPEED_PX_PER_SEC = 150;    // 사람 기본 걸음(160)과 비슷하게 빠름
const MINION_STEP_MS = 1300;            // 이 간격마다 새 자리로
const MINION_WANDER_PX = 230;           // 거대 상자 둘레 이만큼 안에서
const RAID_GUARD_FACTOR = 0.5;          // 미믹이 남아 있으면 거대 상자 피해 ×0.5                // 이만큼은 두드려야 보상 (지나가다 한 번 누르고 받는 것 방지)
const RAID_GOLD_MINUTES = 20;
const RAID_GOLD_MIN = 5000;
const RAID_PARTY_BONUS = 0.1;           // 참가자 1명 늘 때마다 보상 +10%
const RAID_PARTY_BONUS_MAX = 1;         // 최대 +100% (2배)
const RAID_SHARDS = 8;
const RAID_MVP_SHARDS = 7;

// 초월 사냥 혜택: 초월 횟수 t 에 따라
function huntPerks(t) {
  const n = Math.max(0, Number(t) || 0);
  return {
    speedPct: Math.min(60, n * 3),             // 이동 속도 +3%씩 (최대 +60%)
    rangePx: Math.min(200, n * 10),            // 두드리는 사거리 +10씩 (최대 +200)
    damage: 1 + Math.min(4, Math.floor(n / 5)), // 한 번 두드릴 때 피해 (초월 5회마다 +1, 최대 5)
  };
}
function walkSpeedOf(info) {
  const haste = info.skills ? LS.hasteSpeedPct(info.skills.haste) : 0; // 스킬 "질주"
  return WALK_PX_PER_SEC * (100 + huntPerks(info.transcend).speedPct + haste + (info.speedPct || 0)) / 100; // speedPct = 장화 추가 능력 + 숙련 (광장 · 사냥방 모두)
}
// 화면에 보낼 사냥 정보: 초월 혜택 + 배운 스킬 (대기시간·범위·배율)
function perksOf(info) {
  const sk = info.skills || LS.normalizeSkills({});
  return {
    ...huntPerks(info.transcend), baseRangePx: GOLDEN_TAP_RANGE_PX, raidRangeBonusPx: RAID_RANGE_BONUS_PX,
    skills: {
      smash: { lv: sk.smash, cooldownMs: LS.SKILLS.smash.cooldownMs, mult: LS.smashMult(sk.smash), rangeBonusPx: LS.SKILLS.smash.rangeBonusPx },
      whirl: { lv: sk.whirl, cooldownMs: LS.SKILLS.whirl.cooldownMs, mult: LS.whirlMult(sk.whirl), radiusPx: LS.whirlRadiusPx(sk.whirl) },
      freeze: { lv: sk.freeze, cooldownMs: LS.SKILLS.freeze.cooldownMs, radiusPx: LS.SKILLS.freeze.radiusPx, durMs: LS.freezeMs(sk.freeze) },
      haste: { lv: sk.haste },
    },
  };
}

// 방: { no, players: Map(userId → entry), chats: [], golden, goldenSpawnTimer, raid, raidSpawnTimer }
const rooms = Array.from({ length: ROOM_COUNT }, (_, i) => ({
  no: i + 1, players: new Map(), chats: [], golden: null, goldenSpawnTimer: null, raid: null, raidSpawnTimer: null,
}));
const sockets = new Map();   // userId → entry { ws, info, room(방 객체 또는 null) }
let wss = null;
let goldenSeq = 0;
let raidSeq = 0;
// 마지막으로 어느 방에든 황금 상자 · 레이드가 나온 시각. 빠른 첫 등장은 한동안 아무 데도 안 나왔을 때만
// (빈 방을 들락날락하며 상자를 계속 부르지 못하게)
let lastGoldenSpawnAt = 0;
let lastRaidSpawnAt = 0;
let chatSeq = 0;
let roomsTimer = null;
const muteCache = new Map(); // userId → { muted, at }

function send(ws, data) {
  if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(data));
}
function broadcast(room, data, exceptId = null) {
  const text = JSON.stringify(data);
  for (const [id, p] of room.players) {
    if (id !== exceptId && p.ws.readyState === p.ws.OPEN) p.ws.send(text);
  }
}
function roomList() {
  return rooms.map(r => ({ no: r.no, count: r.players.size, max: ROOM_CAPACITY }));
}
function sendRooms(entry) {
  send(entry.ws, { t: 'rooms', rooms: roomList(), current: entry.room ? entry.room.no : null, hunt: hunt.openCount() });
}
// 방 인원이 바뀌면 모두에게 목록을 다시 보냅니다. (1초에 한 번으로 묶어서) 사냥방에 드나들 때도 광장 인원이 함께 바뀌므로 사냥방 수도 새로 갑니다
function scheduleRoomsBroadcast() {
  if (roomsTimer) return;
  roomsTimer = setTimeout(() => {
    roomsTimer = null;
    for (const entry of sockets.values()) sendRooms(entry);
  }, ROOMS_BROADCAST_MS);
}
function firstOpenRoom() {
  return rooms.find(r => r.players.size < ROOM_CAPACITY) || null;
}
const clamp = (v, min, max) => Math.min(max, Math.max(min, Number(v) || 0));
const rand = (min, max) => min + Math.random() * (max - min);

// 움직임 { x0, y0, x1, y1, t0, dur } 에서 지금 위치 (비율)
function posAt(m, now = Date.now()) {
  if (!m.dur) return { x: m.x1, y: m.y1 };
  const k = Math.min(1, Math.max(0, (now - m.t0) / m.dur));
  return { x: m.x0 + (m.x1 - m.x0) * k, y: m.y0 + (m.y1 - m.y0) * k };
}
function distPx(a, b) {
  return Math.hypot((a.x - b.x) * WORLD_W, (a.y - b.y) * WORLD_H);
}
// 지금 자리에서 (x, y)로 걸어가는 움직임을 시작합니다. 반환: 걸리는 시간(ms)
function startWalk(m, x, y, speedPxPerSec, now = Date.now()) {
  const cur = posAt(m, now);
  const dur = Math.round(distPx(cur, { x, y }) / speedPxPerSec * 1000);
  Object.assign(m, { x0: cur.x, y0: cur.y, x1: x, y1: y, t0: now, dur });
  return dur;
}

// 이름 옆 표시 정보: 닉네임 · 초월 횟수 · 수집가 칭호
async function loadProfile(userId) {
  const result = await db.query(`SELECT nickname, transcend_count, lobby_skills, hunt_extra, hunt_mastery, quests->'fin'->>'main' AS guardian,
    quests->'sub'->>'depth' AS depth FROM users WHERE id = $1`, [userId]);
  const u = result.rows[0];
  if (!u) return null;
  // routes/box.js 가 이 파일을 불러오므로, 순환 참조를 피하려고 쓸 때 불러옵니다.
  const { collectorTitlesFor } = require('../routes/box');
  const titles = await collectorTitlesFor([userId]);
  // 이름표: 지난주 사냥 랭킹 1위 · 메인 이야기를 모두 끝낸 사람 · 레벨 50 던전 깊은 층 (둘 중 높은 것 하나)
  const tags = [(await huntRank.lastKing()) === userId && 'king', u.guardian === 'true' && 'guardian', depthTag(u.depth)].filter(Boolean);
  return {
    tags,
    nickname: u.nickname,
    transcend: Number(u.transcend_count) || 0,
    skills: LS.normalizeSkills(u.lobby_skills),
    speedPct: E.totals(u.hunt_extra).speed + M.totals(u.hunt_mastery).speed,
    title: titles[userId] ? { emoji: titles[userId].emoji, name: titles[userId].name } : null,
  };
}

// 화면에 보내는 사람 정보. 걷는 중이면 지금 위치에서 남은 길을 이어 걷도록 보냅니다.
function publicInfo(info, now = Date.now()) {
  const cur = posAt(info.motion, now);
  const left = Math.max(0, info.motion.t0 + info.motion.dur - now);
  return {
    id: info.id, nickname: info.nickname, transcend: info.transcend, title: info.title, tags: info.tags,
    x: cur.x, y: cur.y, tx: info.motion.x1, ty: info.motion.y1, dur: left, speed: walkSpeedOf(info),
  };
}

function goldenPublic(golden, now = Date.now()) {
  if (!golden) return null;
  const cur = posAt(golden.motion, now);
  return {
    id: golden.id, x: cur.x, y: cur.y, tx: golden.motion.x1, ty: golden.motion.y1,
    dur: Math.max(0, golden.motion.t0 + golden.motion.dur - now),
    hp: golden.hp, maxHp: GOLDEN_HP, endsInMs: Math.max(0, golden.endsAt - now),
  };
}

// -------------------------------
// 황금 상자
// -------------------------------
function scheduleGolden(room, first = false) {
  clearTimeout(room.goldenSpawnTimer);
  const gap = first ? rand(GOLDEN_FIRST_MIN_MS, GOLDEN_FIRST_MAX_MS) : rand(GOLDEN_MIN_GAP_MS, GOLDEN_MAX_GAP_MS);
  room.goldenSpawnTimer = setTimeout(() => spawnGolden(room), gap);
}
function spawnGolden(room) {
  room.goldenSpawnTimer = null;
  if (room.golden) return;
  if (room.players.size === 0) return; // 빈 방에는 띄우지 않음 (누가 들어오면 다시 예약)
  if (room.raid) { scheduleGolden(room); return; } // 레이드 중에는 작은 상자를 띄우지 않음
  const x = rand(0.12, 0.88);
  const y = rand(0.15, 0.88);
  const now = Date.now();
  lastGoldenSpawnAt = now;
  const golden = room.golden = {
    id: ++goldenSeq,
    motion: { x0: x, y0: y, x1: x, y1: y, t0: now, dur: 0 },
    hp: GOLDEN_HP,
    tappers: new Set(),
    lastTapAt: new Map(),
    endsAt: now + GOLDEN_LIFE_MS,
  };
  golden.stepTimer = setInterval(() => wanderGolden(room), GOLDEN_STEP_MS);
  golden.endTimer = setTimeout(() => endGolden(room, 'gone'), GOLDEN_LIFE_MS);
  broadcast(room, { t: 'gspawn', g: goldenPublic(golden, now) });
}
function wanderGolden(room) {
  const golden = room.golden;
  if (!golden) return;
  const cur = posAt(golden.motion);
  const angle = Math.random() * Math.PI * 2;
  const reach = rand(GOLDEN_WANDER_PX * 0.4, GOLDEN_WANDER_PX);
  const x = clamp(cur.x + Math.cos(angle) * reach / WORLD_W, 0.1, 0.9);
  const y = clamp(cur.y + Math.sin(angle) * reach / WORLD_H, 0.13, 0.9);
  const dur = startWalk(golden.motion, x, y, GOLDEN_SPEED_PX_PER_SEC);
  broadcast(room, { t: 'gmove', x, y, dur });
}
function endGolden(room, reason) {
  const box = room.golden;
  if (!box) return;
  room.golden = null;
  clearInterval(box.stepTimer);
  clearTimeout(box.endTimer);
  if (reason === 'open') {
    const winners = [...box.tappers];
    broadcast(room, { t: 'gopen', by: winners });
    for (const userId of winners) {
      grantGolden(userId)
        .then(async (reward) => {
          const entry = sockets.get(userId); // 그 사이 방을 옮겼어도 보상 알림은 받음
          if (reward) await quests.bumpSoon(userId, { golden: 1 }); // 퀘스트 횟수
          if (reward && entry) send(entry.ws, { t: 'greward', ...reward });
        })
        .catch(err => console.error(`[LOBBY] 황금 상자 보상 실패 user=${userId} · ${describeError(err)}`));
    }
  } else {
    broadcast(room, { t: 'ggone' });
  }
  if (room.players.size > 0) scheduleGolden(room);
}
function tapGolden(room, userId, info) {
  const golden = room.golden;
  if (!golden) return;
  const now = Date.now();
  if (now - (golden.lastTapAt.get(userId) || 0) < GOLDEN_TAP_GAP_MS) return;
  golden.lastTapAt.set(userId, now);
  if (distPx(posAt(info.motion, now), posAt(golden.motion, now)) > GOLDEN_TAP_RANGE_PX + huntPerks(info.transcend).rangePx) {
    const entry = sockets.get(userId);
    if (entry) send(entry.ws, { t: 'gfar' });
    return;
  }
  golden.tappers.add(userId);
  golden.hp -= 1;
  broadcast(room, { t: 'ghit', by: userId, hp: golden.hp });
  if (golden.hp <= 0) endGolden(room, 'open');
}

// 두드린 사람의 세이브에 보상을 넣습니다.
function grantGolden(userId) {
  return grantReward(userId, { minutes: GOLDEN_GOLD_MINUTES, minGold: GOLDEN_GOLD_MIN, shards: GOLDEN_SHARDS, golden: true });
}
// 골드 = max(minGold, 분당 수입 × minutes) × multiplier · 신화 조각도
// golden: 황금 상자면 오늘의 미션 "황금 상자 열기"와 업적에도 셈 (첫 화면이 광장이라 상자방 것만 세면 채우기 어려움, 2026-12-23)
async function grantReward(userId, { minutes, minGold, shards, multiplier = 1, golden = false }) {
  return withUserTransaction(userId, async (client) => {
    const mode = await store.getActiveMode(client, userId);
    const save = await store.settle(client, userId, mode);
    if (!save) return null;
    const gold = Math.floor(Math.max(minGold, save.income.perMinuteIncome * minutes) * multiplier);
    const fields = {
      total_treasure: save.claim.total_treasure + gold,
      run_gold_earned: Number(save.claim.run_gold_earned) + gold,
      mythic_shards: (Number(save.claim.mythic_shards) || 0) + shards,
    };
    await store.updateClaim(client, userId, mode, fields);
    if (golden) {
      await store.saveStats(client, userId, mode, save.claim, { golden: 1 });
      await store.bumpMission(client, userId, mode, save.claim, save.day, 'golden');
    }
    return { gold, shards, mode, totalTreasure: fields.total_treasure };
  });
}

// -------------------------------
// 거대 황금 상자 레이드
// -------------------------------
function raidPublic(raid, now = Date.now()) {
  if (!raid) return null;
  const cur = posAt(raid.motion, now);
  return {
    id: raid.id, x: cur.x, y: cur.y, tx: raid.motion.x1, ty: raid.motion.y1,
    dur: Math.max(0, raid.motion.t0 + raid.motion.dur - now),
    hp: raid.hp, maxHp: raid.maxHp, endsInMs: Math.max(0, raid.endsAt - now), party: raid.damage.size,
    frozenMs: Math.max(0, (raid.frozenUntil || 0) - now),
    minions: raid.minions.map(m => minionPublic(m, now)),
  };
}
function minionPublic(m, now = Date.now()) {
  const cur = posAt(m.motion, now);
  return { id: m.id, x: cur.x, y: cur.y, tx: m.motion.x1, ty: m.motion.y1, dur: Math.max(0, m.motion.t0 + m.motion.dur - now),
    hp: m.hp, maxHp: m.maxHp, frozenMs: Math.max(0, (m.frozenUntil || 0) - now) };
}
// 미믹이 거대 상자 둘레의 새 자리로 (얼어 있으면 그대로)
function wanderMinions(room) {
  const raid = room.raid;
  if (!raid) return;
  const now = Date.now();
  const boss = posAt(raid.motion, now);
  for (const m of raid.minions) {
    if ((m.frozenUntil || 0) > now) continue;
    const angle = Math.random() * Math.PI * 2;
    const reach = rand(60, MINION_WANDER_PX);
    const x = clamp(boss.x + Math.cos(angle) * reach / WORLD_W, WALK_MIN_X, WALK_MAX_X);
    const y = clamp(boss.y + Math.sin(angle) * reach / WORLD_H, WALK_MIN_Y, WALK_MAX_Y);
    const dur = startWalk(m.motion, x, y, MINION_SPEED_PX_PER_SEC, now);
    broadcast(room, { t: 'mmove', id: m.id, x, y, dur });
  }
}
function scheduleRaid(room, first = false) {
  clearTimeout(room.raidSpawnTimer);
  const rush = activeEventKey() === 'raidRush' ? 0.5 : 1; // 주간 이벤트 "레이드 러시": 2배 자주
  const gap = (first ? rand(RAID_FIRST_MIN_MS, RAID_FIRST_MAX_MS) : rand(RAID_MIN_GAP_MS, RAID_MAX_GAP_MS)) * rush;
  room.raidSpawnTimer = setTimeout(() => spawnRaid(room), gap);
}
function spawnRaid(room) {
  room.raidSpawnTimer = null;
  if (room.raid || room.players.size === 0) return;
  const now = Date.now();
  const x = 0.5, y = 0.4; // 분수 광장 위쪽
  lastRaidSpawnAt = now;
  const maxHp = RAID_HP_BASE + RAID_HP_PER_PLAYER * room.players.size;
  const raid = room.raid = {
    id: ++raidSeq,
    motion: { x0: x, y0: y, x1: x, y1: y, t0: now, dur: 0 },
    hp: maxHp, maxHp,
    damage: new Map(),   // userId → 준 피해
    taps: new Map(),     // userId → 두드린 횟수
    lastTapAt: new Map(),
    jumpsDone: 0,
    endsAt: now + RAID_LIFE_MS,
    minions: [],
    frozenUntil: 0,
  };
  const minionCount = Math.min(MINION_MAX, MINION_BASE + Math.floor(room.players.size / 2));
  const minionHp = MINION_HP_BASE + MINION_HP_PER_PLAYER * room.players.size;
  for (let i = 0; i < minionCount; i++) {
    const a = (i / minionCount) * Math.PI * 2;
    const mx = clamp(x + Math.cos(a) * 110 / WORLD_W, WALK_MIN_X, WALK_MAX_X);
    const my = clamp(y + Math.sin(a) * 110 / WORLD_H, WALK_MIN_Y, WALK_MAX_Y);
    raid.minions.push({ id: i + 1, hp: minionHp, maxHp: minionHp, frozenUntil: 0, motion: { x0: mx, y0: my, x1: mx, y1: my, t0: now, dur: 0 } });
  }
  raid.minionTimer = setInterval(() => wanderMinions(room), MINION_STEP_MS);
  raid.endTimer = setTimeout(() => endRaid(room, false), RAID_LIFE_MS);
  broadcast(room, { t: 'rspawn', r: raidPublic(raid, now) });
  // 광장에 없는 사람에게 푸시 알림 (레이드 알림을 켠 기기, 2시간에 한 번 · 밤에는 안 보냄)
  require('./push').notifyRaid(room.no, [...sockets.keys()]).catch(err => console.error('[PUSH] 레이드 알림 실패', err.message));
}
// 체력이 일정 비율 아래로 내려가면 섬 다른 곳(지금 자리에서 멀리)으로 도망
function jumpRaid(room) {
  const raid = room.raid;
  const cur = posAt(raid.motion);
  let x = cur.x, y = cur.y;
  for (let i = 0; i < 12; i++) {
    x = rand(0.15, 0.85); y = rand(0.2, 0.85);
    if (distPx(cur, { x, y }) >= 320) break;
  }
  Object.assign(raid.motion, { x0: cur.x, y0: cur.y, x1: x, y1: y, t0: Date.now(), dur: RAID_JUMP_MS });
  broadcast(room, { t: 'rmove', x, y, dur: RAID_JUMP_MS, jump: true });
}
// 거대 상자 두드리기 (rtap) · 미믹 두드리기 (mtap)
function tapRaid(room, userId, info, minionId = null) {
  const raid = room.raid;
  if (!raid) return;
  const now = Date.now();
  if (now - (raid.lastTapAt.get(userId) || 0) < RAID_TAP_GAP_MS) return;
  raid.lastTapAt.set(userId, now);
  const perks = huntPerks(info.transcend);
  const me = posAt(info.motion, now);
  if (minionId != null) {
    const m = raid.minions.find(x => x.id === Number(minionId));
    if (!m) return;
    if (distPx(me, posAt(m.motion, now)) > GOLDEN_TAP_RANGE_PX + perks.rangePx) return tooFar(userId);
    hitMinion(room, m, userId, perks.damage, false);
  } else {
    if (distPx(me, posAt(raid.motion, now)) > GOLDEN_TAP_RANGE_PX + RAID_RANGE_BONUS_PX + perks.rangePx) return tooFar(userId);
    hitBoss(room, userId, perks.damage, null);
  }
  countTap(raid, userId);
  afterHit(room);
}
function tooFar(userId) {
  const entry = sockets.get(userId);
  if (entry) send(entry.ws, { t: 'gfar' });
}
function countTap(raid, userId) {
  raid.taps.set(userId, (raid.taps.get(userId) || 0) + 1);
}
function addDamage(raid, userId, dmg) {
  raid.damage.set(userId, (raid.damage.get(userId) || 0) + dmg);
}
// 얼음 결박 10단계로 멈춘 동안 받는 피해가 커짐
const weakX = (target) => (target.weakUntil > Date.now() ? 1 + LS.FREEZE_WEAK_PCT / 100 : 1);
// 거대 상자에 피해 (미믹이 남아 있으면 절반). sure = 반드시 치명타 (강타 10단계)
function hitBoss(room, userId, base, skill, sure = false) {
  const raid = room.raid;
  const crit = sure || Math.random() < RAID_CRIT_CHANCE;
  const guarded = raid.minions.length > 0;
  let dmg = base * (crit ? 2 : 1) * weakX(raid);
  if (guarded) dmg *= RAID_GUARD_FACTOR;
  dmg = Math.min(raid.hp, Math.max(1, Math.ceil(dmg))); // 체력은 늘 정수
  raid.hp -= dmg;
  addDamage(raid, userId, dmg);
  broadcast(room, { t: 'rhit', by: userId, dmg, crit, skill, guarded, hp: raid.hp, party: raid.damage.size });
}
// 미믹에 피해 (0이 되면 사라짐)
function hitMinion(room, m, userId, base, skill, sure = false) {
  const raid = room.raid;
  const crit = sure || Math.random() < RAID_CRIT_CHANCE;
  const dmg = Math.min(m.hp, Math.ceil(base * (crit ? 2 : 1) * weakX(m)));
  m.hp -= dmg;
  addDamage(raid, userId, dmg);
  broadcast(room, { t: 'mhit', id: m.id, by: userId, dmg, crit, skill, hp: m.hp });
  if (m.hp <= 0) {
    raid.minions = raid.minions.filter(x => x !== m);
    broadcast(room, { t: 'mdead', id: m.id, by: userId, left: raid.minions.length });
  }
}
// 피해 뒤: 쓰러졌으면 끝, 아니면 체력에 따라 도망 (얼어 있으면 도망 못 감)
function afterHit(room) {
  const raid = room.raid;
  if (!raid) return;
  if (raid.hp <= 0) { endRaid(room, true); return; }
  if ((raid.frozenUntil || 0) > Date.now()) return;
  const next = RAID_JUMPS[raid.jumpsDone];
  if (next !== undefined && raid.hp <= raid.maxHp * next) {
    raid.jumpsDone += 1;
    jumpRaid(room);
  }
}
// 회오리 한 바퀴: 내 둘레의 거대 상자 · 미믹 모두. 맞은 것이 있으면 true
function whirl(room, userId, info, radius, dmg) {
  const raid = room.raid;
  const now = Date.now();
  const me = posAt(info.motion, now);
  const near = (t) => distPx(me, posAt(t.motion, now)) <= radius;
  const minions = raid.minions.filter(near);
  const boss = near(raid);
  if (boss) hitBoss(room, userId, dmg, 'whirl');
  for (const m of minions) hitMinion(room, m, userId, dmg, 'whirl');
  if (boss || minions.length) broadcast(room, { t: 'skillfx', key: 'whirl', by: userId, x: me.x, y: me.y, radius });
  return boss || minions.length > 0;
}
// 스킬 (game/lobbyskills.js): smash 강타 · whirl 회오리 · freeze 얼음 결박. 배운 것만, 스킬마다 대기시간
function useSkill(room, userId, info, key) {
  const raid = room.raid;
  const def = LS.SKILLS[key];
  if (!raid && key === 'smash' && room.golden) { smashGolden(room, userId, info, def); return; }
  if (!raid || !def || def.type !== 'active') return;
  const lv = (info.skills || {})[key] || 0;
  if (lv < 1) return;
  const now = Date.now();
  info.skillReady = info.skillReady || {};
  if (now < (info.skillReady[key] || 0)) return;
  const perks = huntPerks(info.transcend);
  const me = posAt(info.motion, now);
  const bossPos = posAt(raid.motion, now);
  const targets = [{ kind: 'boss', pos: bossPos, reach: GOLDEN_TAP_RANGE_PX + RAID_RANGE_BONUS_PX + perks.rangePx },
    ...raid.minions.map(m => ({ kind: 'minion', m, pos: posAt(m.motion, now), reach: GOLDEN_TAP_RANGE_PX + perks.rangePx }))];
  let used = false;
  const top = LS.isTop(lv); // 10단계 특별 효과
  if (key === 'smash') {
    // 닿는 대상 중 가장 가까운 하나
    const inReach = targets.map(t => ({ ...t, d: distPx(me, t.pos) })).filter(t => t.d <= t.reach + def.rangeBonusPx).sort((a, b) => a.d - b.d);
    const t = inReach[0];
    if (t) {
      const dmg = perks.damage * LS.smashMult(lv);
      if (t.kind === 'boss') hitBoss(room, userId, dmg, key, top); else hitMinion(room, t.m, userId, dmg, key, top);
      used = true;
    }
  } else if (key === 'whirl') {
    const radius = LS.whirlRadiusPx(lv);
    const dmg = perks.damage * LS.whirlMult(lv);
    used = whirl(room, userId, info, radius, dmg);
    if (used && top) setTimeout(() => { // 회오리 10단계: 그 자리에서 한 번 더
      if (room.raid === raid && raid.hp > 0 && room.players.has(userId) && whirl(room, userId, info, radius, dmg)) afterHit(room);
    }, LS.WHIRL_AGAIN_MS);
  } else if (key === 'freeze') {
    const until = now + LS.freezeMs(lv);
    const frozen = [];
    for (const t of targets) {
      if (distPx(me, t.pos) > def.radiusPx) continue;
      if (t.kind === 'boss') {
        raid.frozenUntil = until;
        if (top) raid.weakUntil = until;
        Object.assign(raid.motion, { x0: t.pos.x, y0: t.pos.y, x1: t.pos.x, y1: t.pos.y, t0: now, dur: 0 });
        frozen.push('boss');
      } else {
        t.m.frozenUntil = until;
        if (top) t.m.weakUntil = until;
        Object.assign(t.m.motion, { x0: t.pos.x, y0: t.pos.y, x1: t.pos.x, y1: t.pos.y, t0: now, dur: 0 });
        frozen.push(t.m.id);
      }
      used = true;
    }
    if (used) broadcast(room, { t: 'freeze', by: userId, targets: frozen, ms: until - now, weak: top, x: me.x, y: me.y, radius: def.radiusPx });
  }
  const entry = sockets.get(userId);
  if (!used) { if (entry) send(entry.ws, { t: 'gfar' }); return; } // 닿는 대상이 없으면 대기시간을 쓰지 않음
  info.skillReady[key] = now + def.cooldownMs;
  countTap(raid, userId);
  if (entry) send(entry.ws, { t: 'skillok', key, cooldownMs: def.cooldownMs });
  afterHit(room);
}
// 레이드가 없을 때 강타: 닿는 황금 상자를 GOLDEN_SMASH_HITS 번 두드린 만큼 (대기시간은 레이드와 같음)
function smashGolden(room, userId, info, def) {
  const golden = room.golden;
  const lv = (info.skills || {}).smash || 0;
  if (!golden || !def || lv < 1) return;
  const now = Date.now();
  info.skillReady = info.skillReady || {};
  if (now < (info.skillReady.smash || 0)) return;
  const entry = sockets.get(userId);
  const reach = GOLDEN_TAP_RANGE_PX + huntPerks(info.transcend).rangePx + (def.rangeBonusPx || 0);
  if (distPx(posAt(info.motion, now), posAt(golden.motion, now)) > reach) { if (entry) send(entry.ws, { t: 'gfar' }); return; }
  info.skillReady.smash = now + def.cooldownMs;
  golden.tappers.add(userId);
  golden.hp = Math.max(0, golden.hp - GOLDEN_SMASH_HITS);
  if (entry) send(entry.ws, { t: 'skillok', key: 'smash', cooldownMs: def.cooldownMs });
  broadcast(room, { t: 'ghit', by: userId, hp: golden.hp, skill: 'smash', dmg: GOLDEN_SMASH_HITS });
  if (golden.hp <= 0) endGolden(room, 'open');
}
function endRaid(room, success) {
  const raid = room.raid;
  if (!raid) return;
  room.raid = null;
  clearTimeout(raid.endTimer);
  clearInterval(raid.minionTimer);
  const ranking = [...raid.damage.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([id, dmg]) => ({ id, nickname: sockets.get(id)?.info.nickname || '?', dmg }));
  // 기여 % = 내 피해 ÷ 모두의 피해 합 (미믹 피해 · 마지막 한 방 초과분 때문에 거대 상자 체력으로 나누면 100%를 넘음)
  const totalDmg = ranking.reduce((sum, r) => sum + r.dmg, 0) || 1;
  const qualified = ranking.filter(r => (raid.taps.get(r.id) || 0) >= RAID_MIN_TAPS);
  const mvp = success && qualified.length ? qualified[0].id : null;
  const partyBonus = Math.min(RAID_PARTY_BONUS_MAX, RAID_PARTY_BONUS * Math.max(0, qualified.length - 1));
  broadcast(room, {
    t: 'rend', success, ranking: ranking.slice(0, 5), party: qualified.length, mvp,
    bonusPct: Math.round(partyBonus * 100), minTaps: RAID_MIN_TAPS, total: raid.maxHp,
  });
  if (success) {
    for (const r of qualified) {
      const isMvp = r.id === mvp;
      grantReward(r.id, {
        minutes: RAID_GOLD_MINUTES, minGold: RAID_GOLD_MIN,
        shards: RAID_SHARDS + (isMvp ? RAID_MVP_SHARDS : 0),
        multiplier: (1 + partyBonus) * (activeEventKey() === 'raidRush' ? 1.5 : 1), // 레이드 러시: 보상 1.5배
      })
        .then(async (reward) => {
          if (reward) await quests.bumpSoon(r.id, { raid: 1 }); // 퀘스트 횟수
          const entry = sockets.get(r.id);
          if (reward && entry) send(entry.ws, { t: 'rreward', ...reward, mvp: isMvp, share: Math.round(r.dmg / totalDmg * 100) });
        })
        .catch(err => console.error(`[LOBBY] 레이드 보상 실패 user=${r.id} · ${describeError(err)}`));
    }
  }
  if (room.players.size > 0) scheduleRaid(room);
}

// -------------------------------
// 신고
// -------------------------------
async function isMuted(userId) {
  const cached = muteCache.get(userId);
  if (cached && Date.now() - cached.at < MUTE_CACHE_MS) return cached.muted;
  const result = await db.query(
    `SELECT COUNT(DISTINCT r.reporter_id) AS n FROM user_reports r JOIN users u ON u.id = r.reporter_id
     WHERE r.target_id = $1 AND r.created_at > NOW() - $2::interval AND ${moderation.trustedReporter('u')}`,
    [userId, MUTE_WINDOW]
  );
  const muted = Number(result.rows[0].n) >= MUTE_REPORTERS;
  muteCache.set(userId, { muted, at: Date.now() });
  return muted;
}
// place: 신고한 사람이 있는 곳 { chats, has(userId), name }. 광장 방 또는 사냥방
async function saveReport(entry, msg, place) {
  const reporterId = entry.info.id;
  let targetId = null;
  let context = `${place.name}_user`;
  let message = null;
  if (msg.cid !== undefined) {
    // 화면이 보낸 글이 아니라 서버가 가진 채팅 기록에서 찾습니다. (지어낸 내용으로 신고할 수 없게)
    const chat = place.chats.find(c => c.cid === Number(msg.cid));
    if (!chat) return '이미 지나간 채팅이라 신고할 수 없습니다. 사용자를 눌러 신고해 주십시오.';
    targetId = chat.id;
    context = `${place.name}_chat`;
    message = chat.text;
  } else {
    targetId = Number(msg.id);
    if (!place.has(targetId)) return '같은 방에 있는 사람만 신고할 수 있습니다.';
  }
  if (targetId === reporterId) return '나 자신은 신고할 수 없습니다.';
  const today = (await db.query(
    `SELECT COUNT(*) AS n, COUNT(*) FILTER (WHERE target_id = $2) AS same FROM user_reports
     WHERE reporter_id = $1 AND created_at > NOW() - INTERVAL '24 hours'`, [reporterId, targetId])).rows[0];
  if (Number(today.same) >= REPORTS_PER_TARGET) return '이 사람의 신고는 이미 여러 번 전달했습니다. 운영자가 확인합니다.';
  if (Number(today.n) >= REPORTS_PER_DAY) return '오늘 할 수 있는 신고를 모두 했습니다. 내일 다시 신고해 주십시오.';
  await db.query(
    'INSERT INTO user_reports (reporter_id, target_id, context, message) VALUES ($1, $2, $3, $4)',
    [reporterId, targetId, context, message]
  );
  muteCache.delete(targetId);
  moderation.review(targetId).catch(err => console.error('[MODERATION]', err.message)); // 신고가 쌓이면 운영자 알림
  console.warn(`[REPORT] ${context} reporter=${reporterId} target=${targetId}${message ? ` · "${message}"` : ''}`);
  return null;
}

// 메인 퀘스트 "채팅으로 인사하기": 접속마다 첫 채팅만 셈 (채팅마다 DB를 쓰지 않게). 채팅이 막힌 사람도 이야기가 멈추지 않게 보내려고 한 것만으로 셈
function countChat(entry) {
  if (entry.info.chatCounted) return;
  entry.info.chatCounted = true;
  quests.bumpSoon(entry.info.id, { chat: 1 }).then(() => send(entry.ws, { t: 'questdirty' })); // 화면이 퀘스트를 다시 받게
}

// 방에 넣습니다. (자리가 있는지는 부르는 쪽에서 확인)
// 처음 들어오면 섬 가운데 광장 근처에서 시작하고, 방을 옮길 때도 새 방의 광장에서 시작합니다.
function enterRoom(entry, room) {
  const { info, ws } = entry;
  // 분수(섬 가운데 x 0.5, y 0.55) 둘레의 광장 바닥 어딘가
  const angle = Math.random() * Math.PI * 2;
  const reach = rand(85, 130);
  const start = { x: 0.5 + Math.cos(angle) * reach / WORLD_W, y: 0.55 + Math.sin(angle) * reach / WORLD_H };
  info.motion = { x0: start.x, y0: start.y, x1: start.x, y1: start.y, t0: Date.now(), dur: 0 };
  entry.room = room;
  const wasEmpty = room.players.size === 0;
  room.players.set(info.id, entry);
  // 빈 방이었고 한동안 어느 방에도 안 나왔으면 첫 황금 상자 15~30초, 첫 레이드 1~2분 뒤
  const now0 = Date.now();
  const quickGolden = wasEmpty && now0 - lastGoldenSpawnAt > GOLDEN_MIN_GAP_MS;
  const quickRaid = wasEmpty && now0 - lastRaidSpawnAt > RAID_MIN_GAP_MS;
  if (!room.golden && (quickGolden || !room.goldenSpawnTimer)) scheduleGolden(room, quickGolden);
  if (!room.raid && (quickRaid || !room.raidSpawnTimer)) scheduleRaid(room, quickRaid);

  const now = Date.now();
  send(ws, {
    t: 'init', room: room.no, me: info.id, world: { w: WORLD_W, h: WORLD_H, speed: WALK_PX_PER_SEC },
    players: [...room.players.values()].map(p => publicInfo(p.info, now)),
    chats: room.chats, golden: goldenPublic(room.golden, now), raid: raidPublic(room.raid, now),
    perks: perksOf(info),
  });
  broadcast(room, { t: 'join', p: publicInfo(info) }, info.id);
  scheduleRoomsBroadcast();
}
function leaveRoom(entry) {
  const room = entry.room;
  if (!room) return;
  entry.room = null;
  if (room.players.get(entry.info.id) === entry) {
    room.players.delete(entry.info.id);
    broadcast(room, { t: 'leave', id: entry.info.id });
  }
  // 아무도 없는 방은 황금 상자 예약을 멈춥니다. (나와 있던 상자는 70초 뒤 저절로 사라짐)
  if (room.players.size === 0) {
    clearTimeout(room.goldenSpawnTimer);
    room.goldenSpawnTimer = null;
    clearTimeout(room.raidSpawnTimer);
    room.raidSpawnTimer = null;
  }
  scheduleRoomsBroadcast();
}

// -------------------------------
// 연결
// -------------------------------
async function onConnection(ws, req) {
  ws.isAlive = true;
  ws.on('pong', () => { ws.isAlive = true; });

  let userId;
  try {
    const token = new URL(req.url, 'http://lobby').searchParams.get('token');
    userId = (await verifyLoginToken(token)).userId; // 지운 계정 · 비밀번호 바꾸기 전 토큰은 거절
  } catch (err) {
    ws.close(4001, 'auth');
    return;
  }

  // 같은 계정이 다른 창에서 다시 들어오면 예전 연결은 닫습니다. (그 자리를 비우고 새 연결이 씀)
  const previous = sockets.get(userId);
  const ip = realIp(req) ? ipKey(req) : null; // 진짜 IP를 모르면 IP로는 막지 않음
  const sameIp = ip ? [...sockets.values()].filter(e => e.ip === ip).length : 0;
  if (!previous && (sockets.size >= MAX_SOCKETS || sameIp >= MAX_SOCKETS_PER_IP)) {
    ws.close(4003, 'full');
    return;
  }

  let profile;
  try {
    profile = await loadProfile(userId);
  } catch (err) {
    console.error(`[LOBBY] 프로필을 불러오지 못했습니다 user=${userId} · ${err.message}`);
  }
  if (!profile || ws.readyState !== ws.OPEN) {
    ws.close(4002, 'profile');
    return;
  }
  const current = sockets.get(userId);
  const preferredRoom = current && current.room;
  if (current) {
    hunt.disconnect(current); // 사냥방에 있었으면 먼저 비움. 안 비우면 다시 이어진 사람이 "이미 사냥방에 있습니다"로 막혔음 (와이파이 → 데이터로 바뀔 때)
    leaveRoom(current);
    sockets.delete(userId);
    current.ws.close(4004, 'replaced');
  }

  const info = { id: userId, ...profile, motion: null, lastMoveAt: 0, lastChatAt: 0, lastRoomAt: 0 };
  const entry = { ws, info, room: null, ip };
  sockets.set(userId, entry);

  // 다른 창에서 있던 방이 있으면 그 방으로, 아니면 1번방부터 자리가 있는 방으로.
  const room = (preferredRoom && preferredRoom.players.size < ROOM_CAPACITY) ? preferredRoom : firstOpenRoom();
  sendRooms(entry);
  if (room) enterRoom(entry, room);
  else send(ws, { t: 'allfull' }); // 목록 화면에서 대기 (자리가 나면 rooms 로 알려줌)

  // 메시지 폭주 방지: 1초에 MAX_MSGS_PER_SEC 개를 넘게 보내면 연결을 끊음 (사람 손으로는 닿지 않는 수)
  let floodWindowAt = 0, floodCount = 0;
  ws.on('message', (raw) => {
    if (raw.length > MAX_MESSAGE_BYTES) return;
    const nowMs = Date.now();
    if (nowMs - floodWindowAt >= 1000) { floodWindowAt = nowMs; floodCount = 0; }
    if (++floodCount > MAX_MSGS_PER_SEC) {
      console.warn(`[LOBBY] 메시지 폭주로 연결을 끊음 user=${userId}`);
      ws.close(4008, 'flood');
      return;
    }
    let msg;
    try { msg = JSON.parse(raw); } catch (err) { return; }
    if (!msg || typeof msg !== 'object') return;
    const t = Date.now();

    // 사냥터 (lib/hunt.js): h로 시작하는 메시지. 사냥방에 들어가면 광장 방에서는 빠짐
    if (typeof msg.t === 'string' && msg.t[0] === 'h') {
      hunt.handle(entry, msg, {
        leavePlaza: () => { if (entry.room) { leaveRoom(entry); scheduleRoomsBroadcast(); } },
        enterPlaza: () => { if (entry.room) return; const r = firstOpenRoom(); if (r) enterRoom(entry, r); else send(ws, { t: 'allfull' }); },
        chatCheck: async (id) => (await moderation.chatBlockMessage(id).catch(() => null))
          || ((await isMuted(id).catch(() => false)) ? '신고가 여러 번 접수되어 잠시 채팅을 쓸 수 없습니다.' : null),
        recordChat: (id, text) => { moderation.recordMessage(id, 'hunt_chat', text).catch(err => console.error('[MODERATION]', err.message)); },
        countChat: () => countChat(entry),
        speedOf: walkSpeedOf,
        perksOf: (inf) => huntPerks(inf.transcend),
      }).catch(err => console.error(`[HUNT] 처리 오류 user=${userId} · ${err.message}`));
      return;
    }

    if (msg.t === 'room') {
      if (hunt.isHunting(userId)) hunt.disconnect(entry); // 사냥방에서 광장 방으로
      // 방 옮기기 / 목록에서 들어가기
      if (t - info.lastRoomAt < 800) return;
      info.lastRoomAt = t;
      const target = rooms[Math.floor(Number(msg.no)) - 1];
      if (!target) return;
      if (entry.room === target) { sendRooms(entry); return; }
      if (target.players.size >= ROOM_CAPACITY) {
        send(ws, { t: 'notice', text: `${target.no}번방이 가득 찼습니다.` });
        sendRooms(entry);
        return;
      }
      leaveRoom(entry);
      enterRoom(entry, target);
      return;
    }

    const room = entry.room;
    if (msg.t === 'report') {
      const place = room ? { name: 'lobby', chats: room.chats, has: (id) => room.players.has(id) } : hunt.reportPlace(userId);
      if (!place || t - (info.lastReportAt || 0) < REPORT_GAP_MS) return;
      info.lastReportAt = t;
      saveReport(entry, msg, place)
        .then(error => send(ws, { t: 'notice', text: error || '신고했습니다. 운영자가 확인합니다. 원하면 차단도 할 수 있습니다.', ok: !error }))
        .catch(err => {
          console.error(`[LOBBY] 신고 저장 실패 user=${userId} · ${describeError(err)}`);
          send(ws, { t: 'notice', text: '신고를 저장하지 못했습니다. 잠시 후 다시 시도해 주십시오.' });
        });
      return;
    }
    if (!room) return; // 방에 들어가기 전(목록 대기 중)에는 이동·채팅 없음

    if (msg.t === 'move') {
      if (t - info.lastMoveAt < MOVE_GAP_MS) return;
      info.lastMoveAt = t;
      const x = clamp(msg.x, WALK_MIN_X, WALK_MAX_X);
      const y = clamp(msg.y, WALK_MIN_Y, WALK_MAX_Y);
      const dur = startWalk(info.motion, x, y, walkSpeedOf(info), t);
      broadcast(room, { t: 'move', id: userId, x, y, dur });
    } else if (msg.t === 'gtap') {
      tapGolden(room, userId, info);
    } else if (msg.t === 'rtap') {
      tapRaid(room, userId, info);
    } else if (msg.t === 'mtap') {
      tapRaid(room, userId, info, msg.id);
    } else if (msg.t === 'skill' || msg.t === 'rskill') {
      useSkill(room, userId, info, msg.t === 'rskill' ? 'smash' : msg.key);
    } else if (msg.t === 'chat') {
      const text = cleanText(msg.text);
      if (!text) return;
      if (t - info.lastChatAt < CHAT_GAP_MS) {
        send(ws, { t: 'notice', text: '채팅이 너무 빠릅니다. 조금 천천히 입력해 주십시오.' });
        return;
      }
      info.lastChatAt = t;
      countChat(entry);
      const chat = {
        cid: ++chatSeq,
        id: userId,
        nickname: info.nickname,
        transcend: info.transcend,
        text: [...text].slice(0, CHAT_MAX_LENGTH).join(''),
        at: new Date(t).toISOString(),
      };
      // 운영자 제재 · 신고가 쌓인 사람은 채팅을 막습니다. (DB 확인이 끝난 뒤에 보냄)
      Promise.all([moderation.chatBlockMessage(userId).catch(() => null), isMuted(userId).catch(() => false)])
        .then(([blocked, muted]) => {
          if (blocked || muted) {
            send(ws, { t: 'notice', text: blocked || '신고가 여러 번 접수되어 잠시 광장 채팅을 쓸 수 없습니다.' });
            return;
          }
          // 욕설은 그대로 보내고(가리기는 보는 사람 설정) 감지 기록만 남깁니다 → 기준을 넘으면 운영자 알림
          moderation.recordMessage(userId, 'lobby_chat', chat.text).catch(err => console.error('[MODERATION]', err.message));
          if (entry.room !== room) return; // 그 사이 방을 옮김
          room.chats.push(chat);
          if (room.chats.length > CHAT_HISTORY) room.chats.shift();
          broadcast(room, { t: 'chat', c: chat });
        });
    }
  });

  ws.on('close', () => {
    if (sockets.get(userId) !== entry) return; // 다른 창으로 바뀐 예전 연결
    if (hunt.isHunting(userId)) scheduleRoomsBroadcast(); // 사냥방에서 바로 나간 사람 → 열린 사냥방 수가 바뀜
    hunt.disconnect(entry);
    leaveRoom(entry);
    sockets.delete(userId);
  });
  ws.on('error', () => {});
}

// server.js 에서 HTTP 서버를 만든 뒤 한 번 호출합니다.
function attachLobby(server) {
  wss = new WebSocketServer({ server, path: '/lobby', maxPayload: MAX_MESSAGE_BYTES });
  wss.on('connection', (ws, req) => {
    onConnection(ws, req).catch(err => {
      console.error(`[LOBBY] 연결 처리 오류 · ${err.message}`);
      ws.close(1011, 'error');
    });
  });
  const timer = setInterval(() => {
    for (const ws of wss.clients) {
      if (!ws.isAlive) { ws.terminate(); continue; }
      ws.isAlive = false;
      ws.ping();
    }
  }, PING_INTERVAL_MS);
  wss.on('close', () => clearInterval(timer));
  console.log('[LOBBY] 광장 WebSocket 준비 완료 (/lobby)');
}

// 초월 등으로 이름 옆 정보가 바뀌었을 때, 광장에 있는 사람들에게 바로 반영합니다.
async function refreshPlayer(userId) {
  const entry = sockets.get(userId);
  if (!entry) return;
  const profile = await loadProfile(userId);
  if (!profile) return;
  Object.assign(entry.info, profile);
  if (entry.room) broadcast(entry.room, { t: 'update', p: publicInfo(entry.info) });
  // 초월 사냥 혜택도 바로 갱신
  send(entry.ws, { t: 'perks', perks: perksOf(entry.info) });
  await hunt.refreshHunter(userId); // 사냥방에 있으면 스킬 · 속도 · 능력치도
}

// 계정을 지우거나 비밀번호를 바꾸면 열려 있던 연결도 끊습니다. (토큰은 연결할 때 한 번만 확인하므로)
function disconnectUser(userId) {
  const entry = sockets.get(userId);
  if (entry) entry.ws.close(4001, 'signed out');
}

module.exports = { attachLobby, refreshPlayer, disconnectUser, CHAT_MAX_LENGTH };
