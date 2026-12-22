// game/quests.js
// 퀘스트 표와 진행 계산 (저장 · 보상 지급은 lib/quests.js, 화면은 public/app.js 퀘스트)
//   메인(촌장): 한 줄로 이어지는 이야기. 첫 사냥 → 장비 → 강화 → 던전 → 끝없는 성장
//   서브(대장장이): 사냥 · 강화 · 광장 활동의 누적 목표. 키마다 여러 단계 (업적 역할)
//   반복(의뢰인): 매일 · 매주(월요일) 오전 9시에 새로 열림 + 횟수 제한 없는 토벌 의뢰
// 진행 값은 두 가지
//   누적 횟수(s): kill 몬스터 · fit 내 수준 몬스터 · fast · tank · boss · wave 던전 웨이브 · enh 강화 시도 · dis 분해 · golden 황금 상자 · raid 레이드
//   지금 상태: level 사냥 레벨 · best 최고 웨이브 · enhMax 가장 높은 강화 · equipped 착용 수 · skill 배운 스킬 레벨 합 · boxes 연 상자(두 모드 합)

const COUNTERS = ['kill', 'fit', 'fast', 'tank', 'boss', 'wave', 'enh', 'dis', 'golden', 'raid'];
const FIT_BELOW = 5; // 반복 의뢰는 내 사냥 레벨 - 5 이상 몬스터만 (낮은 방에서 한 방에 잡아 보상만 챙기는 것 방지)

// go: 화면에서 "가기"를 누르면 열 곳 (hunt 방 목록 · home 상자방 · gear 장비 · skill 스킬)
const MAIN = [
  { text: '몬스터 3마리 잡기', stat: 'kill', goal: 3, go: 'hunt', reward: { stones: 20, gear: { slot: 'weapon', rarity: 'rare' } },
    say: '어서 오십시오. 요즘 상자들이 몬스터로 변해 광장이 시끄럽습니다. 자유 사냥터에서 몇 마리만 잡아 주십시오.' },
  { text: '장비 착용하기', stat: 'equipped', goal: 1, go: 'gear', reward: { stones: 20, boxes: 5 },
    say: '솜씨가 좋으십니다. 드린 무기를 손에 들어 보십시오.' },
  { text: '내 상자방에서 상자 20개 열기', stat: 'boxes', goal: 20, go: 'home', reward: { stones: 20 },
    say: '장비를 강화하려면 재료가 필요합니다. 재료는 상자방에 쌓인 상자에서 나옵니다.' },
  { text: '장비를 +2까지 강화하기', stat: 'enhMax', goal: 2, go: 'gear', reward: { stones: 30, boxes: 10 },
    say: '이제 강화해 보십시오. 처음 몇 단계는 거의 실패하지 않습니다.' },
  { text: '던전 웨이브 3번 깨기', stat: 'wave', goal: 3, go: 'hunt', reward: { stones: 40, boxes: 10 },
    say: '준비가 됐습니다. 던전으로 내려가 보십시오. 시간 안에 모두 잡아야 다음 웨이브로 갑니다.' },
  { text: '상자 대장 1마리 잡기', stat: 'boss', goal: 1, go: 'hunt', reward: { stones: 60, gear: { slot: 'gloves', rarity: 'rare' } },
    say: '던전 5웨이브마다 상자 대장이 지키고 있습니다. 바닥에 빨간 범위가 보이면 피하십시오.' },
  { text: '사냥 레벨 5 달성', stat: 'level', goal: 5, go: 'hunt', reward: { stones: 80, shards: 10 },
    say: '대장을 이기다니 놀랍습니다. 조금 더 힘을 길러 주십시오.' },
  { text: '광장 스킬 새로 배우기', stat: 'skill', goal: 2, go: 'skill', reward: { stones: 60, boxes: 15 },
    say: '스킬 포인트가 모였을 것입니다. 마음에 드는 스킬을 하나 배워 보십시오.' },
  { text: '던전 10웨이브 깨기', stat: 'best', goal: 10, go: 'hunt', reward: { stones: 120, boxes: 20 },
    say: '2층의 몬스터는 더 단단합니다. 그 아래에 무엇이 있는지 알아봐 주십시오.' },
  { text: '장비 4부위 모두 착용하기', stat: 'equipped', goal: 4, go: 'gear', reward: { stones: 120, gear: { slot: 'charm', rarity: 'epic' } },
    say: '더 내려가려면 빈틈이 없어야 합니다. 네 부위를 모두 갖추십시오.' },
  { text: '장비를 +5까지 강화하기', stat: 'enhMax', goal: 5, go: 'gear', reward: { stones: 150, boxes: 20 }, say: '대장장이가 기다리고 있습니다. 장비를 한 단계 더 끌어올리십시오.' },
  { text: '사냥 레벨 10 달성', stat: 'level', goal: 10, go: 'hunt', reward: { stones: 200, shards: 30 }, say: '이제 광장 사람들이 이름을 알아보기 시작했습니다.' },
  { text: '장비를 +7까지 강화하기', stat: 'enhMax', goal: 7, go: 'gear', reward: { stones: 250, boxes: 30 }, say: '이제부터는 실패도 합니다. 장인의 기운이 쌓이니 포기하지 마십시오.' },
  { text: '던전 20웨이브 깨기', stat: 'best', goal: 20, go: 'hunt', reward: { stones: 300, gear: { slot: 'boots', rarity: 'epic' } }, say: '4층에서 이상한 소리가 들린다고 합니다. 확인해 주십시오.' },
  { text: '사냥 레벨 20 달성', stat: 'level', goal: 20, go: 'hunt', reward: { stones: 500, shards: 60 }, say: '깊은 곳의 기운이 강해지고 있습니다. 더 단련해 주십시오.' },
  { text: '장비를 +10까지 강화하기', stat: 'enhMax', goal: 10, go: 'gear', reward: { stones: 600, boxes: 60 }, say: '+10 장비를 든 사람은 이 광장에 몇 없습니다.' },
  { text: '던전 30웨이브 깨기', stat: 'best', goal: 30, go: 'hunt', reward: { stones: 800, gear: { slot: 'weapon', rarity: 'legendary' } }, say: '6층입니다. 돌아온 사람이 드문 곳입니다.' },
  { text: '사냥 레벨 30 달성', stat: 'level', goal: 30, go: 'hunt', reward: { stones: 1000, shards: 120 }, say: '이제 부탁할 사람이 당신뿐입니다.' },
  { text: '장비를 +12까지 강화하기', stat: 'enhMax', goal: 12, go: 'gear', reward: { stones: 1200, boxes: 100 }, say: '마지막 층을 열려면 전설로 남을 장비가 필요합니다.' },
  { text: '던전 40웨이브 깨기', stat: 'best', goal: 40, go: 'hunt', reward: { stones: 1500, shards: 200 }, say: '8층의 문이 열렸습니다. 조심하십시오.' },
  { text: '사냥 레벨 50 달성', stat: 'level', goal: 50, go: 'hunt', reward: { stones: 3000, gear: { slot: 'weapon', rarity: 'mythic' } }, say: '끝이 보입니다. 가장 강한 사냥꾼이 되어 주십시오.' },
];

const SUB = [
  { key: 'kill',   text: '몬스터 잡기',        stat: 'kill',   go: 'hunt', goals: [50, 300, 1500, 6000, 20000] },
  { key: 'tank',   text: '돌상자 부수기',      stat: 'tank',   go: 'hunt', goals: [10, 60, 300, 1200] },
  { key: 'fast',   text: '날쌘 미믹 잡기',     stat: 'fast',   go: 'hunt', goals: [10, 60, 300, 1200] },
  { key: 'boss',   text: '상자 대장 잡기',     stat: 'boss',   go: 'hunt', goals: [3, 15, 60, 250] },
  { key: 'wave',   text: '던전 웨이브 깨기',   stat: 'wave',   go: 'hunt', goals: [15, 100, 500, 2000] },
  { key: 'enh',    text: '장비 강화 시도하기', stat: 'enh',    go: 'gear', goals: [10, 50, 200, 800] },
  { key: 'dis',    text: '장비 분해하기',      stat: 'dis',    go: 'gear', goals: [5, 30, 150] },
  { key: 'golden', text: '광장 황금 상자 열기', stat: 'golden', goals: [3, 20, 100, 400] },
  { key: 'raid',   text: '광장 레이드 성공하기', stat: 'raid',  goals: [1, 10, 50, 200] },
];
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
  return { s, main: Math.min(MAIN.length, Number(o.main) || 0), sub: { ...(o.sub || {}) },
    day: period(o.day, dayId(now)), week: period(o.week, weekId(now)),
    loop: { base: Number((o.loop || {}).base) || 0, count: Number((o.loop || {}).count) || 0 } };
}
// 횟수 더하기 (normalize 한 상태에)
function addCounts(q, deltas) {
  for (const k of COUNTERS) if (deltas[k] > 0) q.s[k] += Math.floor(deltas[k]);
  return q;
}

// 화면용 목록. facts = 지금 상태 { level, best, enhMax, equipped, skill, boxes }
function view(q, facts, now = Date.now()) {
  const val = (stat) => (stat in q.s ? q.s[stat] : Number(facts[stat]) || 0);
  const card = (type, key, d, value, goal, reward, extra = {}) => ({ type, key, text: d.text, go: d.go || null, goal,
    progress: Math.max(0, Math.min(goal, value)), claimable: value >= goal, reward, ...extra });
  const m = MAIN[q.main];
  const main = m ? card('main', String(q.main), m, val(m.stat), m.goal, m.reward, { say: m.say, step: q.main + 1, total: MAIN.length }) : null;
  const sub = SUB.map(d => {
    const i = Number(q.sub[d.key]) || 0;
    const done = i >= d.goals.length;
    const n = done ? d.goals.length - 1 : i;
    const c = card('sub', d.key, d, val(d.stat), d.goals[n], SUB_REWARD[n], { step: n + 1, total: d.goals.length, done });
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
  return { main, sub, repeat, resets: resetsIn(now) };
}
// 받은 것으로 표시 (받을 수 있는지는 view 로 먼저 확인)
function markClaimed(q, type, key) {
  if (type === 'main') q.main += 1;
  else if (type === 'sub') q.sub[key] = (Number(q.sub[key]) || 0) + 1;
  else if (type === 'day') q.day.done.push(key);
  else if (type === 'week') q.week.done.push(key);
  else if (type === 'loop') { q.loop.base += LOOP.goal; q.loop.count += 1; } // 넘친 만큼은 다음 의뢰로
  return q;
}

module.exports = { MAIN, SUB, DAILY, WEEKLY, LOOP, FIT_BELOW, COUNTERS, normalize, addCounts, view, markClaimed, repeatReward, dayId, weekId };
