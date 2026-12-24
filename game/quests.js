// game/quests.js
// 퀘스트 표와 진행 계산 (저장 · 보상 지급은 lib/quests.js, 화면은 public/app.js 퀘스트)
//   메인(촌장): 5장짜리 이야기 (game/story.js). 1장은 튜토리얼. 모두 끝내면 완주 보상
//   서브(대장장이): 사냥 · 강화 · 광장 활동의 누적 목표. 키마다 여러 단계 (업적 역할). 모두 끝내면 완주 보상
//   반복(의뢰인): 매일 · 매주(월요일) 오전 9시에 새로 열림 + 횟수 제한 없는 토벌 의뢰
// 진행 값은 세 가지
//   누적 횟수(s): kill 몬스터 · fit 내 수준 몬스터 · fast · tank · boss · wave 던전 웨이브 · enh 강화 시도 · dis 분해 · golden 황금 상자 · raid 레이드 · cast 사냥 스킬 · chat 채팅
//   지금 상태: level 사냥 레벨 · best 던전 최고 웨이브(방 수준별) · enhMax 가장 높은 강화 · equipped 착용 수 · skill 배운 스킬 레벨 합
//             · boxes 연 상자 · crafts 합성 · upgrades 업그레이드 단계 합 (두 모드 합) · loop 완료한 토벌 의뢰 · depth 레벨 50 던전에서 깬 층
//   들르기(visit): 화면이 "봤다"고 알리면 통과 (talk 퀘스트 창 · rank 랭킹)

const { CHAPTERS, FINAL } = require('./story');
const COUNTERS = ['kill', 'fit', 'fast', 'tank', 'boss', 'wave', 'enh', 'dis', 'golden', 'raid', 'cast', 'chat'];
const FIT_BELOW = 5; // 반복 의뢰는 내 사냥 레벨 - 5 이상 몬스터만 (낮은 방에서 한 방에 잡아 보상만 챙기는 것 방지)

const MAIN = CHAPTERS.flatMap((c, chapter) => c.steps.map((s, i) => ({ ...s, chapter, last: i === c.steps.length - 1, step: i + 1 })));
const MAIN_VERSION = 2; // 이야기를 통째로 바꾸면 올림 → 메인만 처음부터 다시 (2026-12-22 5장으로 바꿈)

const SUB = [
  { key: 'kill',   text: '몬스터 잡기',        stat: 'kill',   go: 'hunt', goals: [50, 300, 1500, 6000, 20000] },
  { key: 'tank',   text: '돌상자 부수기',      stat: 'tank',   go: 'hunt', goals: [10, 60, 300, 1200] },
  { key: 'fast',   text: '날쌘 미믹 잡기',     stat: 'fast',   go: 'hunt', goals: [10, 60, 300, 1200] },
  { key: 'boss',   text: '상자 대장 잡기',     stat: 'boss',   go: 'hunt', goals: [3, 15, 60, 250] },
  { key: 'wave',   text: '던전 웨이브 깨기',   stat: 'wave',   go: 'hunt', goals: [15, 100, 500, 2000] },
  { key: 'enh',    text: '장비 강화 시도하기', stat: 'enh',    go: 'gear', goals: [10, 50, 200, 800] },
  { key: 'dis',    text: '장비 분해하기',      stat: 'dis',    go: 'gear', goals: [5, 30, 150] },
  { key: 'golden', text: '광장 황금 상자 열기', stat: 'golden', goals: [3, 15, 40, 100] }, // 2026-12-23: 400번은 광장에서 30시간을 기다려야 해서 낮춤 (한 달 플레이에서 30~41번)
  { key: 'raid',   text: '광장 레이드 성공하기', stat: 'raid',  goals: [1, 5, 15, 40] },    // 예전 200번 (한 달 플레이에서 12~17번)
];
// 깊은 층 (docs/ENDGAME_DESIGN.md 6번): 레벨 50 던전에서 처음 깬 층마다 한 번. 너무 멀어서 서브 완주 조건에는 넣지 않음(apart), 레벨 50 방을 만들 수 있는 사냥 레벨 48부터 보임(from)
const DEPTH = { key: 'depth', text: '깊은 층 도달하기', stat: 'depth', go: 'dungeon', room: 50, unit: '층', from: 48, apart: true, goals: [25, 30, 35, 40],
  rewards: [{ stones: 5000, shards: 100 }, { stones: 10000, shards: 200 }, { stones: 20000, shards: 300 }, { stones: 30000, shards: 500 }],
  titles: [null, '깊은 층의 탐험가', null, '심연의 정복자'] };
SUB.push(DEPTH);
// 광장 이름표 (lib/lobby.js): 받은 단계 수 → 둘 중 높은 것 하나
const depthTag = (claimed) => (claimed >= 4 ? 'abyss' : claimed >= 2 ? 'explorer' : null);
const SUB_REWARD = [{ stones: 30, boxes: 5 }, { stones: 100, boxes: 15 }, { stones: 300, shards: 40 }, { stones: 900, shards: 100 }, { stones: 2000, shards: 250 }];

// 반복 보상은 사냥 레벨에 맞춰 커짐. waves = 내 레벨 방 던전 보통 웨이브 몇 번 몫인지
const DAILY = [
  { key: 'd_fit',  text: '내 수준 몬스터 40마리 잡기', stat: 'fit',  goal: 40, go: 'hunt', waves: 8 },
  { key: 'd_boss', text: '상자 대장 1마리 잡기',      stat: 'boss', goal: 1,  go: 'hunt', waves: 6 },
  { key: 'd_enh',  text: '장비 강화 2번 시도하기',    stat: 'enh',  goal: 2,  go: 'gear', waves: 6 },
];
const WEEKLY = [
  { key: 'w_fit',    text: '내 수준 몬스터 500마리 잡기', stat: 'fit',    goal: 500, go: 'hunt', waves: 50, shards: 50 },
  { key: 'w_wave',   text: '던전 웨이브 50번 깨기',      stat: 'wave',   goal: 50,  go: 'hunt', waves: 40, shards: 30 },
  { key: 'w_golden', text: '광장 황금 상자 10개 열기',   stat: 'golden', goal: 10,  waves: 25, shards: 30 },
];
const LOOP = { key: 'loop', text: '토벌 의뢰: 내 수준 몬스터 50마리 잡기', stat: 'fit', goal: 50, go: 'hunt', waves: 4 };

function repeatReward(q, level) {
  const out = { stones: Math.round(q.waves * (2 + level * 0.2)), boxes: Math.round(q.waves * (1 + level * 0.4) * 0.5) };
  if (q.shards) out.shards = q.shards;
  return out;
}

// 하루 · 한 주의 번호 (한국 시간 오전 9시 = UTC 0시에 바뀜, 주는 월요일부터)
const dayId = (now = Date.now()) => Math.floor(now / 86400000);
const weekId = (now = Date.now()) => Math.floor((dayId(now) + 3) / 7);
const DAY_MS = 86400000;
const resetsIn = (now = Date.now()) => ({ day: (dayId(now) + 1) * DAY_MS - now, week: ((weekId(now) + 1) * 7 - 3) * DAY_MS - now });

// 저장된 값 정리 + 날짜가 바뀌었으면 매일 · 매주 칸을 새로 (그때의 누적 횟수를 기준점으로)
function normalize(raw, now = Date.now()) {
  const o = raw && typeof raw === 'object' ? raw : {};
  const s = {};
  for (const k of COUNTERS) s[k] = Number((o.s || {})[k]) || 0;
  const period = (p, id) => (p && p.id === id ? { id, base: p.base || {}, done: p.done || [] } : { id, base: { ...s }, done: [] });
  const story = o.mv === MAIN_VERSION ? o : {}; // 예전 이야기의 진행은 버림
  const fin = o.fin || {};
  return { s, mv: MAIN_VERSION, main: Math.min(MAIN.length, Number(story.main) || 0),
    base: Number(story.base) || 0,                                // 지금 단계가 시작될 때의 값 (from: 'now')
    pass: Number.isInteger(story.pass) ? story.pass : -1,         // 이 번호의 단계는 통과한 것으로 봄 (들르기 · 운영자 건너뛰기)
    fin: { main: Boolean(fin.main), sub: Boolean(fin.sub) }, sub: { ...(o.sub || {}) },
    day: period(o.day, dayId(now)), week: period(o.week, weekId(now)),
    loop: { base: Number((o.loop || {}).base) || 0, count: Number((o.loop || {}).count) || 0 } };
}
// 횟수 더하기 (normalize 한 상태에)
function addCounts(q, deltas) {
  for (const k of COUNTERS) if (deltas[k] > 0) q.s[k] += Math.floor(deltas[k]);
  return q;
}

// 진행 값 하나. facts = 지금 상태 { level, best: { 방 수준: 웨이브 }, enhMax, equipped, skill, boxes, crafts, upgrades }
function valueOf(q, facts, stat, room = 1) {
  if (stat in q.s) return q.s[stat];
  if (stat === 'loop') return q.loop.count;
  if (stat === 'depth') return Math.floor((Number((facts.best || {})[50]) || 0) / 5); // 5웨이브 = 1층
  if (stat === 'best') return Math.max(0, ...Object.entries(facts.best || {}).filter(([lv]) => Number(lv) >= room).map(([, w]) => Number(w)));
  return Number(facts[stat]) || 0;
}
// 메인 단계가 새로 시작됨: "지금부터" 세는 목표의 기준점 (보상을 준 뒤의 상태로 부름)
function startMain(q, facts) {
  const m = MAIN[q.main];
  q.base = m && m.from === 'now' ? valueOf(q, facts, m.stat, m.room) : 0;
  return q;
}
function mainProgress(q, facts, m) {
  if (q.pass === q.main) return m.goal;
  return m.stat === 'visit' ? 0 : valueOf(q, facts, m.stat, m.room) - q.base;
}
// 들르기 단계 통과 (지금 단계가 그 들르기일 때만). 바뀌었으면 true
function passVisit(q, key) {
  const m = MAIN[q.main];
  if (!m || m.stat !== 'visit' || m.visit !== key || q.pass === q.main) return false;
  q.pass = q.main;
  return true;
}
// 이야기 글: 끝난 장은 처음과 끝, 지금 장은 처음만
function story(q) {
  const now = q.main < MAIN.length ? MAIN[q.main].chapter : CHAPTERS.length;
  return CHAPTERS.slice(0, now + 1).map((c, i) => ({ no: i + 1, title: c.title, art: c.art, open: c.open, close: i < now ? c.close : null }));
}

// 화면용 목록
function view(q, facts, now = Date.now()) {
  const val = (stat) => valueOf(q, facts, stat);
  const card = (type, key, d, value, goal, reward, extra = {}) => ({ type, key, text: d.text, go: d.go || null, goal,
    progress: Math.max(0, Math.min(goal, value)), claimable: value >= goal, reward, ...extra });
  const m = MAIN[q.main];
  const ch = m && CHAPTERS[m.chapter];
  const main = m ? card('main', String(q.main), m, mainProgress(q, facts, m), m.goal, m.reward, {
    npc: m.npc, say: m.say, how: m.how || null, stat: m.stat, visit: m.visit || null, room: m.room || null, step: m.step, total: ch.steps.length,
    chapter: { no: m.chapter + 1, title: ch.title, tutorial: Boolean(ch.tutorial) } }) : null;
  const sub = SUB.filter(d => !d.from || facts.level >= d.from).map(d => {
    const i = Number(q.sub[d.key]) || 0;
    const done = i >= d.goals.length;
    const n = done ? d.goals.length - 1 : i;
    const c = card('sub', d.key, d, val(d.stat), d.goals[n], (d.rewards || SUB_REWARD)[n], { step: n + 1, total: d.goals.length, done, unit: d.unit || null, room: d.room || null, title: d.titles ? d.titles[n] : null });
    if (done) c.claimable = false;
    return c;
  });
  const period = (type, list, p) => list.map(d => {
    const done = p.done.includes(d.key);
    const c = card(type, d.key, d, val(d.stat) - (Number(p.base[d.stat]) || 0), d.goal, repeatReward(d, facts.level), { done });
    if (done) c.claimable = false;
    return c;
  });
  const repeat = [...period('day', DAILY, q.day), ...period('week', WEEKLY, q.week),
    card('loop', 'loop', LOOP, q.s.fit - q.loop.base, LOOP.goal, repeatReward(LOOP, facts.level), { count: q.loop.count })];
  const final = (key, value, goal) => { const c = card('final', key, FINAL[key], value, goal, FINAL[key].reward, { title: FINAL[key].title || null, done: q.fin[key] }); if (c.done) c.claimable = false; return c; };
  const counted = SUB.filter(d => !d.apart);
  const subAll = counted.reduce((a, d) => a + d.goals.length, 0);
  const subDone = counted.reduce((a, d) => a + Math.min(d.goals.length, Number(q.sub[d.key]) || 0), 0);
  return { main, sub, repeat, final: { main: final('main', q.main, MAIN.length), sub: final('sub', subDone, subAll) },
    shards: m ? m.chapter : CHAPTERS.length, resets: resetsIn(now) }; // shards = 모은 시간의 조각 (끝낸 장 수)
}
// 받은 것으로 표시 (받을 수 있는지는 view 로 먼저 확인)
function markClaimed(q, type, key) {
  if (type === 'main') q.main += 1;
  else if (type === 'final') q.fin[key] = true;
  else if (type === 'sub') q.sub[key] = (Number(q.sub[key]) || 0) + 1;
  else if (type === 'day') q.day.done.push(key);
  else if (type === 'week') q.week.done.push(key);
  else if (type === 'loop') { q.loop.base += LOOP.goal; q.loop.count += 1; } // 넘친 만큼은 다음 의뢰로
  return q;
}

module.exports = { CHAPTERS, MAIN, SUB, SUB_REWARD, depthTag, DAILY, WEEKLY, LOOP, FIT_BELOW, COUNTERS, normalize, addCounts, view, story, startMain, passVisit, markClaimed, repeatReward, dayId, weekId, resetsIn };
