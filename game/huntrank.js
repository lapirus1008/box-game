// game/huntrank.js
// 주간 사냥 랭킹의 점수 · 보상 계산 (저장과 순위는 lib/huntRank.js, 화면은 public/app.js 랭킹)
// 한 주는 월요일 오전 9시(한국 시간)에 바뀝니다. (game/quests.js weekId)
//
// 점수 = 10 × 몬스터 체력 배수 × 수준 차이 × 장소
//   - 레벨이 달라도 공평하게: 내 레벨에 맞는 몬스터를 잡으면 누구나 같은 점수입니다. 잡는 데 드는 힘에 비례합니다.
//   - 수준 차이: 내 레벨보다 높은 몬스터는 최대 1.5배. 5보다 더 낮은 몬스터는 0점 (쉬운 방에서 점수만 챙기는 것 방지)
//   - 장소: 던전은 깊이 배수(최대 3배), 자유 사냥터는 0.6배

const H = require('./hunt');
const { FIT_BELOW, repeatReward } = require('./quests');

const SCORE_BASE = 10;
const SCORE_UP_MAX = 1.5;
const SCORE_FIELD_X = 0.6;
const SCORE_DEPTH_MAX = 3; // 보상은 4배까지 커지지만 점수는 3배까지 (강한 사람과 차이가 너무 벌어지지 않게)
// wave: 던전 웨이브(자유 사냥터는 0) · share: 준 피해 비율(자유 사냥터)
function killScore(M, kind, myLevel, { wave = 0, share = 1 } = {}) {
  if (M < myLevel - FIT_BELOW) return 0;
  const challenge = Math.min(SCORE_UP_MAX, H.refDamage(M) / H.refDamage(myLevel));
  return SCORE_BASE * H.MONSTER_KINDS[kind].hpX * challenge * (wave > 0 ? Math.min(SCORE_DEPTH_MAX, H.depthRewardX(wave)) : SCORE_FIELD_X) * share;
}

// 순위 보상 (한 주가 끝난 뒤 받음). waves = 내 레벨 방 던전 보통 웨이브 몇 번 몫인지 (game/quests.js repeatReward)
const MIN_SCORE = 500; // 이 점수부터 보상 (약 10분 사냥)
const RANK_REWARDS = [
  { to: 1,        label: '1위',        waves: 150, shards: 200, gear: { slot: 'weapon', rarity: 'legendary' } },
  { to: 3,        label: '2 ~ 3위',    waves: 100, shards: 120, gear: { slot: 'weapon', rarity: 'epic' } },
  { to: 10,       label: '4 ~ 10위',   waves: 70,  shards: 80 },
  { to: 50,       label: '11 ~ 50위',  waves: 45,  shards: 40 },
  { to: Infinity, label: `${MIN_SCORE}점 이상`, waves: 25, shards: 20 },
];
function rankReward(rank, level) {
  const tier = RANK_REWARDS.find(t => rank <= t.to);
  return { ...repeatReward(tier, level), ...(tier.gear ? { gear: tier.gear } : {}) };
}
const rewardTable = (level) => RANK_REWARDS.map(t => ({ label: t.label, reward: rankReward(t.to, level) }));

module.exports = { killScore, rankReward, rewardTable, MIN_SCORE };
