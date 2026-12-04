// game/hunt.js
// 사냥터 밸런스 (서버 lib/hunt.js · 장비 routes/gear.js · 설계 문서 docs/HUNT_DESIGN.md 가 이 식을 씀)
//
// 기본 생각
//  - 사냥 레벨 L(1~50)은 사냥 경험치로 오릅니다. 방을 만들 때 고르는 "방 수준" M에 맞는 몬스터가 나옵니다.
//  - 기준: 레벨 L 사람이 레벨 L 무기를 들고 레벨 L 방에서 혼자 초당 5번 두드리면 보통 몬스터를 약 4초에 잡도록
//    몬스터 체력과 사람 피해가 같은 속도로 커집니다 (hp(M) = 20 × dmg(M)). 장비가 모자라면 느리고, 좋으면 빠름.
//  - 높은 수준 방일수록 보상이 커져서(1.1배씩) 파티를 꾸려 높은 방에 가는 것이 이득. 파티 인원만큼 체력도 늘지만 덜 늘어남(0.7배씩).
//  - 보상: 상자(지금 모드 세이브에서 바로 열림) · 신화 조각(수집모드) · 사냥 장비. 하루 받을 수 있는 양에 상한 (경제가 터지지 않게)

const LEVEL_MAX = 50;
const TAP_RATE_REF = 5;      // 기준 두드리기 속도 (초당)
const TTK_REF_SEC = 4;       // 기준 처치 시간 (보통 몬스터, 혼자, 같은 레벨·장비)
const PARTY_MAX = 4;

// 사냥 레벨 L → 다음 레벨까지 경험치
// 몬스터 경험치가 1.08배씩 커지므로 필요 경험치도 같이 커지게: 레벨당 필요한 처치 수 ≈ 6.7 × L^1.5 (10레벨 약 210마리 · 30레벨 약 1,100마리)
const xpToNext = (L) => Math.round(40 * Math.pow(L, 1.5) * Math.pow(1.08, L - 1));
// 누적 경험치 → 레벨
function levelOf(xp) {
  let L = 1;
  let left = Number(xp) || 0;
  while (L < LEVEL_MAX && left >= xpToNext(L)) { left -= xpToNext(L); L++; }
  return { level: L, into: left, next: L < LEVEL_MAX ? xpToNext(L) : null };
}

// 장비 등급 (일반 ~ 신화) — 등급마다 주 능력치 배율 · 떨어질 확률(가중치)
const GEAR_RARITIES = ['common', 'rare', 'epic', 'legendary', 'mythic'];
const GEAR_RARITY_MULT = { common: 1, rare: 1.15, epic: 1.3, legendary: 1.5, mythic: 1.8 };
const GEAR_RARITY_WEIGHT = { common: 60, rare: 25, epic: 10, legendary: 4, mythic: 1 };
const GEAR_ENHANCE_MAX = 10;
const GEAR_ENHANCE_STEP = 0.06;   // 강화 1단계마다 주 능력치 +6%
// 장비 부위: 무기(두드리기 피해) · 장갑(스킬 피해 %) · 장화(치명타 확률 %) · 부적(사냥 보상 %)
const GEAR_SLOTS = {
  weapon: { name: '무기', stat: '공격력' },
  gloves: { name: '장갑', stat: '스킬 피해' },
  boots:  { name: '장화', stat: '치명타 확률' },
  charm:  { name: '부적', stat: '사냥 보상' },
};
const SLOT_KEYS = Object.keys(GEAR_SLOTS);

// 장비 주 능력치 (아이템 레벨 · 등급 · 강화)
function gearStat(slot, level, rarity, enhance = 0) {
  const m = GEAR_RARITY_MULT[rarity] || 1;
  const e = 1 + GEAR_ENHANCE_STEP * (Number(enhance) || 0);
  switch (slot) {
    case 'weapon': return Math.round(10 * Math.pow(1.06, level - 1) * m * e);           // 맨손 10
    case 'gloves': return Math.round((5 + level * 0.8) * m * e * 10) / 10;              // 스킬 피해 +%
    case 'boots':  return Math.round(Math.min(40, (2 + level * 0.3) * m * e) * 10) / 10; // 치명타 +%p (최대 40)
    case 'charm':  return Math.round((3 + level * 0.5) * m * e * 10) / 10;              // 사냥 보상 +%
    default: return 0;
  }
}

// 한 번 두드리는 피해: 사냥 레벨 · 무기 공격력(맨손 10) · 초월 혜택(광장과 같은 피해 배율)
const tapDamage = (L, weaponAtk = 10, transcendDamage = 1) => (1 + 0.1 * (L - 1)) * (weaponAtk / 10) * transcendDamage;
// 기준 피해 (같은 레벨 무기를 든 일반 등급 기준)
const refDamage = (M) => tapDamage(M, gearStat('weapon', M, 'common'));

// 몬스터: 보통 · 날쌘(잘 도망감, 체력 낮음) · 단단한(체력 높음, 느림) · 보스(5웨이브마다)
const MONSTER_KINDS = {
  normal: { name: '상자벌레', hpX: 1,   speed: 70,  xpX: 1,   art: 'lobby/mimic' },
  fast:   { name: '날쌘 미믹', hpX: 0.7, speed: 170, xpX: 1.2, art: 'lobby/mimic' },
  tank:   { name: '돌상자',   hpX: 2.5, speed: 35,  xpX: 2,   art: 'lobby/mimic' },
  boss:   { name: '상자 대장', hpX: 12,  speed: 45,  xpX: 8,   art: 'lobby/raid_boss' },
};
// 몬스터 반격 (2026-12-04 사용자 요청): 가까이 있는 사람 쪽에 위험 범위를 먼저 보여 주고(windupMs), 그 안에 남아 있으면 잠깐 기절.
// 피해는 없음. 기절 중에는 걷기 · 공격 · 스킬이 막힘. 얼음 결박으로 멈추면 반격도 취소됨
// chancePerSec: 가까이(SLAM_TRIGGER_PX) 사람이 있을 때 1초마다 반격을 시작할 확률, 한 번 반격하면 SLAM_COOLDOWN_MS 쉼
const MONSTER_SLAM = {
  normal: { chancePerSec: 0.06, radiusPx: 110, windupMs: 1200, stunMs: 1400 },
  fast:   { chancePerSec: 0.04, radiusPx: 90,  windupMs: 1000, stunMs: 1200 },
  tank:   { chancePerSec: 0.10, radiusPx: 140, windupMs: 1400, stunMs: 1600 },
  boss:   { chancePerSec: 0.20, radiusPx: 200, windupMs: 1600, stunMs: 2000 },
};
const SLAM_TRIGGER_PX = 200;
const SLAM_COOLDOWN_MS = 5000;
const partyHpX = (n) => 1 + 0.7 * (Math.max(1, n) - 1);
function monsterHp(M, kind, partySize) {
  return Math.max(5, Math.round(TTK_REF_SEC * TAP_RATE_REF * refDamage(M) * MONSTER_KINDS[kind].hpX * partyHpX(partySize)));
}

// 웨이브: 몬스터 수 = 2 + 파티 인원, 5웨이브마다 보스 한 마리. 웨이브마다 제한 시간
const WAVE_TIME_MS = 35 * 1000;
const BOSS_WAVE_TIME_MS = 60 * 1000;
function waveMonsters(wave, partySize) {
  if (wave % 5 === 0) return ['boss', 'fast', 'fast'];
  const n = 2 + Math.max(1, partySize);
  const kinds = [];
  for (let i = 0; i < n; i++) kinds.push(i % 4 === 3 ? 'tank' : i % 3 === 2 ? 'fast' : 'normal');
  return kinds;
}

// 보상
const rewardX = (M) => Math.pow(1.1, M - 1);
const killXp = (M, kind) => Math.round(6 * Math.pow(1.08, M - 1) * MONSTER_KINDS[kind].xpX);
// 웨이브를 깨면 (사람마다): 상자 · 신화 조각. 부적이 있으면 +%
function waveReward(M, wave, charmPct = 0) {
  const boss = wave % 5 === 0;
  const k = (1 + charmPct / 100) * (boss ? 3 : 1);
  return {
    boxes: Math.round((1 + M * 0.4) * k),
    shards: Math.round(Math.max(1, M / 4) * k),
  };
}
// 하루 상한 (사람마다, 한국 시간 오전 9시 기준 하루)
// 2026-12-03 사용자 결정: 상한 기능만 두고 실제로는 걸지 않음 (계속 사냥하고 싶은 사람을 막지 않음).
// 상자 경제가 흔들리면 아래 HUNT_DAILY_CAP 환경변수(예: "400,150")나 이 값을 바꿔 켬. null = 상한 없음
const DAILY_CAP = (() => {
  const env = process.env.HUNT_DAILY_CAP;
  if (env) { const [boxes, shards] = env.split(',').map(Number); if (boxes > 0 && shards > 0) return { boxes, shards }; }
  return null;
})();
// 장비가 떨어질 확률: 보통 몬스터 3%, 보스는 반드시
const gearDropChance = (kind) => (kind === 'boss' ? 1 : kind === 'tank' ? 0.08 : 0.03);

// 강화 재료: 가방의 일반~전설 아이템 (지금 모드 세이브에서 씀). +1~3 일반, +4~6 희귀, +7~8 영웅, +9~10 전설
function enhanceCost(next) {
  if (next <= 3) return { rarity: 'common', count: 5 * next };
  if (next <= 6) return { rarity: 'rare', count: 2 * (next - 3) + 1 };
  if (next <= 8) return { rarity: 'epic', count: next - 6 };
  return { rarity: 'legendary', count: next - 8 };
}
// 분해: 신화 조각
const dismantleShards = (level, rarity) => Math.max(1, Math.round((1 + level / 5) * (GEAR_RARITIES.indexOf(rarity) + 1)));

// 방 만들기 · 들어가기 제한
const ROOM_LIMITS = {
  maxRooms: 40,                 // 서버 전체 사냥방 수
  createCooldownMs: 60 * 1000,  // 한 사람이 방을 다시 만들려면
  emptyCloseMs: 20 * 1000,      // 아무도 없으면 닫힘
  maxLifeMs: 40 * 60 * 1000,    // 한 방은 최대 40분
  joinBelow: 5,                 // 내 사냥 레벨보다 이만큼 높은 방까지 들어갈 수 있음
  createAbove: 2,               // 내 사냥 레벨 + 2 까지의 방을 만들 수 있음
};

module.exports = {
  LEVEL_MAX, PARTY_MAX, xpToNext, levelOf,
  GEAR_RARITIES, GEAR_RARITY_WEIGHT, GEAR_SLOTS, SLOT_KEYS, GEAR_ENHANCE_MAX, gearStat,
  tapDamage, refDamage, MONSTER_KINDS, monsterHp, partyHpX, WAVE_TIME_MS, BOSS_WAVE_TIME_MS, waveMonsters,
  rewardX, killXp, waveReward, DAILY_CAP, gearDropChance, enhanceCost, dismantleShards, ROOM_LIMITS,
  MONSTER_SLAM, SLAM_TRIGGER_PX, SLAM_COOLDOWN_MS,
};
