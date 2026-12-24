// lib/hunt.js
// 사냥터: 사람이 방을 만들고(종류 · 수준 고르기) 몬스터를 함께 잡는 곳. 광장(9개 방)과 따로.
//   던전(dungeon): 웨이브를 깨며 깊이 내려감. 5웨이브 = 1층, 층마다 강해지고 보상이 커짐. 수준마다 최고 웨이브 기록(users.hunt_best)
//   자유 사냥터(field): 구역마다 몬스터가 계속 다시 나옴. 시간 제한 · 실패 없음, 먼저 때리지 않으면 반격도 없음. 10초마다 모아서 보상
// 광장과 같은 넓은 지형에서 상자 캐릭터로 걸어 다니며(조이스틱), 가까이 있는 몬스터를 공격합니다. (2026-12-04 사용자 요청)
// 광장과 같은 실시간 연결(/lobby)을 씁니다. 't'가 h로 시작하는 메시지를 lib/lobby.js 가 여기로 넘깁니다.
//   받는 메시지: hlist · hcreate{level, mode, floor(던전 시작 층)} · hjoin{id} · hleave · hwalk{x,y} · htap{mid} · hskill{key, mid} · hchat{text}
//   보내는 메시지: hrooms · hinit · hjoin · hleave · hpm(사람 이동) · hwave · hhit · hdead · hmove(몬스터 이동) · hfreeze · hskillfx
//                · hfar · hclear · hfail · hreward · hlevel · hstat(내 능력치가 바뀜) · hchat · hnotice · hwarn(반격 예고) · hslam(반격 · 기절)
// 거리 판정은 서버가 합니다. 공격 사거리 = HIT_RANGE_PX + 초월 사거리 혜택 (대장은 +BOSS_RANGE_BONUS_PX)
// 밸런스 식: game/hunt.js · 장비: routes/gear.js · 설계: docs/HUNT_DESIGN.md
// 비밀번호 방 없음. 방 만들기 제한(game/hunt.js ROOM_LIMITS): 다시 만들 때까지 잠깐 쉼, 한 사람이 빈 방을 여러 개 남기지 못함, 아무도 없으면 3분 뒤 닫힘
// 던전에 아무도 없으면 멈춰 있다가, 누가 들어오면 그 층 처음부터 다시 시작합니다. (휴대폰 화면이 잠깐 꺼져도 이어서 할 수 있게)

const H = require('../game/hunt');
const LS = require('../game/lobbyskills');
const E = require('../game/extra');
const M = require('../game/mastery');
const db = require('../db');
const rewards = require('./rewards');
const quests = require('./quests');
const huntRank = require('./huntRank');
const { killScore } = require('../game/huntrank');
const { FIT_BELOW } = require('../game/quests');
const { withUserTransaction } = require('./http');
const { cleanText } = require('./text');
const { getDay } = require('../game/season');

// 지형 크기는 광장과 같음 (public/app.js LOBBY_WORLD_W / H). 위치는 0~1 비율
const WORLD = { w: 1500, h: 1100 };
const ARENA = WORLD; // 예전 이름 (내보내기 호환)
const MON_ZONE = { minX: 0.22, maxX: 0.78, minY: 0.25, maxY: 0.85 }; // 몬스터가 다니는 곳 (섬 가운데)
const WALK = { minX: 0.05, maxX: 0.95, minY: 0.07, maxY: 0.95 };
const START = { x: 0.5, y: 0.55 };
const HIT_RANGE_PX = 130;           // 화면 판정(120)보다 조금 넉넉하게
const BOSS_RANGE_BONUS_PX = 60;
const MOVE_GAP_MS = 120;
const STEP_MS = 1500;               // 몬스터가 새 자리로 가는 간격
const TAP_GAP_MS = 110;
const SKILL_SLACK_PX = 20;          // 둘레 스킬도 화면보다 조금 넉넉하게
const CHAT_GAP_MS = 1500;
const CHAT_MAX = 60;
const TEST_MODE = process.env.NODE_ENV === 'test'; // 자동 시험에서만 htestslam(바로 반격) · htestidle(오래 쉰 것으로) · htestwave(그 웨이브로 건너뜀) 을 받음
const NEXT_WAVE_MS = Number(process.env.HUNT_WAVE_GAP_MS) || 3000; // 환경변수는 로컬 시험용
const RETRY_MS = 5000;
const FIRST_WAVE_MS = 2000;
const FIELD_SETTLE_MS = Number(process.env.HUNT_SETTLE_MS) || 10000; // 자유 사냥터 보상 정산 간격 (모은 것이 있을 때만 DB를 씀)
const IDLE_MS = 40 * 1000;          // 던전에서 이만큼 싸우지 않으면 쉬는 사람: 보상 · 점수를 못 받고, 몬스터 체력 계산에서도 빠짐 (가만히 서서 받기만 하는 것 방지)
const LIST_GAP_MS = 400;

const rooms = new Map();            // id → room
const userRoom = new Map();         // userId → room id
const lastCreateAt = new Map();     // userId → 마지막으로 방 만든 시각
let roomSeq = 0;
let monsterSeq = 0;
let chatSeq = 0;

const rand = (a, b) => a + Math.random() * (b - a);
function sendTo(entry, data) { if (entry && entry.ws.readyState === entry.ws.OPEN) entry.ws.send(JSON.stringify(data)); }
function broadcast(room, data) { for (const m of room.members.values()) sendTo(m.entry, data); }
function posAt(m, now = Date.now()) {
  if (!m.dur) return { x: m.x1, y: m.y1 };
  const k = Math.min(1, Math.max(0, (now - m.t0) / m.dur));
  return { x: m.x0 + (m.x1 - m.x0) * k, y: m.y0 + (m.y1 - m.y0) * k };
}
const clamp = (v, a, b) => Math.min(b, Math.max(a, Number(v) || 0));
function distPx(a, b) { return Math.hypot((a.x - b.x) * WORLD.w, (a.y - b.y) * WORLD.h); }
function hitRange(mem, m) { return HIT_RANGE_PX + mem.rangePx + (m && m.kind === 'boss' ? BOSS_RANGE_BONUS_PX : 0); }

// 사냥꾼 정보: 레벨 · 착용 장비 능력치 + 추가 능력(game/extra.js) + 숙련(game/mastery.js). 방에 들어갈 때 · 장비나 능력이 바뀐 뒤 다시 읽음
// 이동 속도는 광장에서도 쓰므로 사람 정보에 따로 들어 있음 (lib/lobby.js loadProfile)
async function loadHunter(userId) {
  const u = (await db.query('SELECT hunt_xp, hunt_best, hunt_extra, hunt_mastery FROM users WHERE id = $1', [userId])).rows[0] || {};
  const gear = (await db.query('SELECT slot, rarity, level, enhance FROM hunt_gear WHERE user_id = $1 AND equipped', [userId])).rows;
  const stat = (slot, dflt) => { const g = gear.find(x => x.slot === slot); return g ? H.gearStat(slot, g.level, g.rarity, g.enhance) : dflt; };
  const lv = M.progressOf(u.hunt_xp), x = E.totals(u.hunt_extra), ms = M.totals(u.hunt_mastery);
  const weaponAtk = stat('weapon', 10), charmPct = stat('charm', 0);
  return { best: u.hunt_best || {}, xp: Number(u.hunt_xp) || 0, ...lv, weaponAtk, critPct: stat('boots', 0), charmPct,
    tapDmg: H.tapDamage(lv.level, weaponAtk) * (1 + (x.atk + ms.atk) / 100), skillPct: stat('gloves', 0) + x.skill,
    critDmgPct: x.critDmg, bossPct: x.bossDmg, coolPct: x.cool, areaPx: x.area, rangePx: x.range, stunPct: x.stun, xpPct: x.xp,
    rewardPct: { boxes: charmPct + x.boxes + ms.reward, shards: charmPct + ms.reward, stones: charmPct + x.stones + ms.reward } };
}
const masteryLevel = (hunter) => (hunter.mastery ? hunter.mastery.level : 0);

function roomPublic(r) {
  return { id: r.id, mode: r.mode, level: r.level, host: r.hostName, count: r.members.size, max: H.PARTY_MAX, wave: r.wave };
}
// 지금 들어갈 자리가 있는 방 수 (광장 "사냥하기" 단추에 보임, lib/lobby.js sendRooms)
const openCount = () => [...rooms.values()].filter(r => r.members.size > 0 && r.members.size < H.PARTY_MAX).length;
// 비어 있는 방(잠깐 나간 사람을 기다리는 방)은 목록에 안 보임
function listRooms() {
  return [...rooms.values()].filter(r => r.members.size > 0).sort((a, b) => a.level - b.level || a.id - b.id).map(roomPublic);
}
function monsterPublic(m, now = Date.now()) {
  const cur = posAt(m.motion, now);
  return { id: m.id, kind: m.kind, name: H.MONSTER_KINDS[m.kind].name, level: m.level, hp: m.hp, maxHp: m.maxHp, x: cur.x, y: cur.y,
    tx: m.motion.x1, ty: m.motion.y1, dur: Math.max(0, m.motion.t0 + m.motion.dur - now), frozenMs: Math.max(0, m.frozenUntil - now) };
}
// 사람: 광장과 같은 모양(이름 · 초월 · 칭호 · 위치 · 걷는 속도) + 사냥 레벨 · 이번 웨이브 피해
function memberPublic(m, now = Date.now()) {
  const info = m.entry.info;
  const cur = posAt(m.motion, now);
  return { id: info.id, nickname: info.nickname, transcend: info.transcend, title: info.title, tags: info.tags, level: m.hunter.level, mastery: masteryLevel(m.hunter), dmg: m.waveDmg,
    x: cur.x, y: cur.y, tx: m.motion.x1, ty: m.motion.y1, dur: Math.max(0, m.motion.t0 + m.motion.dur - now), speed: m.speed };
}
function roomState(r) {
  const now = Date.now();
  return { id: r.id, mode: r.mode, zones: r.zones, camp: r.zones ? H.FIELD_CAMP : null, level: r.level, hostId: r.hostId, wave: r.wave, endsInMs: Math.max(0, r.waveEndsAt - now), world: { w: WORLD.w, h: WORLD.h },
    members: [...r.members.values()].map(m => memberPublic(m, now)), monsters: [...r.monsters.values()].map(m => monsterPublic(m, now)), chats: r.chats };
}

// ── 웨이브 ──
const fighting = (mem, now = Date.now()) => now - mem.lastActAt < IDLE_MS;
// 함께 싸우는 사람 수 → 보상 +% (game/hunt.js partyRewardX)
const fighters = (r) => Math.max(1, [...r.members.values()].filter(m => fighting(m)).length);
function startWave(r) {
  clearTimeout(r.waveTimer);
  if (!rooms.has(r.id) || r.members.size === 0) return;
  const now = Date.now();
  if ([...r.members.values()].every(m => now - Math.max(m.lastActAt, m.joinedAt) > H.ROOM_LIMITS.idleCloseMs)) return closeWith(r, '싸우는 사람이 없어 던전을 닫았습니다.');
  // 싸우는 사람 수만큼 몬스터가 늘고 단단해짐 (방금 들어온 사람도 셈, 가만히 있는 사람은 빼서 남에게 짐이 되지 않게)
  const party = Math.max(1, [...r.members.values()].filter(m => fighting(m, now) || now - m.joinedAt < IDLE_MS).length);
  const kinds = H.waveMonsters(r.wave, party);
  r.monsters = new Map();
  for (const kind of kinds) {
    const x = rand(MON_ZONE.minX, MON_ZONE.maxX), y = rand(MON_ZONE.minY, MON_ZONE.maxY);
    const hp = H.monsterHp(r.level, kind, party, r.wave);
    const m = { id: ++monsterSeq, kind, level: r.level, hp, maxHp: hp, frozenUntil: 0, motion: { x0: x, y0: y, x1: x, y1: y, t0: now, dur: 0 } };
    r.monsters.set(m.id, m);
  }
  const boss = r.wave % 5 === 0;
  r.waveEndsAt = now + (boss ? H.BOSS_WAVE_TIME_MS : H.WAVE_TIME_MS);
  for (const mem of r.members.values()) mem.waveDmg = 0;
  r.waveTimer = setTimeout(() => failWave(r), r.waveEndsAt - now);
  broadcast(r, { t: 'hwave', wave: r.wave, boss, endsInMs: r.waveEndsAt - now, monsters: [...r.monsters.values()].map(m => monsterPublic(m, now)) });
}
// ── 자유 사냥터: 구역마다 정해진 수만큼 항상 있고, 잡으면 잠시 뒤 같은 구역에 다시 나옴 ──
function pointInZone(z) {
  const a = Math.random() * Math.PI * 2, d = Math.sqrt(Math.random()) * z.radius * 0.85;
  return { x: z.x + Math.cos(a) * d / WORLD.w, y: z.y + Math.sin(a) * d / WORLD.h };
}
function keepInZone(z, p) {
  const d = distPx(z, p);
  if (d <= z.radius) return p;
  const k = z.radius / d;
  return { x: z.x + (p.x - z.x) * k, y: z.y + (p.y - z.y) * k };
}
function spawnField(r, zone, kind) {
  const { x, y } = pointInZone(zone);
  const hp = H.monsterHp(zone.level, kind, 1); // 인원이 늘어도 그대로 (보상을 피해 비율로 나누므로)
  const m = { id: ++monsterSeq, kind, zone, level: zone.level, hp, maxHp: hp, frozenUntil: 0, angryUntil: 0, dmgBy: new Map(),
    motion: { x0: x, y0: y, x1: x, y1: y, t0: Date.now(), dur: 0 } };
  r.monsters.set(m.id, m);
  return m;
}
function startField(r) {
  for (const zone of r.zones) for (const kind of H.FIELD_KINDS) spawnField(r, zone, kind);
}
// 퀘스트 횟수 (보상을 저장할 때 함께 저장)
function countKill(mem, m) {
  const c = mem.questCounts;
  c.kill = (c.kill || 0) + 1;
  if (m.kind !== 'normal') c[m.kind] = (c[m.kind] || 0) + 1; // fast · tank · boss
  if (m.level >= mem.hunter.level - FIT_BELOW) c.fit = (c.fit || 0) + 1;
}
// 지금 메인 퀘스트가 방금 채워졌는지 → 자유 사냥터에서 다음 정산(10초)을 기다리지 않고 바로 저장 (화면에 "보상 받기"가 바로 뜨게)
function questJustDone(mem) {
  const q = mem.quest;
  return Boolean(q && !q.claimable && (mem.questCounts[q.stat] || 0) >= q.goal - q.progress);
}
function settleIfDone(r, mem) {
  if (r.mode === 'field' && questJustDone(mem)) settleField(r, mem).catch(err => console.error('[HUNT] 보상 실패', err.message));
}
// 잡은 몬스터 보상: 준 피해 비율대로 나눔 (늦게 끼어도 · 마지막 한 대를 뺏겨도 공평)
function killFieldMonster(r, m) {
  const party = fighters(r);
  const xpAll = H.fieldKillXp(m.level, m.kind, party);
  for (const x of r.members.values()) {
    const id = x.entry.info.id;
    const share = Math.min(1, (m.dmgBy.get(id) || 0) / m.maxHp);
    const xp = share > 0 ? Math.max(1, Math.round(xpAll * share * (1 + x.hunter.xpPct / 100))) : 0;
    if (share > 0) {
      x.pendingXp += xp;
      countKill(x, m);
      x.score += killScore(m.level, m.kind, x.hunter.level, { share });
      const rw = H.fieldKillReward(m.level, m.kind, x.hunter.rewardPct, party);
      for (const k of ['boxes', 'shards', 'stones']) x.fieldBank[k] += rw[k] * share;
      if (Math.random() < H.gearDropChance(m.kind) * share) x.fieldDrops.push(m.level);
    }
    sendTo(x.entry, { t: 'hdead', id: m.id, xp });
    if (share > 0) settleIfDone(r, x);
  }
  setTimeout(() => {
    if (!rooms.has(r.id)) return;
    broadcast(r, { t: 'hspawn', monster: monsterPublic(spawnField(r, m.zone, m.kind)) });
  }, H.FIELD_RESPAWN_MS / party);
}
// 모은 보상을 저장 (10초마다 · 나갈 때). 1개가 안 되는 소수는 다음으로 넘김
async function settleField(r, mem) {
  const want = {};
  for (const k of ['boxes', 'shards', 'stones']) { want[k] = Math.floor(mem.fieldBank[k]); mem.fieldBank[k] -= want[k]; }
  const xp = mem.pendingXp; mem.pendingXp = 0;
  const drops = mem.fieldDrops; mem.fieldDrops = [];
  if (!mem.owed && !xp && !drops.length && !want.boxes && !want.shards && !want.stones && !Object.keys(mem.questCounts).length) return;
  await grant(r, mem, 0, { xp, ...want, drops });
}

// 몬스터는 섬 가운데를 돌아다니고, 가끔(30%) 가까운 사람 쪽으로 다가옵니다 (만나기 쉽게)
function wander(r) {
  const now = Date.now();
  const people = [...r.members.values()].map(mem => posAt(mem.motion, now));
  for (const m of r.monsters.values()) {
    if (m.frozenUntil > now || m.slam) continue; // 멈춤 · 반격 준비 중이면 그 자리에
    const calm = m.zone && m.angryUntil <= now;
    if (calm && Math.random() < 0.5) continue; // 자유 사냥터의 얌전한 몬스터는 반씩만 움직임 (통신도 아낌)
    const speed = H.MONSTER_KINDS[m.kind].speed;
    const cur = posAt(m.motion, now);
    let x = cur.x + rand(-0.12, 0.12), y = cur.y + rand(-0.12, 0.12);
    if (people.length && !calm && Math.random() < 0.3) {
      const near = people.reduce((a, b) => (distPx(cur, a) <= distPx(cur, b) ? a : b));
      x = cur.x + (near.x - cur.x) * 0.5 + rand(-0.03, 0.03);
      y = cur.y + (near.y - cur.y) * 0.5 + rand(-0.03, 0.03);
    }
    x = clamp(x, MON_ZONE.minX - 0.1, MON_ZONE.maxX + 0.1);
    y = clamp(y, MON_ZONE.minY - 0.1, MON_ZONE.maxY + 0.05);
    if (m.zone) ({ x, y } = keepInZone(m.zone, { x, y }));
    const dur = Math.round(distPx(cur, { x, y }) / speed * 1000);
    Object.assign(m.motion, { x0: cur.x, y0: cur.y, x1: x, y1: y, t0: now, dur });
    broadcast(r, { t: 'hmove', id: m.id, x, y, dur });
  }
}
// ── 반격: 1초마다 가까이 사람이 있는 몬스터가 확률로 반격 준비 → windupMs 뒤 범위 안 사람 기절 (game/hunt.js MONSTER_SLAM) ──
function slamTick(r) {
  const now = Date.now();
  const people = [...r.members.values()].map(mem => posAt(mem.motion, now));
  if (!people.length) return;
  for (const m of r.monsters.values()) {
    if (m.slam || m.frozenUntil > now || now < (m.nextSlamAt || 0)) continue;
    if (m.zone && m.angryUntil <= now) continue; // 자유 사냥터: 때린 몬스터만 반격
    const cur = posAt(m.motion, now);
    if (!people.some(p => distPx(cur, p) <= H.SLAM_TRIGGER_PX)) continue;
    if (Math.random() < H.MONSTER_SLAM[m.kind].chancePerSec) startSlam(r, m, now);
  }
}
function startSlam(r, m, now = Date.now()) {
  const def = H.MONSTER_SLAM[m.kind];
  const cur = posAt(m.motion, now);
  Object.assign(m.motion, { x0: cur.x, y0: cur.y, x1: cur.x, y1: cur.y, t0: now, dur: 0 }); // 제자리에 멈춰 힘을 모음
  m.slam = { x: cur.x, y: cur.y, timer: setTimeout(() => doSlam(r, m), def.windupMs) };
  m.nextSlamAt = now + def.windupMs + H.SLAM_COOLDOWN_MS;
  broadcast(r, { t: 'hwarn', id: m.id, x: cur.x, y: cur.y, radius: def.radiusPx, ms: def.windupMs });
}
function doSlam(r, m) {
  const slam = m.slam;
  m.slam = null;
  if (!slam || !rooms.has(r.id) || !r.monsters.has(m.id)) return;
  const now = Date.now();
  const def = H.MONSTER_SLAM[m.kind];
  if (m.frozenUntil > now) { broadcast(r, { t: 'hslam', id: m.id, x: slam.x, y: slam.y, radius: def.radiusPx, canceled: true, stunned: [] }); return; } // 얼음으로 취소
  const stunned = [], guarded = [];
  for (const mem of r.members.values()) {
    const cur = posAt(mem.motion, now);
    if (distPx(cur, slam) > def.radiusPx) continue;
    if (LS.isTop((mem.entry.info.skills || {}).haste) && now >= mem.guardAt) { // 질주 10단계: 30초마다 기절을 한 번 막음
      mem.guardAt = now + LS.GUARD_EVERY_MS;
      guarded.push(mem.entry.info.id);
      continue;
    }
    const ms = Math.round(def.stunMs * (1 - mem.hunter.stunPct / 100));
    mem.stunUntil = now + ms;
    Object.assign(mem.motion, { x0: cur.x, y0: cur.y, x1: cur.x, y1: cur.y, t0: now, dur: 0 }); // 그 자리에 멈춤
    stunned.push({ id: mem.entry.info.id, x: cur.x, y: cur.y, ms });
  }
  broadcast(r, { t: 'hslam', id: m.id, x: slam.x, y: slam.y, radius: def.radiusPx, ms: def.stunMs, stunned, guarded });
}
function clearSlams(r) {
  for (const m of r.monsters.values()) if (m.slam) { clearTimeout(m.slam.timer); m.slam = null; }
}

// 이 웨이브가 있는 층의 첫 웨이브
const floorStart = (wave) => H.floorFirstWave(H.floorOf(wave));
// 시간 안에 못 잡음 → 마지막 보스 웨이브 다음부터 다시 (5초 뒤)
function failWave(r) {
  if (!rooms.has(r.id)) return;
  const back = floorStart(r.wave);
  broadcast(r, { t: 'hfail', wave: r.wave, back, retryInMs: RETRY_MS });
  clearSlams(r);
  r.monsters = new Map();
  r.wave = back;
  r.waveTimer = setTimeout(() => startWave(r), RETRY_MS);
}
// 던전에 아무도 없으면 멈춤 (깨다 만 웨이브는 실패와 같이 그 층 처음부터) → 누가 들어오면 enter 가 다시 시작
function pauseDungeon(r) {
  clearTimeout(r.waveTimer);
  r.waveTimer = null;
  if (r.monsters.size > 0) r.wave = floorStart(r.wave);
  clearSlams(r);
  r.monsters = new Map();
  r.waveEndsAt = 0;
}

// ── 피해 ──
// sure = 반드시 치명타 (강타 10단계)
function hitMonster(r, mem, m, dmg, skill, sure = false) {
  const h = mem.hunter;
  const crit = sure || Math.random() * 100 < h.critPct;
  let x = crit ? 2 + h.critDmgPct / 100 : 1;
  if (m.kind === 'boss') x *= 1 + h.bossPct / 100;
  if (m.weakUntil > Date.now()) x *= 1 + LS.FREEZE_WEAK_PCT / 100; // 얼음 10단계로 멈춘 동안 (누가 때려도)
  const real = Math.max(1, Math.min(m.hp, Math.round(dmg * x)));
  m.hp -= real;
  mem.waveDmg += real;
  mem.lastActAt = Date.now();
  if (m.zone) { const id = mem.entry.info.id; m.dmgBy.set(id, (m.dmgBy.get(id) || 0) + real); m.angryUntil = Date.now() + H.FIELD_ANGER_MS; }
  broadcast(r, { t: 'hhit', id: m.id, by: mem.entry.info.id, dmg: real, crit, skill: skill || null, hp: m.hp });
  if (m.hp <= 0) killMonster(r, mem, m);
}
function killMonster(r, mem, m) {
  if (m.slam) { clearTimeout(m.slam.timer); m.slam = null; }
  r.monsters.delete(m.id);
  if (m.zone) return killFieldMonster(r, m);
  const xpAll = Math.round(H.killXp(r.level, m.kind) * H.depthRewardX(r.wave));
  for (const x of r.members.values()) { // 함께 싸우는 사람 모두 경험치 · 장비 · 퀘스트 횟수 · 랭킹 점수
    const xp = fighting(x) ? Math.round(xpAll * (1 + x.hunter.xpPct / 100)) : 0;
    if (xp) {
      x.pendingXp += xp;
      if (Math.random() < H.gearDropChance(m.kind)) x.pendingDrops += 1; // 장비는 사람마다 따로 (마지막 한 대를 다투지 않게)
      countKill(x, m);
      x.score += killScore(r.level, m.kind, x.hunter.level, { wave: r.wave });
    }
    sendTo(x.entry, { t: 'hdead', id: m.id, by: mem.entry.info.id, xp });
  }
  if (r.monsters.size === 0) clearWave(r);
}
function clearWave(r) {
  clearTimeout(r.waveTimer);
  const wave = r.wave;
  const party = fighters(r);
  broadcast(r, { t: 'hclear', wave, nextInMs: NEXT_WAVE_MS });
  for (const mem of r.members.values()) {
    if (fighting(mem)) grantWave(r, mem, wave, party).catch(err => console.error('[HUNT] 보상 실패', err.message));
    else sendTo(mem.entry, { t: 'hnotice', text: '이번 웨이브에서 싸우지 않아 보상이 없습니다.' });
  }
  r.wave += 1;
  r.waveTimer = setTimeout(() => startWave(r), NEXT_WAVE_MS);
}

// 웨이브 보상 (사람마다): 경험치 · 상자(세이브에서 바로 열림) · 강화석 · 신화 조각(대장) · 장비. 함께 싸운 사람 수만큼 더
async function grantWave(r, mem, wave, party = 1) {
  if (wave < 1 && !(mem.pendingXp > 0 || mem.pendingDrops > 0 || mem.owed || Object.keys(mem.questCounts).length)) return;
  const xp = mem.pendingXp; mem.pendingXp = 0;
  const drops = Array(mem.pendingDrops).fill(r.level); mem.pendingDrops = 0;
  await grant(r, mem, wave, { xp, drops, ...H.waveReward(r.level, wave, mem.hunter.rewardPct, party), stones: H.waveStones(r.level, wave, mem.hunter.rewardPct, party) }, party);
}
// 보상 저장 · 알림 (던전 웨이브 · 자유 사냥터 정산 공통). want: { xp, boxes, shards, stones(하루 상한 없음), drops: [장비 레벨...] }, party: 함께 싸운 사람 수(화면 표시용)
async function grant(r, mem, wave, want, party = 1) {
  const userId = mem.entry.info.id;
  want = addWant(want, mem.owed); mem.owed = null; // 지난번에 저장하지 못한 보상이 있으면 함께
  const { xp, stones, drops } = want;
  const counts = mem.questCounts; mem.questCounts = {};
  if (wave > 0) counts.wave = (counts.wave || 0) + 1;
  const score = Math.floor(mem.score); mem.score -= score;
  const day = getDay();
  const result = await withUserTransaction(userId, async (client) => {
    const u = (await client.query('SELECT hunt_xp, hunt_daily, hunt_best FROM users WHERE id = $1 FOR UPDATE', [userId])).rows[0];
    if (!u) return null; // 그 사이 지운 계정
    const daily = u.hunt_daily && u.hunt_daily.day === day ? u.hunt_daily : { day, boxes: 0, shards: 0 };
    const cap = H.DAILY_CAP; // null 이면 상한 없음 (하루 받은 양은 계속 기록)
    const boxes = cap ? Math.max(0, Math.min(want.boxes, cap.boxes - daily.boxes)) : want.boxes;
    const shards = cap ? Math.max(0, Math.min(want.shards, cap.shards - daily.shards)) : want.shards;
    const before = M.progressOf(u.hunt_xp);
    const newXp = Number(u.hunt_xp) + xp;
    await client.query('UPDATE users SET hunt_xp = $2, hunt_daily = $3, hunt_stones = hunt_stones + $4 WHERE id = $1',
      [userId, newXp, JSON.stringify({ day, boxes: daily.boxes + boxes, shards: daily.shards + shards }), stones]);
    // 던전 최고 기록 (방 수준마다)
    const prevBest = Number((u.hunt_best || {})[r.level]) || 0;
    if (wave > prevBest) await client.query('UPDATE users SET hunt_best = hunt_best || jsonb_build_object($2::text, $3::int) WHERE id = $1', [userId, String(r.level), wave]);
    const obtained = await rewards.openBoxes(client, userId, boxes);
    await rewards.addShards(client, userId, shards);
    const gear = [];
    for (const lv of drops) gear.push(await dropGear(client, userId, lv));
    await quests.bump(client, userId, counts);
    const week = await huntRank.addScore(client, userId, score); // 이번 주 랭킹 { gain, score, rank }
    return { quests: await quests.view(client, userId), week, boxes, shards, stones, obtained, gear, best: Math.max(prevBest, wave), newBest: wave > prevBest && prevBest > 0, capped: boxes < want.boxes || shards < want.shards, level: M.progressOf(newXp), before };
  }).catch(err => { // 저장에 실패하면 모두 되돌려 두고 다음 저장 때 다시
    mem.owed = addWant(want, mem.owed);
    mem.score += score;
    for (const [k, n] of Object.entries(counts)) mem.questCounts[k] = (mem.questCounts[k] || 0) + n;
    throw err;
  });
  if (!result) return;
  mem.quest = result.quests.main;
  sendTo(mem.entry, { t: 'hreward', wave, xp, party, ...result });
  if (result.level.level > result.before.level || masteryLevel(result.level) > masteryLevel(result.before)) {
    mem.hunter = await loadHunter(userId);
    broadcast(r, { t: 'hlevel', id: userId, level: result.level.level, mastery: masteryLevel(result.level) });
  }
}
// 보상 둘을 더함 { xp, boxes, shards, stones, drops }
function addWant(a, b) {
  if (!b) return a;
  const sum = { drops: [...a.drops, ...b.drops] };
  for (const k of ['xp', 'boxes', 'shards', 'stones']) sum[k] = (a[k] || 0) + (b[k] || 0);
  return sum;
}
// 장비 하나 떨구기 (등급 · 부위는 무작위)
async function dropGear(client, userId, level) {
  const total = Object.values(H.GEAR_RARITY_WEIGHT).reduce((a, b) => a + b, 0);
  let roll = Math.random() * total;
  let rarity = 'common';
  for (const [k, w] of Object.entries(H.GEAR_RARITY_WEIGHT)) { if ((roll -= w) < 0) { rarity = k; break; } }
  const slot = H.SLOT_KEYS[Math.floor(Math.random() * H.SLOT_KEYS.length)];
  return rewards.giveGear(client, userId, { slot, rarity, level });
}

// ── 들어가기 · 나가기 ──
// 방 만들기 · 들어가기 (한 사람이 한 번에 하나씩). DB를 읽는 동안 연결이 끊기거나 방이 바뀔 수 있어서, 읽은 뒤 다시 확인하고
// 그다음은 기다림 없이 한 번에 처리합니다. (예전에는 읽는 사이 같은 요청이 여러 번 오면 방이 여러 개 생기고 사람이 방에 남았음)
async function openOrJoin(entry, msg, ctx) {
  const userId = entry.info.id;
  const notice = (text) => sendTo(entry, { t: 'hnotice', text });
  const create = msg.t === 'hcreate';
  const problem = () => {
    if (userRoom.has(userId)) return '이미 사냥방에 있습니다.';
    if (create) return createProblem(userId);
    const r = rooms.get(Number(msg.id));
    if (!r) return msg.back ? '자리를 비운 사이 사냥방이 닫혔습니다.' : '없는 방입니다.';
    return r.members.size >= H.PARTY_MAX ? '방이 가득 찼습니다.' : null;
  };
  let why = problem();
  if (why) return notice(why);
  const [hunter, quest] = await Promise.all([loadHunter(userId), quests.view(db, userId).then(v => v.main)]);
  if (entry.ws.readyState !== entry.ws.OPEN) return; // 읽는 사이 연결이 끊김
  why = problem();
  if (why) return notice(why);
  let r;
  if (create) {
    const max = Math.min(H.LEVEL_MAX, hunter.level + H.ROOM_LIMITS.createAbove);
    const level = Math.floor(Number(msg.level));
    if (!(level >= 1 && level <= max)) return notice(`방 수준은 1 ~ ${max} 사이로 고르십시오.`);
    // 던전 시작 층: 최고 기록의 절반까지 (넘게 보내면 그 끝으로)
    const floor = Math.min(H.startFloorMax(hunter.best, level), Math.max(1, Math.floor(Number(msg.floor)) || 1));
    r = openRoom(entry, msg.mode === 'field' ? 'field' : 'dungeon', level, H.floorFirstWave(floor));
  } else {
    r = rooms.get(Number(msg.id));
    if (hunter.level < r.level - H.ROOM_LIMITS.joinBelow) return notice(`사냥 레벨 ${r.level - H.ROOM_LIMITS.joinBelow} 이상만 들어갈 수 있습니다.`);
  }
  ctx.leavePlaza();
  enter(entry, r, ctx, hunter, quest);
}
function createProblem(userId) {
  const now = Date.now();
  if (now - (lastCreateAt.get(userId) || 0) < H.ROOM_LIMITS.createCooldownMs) return '방금 방을 만들었습니다. 잠시 후 다시 만들어 주십시오.';
  if (rooms.size < H.ROOM_LIMITS.maxRooms) return null;
  // 방이 다 찼으면 비어 있는 방부터 비움
  const empty = [...rooms.values()].find(r => r.members.size === 0);
  if (!empty) return '사냥방이 너무 많습니다. 열린 방에 들어가 주십시오.';
  closeRoom(empty);
  return null;
}
function openRoom(entry, mode, level, wave = 1) {
  const userId = entry.info.id;
  const now = Date.now();
  // 내가 만들고 비워 둔 방은 닫음 (한 사람이 빈 방을 여러 개 남기지 않게)
  for (const x of [...rooms.values()]) if (x.hostId === userId && x.members.size === 0) closeRoom(x);
  lastCreateAt.set(userId, now);
  if (lastCreateAt.size > 5000) for (const [k, at] of lastCreateAt) if (now - at > H.ROOM_LIMITS.createCooldownMs) lastCreateAt.delete(k);
  const r = { id: ++roomSeq, mode, zones: mode === 'field' ? H.fieldZones(level) : null, level, hostId: userId, hostName: entry.info.nickname, members: new Map(), monsters: new Map(), wave: mode === 'field' ? 1 : wave, waveTimer: null, waveEndsAt: 0, chats: [] };
  rooms.set(r.id, r);
  r.moveTimer = setInterval(() => wander(r), STEP_MS);
  r.slamTimer = setInterval(() => slamTick(r), 1000);
  r.lifeTimer = setTimeout(() => closeWith(r, '사냥방이 오래 열려 있어 닫습니다. 새로 만들어 주십시오.'), mode === 'field' ? H.ROOM_LIMITS.fieldLifeMs : H.ROOM_LIMITS.maxLifeMs);
  if (mode === 'field') {
    startField(r);
    r.settleTimer = setInterval(() => { for (const m of r.members.values()) settleField(r, m).catch(err => console.error('[HUNT] 보상 실패', err.message)); }, FIELD_SETTLE_MS);
  }
  return r;
}
function enter(entry, r, ctx, hunter, quest) {
  clearTimeout(r.closeTimer);
  const now = Date.now();
  const angle = Math.random() * Math.PI * 2;
  const at = r.mode === 'field' ? H.FIELD_CAMP : START;
  const sx = at.x + Math.cos(angle) * rand(40, 90) / WORLD.w, sy = at.y + Math.sin(angle) * rand(40, 90) / WORLD.h;
  const mem = { entry, hunter, waveDmg: 0, pendingXp: 0, pendingDrops: 0, fieldBank: { boxes: 0, shards: 0, stones: 0 }, fieldDrops: [], questCounts: {}, quest, score: 0, owed: null, joinedAt: now, lastActAt: 0, lastTapAt: 0, lastChatAt: 0, lastMoveAt: 0, skillReady: {}, stunUntil: 0, guardAt: 0, ctx,
    motion: { x0: sx, y0: sy, x1: sx, y1: sy, t0: now, dur: 0 } };
  applyStats(mem);
  r.members.set(entry.info.id, mem);
  userRoom.set(entry.info.id, r.id);
  sendTo(entry, { t: 'hinit', room: roomState(r), me: entry.info.id, ...statsOf(mem),
    range: { hitPx: HIT_RANGE_PX - 10, bossBonusPx: BOSS_RANGE_BONUS_PX }, partyPct: H.PARTY_REWARD_PCT });
  broadcast(r, { t: 'hjoin', member: memberPublic(mem) });
  if (r.mode === 'dungeon' && !r.waveTimer) r.waveTimer = setTimeout(() => startWave(r), FIRST_WAVE_MS); // 새 방이거나 비어서 멈춰 있던 방
}
// 걷는 속도 · 사거리 (초월 혜택 + 질주 + 추가 능력 + 숙련)
function applyStats(mem) {
  mem.speed = mem.ctx.speedOf(mem.entry.info);
  mem.rangePx = (mem.ctx.perksOf(mem.entry.info).rangePx || 0) + mem.hunter.rangePx;
}
// 화면에 보내는 내 능력치 (들어올 때 hinit · 바뀌었을 때 hstat)
function statsOf(mem) {
  return { hunter: mem.hunter, skills: skillsOf(mem), perks: { ...mem.ctx.perksOf(mem.entry.info), rangePx: mem.rangePx }, speed: mem.speed };
}
// 남은 보상을 저장하고 알림. 던전은 깨지 못한 웨이브의 경험치 · 장비만 (상자 · 조각은 웨이브를 깨야)
function settleLeft(r, mem) {
  (r.mode === 'field' ? settleField(r, mem) : grantWave(r, mem, 0)).catch(err => console.error('[HUNT] 보상 실패', err.message));
}
function leave(entry, why) {
  const r = rooms.get(userRoom.get(entry.info.id));
  const mem = r && r.members.get(entry.info.id);
  if (!mem || mem.entry !== entry) return false; // 사냥방에 없거나, 새 연결이 이미 그 자리에 있음
  userRoom.delete(entry.info.id);
  r.members.delete(entry.info.id);
  settleLeft(r, mem);
  broadcast(r, { t: 'hleave', id: entry.info.id, why });
  if (r.hostId === entry.info.id && r.members.size > 0) {
    const next = r.members.values().next().value;
    r.hostId = next.entry.info.id; r.hostName = next.entry.info.nickname;
    broadcast(r, { t: 'hhost', id: r.hostId });
  }
  if (r.members.size === 0) {
    if (r.mode === 'dungeon') pauseDungeon(r);
    r.closeTimer = setTimeout(() => closeRoom(r), H.ROOM_LIMITS.emptyCloseMs);
  }
  return true;
}
function closeWith(r, text) { broadcast(r, { t: 'hnotice', text }); closeRoom(r); }
function closeRoom(r) {
  clearTimeout(r.waveTimer); clearTimeout(r.closeTimer); clearTimeout(r.lifeTimer); clearInterval(r.moveTimer); clearInterval(r.slamTimer); clearInterval(r.settleTimer);
  clearSlams(r);
  for (const mem of r.members.values()) {
    settleLeft(r, mem);
    userRoom.delete(mem.entry.info.id); sendTo(mem.entry, { t: 'hclosed' });
  }
  rooms.delete(r.id);
}
// 배운 스킬 + 장갑 추가 능력(대기시간 · 범위). 2026-12-24: 회오리는 스킬 창에 ×7로 보이는데 사냥방에서만 ×6이었음 → 보이는 숫자 그대로
function skillsOf(mem) {
  const sk = mem.entry.info.skills || LS.normalizeSkills({});
  const { coolPct, areaPx } = mem.hunter;
  const cooldownMs = (key) => Math.round(LS.SKILLS[key].cooldownMs * (1 - coolPct / 100));
  return {
    smash: { lv: sk.smash, cooldownMs: cooldownMs('smash'), mult: LS.smashMult(sk.smash), rangeBonusPx: LS.SKILLS.smash.rangeBonusPx + areaPx },
    whirl: { lv: sk.whirl, cooldownMs: cooldownMs('whirl'), mult: LS.whirlMult(sk.whirl), radiusPx: LS.whirlRadiusPx(sk.whirl) + areaPx },
    freeze: { lv: sk.freeze, cooldownMs: cooldownMs('freeze'), durMs: LS.freezeMs(sk.freeze), radiusPx: LS.SKILLS.freeze.radiusPx + areaPx },
  };
}
// 회오리 한 바퀴: 지금 내 둘레의 몬스터 모두
function whirl(r, mem, sk, dmg) {
  const now = Date.now();
  const me = posAt(mem.motion, now);
  broadcast(r, { t: 'hskillfx', key: 'whirl', x: me.x, y: me.y, radius: sk.radiusPx });
  for (const m of [...r.monsters.values()]) if (r.monsters.has(m.id) && distPx(me, posAt(m.motion, now)) <= sk.radiusPx + SKILL_SLACK_PX) hitMonster(r, mem, m, dmg, 'whirl');
}

// lib/lobby.js 에서 부름. ctx: { leavePlaza(), enterPlaza(), chatCheck(userId) → Promise<막힘 문구|null>, recordChat(userId, text), countChat() 퀘스트용,
//   speedOf(info) 걷는 속도(px/초), perksOf(info) 초월 혜택(rangePx 등) }
async function handle(entry, msg, ctx) {
  const userId = entry.info.id;
  const now = Date.now();
  if (msg.t === 'hlist') {
    if (now - (entry.huntListAt || 0) < LIST_GAP_MS) return;
    entry.huntListAt = now;
    const h = await loadHunter(userId);
    // starts: 방 수준마다 고를 수 있는 던전 시작 층의 끝 (1 ~ 만들 수 있는 가장 높은 방)
    const starts = Array.from({ length: Math.min(H.LEVEL_MAX, h.level + H.ROOM_LIMITS.createAbove) }, (_, i) => H.startFloorMax(h.best, i + 1));
    sendTo(entry, { t: 'hrooms', rooms: listRooms(), myLevel: h.level, mastery: masteryLevel(h), best: h.best, starts });
    return;
  }
  if (msg.t === 'hcreate' || msg.t === 'hjoin') {
    if (entry.huntBusy) return; // 앞의 요청을 처리하는 중
    entry.huntBusy = true;
    try { await openOrJoin(entry, msg, ctx); } finally { entry.huntBusy = false; }
    return;
  }
  if (msg.t === 'hleave') { if (leave(entry, 'leave')) ctx.enterPlaza(); return; }
  const r = rooms.get(userRoom.get(userId));
  const mem = r && r.members.get(userId);
  if (!mem) return;
  // 기절 중에는 걷기 · 공격 · 스킬 막힘 (채팅은 됨)
  if (now < mem.stunUntil && (msg.t === 'hwalk' || msg.t === 'htap' || msg.t === 'hskill')) return;
  if (msg.t === 'htestwave' && TEST_MODE) { clearSlams(r); r.wave = Number(msg.wave); startWave(r); return; } // 자동 시험 전용: 이 웨이브를 바로 시작
  if (msg.t === 'htestidle' && TEST_MODE) { mem.lastActAt = mem.joinedAt = now - (Number(msg.ms) || 0); return; } // 자동 시험 전용: 이만큼 쉰 것으로 침
  if (msg.t === 'htestslam' && TEST_MODE) { // 자동 시험 전용: 나와 가장 가까운 몬스터가 바로 반격
    const me = posAt(mem.motion, now);
    const m = [...r.monsters.values()].filter(x => !x.slam).sort((a, b) => distPx(me, posAt(a.motion, now)) - distPx(me, posAt(b.motion, now)))[0];
    if (m) { // 시험이 운에 좌우되지 않게 몬스터를 내 자리로 옮긴 뒤 반격
      Object.assign(m.motion, { x0: me.x, y0: me.y, x1: me.x, y1: me.y, t0: now, dur: 0 });
      startSlam(r, m, now);
    }
    return;
  }
  if (msg.t === 'hwalk') {
    if (now - mem.lastMoveAt < MOVE_GAP_MS) return;
    mem.lastMoveAt = now;
    const x = clamp(msg.x, WALK.minX, WALK.maxX), y = clamp(msg.y, WALK.minY, WALK.maxY);
    const cur = posAt(mem.motion, now);
    const dur = Math.round(distPx(cur, { x, y }) / mem.speed * 1000);
    Object.assign(mem.motion, { x0: cur.x, y0: cur.y, x1: x, y1: y, t0: now, dur });
    for (const o of r.members.values()) if (o !== mem) sendTo(o.entry, { t: 'hpm', id: userId, x, y, dur });
  } else if (msg.t === 'htap') {
    if (now - mem.lastTapAt < TAP_GAP_MS) return;
    mem.lastTapAt = now;
    const m = r.monsters.get(Number(msg.mid));
    if (!m) return;
    if (distPx(posAt(mem.motion, now), posAt(m.motion, now)) > hitRange(mem, m)) return sendTo(entry, { t: 'hfar' });
    hitMonster(r, mem, m, mem.hunter.tapDmg, null);
  } else if (msg.t === 'hskill') {
    const key = msg.key;
    const sk = skillsOf(mem)[key];
    if (!sk || sk.lv < 1 || now < (mem.skillReady[key] || 0) || r.monsters.size === 0) return;
    const me = posAt(mem.motion, now);
    const dist = (m) => distPx(me, posAt(m.motion, now));
    const dmg = mem.hunter.tapDmg * (1 + mem.hunter.skillPct / 100) * (sk.mult || 0);
    // 닿는 몬스터: 강타 = 사거리 + 보너스 안의 고른 몬스터(없으면 가장 가까운), 회오리 · 얼음 = 내 둘레 반지름 안
    let targets;
    if (key === 'smash') {
      const inReach = [...r.monsters.values()].filter(m => dist(m) <= hitRange(mem, m) + sk.rangeBonusPx);
      const picked = inReach.find(m => m.id === Number(msg.mid)) || inReach.sort((a, b) => dist(a) - dist(b))[0];
      targets = picked ? [picked] : [];
    } else {
      targets = [...r.monsters.values()].filter(m => dist(m) <= sk.radiusPx + SKILL_SLACK_PX);
    }
    if (!targets.length) return sendTo(entry, { t: 'hfar', skill: key });
    mem.skillReady[key] = now + sk.cooldownMs;
    mem.lastActAt = now;
    mem.questCounts.cast = (mem.questCounts.cast || 0) + 1;
    const top = LS.isTop(sk.lv); // 10단계 특별 효과
    if (key === 'smash') hitMonster(r, mem, targets[0], dmg, key, top);
    else if (key === 'whirl') {
      whirl(r, mem, sk, dmg);
      if (top) setTimeout(() => { if (rooms.has(r.id) && r.members.get(userId) === mem) whirl(r, mem, sk, dmg); }, LS.WHIRL_AGAIN_MS);
    } else if (key === 'freeze') {
      const until = now + sk.durMs;
      for (const m of targets) {
        const cur = posAt(m.motion, now);
        m.frozenUntil = until;
        if (top) m.weakUntil = until;
        Object.assign(m.motion, { x0: cur.x, y0: cur.y, x1: cur.x, y1: cur.y, t0: now, dur: 0 });
      }
      broadcast(r, { t: 'hskillfx', key, x: me.x, y: me.y, radius: sk.radiusPx });
      broadcast(r, { t: 'hfreeze', by: userId, ms: sk.durMs, weak: top, ids: targets.map(m => m.id) });
    }
    sendTo(entry, { t: 'hskillok', key, cooldownMs: sk.cooldownMs });
    settleIfDone(r, mem);
  } else if (msg.t === 'hchat') {
    const text = [...cleanText(msg.text)].slice(0, CHAT_MAX).join('');
    if (!text || now - mem.lastChatAt < CHAT_GAP_MS) return;
    mem.lastChatAt = now;
    ctx.countChat();
    const blocked = await ctx.chatCheck(userId);
    if (blocked) return sendTo(entry, { t: 'hnotice', text: blocked });
    ctx.recordChat(userId, text);
    const chat = { cid: ++chatSeq, id: userId, nickname: entry.info.nickname, transcend: entry.info.transcend, text, at: new Date(now).toISOString() };
    r.chats.push(chat);
    if (r.chats.length > 30) r.chats.shift();
    broadcast(r, { t: 'hchat', c: chat });
  }
}
// 연결이 끊기면
function disconnect(entry) { leave(entry, 'disconnect'); }
function isHunting(userId) { return userRoom.has(userId); }
// 신고할 때 (lib/lobby.js saveReport): 내가 있는 사냥방의 채팅 · 사람
function reportPlace(userId) {
  const r = rooms.get(userRoom.get(userId));
  return r ? { name: 'hunt', chats: r.chats, has: (id) => r.members.has(id) } : null;
}
// 장비 · 추가 능력 · 스킬 · 숙련이 바뀌면 방 안의 능력치도 다시 읽고 화면에 알림 (routes/gear.js · lib/lobby.js refreshPlayer)
async function refreshHunter(userId) {
  const mem = () => { const r = rooms.get(userRoom.get(userId)); return r && r.members.get(userId); };
  if (!mem()) return;
  const hunter = await loadHunter(userId);
  const now = mem(); // 읽는 사이 나갔거나 다시 들어왔을 수 있음
  if (!now) return;
  now.hunter = hunter;
  applyStats(now);
  sendTo(now.entry, { t: 'hstat', ...statsOf(now) });
}

// 퀘스트 보상을 받으면 방 안에서 지켜보는 메인 퀘스트도 다음 것으로 (routes/quests.js)
function setQuest(userId, main) {
  const r = rooms.get(userRoom.get(userId));
  const mem = r && r.members.get(userId);
  if (mem) mem.quest = main;
}

module.exports = { handle, disconnect, isHunting, reportPlace, refreshHunter, setQuest, listRooms, openCount, loadHunter, ARENA, WORLD, HIT_RANGE_PX };
