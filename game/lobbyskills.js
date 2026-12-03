// game/lobbyskills.js
// 광장 스킬: 스킬 포인트로 배우고 광장 레이드에서 씁니다. (서버 lib/lobby.js · 화면 public/app.js 가 같은 표를 씀)
// 스킬 포인트 = 기본 1 + 초월 횟수 + 사냥 레벨 5마다 1 + 신화 조각으로 산 포인트. 배운 스킬은 언제든 무료로 초기화.
// 조각으로는 초월 횟수만큼만 살 수 있습니다 (조각이 아무리 많아도 초월이 모자라면 못 삼, 최대 10).
// - 강타(smash): 한 대상에 큰 피해. 처음부터 1레벨
// - 회오리(whirl): 내 주변 모든 대상(거대 상자 · 미믹)에 피해 — 미믹이 몰려 있을 때
// - 얼음 결박(freeze): 내 주변 대상을 잠깐 멈춤 — 빠른 미믹 잡기 · 거대 상자 도망 막기
// - 질주(haste): 이동 속도 (패시브)

const SKILLS = {
  smash:  { key: 'smash',  name: '강타',     type: 'active',  max: 5, free: 1, cooldownMs: 12000, rangeBonusPx: 40 },
  whirl:  { key: 'whirl',  name: '회오리',   type: 'active',  max: 5, free: 0, cooldownMs: 15000 },
  freeze: { key: 'freeze', name: '얼음 결박', type: 'active',  max: 5, free: 0, cooldownMs: 20000, radiusPx: 220 },
  haste:  { key: 'haste',  name: '질주',     type: 'passive', max: 5, free: 0 },
};
const SKILL_KEYS = Object.keys(SKILLS);
const SP_BASE = 1;
const SP_BUY_MAX = 10;
const spBuyCost = (bought) => 100 * (bought + 1); // 신화 조각: 100 · 200 · 300 …

const smashMult = (lv) => 4 + 2 * lv;          // ×6 · ×8 · ×10 · ×12 · ×14
const whirlMult = (lv) => 2 + lv;              // ×3 ~ ×7 (맞는 대상마다)
const whirlRadiusPx = (lv) => 170 + 20 * lv;   // 190 ~ 270
const freezeMs = (lv) => 1500 + 500 * lv;      // 2초 ~ 4초
const hasteSpeedPct = (lv) => 6 * lv;          // +6% ~ +30%

// 저장된 값 정리 (없는 스킬 · 범위 밖 레벨 제거, 강타는 최소 1)
function normalizeSkills(raw) {
  const o = raw && typeof raw === 'object' ? raw : {};
  const out = {};
  for (const k of SKILL_KEYS) out[k] = Math.max(SKILLS[k].free, Math.min(SKILLS[k].max, Number(o[k]) || 0));
  return out;
}
function spentPoints(skills) {
  return SKILL_KEYS.reduce((sum, k) => sum + (skills[k] - SKILLS[k].free), 0);
}
const huntPoints = (huntLevel) => Math.floor((Number(huntLevel) || 1) / 5);
function totalPoints(transcend, bought, huntLevel = 1) {
  return SP_BASE + (Number(transcend) || 0) + huntPoints(huntLevel) + (Number(bought) || 0);
}
// 조각으로 더 살 수 있는 한도
const buyCap = (transcend) => Math.min(SP_BUY_MAX, Number(transcend) || 0);

// 레벨별 수치 설명 (화면용)
function describeSkill(key, lv) {
  if (lv <= 0) return null;
  switch (key) {
    case 'smash': return `한 대상에 두드리기 피해 ×${smashMult(lv)} · 12초마다`;
    case 'whirl': return `주변 ${whirlRadiusPx(lv)}px 안 모든 대상에 피해 ×${whirlMult(lv)} · 15초마다`;
    case 'freeze': return `주변 대상을 ${(freezeMs(lv) / 1000).toFixed(1)}초 동안 멈춤 · 20초마다`;
    case 'haste': return `이동 속도 +${hasteSpeedPct(lv)}%`;
    default: return '';
  }
}
const SKILL_DESC = {
  smash: '가장 가까운 대상 하나를 세게 칩니다.',
  whirl: '주변에 있는 거대 상자와 미믹을 한꺼번에 칩니다.',
  freeze: '주변 대상을 얼려 잠깐 못 움직이게 합니다. 도망가는 거대 상자도 붙잡습니다.',
  haste: '광장에서 더 빨리 걷습니다.',
};

// 화면에 보낼 스킬 상태
function skillState(skills, transcend, bought, huntLevel = 1) {
  const s = normalizeSkills(skills);
  const total = totalPoints(transcend, bought, huntLevel);
  const cap = buyCap(transcend);
  const spent = spentPoints(s);
  return {
    points: { total, spent, free: Math.max(0, total - spent), bought: Number(bought) || 0, buyMax: SP_BUY_MAX, buyCap: cap,
      fromTranscend: Number(transcend) || 0, fromHunt: huntPoints(huntLevel),
      buyCost: (Number(bought) || 0) < cap ? spBuyCost(Number(bought) || 0) : null },
    skills: SKILL_KEYS.map(k => ({
      key: k, name: SKILLS[k].name, type: SKILLS[k].type, level: s[k], max: SKILLS[k].max, desc: SKILL_DESC[k],
      now: describeSkill(k, s[k]), next: s[k] < SKILLS[k].max ? describeSkill(k, s[k] + 1) : null,
    })),
  };
}

module.exports = {
  SKILLS, SKILL_KEYS, SP_BUY_MAX, spBuyCost, buyCap, huntPoints, normalizeSkills, spentPoints, totalPoints, skillState,
  smashMult, whirlMult, whirlRadiusPx, freezeMs, hasteSpeedPct,
};
