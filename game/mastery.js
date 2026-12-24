// game/mastery.js
// 숙련 레벨: 사냥 레벨 50 뒤에 받는 경험치로 끝없이 오름 (설계 docs/ENDGAME_DESIGN.md 4번)
// - 레벨은 users.hunt_xp 에서 계산합니다(레벨 50을 넘겨 쌓인 만큼). 저장하는 것은 포인트를 쓴 곳(users.hunt_mastery)뿐입니다.
// - 레벨마다 숙련 포인트 1점 → 공격력 · 사냥 보상 · 이동 속도 중 하나에. 언제든 무료로 되돌립니다.
// - 숙련 5레벨마다 스킬 포인트 +1 (사냥 레벨 5마다 1점과 같음, game/lobbyskills.js)

const H = require('./hunt');

const FIRST_XP = 600000;  // 숙련 0 → 1. 사냥 레벨 49 → 50(약 55만)과 비슷하게
const STEP_X = 0.1;       // 레벨마다 처음 값의 10%씩 더 듦
const needXp = (m) => Math.round(FIRST_XP * (1 + STEP_X * m));

// per = 1점마다 크기(%), max = 쓸 수 있는 끝(null = 없음)
const PERKS = {
  atk:    { name: '공격력',    per: 1,   max: null },
  reward: { name: '사냥 보상', per: 2,   max: 50 },
  speed:  { name: '이동 속도', per: 0.5, max: 20 },
};
const PERK_KEYS = Object.keys(PERKS);
const SKILL_POINT_EVERY = 5;

// 사냥 경험치 → { level, into, next, mastery }. 레벨 50 전에는 mastery = null, 뒤에는 { level, into, next }
function progressOf(xp) {
  const lv = H.levelOf(xp);
  if (lv.next !== null) return { ...lv, mastery: null };
  let left = lv.into, m = 0;
  while (left >= needXp(m)) { left -= needXp(m); m++; }
  return { ...lv, mastery: { level: m, into: left, next: needXp(m) } };
}
const levelOf = (xp) => { const p = progressOf(xp); return p.mastery ? p.mastery.level : 0; };

function normalize(raw) {
  const o = raw && typeof raw === 'object' ? raw : {};
  const out = {};
  for (const k of PERK_KEYS) out[k] = Math.min(PERKS[k].max === null ? Infinity : PERKS[k].max, Math.max(0, Math.floor(Number(o[k]) || 0)));
  return out;
}
const spentOf = (p) => PERK_KEYS.reduce((a, k) => a + p[k], 0);
// 얻는 것(%) { atk, reward, speed }
function totals(raw) {
  const p = normalize(raw);
  return Object.fromEntries(PERK_KEYS.map(k => [k, p[k] * PERKS[k].per]));
}
const skillPoints = (level) => Math.floor((Number(level) || 0) / SKILL_POINT_EVERY);

// 화면에 보낼 것
function view(xp, raw) {
  const { level, mastery } = progressOf(xp);
  const p = normalize(raw);
  return { huntLevel: level, open: Boolean(mastery), ...(mastery || { level: 0, into: 0, next: needXp(0) }), free: Math.max(0, (mastery ? mastery.level : 0) - spentOf(p)), spent: spentOf(p),
    every: SKILL_POINT_EVERY, perks: PERK_KEYS.map(k => ({ key: k, name: PERKS[k].name, used: p[k], max: PERKS[k].max, now: p[k] * PERKS[k].per, per: PERKS[k].per })) };
}

module.exports = { PERKS, PERK_KEYS, needXp, progressOf, levelOf, normalize, spentOf, totals, skillPoints, view };
