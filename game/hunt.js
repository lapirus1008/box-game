// game/hunt.js
// 사냥터 밸런스 (서버 lib/hunt.js · 장비 routes/gear.js · 설계 문서 docs/HUNT_DESIGN.md 가 이 식을 씀)
//
// 기본 생각
//  - 사냥 레벨 L(1~50)은 사냥 경험치로 오릅니다. 방을 만들 때 고르는 "방 수준" M에 맞는 몬스터가 나옵니다.
//  - 기준: 레벨 L 사람이 레벨 L 무기를 들고 레벨 L 방에서 혼자 초당 5번 두드리면 보통 몬스터를 약 4초에 잡도록
//    몬스터 체력과 사람 피해가 같은 속도로 커집니다 (hp(M) = 20 × dmg(M)). 장비가 모자라면 느리고, 좋으면 빠름.
//  - 높은 수준 방일수록 보상이 커져서(1.1배씩) 파티를 꾸려 높은 방에 가는 것이 이득. 파티 인원만큼 체력도 늘지만 덜 늘어남(0.7배씩).
//  - 보상: 상자(세이브에서 바로 열림) · 강화석 · 신화 조각(대장만) · 사냥 장비. 함께 싸우면 사람마다 더 받음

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
const GEAR_ENHANCE_MAX = 15;
// 강화 능력치 배율: +1~10은 단계마다 +6%, +11~15는 단계마다 +10% (높은 단계일수록 한 번 성공이 크게 느껴지게) → +10 = 1.6배, +15 = 2.1배
const enhanceMult = (e) => { const n = Math.max(0, Number(e) || 0); return 1 + 0.06 * Math.min(n, 10) + 0.10 * Math.max(0, n - 10); };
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
  const e = enhanceMult(enhance);
  switch (slot) {
    case 'weapon': return Math.round(10 * Math.pow(1.06, level - 1) * m * e * 10) / 10;  // 맨손 10
    case 'gloves': return Math.round((5 + level * 0.8) * m * e * 10) / 10;              // 스킬 피해 +%
    case 'boots':  return Math.round(Math.min(40, (2 + level * 0.3) * m * e) * 10) / 10; // 치명타 +%p (최대 40)
    case 'charm':  return Math.round((3 + level * 0.5) * m * e * 10) / 10;              // 사냥 보상 +%
    default: return 0;
  }
}

// 한 번 두드리는 피해: 사냥 레벨 · 무기 공격력(맨손 10 → 1레벨 피해 10) · 초월 혜택(광장과 같은 피해 배율)
// 2026-12-22: 예전에는 1레벨 피해가 1이라 반올림에 묻혀 희귀 무기를 껴도 +2 로 강화해도 똑같이 1이었음 → 10배 단위로 (몬스터 체력도 이 값으로 정해져 난이도는 같음)
const tapDamage = (L, weaponAtk = 10, transcendDamage = 1) => (1 + 0.1 * (L - 1)) * weaponAtk * transcendDamage;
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
function monsterHp(M, kind, partySize, wave = 1) {
  return Math.max(5, Math.round(TTK_REF_SEC * TAP_RATE_REF * refDamage(M) * MONSTER_KINDS[kind].hpX * partyHpX(partySize) * depthHpX(wave)));
}

// 던전 깊이 (2026-12-22): 5웨이브 = 1층. 층마다 몬스터 체력 ×1.12, 보상 +15%(최대 4배)
// 체력은 끝없이 늘어 언젠가 막히고(= 내 최고 기록), 강화할수록 더 깊이 내려감. 보상은 상한을 둬서 낮은 방에서 오래 버티는 것이 높은 방보다 이득이 되지 않게
const floorOf = (wave) => Math.floor((Math.max(1, wave) - 1) / 5) + 1;
const depthHpX = (wave) => Math.pow(1.12, floorOf(wave) - 1);
const DEPTH_REWARD_MAX = 4; // 21층부터. 3배(14층)면 강한 사람은 시작 층부터 거의 상한이라 더 내려가도 보상이 그대로였음 (2026-12-24)
const depthRewardX = (wave) => Math.min(DEPTH_REWARD_MAX, 1 + 0.15 * (floorOf(wave) - 1));

// 시작 층 고르기 (2026-12-23 사용자 확인): 늘 1웨이브부터라 레벨 50은 처음 10분 동안 쉬운 50웨이브를 지나가기만 했음 → 최고 기록의 절반까지 골라 시작
// 이 수준의 기록이 낮거나 없으면 다른 수준의 기록으로도 셈: 더 높은 방의 기록은 그대로, 낮은 방의 기록은 수준이 1 낮을 때마다 1층(5웨이브)씩 깎음
// (레벨이 오를 때마다 새 방에서 처음부터 다시 하지 않게. 수준 1 = 몬스터 체력 약 1.08배, 1층 = 1.12배)
const floorFirstWave = (floor) => (floor - 1) * 5 + 1;
function startFloorMax(best, M) {
  let wave = 0;
  for (const [lv, w] of Object.entries(best || {})) wave = Math.max(wave, (Number(w) || 0) - 5 * Math.max(0, M - Number(lv)));
  return Math.floor(wave / 10) + 1;
}

// 함께 하면 이득 (2026-12-23 사용자 확인): 함께 싸우는 사람이 1명 늘 때마다 상자 · 조각 · 강화석 +20% (4명 = +60%, 자유 사냥터는 경험치도)
// 장비는 사람마다 따로 뽑음(lib/hunt.js killMonster)
// 전에는 넷이 하면 혼자보다 던전 상자가 6~14% 적고 장비는 1/3, 자유 사냥터는 같은 몬스터를 나눠 잡아 절반쯤 벌었음
// 봇으로 재서 20%로 정함: 던전 상자가 둘이면 +12~21%, 넷이면 +37~51% (+10%로는 둘이 해도 0~9%라 티가 안 남)
const PARTY_REWARD_PCT = 20;
const partyRewardX = (n) => 1 + PARTY_REWARD_PCT / 100 * (Math.min(PARTY_MAX, Math.max(1, n)) - 1);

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
// 신화 조각은 예전의 약 1/10 (2026-12-23 사용자 확인): 하루 80~100개로 생각했는데 실제로는 5천~12만 개라 각성 · 도감이 보름이면 끝났음
// 던전은 대장 웨이브에서만(예전 5웨이브 합계 = 보통 4 + 대장 3 = 7 → 0.7), 자유 사냥터와 장비 분해는 1/10
const SHARD_X = 0.1;
// 보상 +%: 숫자 하나면 모두에, { boxes, shards, stones } 면 각각 (부적 + 추가 능력 + 숙련, lib/hunt.js loadHunter)
const pctX = (pct, key) => 1 + ((pct && typeof pct === 'object' ? pct[key] : pct) || 0) / 100;
// 웨이브를 깨면 (사람마다): 상자, 대장 웨이브면 신화 조각도. pct = 보상 +%, party = 함께 싸운 사람 수
function waveReward(M, wave, pct = 0, party = 1) {
  if (wave < 1) return { boxes: 0, shards: 0 }; // 웨이브를 깨지 않고 나감
  const boss = wave % 5 === 0;
  const k = depthRewardX(wave) * partyRewardX(party);
  return {
    boxes: Math.round((1 + M * 0.4) * (boss ? 3 : 1) * k * pctX(pct, 'boxes')),
    shards: boss ? Math.max(1, Math.round(Math.max(1, M / 4) * 7 * SHARD_X * k * pctX(pct, 'shards'))) : 0,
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

// ── 장비 강화 (2026-12-12 개편: 강화하는 재미 + 사냥 노가다의 목표) ──
// 목표 단계(+1~+15)마다 성공률 · 강화석(사냥 웨이브 · 장비 분해로 얻음) · 가방 재료 점수가 듭니다.
// - 실패해도 단계는 내려가지 않고 재료만 씀. 대신 "장인의 기운"이 (성공률 × 0.5)만큼 차고, 100%가 되면 다음 강화는 반드시 성공
//   (단계 하락까지 넣으면 +15 기대 비용이 수천 시간으로 터짐 · 2026-12-12 시뮬레이션)
// - 강화석 · 재료는 장비 레벨이 높을수록 많이 듦 (× (1 + 장비 레벨/10)). 높은 방은 강화석도 많이 주므로 걸리는 시간은 비슷함
// - 기준(방 수준 10에서 혼자 사냥): +10까지 약 2시간, +15까지 약 하루 (장비 하나당)
const ENHANCE_TABLE = [
  //       성공률 %   강화석 (레벨 0 기준)
  { rate: 100, stones: 6 },   // +1
  { rate: 95,  stones: 9 },   // +2
  { rate: 90,  stones: 12 },  // +3
  { rate: 80,  stones: 18 },  // +4
  { rate: 70,  stones: 24 },  // +5
  { rate: 60,  stones: 33 },  // +6
  { rate: 50,  stones: 45 },  // +7
  { rate: 40,  stones: 60 },  // +8
  { rate: 35,  stones: 78 },  // +9
  { rate: 30,  stones: 100 }, // +10
  { rate: 25,  stones: 130 }, // +11
  { rate: 20,  stones: 170 }, // +12
  { rate: 15,  stones: 210 }, // +13
  { rate: 10,  stones: 260 }, // +14
  { rate: 5,   stones: 330 }, // +15
];
const ENHANCE_GAUGE_PER_FAIL = 0.5;   // 실패하면 장인의 기운 += 성공률 × 0.5
const ENHANCE_MAT_PER_STONE = 2;      // 가방 재료 점수 = 강화석 × 2
// 가방 재료 점수: 합성(같은 것 3개 → 다음 등급 1개)해도 점수가 그대로라 자동 합성이 강화 재료를 줄이지 않음
const MAT_VALUE = { common: 1, rare: 3, epic: 9, legendary: 27 };
const levelCostX = (gearLevel) => 1 + (Number(gearLevel) || 1) / 10;
function enhanceCost(next, gearLevel = 1) {
  const row = ENHANCE_TABLE[next - 1];
  if (!row) return null;
  const stones = Math.round(row.stones * levelCostX(gearLevel));
  return { rate: row.rate, stones, mats: stones * ENHANCE_MAT_PER_STONE };
}
// 강화 한 번 굴리기: 장인의 기운이 100이면 확정. rand는 시험용
function rollEnhance(next, gauge = 0, rand = Math.random) {
  const row = ENHANCE_TABLE[next - 1];
  if (gauge >= 100) return { ok: true, gauge: 0, guaranteed: true };
  if (rand() * 100 < row.rate) return { ok: true, gauge: 0, guaranteed: false };
  return { ok: false, gauge: Math.min(100, Math.round((gauge + row.rate * ENHANCE_GAUGE_PER_FAIL) * 10) / 10), guaranteed: false };
}
// 분해: 신화 조각 + 강화석 (기본 + 강화 단계마다 한 번 값의 절반 → 더 좋은 장비로 갈아타도 덜 아까움. 실패에 쓴 강화석은 돌아오지 않음)
const dismantleShards = (level, rarity) => Math.max(1, Math.round((1 + level / 5) * (GEAR_RARITIES.indexOf(rarity) + 1) * SHARD_X));
function dismantleStones(level, rarity, enhance = 0) {
  let spent = 0;
  for (let n = 1; n <= enhance; n++) spent += enhanceCost(n, level).stones;
  return Math.round((2 + level / 5) * (GEAR_RARITIES.indexOf(rarity) + 1)) + Math.floor(spent / 2);
}
// ── 장비 칸 정리 (2026-12-23) ──
// 강화를 뺀 기본 능력치끼리 견줌: 지금은 약해 보여도 강화하면 더 세질 장비(전설 · 신화 · 높은 레벨)를 버리지 않게
const gearBase = (g) => gearStat(g.slot, g.level, g.rarity);
// 필요 없는 장비: 안 끼고 강화도 안 했는데, 같은 부위에서 지금 낀 것보다 기본 능력치가 같거나 낮은 것
function spareGear(bag) {
  const on = Object.fromEntries(bag.filter(g => g.equipped).map(g => [g.slot, gearBase(g)]));
  return bag.filter(g => !g.equipped && !g.enhance && on[g.slot] !== undefined && gearBase(g) <= on[g.slot]);
}
// 장비 칸이 가득일 때 대신 분해할 장비: 필요 없는 것 중 가장 약한 것(낀 장비에 견준 비율). 새로 얻은 것이 가장 약하면 새 장비.
// 강화한 장비는 고르지 않음. 단, 강화한 것만 남아 있는데 새 장비가 지금 낀 것보다 좋으면 예전에 강화해 쓰던 것 중 가장 약한 것(강화석 일부는 돌아옴)
function weakestGear(bag, fresh) {
  const on = Object.fromEntries(bag.filter(g => g.equipped).map(g => [g.slot, gearBase(g)]));
  const worth = (g) => (on[g.slot] ? gearBase(g) / on[g.slot] : 10 + gearBase(g) / 1000); // 그 부위에 낀 것이 없으면 소중함
  const loose = bag.filter(g => !g.equipped), plain = loose.filter(g => !g.enhance);
  return [...(plain.length || worth(fresh) <= 1 ? plain : loose), fresh].reduce((a, b) => (worth(b) <= worth(a) ? b : a));
}
// 웨이브 강화석 (사람마다): 방 수준이 높을수록 많이, 보스 웨이브 3배, 보상 +%, 함께 싸우면 +%
function waveStones(M, wave, pct = 0, party = 1) {
  if (wave < 1) return 0;
  const boss = wave % 5 === 0;
  return Math.round((2 + M * 0.2) * pctX(pct, 'stones') * (boss ? 3 : 1) * depthRewardX(wave) * partyRewardX(party));
}

// ── 자유 사냥터 (2026-12-22 사용자 요청): 웨이브 · 제한 시간 · 실패 없이 구역마다 다시 나오는 몬스터를 잡는 방 ──
// 구역 셋: 방 수준 M · M+2 · M+4. 위치는 지형(1500×1100) 비율, 가운데 아래는 몬스터가 없는 쉼터
const FIELD_ZONES = [
  { name: '쉬운 구역',   x: 0.25, y: 0.55, addLevel: 0 },
  { name: '보통 구역',   x: 0.75, y: 0.55, addLevel: 2 },
  { name: '어려운 구역', x: 0.50, y: 0.33, addLevel: 4 },
];
const FIELD_ZONE_RADIUS_PX = 180;
const FIELD_CAMP = { x: 0.5, y: 0.78 };
const FIELD_KINDS = ['normal', 'normal', 'normal', 'fast', 'tank']; // 구역마다 항상 이만큼
const FIELD_RESPAWN_MS = 8000;  // 잡으면 이 시간 뒤 같은 구역에 다시 나옴. 함께 싸우는 사람 수만큼 빨라짐 (같은 몬스터를 나눠 잡느라 혼자보다 못 벌지 않게)
const FIELD_ANGER_MS = 10000;   // 먼저 때린 몬스터만 이 시간 동안 다가오고 반격함 (가만히 있으면 안전)
const fieldZones = (M) => FIELD_ZONES.map(z => ({ name: z.name, x: z.x, y: z.y, radius: FIELD_ZONE_RADIUS_PX, level: Math.min(LEVEL_MAX, M + z.addLevel) }));
// 한 마리 보상(소수, 모아서 정산). 던전 보통 웨이브(체력 합 2.7)를 체력만큼 나눈 값의 40% → 던전이 더 벌지만 편하게 모임
// 2026-12-23: 60%(경험치 100%)였는데, 웨이브 사이 쉬는 시간이 없어서 경험치는 던전보다 20~45% 더, 상자는 비슷하게 줬음(설명과 반대)
// 지금 값이면 1분에 버는 상자가 던전의 59~69%, 경험치가 78~95% (Lv 10~50 봇으로 잼, docs/HUNT_DESIGN.md 3번)
const FIELD_REWARD_X = 0.4;
const FIELD_XP_X = 0.65;
const fieldKillXp = (M, kind, party = 1) => Math.max(1, Math.round(killXp(M, kind) * FIELD_XP_X * partyRewardX(party))); // 던전은 모두가 경험치를 그대로 받지만 여기서는 나누므로 +%
function fieldKillReward(M, kind, pct = 0, party = 1) {
  const k = MONSTER_KINDS[kind].hpX / 2.7 * FIELD_REWARD_X * partyRewardX(party);
  return { boxes: (1 + M * 0.4) * k * pctX(pct, 'boxes'), shards: Math.max(1, M / 4) * k * SHARD_X * pctX(pct, 'shards'), stones: (2 + M * 0.2) * k * pctX(pct, 'stones') };
}

// 방 만들기 · 들어가기 제한
const ROOM_LIMITS = {
  maxRooms: 100,                // 서버 전체 사냥방 수
  createCooldownMs: 10 * 1000,  // 한 사람이 방을 다시 만들려면
  emptyCloseMs: 3 * 60 * 1000,  // 아무도 없으면 닫힘. 화면을 잠깐 껐다 켜도 돌아올 수 있게 (public/app.js huntReturn)
  idleCloseMs: 5 * 60 * 1000,   // 던전: 아무도 싸우지 않고 이만큼 지나면 닫힘 (2026-12-23: 예전에는 40분이면 싸우는 중에도 닫혀서 깊은 층에서 끊겼음)
  maxLifeMs: 3 * 60 * 60 * 1000, // 던전은 최대 3시간
  fieldLifeMs: 6 * 60 * 60 * 1000, // 자유 사냥터는 최대 6시간 (사람이 있는 동안)
  joinBelow: 5,                 // 내 사냥 레벨보다 이만큼 높은 방까지 들어갈 수 있음
  createAbove: 2,               // 내 사냥 레벨 + 2 까지의 방을 만들 수 있음
};

module.exports = {
  LEVEL_MAX, PARTY_MAX, xpToNext, levelOf,
  GEAR_RARITIES, GEAR_RARITY_WEIGHT, GEAR_SLOTS, SLOT_KEYS, GEAR_ENHANCE_MAX, gearStat,
  tapDamage, refDamage, MONSTER_KINDS, monsterHp, partyHpX, WAVE_TIME_MS, BOSS_WAVE_TIME_MS, waveMonsters,
  rewardX, killXp, waveReward, DAILY_CAP, gearDropChance, enhanceCost, dismantleShards, ROOM_LIMITS,
  ENHANCE_TABLE, enhanceMult, rollEnhance, dismantleStones, waveStones, MAT_VALUE,
  gearBase, spareGear, weakestGear,
  floorOf, floorFirstWave, startFloorMax, depthHpX, depthRewardX, PARTY_REWARD_PCT, partyRewardX, fieldZones, fieldKillReward, fieldKillXp, FIELD_CAMP, FIELD_KINDS, FIELD_RESPAWN_MS, FIELD_ANGER_MS, FIELD_ZONE_RADIUS_PX,
  MONSTER_SLAM, SLAM_TRIGGER_PX, SLAM_COOLDOWN_MS,
};
