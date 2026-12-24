// game/lobbyskills.js
// 스킬: 스킬 포인트로 배우고 광장 레이드와 사냥방에서 씁니다. (서버 lib/lobby.js · lib/hunt.js, 화면 public/app.js 가 같은 표를 씀)
// 스킬 포인트 = 기본 1 + 초월 횟수 + 사냥 레벨 5마다 1 + 숙련 5레벨마다 1 + 신화 조각으로 산 포인트. 배운 스킬은 언제든 무료로 초기화.
// 조각으로는 초월 횟수만큼만 살 수 있습니다 (조각이 아무리 많아도 초월이 모자라면 못 삼, 최대 10).
// 5단계까지는 단계마다 1점, 6단계부터 2 · 3 · 4 · 5 · 6점 (2026-12-24, docs/ENDGAME_DESIGN.md 5번). 10단계에서 스킬마다 특별한 효과(SKILL_TOP)
// - 강타(smash): 한 대상에 큰 피해. 처음부터 1레벨
// - 회오리(whirl): 내 주변 모든 대상(거대 상자 · 미믹)에 피해 — 미믹이 몰려 있을 때
// - 얼음 결박(freeze): 내 주변 대상을 잠깐 멈춤 — 빠른 미믹 잡기 · 거대 상자 도망 막기
// - 질주(haste): 이동 속도 (패시브)

const SKILLS = {
  smash:  { key: 'smash',  name: '강타',     type: 'active',  max: 10, free: 1, cooldownMs: 12000, rangeBonusPx: 40 },
  whirl:  { key: 'whirl',  name: '회오리',   type: 'active',  max: 10, free: 0, cooldownMs: 15000 },
  freeze: { key: 'freeze', name: '얼음 결박', type: 'active',  max: 10, free: 0, cooldownMs: 20000, radiusPx: 220 },
  haste:  { key: 'haste',  name: '질주',     type: 'passive', max: 10, free: 0 },
};
const SKILL_KEYS = Object.keys(SKILLS);
const SP_BASE = 1;
const SP_BUY_MAX = 10;
const spBuyCost = (bought) => 100 * (bought + 1); // 신화 조각: 100 · 200 · 300 …

// 5단계까지는 빠르게, 6~10단계는 조금씩 (early · late 는 각각의 단계 수)
const EARLY = 5;
const SKILL_MAX = 10;
const grow = (lv, base, early, late) => base + early * Math.min(lv, EARLY) + late * Math.max(0, lv - EARLY);
const smashMult = (lv) => grow(lv, 4, 2, 1);            // ×6 ~ ×14, 10단계 ×19
const whirlMult = (lv) => grow(lv, 2, 1, 0.5);          // ×3 ~ ×7, 10단계 ×9.5 (맞는 대상마다)
const whirlRadiusPx = (lv) => grow(lv, 170, 20, 0);     // 190 ~ 270
const freezeMs = (lv) => grow(lv, 1500, 500, 200);      // 2초 ~ 4초, 10단계 5초
const hasteSpeedPct = (lv) => grow(lv, 0, 6, 2);        // +6% ~ +30%, 10단계 +40%
// 10단계 특별 효과: 강타 반드시 치명타 · 회오리 한 번 더 · 얼음에 멈춘 대상이 더 아픔 · 질주 기절 막기(사냥방)
const isTop = (lv) => lv >= SKILL_MAX;
const WHIRL_AGAIN_MS = 450;
const FREEZE_WEAK_PCT = 30;
const GUARD_EVERY_MS = 30 * 1000;
// lv 단계에서 한 단계 올리는 데 드는 포인트
const learnCost = (lv) => (lv < EARLY ? 1 : lv - EARLY + 2);

// 저장된 값 정리 (없는 스킬 · 범위 밖 레벨 제거, 강타는 최소 1)
function normalizeSkills(raw) {
  const o = raw && typeof raw === 'object' ? raw : {};
  const out = {};
  for (const k of SKILL_KEYS) out[k] = Math.max(SKILLS[k].free, Math.min(SKILLS[k].max, Number(o[k]) || 0));
  return out;
}
function spentPoints(skills) {
  let sum = 0;
  for (const k of SKILL_KEYS) for (let lv = SKILLS[k].free; lv < skills[k]; lv++) sum += learnCost(lv);
  return sum;
}
const huntPoints = (huntLevel) => Math.floor((Number(huntLevel) || 1) / 5);
// masteryPoints = 숙련 레벨로 얻은 포인트 (game/mastery.js skillPoints)
function totalPoints(transcend, bought, huntLevel = 1, masteryPoints = 0) {
  return SP_BASE + (Number(transcend) || 0) + huntPoints(huntLevel) + (Number(masteryPoints) || 0) + (Number(bought) || 0);
}
// 조각으로 더 살 수 있는 한도
const buyCap = (transcend) => Math.min(SP_BUY_MAX, Number(transcend) || 0);

// 레벨별 수치 설명 (화면용)
const secText = (ms) => `${(ms / 1000).toFixed(1).replace(/\.0$/, '')}초`;
function describeSkill(key, lv) {
  if (lv <= 0) return null;
  const every = `${secText(SKILLS[key].cooldownMs || 0)}마다`;
  switch (key) {
    case 'smash': return `한 대상에 두드리기 피해 ×${smashMult(lv)} · ${every}`;
    case 'whirl': return `둘레 ${whirlRadiusPx(lv)}px 안 모든 대상에 피해 ×${whirlMult(lv)} · ${every}`;
    case 'freeze': return `둘레의 대상을 ${secText(freezeMs(lv))} 동안 멈춤 · ${every}`;
    case 'haste': return `이동 속도 +${hasteSpeedPct(lv)}%`;
    default: return '';
  }
}
const SKILL_DESC = {
  smash: '가장 가까운 대상 하나를 세게 칩니다.',
  whirl: '둘레에 있는 대상을 한꺼번에 칩니다.',
  freeze: '둘레에 있는 대상을 얼려 잠깐 못 움직이게 합니다. 몬스터의 반격도 막습니다.',
  haste: '더 빨리 걷습니다.',
};
const SKILL_TOP = {
  smash: '반드시 치명타가 됩니다',
  whirl: '연달아 두 번 돕니다',
  freeze: `멈춘 대상이 받는 피해 +${FREEZE_WEAK_PCT}%`,
  haste: `사냥방에서 ${GUARD_EVERY_MS / 1000}초마다 기절을 한 번 막습니다`,
};

// 화면에 보낼 스킬 상태
function skillState(skills, transcend, bought, huntLevel = 1, masteryPoints = 0) {
  const s = normalizeSkills(skills);
  const total = totalPoints(transcend, bought, huntLevel, masteryPoints);
  const cap = buyCap(transcend);
  const spent = spentPoints(s);
  return {
    points: { total, spent, free: Math.max(0, total - spent), bought: Number(bought) || 0, buyMax: SP_BUY_MAX, buyCap: cap,
      fromTranscend: Number(transcend) || 0, fromHunt: huntPoints(huntLevel), fromMastery: masteryPoints,
      buyCost: (Number(bought) || 0) < cap ? spBuyCost(Number(bought) || 0) : null },
    skills: SKILL_KEYS.map(k => ({
      key: k, name: SKILLS[k].name, type: SKILLS[k].type, level: s[k], max: SKILLS[k].max, desc: SKILL_DESC[k],
      now: describeSkill(k, s[k]), next: s[k] < SKILLS[k].max ? describeSkill(k, s[k] + 1) : null,
      cost: s[k] < SKILLS[k].max ? learnCost(s[k]) : null, top: SKILL_TOP[k],
    })),
  };
}

module.exports = {
  SKILLS, SKILL_KEYS, SKILL_TOP, SP_BUY_MAX, spBuyCost, buyCap, huntPoints, learnCost, normalizeSkills, spentPoints, totalPoints, skillState,
  smashMult, whirlMult, whirlRadiusPx, freezeMs, hasteSpeedPct, isTop, WHIRL_AGAIN_MS, FREEZE_WEAK_PCT, GUARD_EVERY_MS,
};
