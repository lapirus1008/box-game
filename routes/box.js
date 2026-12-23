// routes/box.js
// 로그인한 사용자가 상자를 열어 아이템을 모으는 API입니다.
//
// [세이브 한 벌]
// 예전에는 기록모드(30만 골드 레이스)와 수집모드가 따로 있었지만, 2026-12-22에 기록모드·시즌·예전 랭킹을 없앴습니다.
// 지금은 모두 수집모드 세이브(mode = 'collection')로 플레이합니다. 환생·초기화 없이 도감이 영구히 쌓입니다.
// 표에는 mode 칸이 그대로 있고 기록모드 데이터(mode = 'record', rebirth_history)는 지우지 않고 남겨 두었습니다.
//
// [방치형 성장 구조]
// - 골드는 시간이 지나면 자동으로 쌓입니다. 기본 분당 60G + 보유 아이템마다 등급별 분당 골드.
// - 상자는 시간이 지날수록 충전이 쌓이고(최대 100개), 원할 때 열 수 있습니다.
// - 자리를 비운 시간은 창고의 "보관 시간"까지만 인정됩니다 (기본 4시간).
// - 골드로 업그레이드(수입·상자 생성 속도·창고·행운), 자동 개봉 시간(시간 충전식), 자동 합성을 살 수 있습니다.
//
// 게임 수치는 game/config.js, 확률/계산 로직은 game/logic.js, DB 읽기·쓰기는 game/store.js에 있습니다.

const express = require('express');
const db = require('../db');
const verifyToken = require('../middleware/auth');
const { HttpError, withUserTransaction, handle } = require('../lib/http');
const {
  TREASURES,
  TREASURE_BY_KEY,
  CRAFT_COST,
  EFFECT_TYPE_CAPS,
  COLLECTOR_RANKS,
  MAX_BOX_CHARGES,
  MAX_GOLD_BOX_PURCHASE,
  GOLD_PER_BOX_PURCHASE,
  BOX_PRICE_REF_INCOME,
  BOX_PRICE_EXPONENT,
  MASTERY_THRESHOLDS,
  UPGRADES,
  AUTO_CRAFT,
  HOUR_MS,
  AWAY_SUMMARY_MIN_MS,
  GOLDEN_BOX_MIN_GAP_MS,
  GOLDEN_BOX_MAX_GAP_MS,
  GOLDEN_BOX_WINDOW_MS,
  GOLDEN_BOX_REWARDS,
  GOLDEN_GOLD_MINUTES,
  GOLDEN_GOLD_MIN,
  GOLDEN_BOXES,
  INCOME_BOOST_MS,
  INCOME_BOOST_MULTIPLIER,
  ACHIEVEMENTS,
  ITEM_EFFECTS,
  TAPS_PER_BOX,
  TAP_MAX_PER_SEC,
  TAP_BURST,
  TAP_MAX_PER_REQUEST,
} = require('../game/config');
const {
  rollWithPity,
  rollBoxes,
  getRotationMythics,
  getSeasonDexItems,
  getItemEffectValue,
  getAwakenedEffectValue,
  EFFECT_TYPE_EMOJI,
  getNextCraftRarity,
  pickRandomFromRarity,
  craftCascade,
  toObtainedList,
  describeMythicEffect,
  getItemStars,
  getCollectorRank,
  getUpgradeCost,
  describeUpgradeEffect,
  getStorageMs,
  getBoxPrice,
  getBoxPurchaseCost,
  getMaxAffordableBoxes,
  expectedIncomePerBox,
  describeItemEffect,
  getAutoOpenCostPerHour,
  formatHours,
} = require('../game/logic');
const store = require('../game/store');
const { eventResponse } = require('../game/events');
const tapGuard = require('../game/tapguard');
const TapFever = require('../game/tapfever');

// 매크로로 감지된 뒤 HOLD_MS가 지났으면: 감지 시점으로 되돌리고 경고 (game/tapguard.js)
// 장부(감지 뒤 두드리기로 얻은 것)만큼 아이템·누적 상자 수를 빼고, 천장·게이지는 감지 때 값으로
async function rollbackTapGuard(client, userId, mode, save) {
  const guard = save.claim.tap_guard || {};
  if (!tapGuard.due(guard, save.now)) return null;
  const ledger = guard.ledger || { items: {}, boxes: 0 };
  const minus = {};
  for (const [key, n] of Object.entries(ledger.items || {})) {
    const take = Math.min(n, save.owned[key] || 0);
    if (take > 0) { minus[key] = -take; save.owned[key] -= take; }
  }
  if (Object.keys(minus).length) await store.addItems(client, userId, mode, minus);
  if (ledger.boxes) await store.saveStats(client, userId, mode, save.claim, { boxes: -ledger.boxes });
  // 감지 뒤 처음 얻은 신화는 도감에서도 뺌
  const mythicKeys = Object.keys(ledger.items || {}).filter(k => TREASURE_BY_KEY.get(k)?.rarity === 'mythic');
  if (mythicKeys.length) {
    await client.query(
      `DELETE FROM user_discoveries WHERE user_id = $1 AND mode = 'collection' AND item_key = ANY($2::text[])
         AND first_discovered_at >= ($3::timestamptz)::timestamp`,
      [userId, mythicKeys, new Date(guard.flaggedAt)]);
  }
  const warns = (guard.warns || 0) + 1;
  const fields = { tap_guard: JSON.stringify({ warns, lastWarnAt: save.now.getTime() }), tap_progress: 0 };
  if (Number.isFinite(ledger.pityBefore)) fields.mythic_pity = ledger.pityBefore;
  await store.updateClaim(client, userId, mode, fields);
  Object.assign(save.claim, { tap_guard: { warns }, tap_progress: 0 }, Number.isFinite(ledger.pityBefore) ? { mythic_pity: ledger.pityBefore } : {});
  const minutes = Math.max(1, Math.round((save.now.getTime() - guard.flaggedAt) / 60000));
  console.warn(`[TAPGUARD] user=${userId} mode=${mode} reason=${guard.reason} 되돌림 상자 ${ledger.boxes}개 · ${minutes}분 · 경고 ${warns}회`);
  return { boxes: ledger.boxes || 0, minutes, warns, reason: guard.reason };
}
// 두드리기 피버 주간 이벤트면 게이지가 2배 빨리
// 몇 번 두드리면 상자 1개: 처음 가속 · 주말 이벤트 · 피버 타임 (game/tapfever.js)
const feverOf = (save) => TapFever.feverState(save.claim.tap_fever, save.now.getTime());
const lifetimeBoxesOf = (save) => Number((save.claim.lifetime_stats || {}).boxes) || 0;
const tapsPerBoxOf = (save, fever = feverOf(save)) =>
  TapFever.tapsPerBox(fever, save.now.getTime(), lifetimeBoxesOf(save), save.claim.active_event === 'tapFever');
// 돌아온 선물: 이만큼 쉬었다 오면 상자를 열어 줌
const COMEBACK_MIN_MS = 2 * 24 * 60 * 60 * 1000;
const COMEBACK_BOXES = 30;
const { MYTHICS } = require('../game/mythics');
const collection = require('../game/collection');
const skills = require('../game/skills');
const transcend = require('../game/transcend');
const attendance = require('../game/attendance');
const push = require('../lib/push');
const lobby = require('../lib/lobby');
const { getDay, getDayStart, getDayEnd, getNextDayForRotation } = require('../game/season');

const router = express.Router();

// 이 아래의 모든 API는 로그인이 필요합니다.
router.use(verifyToken);

const NOT_STARTED_MESSAGE = '아직 게임을 시작하지 않았습니다.';

// 요청 body의 quantity를 검사해서 1 ~ max 사이의 정수로 돌려줍니다.
function parseQuantity(rawQuantity, max, overMaxMessage) {
  const quantity = parseInt(rawQuantity, 10);
  if (!Number.isInteger(quantity) || quantity < 1) {
    throw new HttpError(400, '수량은 1 이상의 정수여야 합니다.');
  }
  if (quantity > max) {
    throw new HttpError(400, overMaxMessage);
  }
  return quantity;
}

// 트랜잭션을 열고, 현재 모드의 세이브를 "지금" 기준으로 정산한 뒤 fn을 실행합니다.
// 거의 모든 API가 이 순서(모드 확인 → 정산 → 작업)를 따릅니다.
// 같은 계정의 요청은 서버 안에서 차례로 처리합니다. (lib/http.js withUserTransaction 참고)
function withSave(userId, fn) {
  return withUserTransaction(userId, async (client) => {
    const mode = await store.getActiveMode(client, userId);
    const save = await store.settle(client, userId, mode);
    if (!save) throw new HttpError(400, NOT_STARTED_MESSAGE);
    return fn(client, mode, save);
  });
}

function pityResponse(save, pity, triggered) {
  return { mythicPity: pity, mythicPityLimit: save.stats.pityLimit, mythicPityTriggered: triggered };
}

function boxPriceOf(save) {
  return getBoxPrice(save.income.perMinuteIncome, save.stats.boxDiscountPercent);
}

// 골드 상자 가격 계산 기준 (화면도 같은 값으로 총액을 미리 계산합니다)
function boxPricingOf(save) {
  const s = save.stats;
  // 수입 배율(강화·신화 효과·신화 도감)까지 반영한, 상자 1개당 평균 분당 수입 증가량
  const multiplier = s.upgradeIncomePercent * s.itemIncomePercent / 10000;
  return {
    income: save.income.perMinuteIncome,
    step: expectedIncomePerBox(s.luckPercent) * multiplier,
    discountPercent: s.boxDiscountPercent,
    minPrice: GOLD_PER_BOX_PURCHASE,
    refIncome: BOX_PRICE_REF_INCOME,
    exponent: BOX_PRICE_EXPONENT,
  };
}

// 지금 적용 중인 아이템 효과 요약 (효과 종류별 합계, 화면 표시용)
// sources: 이 효과를 주는 아이템 이름들 (많으면 앞의 몇 개만)
function activeItemEffects(save) {
  const effects = save.stats.effects;
  const sourcesByType = {};
  for (const [key, count] of Object.entries(save.owned)) {
    const effect = ITEM_EFFECTS[key];
    if (!effect || !(count > 0)) continue;
    (sourcesByType[effect.type] = sourcesByType[effect.type] || []).push(TREASURE_BY_KEY.get(key).name);
  }
  const rule = save.claim.season_rule;
  if (rule) (sourcesByType[rule.type] = sourcesByType[rule.type] || []).push(`${rule.emoji} 오늘의 규칙`);
  return Object.keys(EFFECT_TYPE_CAPS)
    .filter(type => effects[type] > 0)
    .map(type => ({
      key: type,
      emoji: EFFECT_TYPE_EMOJI[type],
      text: describeItemEffect(type, effects[type]),
      maxed: effects[type] >= EFFECT_TYPE_CAPS[type],
      maxText: describeItemEffect(type, EFFECT_TYPE_CAPS[type]),
      sources: sourcesByType[type] || [],
    }));
}

// 아이템 하나의 효과 설명: 기본(per) / 지금(각성 포함) / 이 아이템 최대치 (효과가 없으면 null)
// 신화는 1개분만 효과가 있고, 각성 ★마다 +AWAKEN_EFFECT_PERCENT%
function itemEffectInfo(key, count, awaken = {}) {
  const effect = ITEM_EFFECTS[key];
  if (!effect) return null;
  const mythic = TREASURE_BY_KEY.get(key)?.rarity === 'mythic';
  return {
    type: effect.type,
    per: describeItemEffect(effect.type, effect.perItem),
    now: count > 0 ? describeItemEffect(effect.type, getAwakenedEffectValue(key, count, awaken)) : null,
    max: describeItemEffect(effect.type, effect.max),
    maxCount: Math.round(effect.max / effect.perItem),
    mythic,
    awaken: mythic ? Number((awaken || {})[key]) || 0 : 0,
  };
}

// 오늘의 규칙 (화면 표시용)
function ruleResponse(rule) {
  return { key: rule.key, emoji: rule.emoji, name: rule.name, text: describeItemEffect(rule.type, rule.value) };
}

// 오늘(매일 바뀌는 신화 10종·규칙) 정보 (오늘의 신화 창 · 변경 안내용)
// have: 신화 도감에 있는지
function dailyResponse(save) {
  const mythics = getRotationMythics(save.rotation).map(m => {
    const have = save.codex.has(m.key);
    return {
      key: m.key,
      name: have ? m.name : null,
      emoji: m.emoji,
      tier: m.tier,
      effect: describeItemEffect(m.effect.type, m.effect.perItem),
      have,
    };
  });
  return {
    rotation: save.rotation,
    day: save.day,
    dayEndsAt: getDayEnd(save.day),          // 오늘의 신화·규칙이 바뀌는 시각
    rule: ruleResponse(save.claim.season_rule),
    mythics,
    haveCount: mythics.filter(m => m.have).length,
  };
}

// 신화 도감 요약
function codexSummary(save) {
  return { obtained: save.codex.size, total: MYTHICS.length };
}

function chargeResponse(chargeInfo, chargesUsed = 0) {
  return {
    charges: chargeInfo.charges - chargesUsed,
    maxCharges: chargeInfo.maxCharges,
    nextChargeInMs: chargeInfo.nextChargeInMs,
    serverTime: chargeInfo.serverTime,
  };
}

// 정산 중에 자동 개봉/자동 합성이 일어났다면 화면에 알려줄 수 있도록 응답에 실어 보냅니다.
function autoEventResponse(save) {
  return {
    autoOpened: save.autoOpened
      ? { count: save.autoOpened.count, obtained: toObtainedList(save.autoOpened.counts), pityTriggered: save.autoOpened.pityTriggered, sealed: save.autoOpened.sealed || 0 }
      : null,
    autoCrafted: save.autoCrafted,
    autoDismantled: save.autoDismantled || null,
  };
}

// 업그레이드 상점 / 자동화 정보 (화면 표시용)
function progressionResponse(save) {
  const { claim, stats } = save;
  const autoOpenRemainingMs = Number(claim.auto_open_remaining_ms);
  return {
    storageMs: stats.storageMs,
    upgradeDiscountPercent: stats.upgradeDiscountPercent,
    upgrades: UPGRADES.map(upgrade => {
      const level = claim[upgrade.column];
      const isMax = level >= upgrade.maxLevel;
      const baseCost = isMax ? null : getUpgradeCost(upgrade, level, stats.upgradeDiscountPercent);
      return {
        key: upgrade.key,
        name: upgrade.name,
        hint: upgrade.hint || null,
        emoji: upgrade.emoji,
        level,
        maxLevel: upgrade.maxLevel,
        cost: isMax ? null : upgradeCostWithSkill(upgrade, baseCost, claim),
        baseCost, // '장인의 손' 적용 전 가격 (화면에서 줄 긋고 보여줌)
        noSkillDiscount: Boolean(upgrade.noSkillDiscount),
        effect: describeUpgradeEffect(upgrade.key, level),
        nextEffect: isMax ? null : describeUpgradeEffect(upgrade.key, level + 1),
      };
    }),
    autoOpen: {
      enabled: true, // 자리 비움 자동 개봉은 늘 켜져 있음 (켜기·끄기 없음)
      remainingMs: autoOpenRemainingMs,
      maxMs: stats.storageMs,
      // 최대 시간(보관 시간)이 어디서 왔는지: 창고 강화 + 아이템·신화·세트 효과
      storageParts: {
        upgradeMs: getStorageMs(claim.upgrade_capacity),
        effectMs: stats.storageMs - getStorageMs(claim.upgrade_capacity),
      },
      costPerHour: getAutoOpenCostPerHour(save.income.perMinuteIncome, stats.autoOpenDiscountPercent),
      discountPercent: stats.autoOpenDiscountPercent,
    },
    autoCraft: {
      key: AUTO_CRAFT.key,
      name: AUTO_CRAFT.name,
      emoji: AUTO_CRAFT.emoji,
      desc: AUTO_CRAFT.desc,
      cost: AUTO_CRAFT.cost,
      unlocked: claim[AUTO_CRAFT.unlockedColumn],
      enabled: claim[AUTO_CRAFT.enabledColumn],
    },
  };
}

// 오래 자리를 비웠다가 돌아왔을 때 보여줄 요약 (짧게 비웠으면 null)
function awaySummary(save) {
  if (!save.previousActiveAt) return null;
  const awayMs = save.now - save.previousActiveAt;
  if (awayMs < AWAY_SUMMARY_MIN_MS) return null;

  const opened = save.autoOpened;
  const notable = opened
    ? toObtainedList(opened.counts, ['name', 'emoji', 'rarity'])
        .filter(item => ['epic', 'legendary', 'mythic'].includes(item.rarity))
    : [];
  return {
    awayMs,
    storageCapped: save.storageCapped,
    storageText: formatHours(save.stats.storageMs),
    goldEarned: save.earned,
    autoOpenedCount: opened ? opened.count : 0,
    autoCraftCount: save.autoCrafted ? save.autoCrafted.count : 0,
    sealedGained: opened ? opened.sealed || 0 : 0,
    notable,
  };
}

// 아직 열지 않은 신화 상자 (메인 화면 배지용)
function sealedResponse(save) {
  const list = store.sealedList(save.claim);
  return { count: list.length, since: list.length ? list[0].at : null };
}

function incomeResponse(save) {
  const boostUntil = save.claim.income_boost_until ? new Date(save.claim.income_boost_until) : null;
  return {
    ...save.income,
    lastCollectedAt: save.now,
    boostUntil: boostUntil && boostUntil > save.now ? boostUntil : null,
    boostMultiplier: INCOME_BOOST_MULTIPLIER,
  };
}

// -------------------------------
// 황금 상자 일정
// -------------------------------
// 도감 40종 마일스톤: 등장 간격 ×0.75
function randomGoldenGap(save) {
  const factor = (save && save.milestones ? save.milestones.goldenGapFactor : 1)
    * (save && save.claim && save.claim.active_event === 'goldenFest' ? 0.5 : 1); // 황금 상자 축제: 2배 자주
  return Math.round((GOLDEN_BOX_MIN_GAP_MS + Math.random() * (GOLDEN_BOX_MAX_GAP_MS - GOLDEN_BOX_MIN_GAP_MS)) * factor);
}

// 접속 중(상태 조회)일 때만 호출합니다. 다음 등장 시각이 없거나 이미 놓쳤다면 새로 잡습니다.
async function syncGoldenBox(client, userId, mode, save) {
  const now = save.now;
  let nextAt = save.claim.golden_box_next_at ? new Date(save.claim.golden_box_next_at) : null;
  if (!nextAt || now - nextAt > GOLDEN_BOX_WINDOW_MS) {
    nextAt = new Date(now.getTime() + randomGoldenGap(save));
    await store.updateClaim(client, userId, mode, { golden_box_next_at: nextAt });
    save.claim.golden_box_next_at = nextAt;
  }
  return goldenBoxResponse(save);
}

// 황금 상자 규칙 (화면의 안내 팝업에 그대로 보여줍니다)
const GOLDEN_REWARD_TEXT = {
  gold: `💰 골드 (분당 수입 × ${GOLDEN_GOLD_MINUTES}분, 최소 ${GOLDEN_GOLD_MIN.toLocaleString()}G)`,
  boxes: `📦 상자 ${GOLDEN_BOXES}개 즉시 개봉`,
  boost: `⚡ ${INCOME_BOOST_MS / 60000}분간 수입 ${INCOME_BOOST_MULTIPLIER}배 (중복 시 시간 연장)`,
  autoOpen: '⏳ 자동 개봉 +1시간 (보관 시간이 꽉 찼으면 골드)',
};
const GOLDEN_BOX_INFO = (() => {
  const total = GOLDEN_BOX_REWARDS.reduce((sum, r) => sum + r.weight, 0);
  return {
    minGapMinutes: GOLDEN_BOX_MIN_GAP_MS / 60000,
    maxGapMinutes: GOLDEN_BOX_MAX_GAP_MS / 60000,
    windowSeconds: GOLDEN_BOX_WINDOW_MS / 1000,
    rewards: GOLDEN_BOX_REWARDS.map(r => ({ text: GOLDEN_REWARD_TEXT[r.key], chancePercent: Math.round(r.weight / total * 100) })),
  };
})();

function goldenBoxResponse(save) {
  const nextAt = save.claim.golden_box_next_at ? new Date(save.claim.golden_box_next_at) : null;
  if (!nextAt) return { available: false, appearsInMs: null, expiresInMs: null, info: GOLDEN_BOX_INFO };
  const available = save.now >= nextAt && save.now - nextAt <= GOLDEN_BOX_WINDOW_MS;
  return {
    available,
    appearsInMs: available ? 0 : Math.max(0, nextAt - save.now),
    expiresInMs: nextAt.getTime() + GOLDEN_BOX_WINDOW_MS - save.now.getTime(),
    info: GOLDEN_BOX_INFO,
  };
}

// -------------------------------
// 업적
// -------------------------------
function getStatValue(claim, stat) {
  return Number((claim.lifetime_stats || {})[stat]) || 0;
}

function describeReward(reward) {
  if (reward.mythicChoice) return `🎁 신화 선택 상자 ${reward.mythicChoice}`;
  return `💰 ${reward.gold.toLocaleString()}G`;
}

// -------------------------------
// 신화 선택 상자
// -------------------------------
// 수집가 칭호가 오를 때마다(도감 10·30·60·90종) 1개씩 줍니다. 마지막 칭호(100종 완성)는 고를 신화가 없으므로 제외.
// 이미 받은 단계는 collector_rank_rewarded에 기록해서 중복 지급하지 않습니다. (기존 유저는 현재 칭호까지 소급 지급)
const LAST_REWARDABLE_RANK = COLLECTOR_RANKS.reduce((last, r, i) => (r.minObtained < MYTHICS.length ? i : last), 0);
function collectorRankIndex(count) {
  let index = 0;
  COLLECTOR_RANKS.forEach((r, i) => { if (count >= r.minObtained) index = i; });
  return index;
}
async function grantCollectorRankRewards(client, userId, mode, save) {
  const reached = Math.min(collectorRankIndex(save.codex.size), LAST_REWARDABLE_RANK);
  const rewarded = save.claim.collector_rank_rewarded || 0;
  if (reached <= rewarded) return null;
  const count = reached - rewarded;
  save.claim.mythic_choice_boxes = (save.claim.mythic_choice_boxes || 0) + count;
  save.claim.collector_rank_rewarded = reached;
  await store.updateClaim(client, userId, mode, {
    mythic_choice_boxes: save.claim.mythic_choice_boxes,
    collector_rank_rewarded: reached,
  });
  const rank = COLLECTOR_RANKS[reached];
  return { count, rank: { emoji: rank.emoji, name: rank.name } };
}
function choiceBoxResponse(save) {
  return { count: save.claim.mythic_choice_boxes || 0, remainingMythics: MYTHICS.length - save.codex.size };
}

// -------------------------------
// 도감 성장: 신화 조각 · 각성 · 세트 · 일일 미션 (game/collection.js)
// -------------------------------
function missionsResponse(save) {
  const state = collection.normalizeMissionState(save.claim.daily_missions, save.day);
  const list = collection.getDailyMissions(save.day).map(m => {
    const progress = Math.min(m.goal, state.progress[m.key] || 0);
    return { key: m.key, emoji: m.emoji, text: m.text, goal: m.goal, progress, shards: m.shards,
      claimed: Boolean(state.claimed[m.key]), claimable: !state.claimed[m.key] && progress >= m.goal };
  });
  const allDone = list.every(m => m.claimed);
  return {
    list,
    allClear: { shards: collection.MISSION_ALL_CLEAR_SHARDS, claimed: Boolean(state.claimed.allClear), claimable: allDone && !state.claimed.allClear },
    claimable: list.filter(m => m.claimable).length + (allDone && !state.claimed.allClear ? 1 : 0),
    resetsAt: getDayEnd(save.day),
  };
}
function collectionResponse(save) {
  const bonus = collection.getCollectionBonus(save.codex, save.claim.mythic_awaken);
  const dismantle = collection.getDismantlable(save.owned);
  return {
    shards: save.claim.mythic_shards || 0,
    dismantle: { count: dismantle.count, shards: dismantle.shards },
    sets: { motifComplete: bonus.motifComplete, motifTotal: bonus.motifs.length, themeComplete: bonus.themeComplete, themeTotal: bonus.themes.length },
    stars: bonus.stars,
    choiceBoxPrice: collection.CHOICE_BOX_SHARD_PRICE,
    missions: missionsResponse(save),
    milestones: save.milestones ? { list: save.milestones.list, next: save.milestones.next } : null,
    enhance: transcend.enhanceResponse(save.claim, save.claim.transcend_count || 0),
  };
}
// '장인의 손' 스킬 할인 적용 (수집가의 연구처럼 noSkillDiscount 인 강화는 제외)
function skillDiscountedUpgradeCost(cost, claim) {
  const discount = Number((claim.skill_buffs || {}).upgradeDiscount) || 0;
  return discount > 0 ? Math.floor(cost * Math.max(0, 100 - discount) / 100) : cost;
}
function upgradeCostWithSkill(upgrade, cost, claim) {
  return upgrade.noSkillDiscount ? cost : skillDiscountedUpgradeCost(cost, claim);
}

// -------------------------------
// 신화 스킬 (game/skills.js)
// -------------------------------
function skillStatesOf(save) {
  return skills.getSkillStates({
    have: key => save.codex.has(key),
    awaken: save.claim.mythic_awaken || {},
    cooldowns: save.claim.skill_cooldowns || {},
    cooldownBonus: save.milestones ? save.milestones.skillCooldownBonus : 0,
    now: save.now,
  });
}
function skillsResponse(save) {
  const buffs = skills.activeSkillBuffs(save.claim.skill_buffs || {}, save.now);
  const b = save.claim.skill_buffs || {};
  return {
    list: skillStatesOf(save),
    active: {
      luck: buffs.luck ? { value: buffs.luck, until: b.luckUntil } : null,
      boxDiscount: buffs.boxDiscount ? { value: buffs.boxDiscount, until: b.discountUntil } : null,
      upgradeDiscount: buffs.upgradeDiscount || 0,
    },
  };
}

// 스킬 사용: POST /api/box/skill { type }
router.post('/skill', handle('서버 오류로 스킬을 쓰지 못했습니다.', async (req) => {
  const userId = req.user.userId;
  const type = req.body.type;
  const def = typeof type === 'string' && Object.hasOwn(skills.SKILL_BY_TYPE, type) ? skills.SKILL_BY_TYPE[type] : null;
  if (!def) throw new HttpError(400, '없는 스킬입니다.');

  return withSave(userId, async (client, mode, save) => {
    const state = skillStatesOf(save).find(s => s.type === type);
    if (!state.unlocked) throw new HttpError(400, `${def.name}: 이 종류의 신화를 가지면 열립니다.`);
    if (!state.ready) throw new HttpError(400, `${def.name}: ${Math.ceil(state.remainingMs / 60000)}분 뒤에 다시 쓸 수 있습니다.`);

    const t = state.tier;
    const { claim, now } = save;
    const fields = {};
    const buffs = { ...(claim.skill_buffs || {}) };
    let gold = claim.total_treasure;
    let extra = '';

    switch (type) {
      case 'incomePercent': {
        const current = claim.income_boost_until && new Date(claim.income_boost_until) > now ? new Date(claim.income_boost_until) : now;
        fields.income_boost_until = new Date(current.getTime() + (3 + 2 * t) * 60000);
        break;
      }
      case 'chargeSpeed':
        fields.box_charges = Math.min(save.stats.maxCharges, save.chargeInfo.charges + 25 * t);
        break;
      case 'golden':
        fields.golden_box_next_at = now;
        break;
      case 'luck':
        buffs.luckUntil = new Date(now.getTime() + skills.SKILL_BUFF_MS);
        buffs.luckValue = 10 * t;
        break;
      case 'pity':
        fields.mythic_pity = Math.min(save.stats.pityLimit - 1, claim.mythic_pity + 100 * t);
        break;
      case 'boxDiscount':
        buffs.discountUntil = new Date(now.getTime() + skills.SKILL_BUFF_MS);
        buffs.discountValue = 10 + 5 * t;
        break;
      case 'upgradeDiscount':
        buffs.upgradeDiscount = Math.min(100, 25 * t);
        break;
      case 'autoOpenDiscount':
        fields.auto_open_remaining_ms = Math.min(save.stats.storageMs, Number(claim.auto_open_remaining_ms) + 30 * t * 60000);
        fields.auto_open_enabled = true;
        break;
      case 'storageMinutes': {
        const earned = Math.floor(save.income.perMinuteIncome * 15 * t);
        gold += earned;
        fields.total_treasure = gold;
        fields.run_gold_earned = Number(claim.run_gold_earned) + earned;
        extra = ` (+${earned.toLocaleString()}G)`;
        break;
      }
      default: break;
    }
    const cooldowns = { ...(claim.skill_cooldowns || {}), [type]: new Date(now.getTime() + state.cooldownMs) };
    await store.updateClaim(client, userId, mode, {
      ...fields,
      skill_buffs: JSON.stringify(buffs),
      skill_cooldowns: JSON.stringify(cooldowns),
    });
    return { message: `${def.emoji} ${def.name}! ${state.desc}${extra}`, mode, type, totalTreasure: gold };
  });
}));

// 상자 강화: POST /api/box/enhance — 신화 조각으로 확률 강화 (+10부터 실패하면 한 단계 하락)
router.post('/enhance', handle('서버 오류로 강화하지 못했습니다.', async (req) => {
  const userId = req.user.userId;
  return withSave(userId, async (client, mode, save) => {
    const level = transcend.enhanceLevel(save.claim);
    if (level >= transcend.ENHANCE_MAX) throw new HttpError(400, `이미 +${transcend.ENHANCE_MAX}입니다. 초월할 수 있습니다!`);
    const cost = transcend.ENHANCE_COSTS[level];
    const shards = save.claim.mythic_shards || 0;
    if (shards < cost) throw new HttpError(400, `신화 조각이 부족합니다. (필요 ${cost}, 보유 ${shards})`);

    const result = transcend.rollEnhance(level);
    await store.updateClaim(client, userId, mode, { box_enhance: result.level, mythic_shards: shards - cost });
    const message = result.success
      ? `✨ 강화 성공! 상자 +${result.level}`
      : result.dropped ? `💥 강화 실패… +${level} → +${result.level}` : `💨 강화 실패 (+${level} 유지)`;
    save.claim.box_enhance = result.level;
    return {
      message, mode, ...result, previous: level, shards: shards - cost,
      enhance: transcend.enhanceResponse(save.claim, save.claim.transcend_count || 0),
    };
  });
}));

// 초월: POST /api/box/transcend — +20 상자로 세이브를 처음부터 다시 시작 (도감·각성 유지, 초월 횟수 +1)
router.post('/transcend', handle('서버 오류로 초월하지 못했습니다.', async (req) => {
  const userId = req.user.userId;
  const result = await withSave(userId, async (client, mode, save) => {
    if (transcend.enhanceLevel(save.claim) < transcend.ENHANCE_MAX) {
      throw new HttpError(400, `상자를 +${transcend.ENHANCE_MAX}까지 강화해야 초월할 수 있습니다.`);
    }
    const count = await store.transcendReset(client, userId, save.claim, save.now);
    return {
      message: `🌌 ${count}번째 초월! 전체 수입 +${count * transcend.TRANSCEND_INCOME_PERCENT}% (영구)`,
      mode, count, tier: transcend.transcendTier(count),
    };
  });
  // 광장에 접속해 있다면 이름 옆 초월 수치와 캐릭터 효과를 바로 바꿉니다.
  lobby.refreshPlayer(userId).catch(() => {});
  return result;
}));

// 중복 신화 분해: POST /api/box/dismantle — 2개째부터의 신화를 모두 신화 조각으로 (보통은 정산 때 저절로 되어 쓸 일이 거의 없음)
router.post('/dismantle', handle('서버 오류로 분해하지 못했습니다.', async (req) => {
  const userId = req.user.userId;
  return withSave(userId, async (client, mode, save) => {
    const d = collection.getDismantlable(save.owned);
    if (d.count === 0) throw new HttpError(400, '분해할 중복 신화가 없습니다. (같은 신화 2개째부터는 저절로 조각이 됩니다)');
    await store.addItems(client, userId, mode, Object.fromEntries(d.list.map(x => [x.key, -x.count])));
    const shards = (save.claim.mythic_shards || 0) + d.shards;
    await store.updateClaim(client, userId, mode, { mythic_shards: shards });
    return { message: `💎 중복 신화 ${d.count}개 분해 · 신화 조각 +${d.shards}`, mode, shards, gained: d.shards };
  });
}));

// 신화 각성: POST /api/box/awaken { key } — 도감에 있는 신화를 조각으로 ★ 올리기
router.post('/awaken', handle('서버 오류로 각성하지 못했습니다.', async (req) => {
  const userId = req.user.userId;
  const key = req.body.key;
  return withSave(userId, async (client, mode, save) => {
    if (!collection.MYTHIC_BY_KEY[key]) throw new HttpError(400, '존재하지 않는 신화입니다.');
    if (!save.codex.has(key)) throw new HttpError(400, '도감에 있는 신화만 각성할 수 있습니다.');
    const awaken = { ...(save.claim.mythic_awaken || {}) };
    const level = collection.awakenLevel(awaken, key);
    if (level >= collection.AWAKEN_MAX) throw new HttpError(400, `이미 최고 단계(★${collection.AWAKEN_MAX})입니다.`);
    const cost = collection.AWAKEN_COSTS[level];
    const shards = save.claim.mythic_shards || 0;
    if (shards < cost) throw new HttpError(400, `신화 조각이 부족합니다. (필요 ${cost}, 보유 ${shards})`);
    awaken[key] = level + 1;
    await store.updateClaim(client, userId, mode, { mythic_awaken: JSON.stringify(awaken), mythic_shards: shards - cost });
    const m = collection.MYTHIC_BY_KEY[key];
    const effect = ITEM_EFFECTS[key];
    const nowText = describeItemEffect(effect.type, getAwakenedEffectValue(key, 1, awaken));
    return { message: `✨ ${m.name} ★${level + 1} 각성! 효과 ${nowText}`, mode, key, level: level + 1, shards: shards - cost };
  });
}));

// 조각 상점: POST /api/box/shard-shop { item: 'choiceBox' }
router.post('/shard-shop', handle('서버 오류로 구매하지 못했습니다.', async (req) => {
  const userId = req.user.userId;
  return withSave(userId, async (client, mode, save) => {
    if (req.body.item !== 'choiceBox') throw new HttpError(400, '없는 상품입니다.');
    if (save.codex.size >= MYTHICS.length) throw new HttpError(400, '도감을 모두 채워서 고를 신화가 없습니다.');
    const price = collection.CHOICE_BOX_SHARD_PRICE;
    const shards = save.claim.mythic_shards || 0;
    if (shards < price) throw new HttpError(400, `신화 조각이 부족합니다. (필요 ${price}, 보유 ${shards})`);
    const boxes = (save.claim.mythic_choice_boxes || 0) + 1;
    await store.updateClaim(client, userId, mode, { mythic_shards: shards - price, mythic_choice_boxes: boxes });
    return { message: '🎁 신화 선택 상자 구매!', mode, shards: shards - price, choiceBoxes: boxes };
  });
}));

// 일일 미션 보상: POST /api/box/mission { key } (key = 미션 key 또는 'allClear')
router.post('/mission', handle('서버 오류로 보상을 받지 못했습니다.', async (req) => {
  const userId = req.user.userId;
  const key = req.body.key;
  return withSave(userId, async (client, mode, save) => {
    const missions = missionsResponse(save);
    let reward;
    if (key === 'allClear') {
      if (!missions.allClear.claimable) throw new HttpError(400, '오늘의 미션을 모두 완료하면 받을 수 있습니다.');
      reward = missions.allClear.shards;
    } else {
      const m = missions.list.find(x => x.key === key);
      if (!m) throw new HttpError(400, '오늘의 미션이 아닙니다.');
      if (m.claimed) throw new HttpError(400, '이미 보상을 받았습니다.');
      if (!m.claimable) throw new HttpError(400, '아직 완료하지 않은 미션입니다.');
      reward = m.shards;
    }
    const state = collection.normalizeMissionState(save.claim.daily_missions, save.day);
    state.claimed[key] = true;
    const shards = (save.claim.mythic_shards || 0) + reward;
    await store.updateClaim(client, userId, mode, { daily_missions: JSON.stringify(state), mythic_shards: shards });
    return { message: `📅 미션 보상 · 신화 조각 +${reward}`, mode, shards, gained: reward };
  });
}));

function achievementsResponse(claim) {
  const claimed = claim.achievements_claimed || {};
  const list = ACHIEVEMENTS.map(a => {
    const value = getStatValue(claim, a.stat);
    const isClaimed = Boolean(claimed[a.key]);
    return {
      key: a.key,
      emoji: a.emoji,
      name: a.name,
      stat: a.stat,
      goal: a.goal,
      progress: Math.min(value, a.goal),
      claimed: isClaimed,
      claimable: !isClaimed && value >= a.goal,
      rewardText: describeReward(a.reward),
    };
  });
  return { achievements: list, claimableAchievements: list.filter(a => a.claimable).length };
}

// 충전으로 상자를 열 수 있는지 확인합니다.
function assertCanOpen(save, quantity) {
  if (save.chargeInfo.charges < quantity) {
    if (quantity === 1) {
      throw new HttpError(429, '충전된 상자가 없습니다. 잠시 후 다시 시도해 주십시오.', {
        charges: save.chargeInfo.charges,
        maxCharges: save.chargeInfo.maxCharges,
        nextChargeInMs: save.chargeInfo.nextChargeInMs,
      });
    }
    throw new HttpError(400, `충전된 상자가 부족합니다. (요청: ${quantity}개, 보유: ${save.chargeInfo.charges}개)`, {
      maxAffordable: save.chargeInfo.charges,
    });
  }
}

// -------------------------------
// 상자 열기: POST /api/box/open (충전 1개 소모)
// -------------------------------
router.post('/open', handle('서버 오류로 상자를 열지 못했습니다.', async (req) => {
  const userId = req.user.userId;

  return withSave(userId, async (client, mode, save) => {
    assertCanOpen(save, 1);

    const roll = rollWithPity(save.claim.mythic_pity, store.rollContextOf(save));
    await store.updateClaim(client, userId, mode, {
      box_charges: save.chargeInfo.charges - 1,
      mythic_pity: roll.pity,
    });
    await store.addItems(client, userId, mode, { [roll.treasure.key]: 1 });
    await store.saveStats(client, userId, mode, save.claim, store.boxStatDeltas(1, { [roll.treasure.key]: 1 }));
    await store.bumpMission(client, userId, mode, save.claim, save.day, 'tapOpen');

    return {
      message: '상자를 열었습니다!',
      mode,
      treasure: roll.treasure.effect ? { ...roll.treasure, effectText: describeMythicEffect(roll.treasure) } : roll.treasure,
      ...pityResponse(save, roll.pity, roll.guaranteed),
      totalTreasure: save.claim.total_treasure,
      ...chargeResponse(save.chargeInfo, 1),
      ...autoEventResponse(save),
    };
  });
}));

// -------------------------------
// 수량 지정 일괄 열기: POST /api/box/bulk-open (충전 quantity개 소모)
// -------------------------------
router.post('/bulk-open', handle('서버 오류로 일괄 열기에 실패했습니다.', async (req) => {
  const userId = req.user.userId;
  const quantity = parseQuantity(
    req.body.quantity,
    MAX_BOX_CHARGES,
    `한 번에 최대 ${MAX_BOX_CHARGES}개까지만 열 수 있습니다.`
  );

  return withSave(userId, async (client, mode, save) => {
    assertCanOpen(save, quantity);

    const { counts, pity, pityTriggered } = rollBoxes(save.claim.mythic_pity, quantity, store.rollContextOf(save));
    await store.updateClaim(client, userId, mode, {
      box_charges: save.chargeInfo.charges - quantity,
      mythic_pity: pity,
    });
    await store.addItems(client, userId, mode, counts);
    await store.saveStats(client, userId, mode, save.claim, store.boxStatDeltas(quantity, counts));

    return {
      message: `상자 ${quantity}개를 열었습니다!`,
      mode,
      quantity,
      ...pityResponse(save, pity, pityTriggered),
      totalTreasure: save.claim.total_treasure,
      obtained: toObtainedList(counts),
      ...chargeResponse(save.chargeInfo, quantity),
      ...autoEventResponse(save),
    };
  });
}));

// -------------------------------
// 신화 상자 열기: POST /api/box/open-sealed (자동 개봉 중에 나와서 보관해 둔 신화를 한 번에 엽니다)
// -------------------------------
router.post('/open-sealed', handle('서버 오류로 신화 상자를 열지 못했습니다.', async (req) => {
  const userId = req.user.userId;

  return withSave(userId, async (client, mode, save) => {
    const sealed = store.sealedList(save.claim);
    if (sealed.length === 0) throw new HttpError(400, '열 수 있는 신화 상자가 없습니다.');

    const counts = {};
    for (const s of sealed) counts[s.key] = (counts[s.key] || 0) + 1;
    await store.addItems(client, userId, mode, counts);
    await store.saveStats(client, userId, mode, save.claim, store.countRareGains(counts));
    await store.updateClaim(client, userId, mode, { sealed_mythics: '[]' });

    return {
      message: `🔮 신화 상자 ${sealed.length}개 개봉!`,
      mode,
      quantity: sealed.length,
      obtained: toObtainedList(counts),
      pityTriggered: sealed.some(s => s.pity),
      firstAt: sealed[0].at,
      totalTreasure: save.claim.total_treasure,
    };
  });
}));

// -------------------------------
// 신화 선택 상자 사용: POST /api/box/choose-mythic { key }
// 아직 도감에 없는 신화 중 고른 1종을 받습니다.
// -------------------------------
router.post('/choose-mythic', handle('서버 오류로 신화를 받지 못했습니다.', async (req) => {
  const userId = req.user.userId;
  const key = req.body.key;
  return withSave(userId, async (client, mode, save) => {
    if ((save.claim.mythic_choice_boxes || 0) < 1) throw new HttpError(400, '신화 선택 상자가 없습니다.');
    if (!MYTHIC_KEYS.includes(key)) throw new HttpError(400, '존재하지 않는 신화입니다.');
    if (save.codex.has(key)) throw new HttpError(400, '이미 도감에 있는 신화입니다. 다른 신화를 선택하십시오.');

    const counts = { [key]: 1 };
    await store.addItems(client, userId, mode, counts);
    await store.saveStats(client, userId, mode, save.claim, store.countRareGains(counts));
    await store.updateClaim(client, userId, mode, { mythic_choice_boxes: save.claim.mythic_choice_boxes - 1 });

    return {
      message: '🎁 신화 선택 상자 개봉!',
      mode,
      obtained: toObtainedList(counts),
      remainingBoxes: save.claim.mythic_choice_boxes - 1,
    };
  });
}));

// -------------------------------
// 두드리기: POST /api/box/tap { taps } (접속 중 직접 하는 플레이)
// - 쌓인 상자가 있으면 한 번에 1개씩 열고, 없으면 게이지(tap_progress)를 채워 TAPS_PER_BOX번마다 1개를 엽니다.
// - 화면은 두드린 횟수를 모아서 보냅니다. 게이지 쪽 두드리기만 너무 빠르면 서버가 잘라냅니다 (초당 TAP_MAX_PER_SEC, 몰아서 TAP_BURST)
// -------------------------------
router.post('/tap', handle('서버 오류로 상자를 두드리지 못했습니다.', async (req) => {
  const userId = req.user.userId;
  const requested = parseInt(req.body.taps, 10);
  if (!Number.isInteger(requested) || requested < 1 || requested > 500) throw new HttpError(400, '두드린 횟수가 올바르지 않습니다.');

  return withSave(userId, async (client, mode, save) => {
    const now = save.now;
    // 매크로로 감지돼 기다리던 것이 있으면 먼저 되돌리고 경고 (이번 묶음은 세지 않음)
    const tapWarning = await rollbackTapGuard(client, userId, mode, save);
    if (tapWarning) {
      return { mode, accepted: 0, quantity: 0, tapProgress: 0, tapsPerBox: tapsPerBoxOf(save), obtained: [], tapWarning,
        totalTreasure: save.claim.total_treasure, ...chargeResponse(save.chargeInfo) };
    }
    // 쌓인 상자는 두드린 만큼 바로 엽니다 (어차피 쌓인 것이라 속도 제한 없음, "모두 열기"와 같음)
    const charges = save.chargeInfo.charges;
    const fromStock = Math.min(requested, charges);
    // 게이지 채우기만 속도 제한: 초당 TAP_MAX_PER_SEC, 쉬었다 오면 최대 TAP_BURST번까지 몰아서 (토큰 통 방식)
    // last_tap_at = "여기까지 쓴 시각". 쉬는 동안 시간이 쌓이되 TAP_BURST번 몫까지만
    const msPerTap = 1000 / TAP_MAX_PER_SEC;
    const lastTap = save.claim.last_tap_at ? new Date(save.claim.last_tap_at).getTime() : 0;
    const usedUntil = Math.max(lastTap, now.getTime() - TAP_BURST * msPerTap);
    const progressTaps = Math.min(requested - fromStock, TAP_MAX_PER_REQUEST, Math.floor((now.getTime() - usedUntil) / msPerTap));
    const allowed = fromStock + progressTaps;
    const progressTotal = (Number(save.claim.tap_progress) || 0) + progressTaps;
    const fever = feverOf(save);
    const perBox = tapsPerBoxOf(save, fever);
    const fromTaps = Math.floor(progressTotal / perBox);
    let tapProgress = progressTotal % perBox;
    // 대박 상자: 게이지로 연 상자 중 몇 개는 상자 5개를 한 번에
    // (자동 시험 NODE_ENV=test 에서만 요청의 testJackpot true/false 로 확정 · 없음을 고를 수 있음)
    const testJackpot = process.env.NODE_ENV === 'test' && typeof req.body.testJackpot === 'boolean' ? req.body.testJackpot : null;
    const jackpotRand = testJackpot === null ? Math.random : () => (testJackpot ? 0 : 1);
    const jackpots = TapFever.rollJackpots(fromTaps, TapFever.feverActive(fever, now.getTime()), jackpotRand);
    const quantity = fromStock + fromTaps + jackpots * (TapFever.JACKPOT_BOXES - 1);
    // 피버 칸 채우기 (게이지로 연 상자만). 피버가 시작되면 다음 묶음부터 2배 빠름
    const feverStep = TapFever.advance(fever, now.getTime(), { tapped: progressTaps, boxesFromTaps: fromTaps });
    const perBoxNext = tapsPerBoxOf(save, feverStep.state);
    if (tapProgress >= perBoxNext) tapProgress = perBoxNext - 1; // 피버 시작으로 칸 수가 줄면 넘치지 않게

    const fields = { tap_progress: tapProgress, last_tap_at: new Date(usedUntil + progressTaps * msPerTap), tap_fever: JSON.stringify(feverStep.state) };
    // 매크로 감지: 이번 묶음의 간격을 보고, 감지됐으면 얻은 것을 장부에 적어 둠 (바로 막지 않음)
    let guard = tapGuard.observe(save.claim.tap_guard || {}, { taps: requested, iv: req.body.iv }, now,
      { pity: save.claim.mythic_pity, progress: Number(save.claim.tap_progress) || 0 });
    let rolled = null;
    if (quantity > 0) {
      rolled = rollBoxes(save.claim.mythic_pity, quantity, store.rollContextOf(save));
      fields.box_charges = charges - fromStock;
      fields.mythic_pity = rolled.pity;
    }
    if (rolled) guard = tapGuard.record(guard, rolled.counts, quantity);
    fields.tap_guard = JSON.stringify(guard);
    await store.updateClaim(client, userId, mode, fields);
    if (rolled) {
      await store.addItems(client, userId, mode, rolled.counts);
      await store.saveStats(client, userId, mode, save.claim, store.boxStatDeltas(quantity, rolled.counts));
      await store.bumpMission(client, userId, mode, save.claim, save.day, 'tapOpen', quantity);
    }

    return {
      mode,
      accepted: allowed,
      quantity,
      tapProgress,
      tapsPerBox: perBoxNext,
      tapsPerBoxNormal: tapsPerBoxOf(save, { gauge: 0, until: 0, lastAt: 0 }),
      fever: TapFever.feverResponse(feverStep.state, now.getTime(), feverStep.started),
      jackpots, jackpotBoxes: TapFever.JACKPOT_BOXES,
      tapRate: TAP_MAX_PER_SEC,
      tapBurst: TAP_BURST,
      ...pityResponse(save, rolled ? rolled.pity : save.claim.mythic_pity, rolled ? rolled.pityTriggered : false),
      totalTreasure: save.claim.total_treasure,
      obtained: rolled ? toObtainedList(rolled.counts) : [],
      ...chargeResponse(save.chargeInfo, fromStock),
      ...autoEventResponse(save),
    };
  });
}));

// -------------------------------
// 쌓인 상자 모두 열기: POST /api/box/open-all (상자를 누르면 충전된 만큼 한 번에 엽니다)
// -------------------------------
router.post('/open-all', handle('서버 오류로 상자를 열지 못했습니다.', async (req) => {
  const userId = req.user.userId;

  return withSave(userId, async (client, mode, save) => {
    const quantity = save.chargeInfo.charges;
    if (quantity < 1) assertCanOpen(save, 1); // 충전이 없으면 안내 메시지와 함께 거절
    assertCanOpen(save, quantity);

    const { counts, pity, pityTriggered } = rollBoxes(save.claim.mythic_pity, quantity, store.rollContextOf(save));
    await store.updateClaim(client, userId, mode, {
      box_charges: save.chargeInfo.charges - quantity,
      mythic_pity: pity,
    });
    await store.addItems(client, userId, mode, counts);
    await store.saveStats(client, userId, mode, save.claim, store.boxStatDeltas(quantity, counts));
    await store.bumpMission(client, userId, mode, save.claim, save.day, 'tapOpen', quantity);

    return {
      message: `상자 ${quantity}개를 열었습니다!`,
      mode,
      quantity,
      ...pityResponse(save, pity, pityTriggered),
      totalTreasure: save.claim.total_treasure,
      obtained: toObtainedList(counts),
      ...chargeResponse(save.chargeInfo, quantity),
      ...autoEventResponse(save),
    };
  });
}));

// -------------------------------
// 골드로 상자 구매해서 열기: POST /api/box/buy-boxes (충전과 무관, 골드만 소모)
// -------------------------------
router.post('/buy-boxes', handle('서버 오류로 구매에 실패했습니다.', async (req) => {
  const userId = req.user.userId;
  const requestedQuantity = parseQuantity(
    req.body.quantity,
    MAX_GOLD_BOX_PURCHASE,
    `한 번에 최대 ${MAX_GOLD_BOX_PURCHASE}개까지만 구매할 수 있습니다.`
  );

  // upTo: "최대로" 구매. 화면이 계산한 최대 개수는 몇 초 전 가격·골드 기준이라(자동 개봉으로 수입이 오르면 가격도 오름)
  // 그 사이 조금 모자랄 수 있습니다. 이때는 오류 대신 지금 살 수 있는 만큼만 삽니다.
  const upTo = req.body.upTo === true;

  return withSave(userId, async (client, mode, save) => {
    const currentGold = save.claim.total_treasure;
    const pricing = boxPricingOf(save);
    let quantity = requestedQuantity;
    if (upTo) quantity = Math.min(quantity, getMaxAffordableBoxes(pricing, currentGold, MAX_GOLD_BOX_PURCHASE));
    if (quantity < 1) throw new HttpError(400, '골드가 부족합니다.');
    const { total: totalCost, firstPrice: boxPrice, lastPrice } = getBoxPurchaseCost(pricing, quantity);
    if (currentGold < totalCost) {
      throw new HttpError(400, `골드가 부족합니다. (필요: ${totalCost.toLocaleString()}G, 보유: ${currentGold.toLocaleString()}G)`, {
        maxAffordable: getMaxAffordableBoxes(pricing, currentGold, MAX_GOLD_BOX_PURCHASE),
      });
    }

    const { counts, pity, pityTriggered } = rollBoxes(save.claim.mythic_pity, quantity, store.rollContextOf(save));
    await store.addItems(client, userId, mode, counts);
    await store.saveStats(client, userId, mode, save.claim, store.boxStatDeltas(quantity, counts));
    await store.bumpMission(client, userId, mode, save.claim, save.day, 'buy');

    const remainingGold = currentGold - totalCost;
    await store.updateClaim(client, userId, mode, { total_treasure: remainingGold, mythic_pity: pity });

    return {
      message: `골드로 상자 ${quantity}개를 구매해서 열었습니다!`,
      mode,
      quantity,
      totalCost,
      boxPrice,
      lastPrice,
      ...pityResponse(save, pity, pityTriggered),
      totalTreasure: remainingGold,
      obtained: toObtainedList(counts),
      ...autoEventResponse(save),
    };
  });
}));

// -------------------------------
// 상태 조회: GET /api/box/status
// -------------------------------
// -------------------------------
// 출석 보상 (하루 한 번, 연속 출석 1~7일차) — game/attendance.js
// -------------------------------
function attendanceRewardText(reward) {
  if (reward.type === 'gold') return `골드 ${reward.minutes >= 60 ? `${reward.minutes / 60}시간` : `${reward.minutes}분`} 수입`;
  if (reward.type === 'autoOpen') return `자동 개봉 ${reward.hours}시간`;
  return `신화 선택 상자 1개 + 신화 조각 ${reward.shards}`;
}
function attendanceResponse(raw, day) {
  const state = attendance.attendanceState(raw, day);
  return {
    ...state,
    rewards: attendance.ATTENDANCE_REWARDS.map(r => ({ day: r.day, grand: r.type === 'grand', text: attendanceRewardText(r) })),
  };
}

router.post('/attendance', handle('출석 보상을 받지 못했습니다.', async (req) => {
  const userId = req.user.userId;
  return withSave(userId, async (client, mode, save) => {
    const row = await client.query('SELECT attendance FROM users WHERE id = $1 FOR UPDATE', [userId]);
    const all = row.rows[0] && row.rows[0].attendance;
    const raw = attendance.readRecord(all);
    const state = attendance.attendanceState(raw, save.day);
    if (state.claimedToday) throw new HttpError(400, '오늘 출석 보상은 이미 받았습니다. 내일 오전 9시부터 다시 받을 수 있습니다.');

    const reward = attendance.ATTENDANCE_REWARDS[state.cycleDay - 1];
    const { claim } = save;
    const fields = {};
    const parts = [];
    let gold = Number(claim.total_treasure);
    let runGold = Number(claim.run_gold_earned);
    const giveGold = (minutes, min) => {
      const amount = Math.max(min, Math.floor(save.income.perMinuteIncome * minutes));
      gold += amount;
      runGold += amount;
      fields.total_treasure = gold;
      fields.run_gold_earned = runGold;
      parts.push(`골드 +${amount.toLocaleString()}G`);
    };
    // 자동 개봉은 보관 시간까지만. 꽉 차 있으면 같은 시간만큼의 골드로 대신 줍니다
    const giveAutoOpen = (hours) => {
      const remaining = Number(claim.auto_open_remaining_ms);
      const add = Math.min(hours * HOUR_MS, save.stats.storageMs - remaining);
      if (add <= 0) { giveGold(hours * 60, 1000 * hours); return; }
      fields.auto_open_remaining_ms = remaining + add;
      fields.auto_open_enabled = true;
      parts.push(`자동 개봉 +${formatHours(add)}`);
    };

    if (reward.type === 'gold') giveGold(reward.minutes, reward.min);
    else if (reward.type === 'autoOpen') giveAutoOpen(reward.hours);
    else {
      fields.mythic_choice_boxes = (claim.mythic_choice_boxes || 0) + 1;
      fields.mythic_shards = (Number(claim.mythic_shards) || 0) + reward.shards;
      parts.push('신화 선택 상자 +1', `신화 조각 +${reward.shards}`);
    }

    await store.updateClaim(client, userId, mode, fields);
    const record = attendance.nextRecord(raw, save.day);
    await client.query('UPDATE users SET attendance = $2 WHERE id = $1', [userId, JSON.stringify(attendance.writeRecord(all, record))]);
    return {
      mode,
      message: `📅 출석 ${state.cycleDay}일차! ${parts.join(' · ')}`,
      cycleDay: state.cycleDay,
      totalTreasure: gold,
      attendance: attendanceResponse(record, save.day),
    };
  });
}));

// 푸시 알림(lib/push.js): 지금 상태로 "골드 창고 가득" · "상자 가득" 시각을 다시 계산해 둡니다 (기다리지 않음)
function schedulePushFull(userId, save) {
  const now = save.now.getTime();
  const info = save.chargeInfo;
  // 자리를 비우면 자동 개봉 시간이 먼저 쓰이고, 그 뒤부터 충전이 쌓입니다
  const autoMs = Math.max(0, Number(save.claim.auto_open_remaining_ms) || 0);
  const interval = save.stats.chargeIntervalMs;
  const chargesFullAt = (info.charges < info.maxCharges && info.nextChargeInMs != null)
    ? new Date(now + autoMs + info.nextChargeInMs + (info.maxCharges - info.charges - 1) * interval)
    : null;
  push.scheduleFull(userId, { storageFullAt: new Date(now + save.stats.storageMs), chargesFullAt })
    .catch(err => console.error('[PUSH] 예약 실패', err.message));
}

router.get('/status', handle('서버 오류가 발생했습니다.', async (req) => {
  const userId = req.user.userId;

  return withUserTransaction(userId, async (client) => {
    const mode = await store.getActiveMode(client, userId);

    const save = await store.settle(client, userId, mode);
    if (!save) {
      return { mode, charges: 0, maxCharges: MAX_BOX_CHARGES, totalTreasure: 0 };
    }
    const { claim } = save;

    // 최고 분당 수입 기록 (업적용)
    const bestIncome = Number((claim.lifetime_stats || {}).bestIncome) || 0;
    if (save.income.perMinuteIncome > bestIncome) {
      await store.saveStats(client, userId, mode, claim, { bestIncome: save.income.perMinuteIncome - bestIncome });
    }
    const goldenBox = await syncGoldenBox(client, userId, mode, save);
    const rankReward = await grantCollectorRankRewards(client, userId, mode, save);
    schedulePushFull(userId, save);
    const attendanceRow = await client.query('SELECT attendance FROM users WHERE id = $1', [userId]);

    // 매크로로 감지돼 기다리던 것이 있으면 되돌리고 경고 (두드리기를 멈춘 뒤에도)
    const tapWarning = await rollbackTapGuard(client, userId, mode, save);
    // 오래(2일 이상) 쉬었다 오면 "돌아온 선물": 상자 COMEBACK_BOXES개를 바로 열어 줌 (상태를 처음 받을 때 한 번)
    let comeback = null;
    if (save.previousActiveAt && save.now - save.previousActiveAt >= COMEBACK_MIN_MS) {
      const rolled = rollBoxes(claim.mythic_pity, COMEBACK_BOXES, store.rollContextOf(save));
      await store.updateClaim(client, userId, mode, { mythic_pity: rolled.pity });
      await store.addItems(client, userId, mode, rolled.counts);
      await store.saveStats(client, userId, mode, claim, store.boxStatDeltas(COMEBACK_BOXES, rolled.counts));
      claim.mythic_pity = rolled.pity;
      comeback = { quantity: COMEBACK_BOXES, obtained: toObtainedList(rolled.counts), days: Math.floor((save.now - save.previousActiveAt) / 86400000), pityTriggered: rolled.pityTriggered };
    }
    return {
      mode,
      goldenBox,
      rankReward,
      choiceBox: choiceBoxResponse(save),
      collection: collectionResponse(save),
      skills: skillsResponse(save),
      dailyGrant: save.dailyGrant || null,
      attendance: attendanceResponse(attendance.readRecord(attendanceRow.rows[0] && attendanceRow.rows[0].attendance), save.day),
      ...achievementsResponse(claim),
      daily: dailyResponse(save),
      codex: codexSummary(save),
      sealed: sealedResponse(save),
      ...chargeResponse(save.chargeInfo),
      tapProgress: Number(save.claim.tap_progress) || 0,
      tapsPerBox: tapsPerBoxOf(save),
      tapsPerBoxNormal: tapsPerBoxOf(save, { gauge: 0, until: 0, lastAt: 0 }),
      fever: TapFever.feverResponse(feverOf(save), save.now.getTime()),
      event: eventResponse(save.now),
      tapRate: TAP_MAX_PER_SEC,
      tapBurst: TAP_BURST,
      chargeIntervalMs: save.stats.chargeIntervalMs,
      totalTreasure: claim.total_treasure,
      mythicPity: claim.mythic_pity,
      mythicPityLimit: save.stats.pityLimit,
      pityReduction: save.stats.effects.pity, // 아이템 효과·이번 주 규칙으로 줄어든 천장
      boxPrice: boxPriceOf(save),
      boxPricing: boxPricingOf(save),
      itemEffects: activeItemEffects(save),
      income: incomeResponse(save),
      collectorRank: getCollectorRank(save.codex.size),
      ...progressionResponse(save),
      ...autoEventResponse(save),
      awaySummary: awaySummary(save),
      comeback,
      tapWarning,
    };
  });
}));

// -------------------------------
// 쌓인 골드 정산: POST /api/box/collect-income
// -------------------------------
// 골드는 모든 요청마다 자동으로 정산되지만, 즉시 정산하고 싶을 때를 위해 남겨둡니다.
router.post('/collect-income', handle('서버 오류로 수령에 실패했습니다.', async (req) => {
  return withSave(req.user.userId, async (client, mode, save) => ({
    message: save.earned > 0 ? `${save.earned}G를 받았습니다!` : '아직 쌓인 골드가 없습니다.',
    mode,
    earned: save.earned,
    totalTreasure: save.claim.total_treasure,
    perMinuteIncome: save.income.perMinuteIncome,
  }));
}));

// -------------------------------
// 업그레이드 구매: POST /api/box/upgrade { key }
// -------------------------------
router.post('/upgrade', handle('서버 오류로 업그레이드에 실패했습니다.', async (req) => {
  const userId = req.user.userId;
  const upgrade = UPGRADES.find(u => u.key === req.body.key);
  if (!upgrade) throw new HttpError(400, '존재하지 않는 업그레이드입니다.');

  return withSave(userId, async (client, mode, save) => {
    const level = save.claim[upgrade.column];
    if (level >= upgrade.maxLevel) throw new HttpError(400, '이미 최대 레벨입니다.');

    const cost = upgradeCostWithSkill(upgrade, getUpgradeCost(upgrade, level, save.stats.upgradeDiscountPercent), save.claim);
    const gold = save.claim.total_treasure;
    if (gold < cost) throw new HttpError(400, `골드가 부족합니다. (필요: ${cost.toLocaleString()}G)`);

    const buffs = save.claim.skill_buffs || {};
    await store.updateClaim(client, userId, mode, {
      total_treasure: gold - cost,
      [upgrade.column]: level + 1,
      // '장인의 손' 할인은 한 번 쓰면 사라짐 (적용되지 않는 수집가의 연구를 살 때는 그대로 남김)
      ...(buffs.upgradeDiscount && !upgrade.noSkillDiscount ? { skill_buffs: JSON.stringify({ ...buffs, upgradeDiscount: 0 }) } : {}),
    });

    // 바뀐 강화 목록을 같이 돌려줘서, 화면이 상태 전체를 다시 불러오지 않고 바로 다음 단계를 보여주게 합니다.
    // (연속으로 누를 때 요청이 클릭마다 2번씩 나가 요청 제한(429)에 걸리던 문제)
    save.claim[upgrade.column] = level + 1;
    save.claim.total_treasure = gold - cost;
    if (buffs.upgradeDiscount && !upgrade.noSkillDiscount) save.claim.skill_buffs = { ...buffs, upgradeDiscount: 0 };
    return {
      message: `${upgrade.emoji} ${upgrade.name} Lv.${level + 1} 달성! (${describeUpgradeEffect(upgrade.key, level + 1)})`,
      mode,
      key: upgrade.key,
      level: level + 1,
      totalTreasure: gold - cost,
      upgrades: progressionResponse(save).upgrades,
    };
  });
}));

// -------------------------------
// 자동 개봉 시간 구매 / 켜기·끄기: POST /api/box/auto-open { hours | enabled }
// -------------------------------
// - hours: 1 이상의 정수 또는 'max'(보관 시간까지 가득). 산 만큼 자동 개봉이 돌아갑니다.
// - enabled: 켜고 끄기. 끄면 남은 시간이 줄지 않습니다.
router.post('/auto-open', handle('서버 오류로 자동 개봉 설정에 실패했습니다.', async (req) => {
  const userId = req.user.userId;
  const { hours, enabled } = req.body;

  return withSave(userId, async (client, mode, save) => {
    const gold = save.claim.total_treasure;
    const remainingMs = Number(save.claim.auto_open_remaining_ms);
    const maxMs = save.stats.storageMs;

    if (hours === undefined) {
      const on = Boolean(enabled);
      await store.updateClaim(client, userId, mode, { auto_open_enabled: on });
      return { message: `⏳ 자동 개봉을 ${on ? 'ON' : 'OFF'}`, mode, enabled: on, totalTreasure: gold };
    }

    const spaceMs = Math.max(0, maxMs - remainingMs);
    let addMs;
    if (hours === 'max') {
      addMs = spaceMs;
    } else {
      const n = parseInt(hours, 10);
      if (!Number.isInteger(n) || n < 1) throw new HttpError(400, '구매할 시간은 1시간 이상이어야 합니다.');
      addMs = n * HOUR_MS;
    }
    if (addMs <= 0 || addMs > spaceMs) {
      throw new HttpError(400, `자동 개봉 시간은 보관 시간(${formatHours(maxMs)})까지만 채울 수 있습니다. 창고를 확장하십시오!`);
    }

    const costPerHour = getAutoOpenCostPerHour(save.income.perMinuteIncome, save.stats.autoOpenDiscountPercent);
    const cost = Math.ceil(costPerHour * addMs / HOUR_MS);
    if (gold < cost) throw new HttpError(400, `골드가 부족합니다. (필요: ${cost.toLocaleString()}G)`);

    const newRemaining = remainingMs + addMs;
    await store.updateClaim(client, userId, mode, {
      total_treasure: gold - cost,
      auto_open_remaining_ms: newRemaining,
      auto_open_enabled: true,
    });
    return {
      message: `⏳ 자동 개봉 시간 +${formatHours(addMs)}! (남은 시간 ${formatHours(newRemaining)})`,
      mode,
      enabled: true,
      remainingMs: newRemaining,
      totalTreasure: gold - cost,
    };
  });
}));

// -------------------------------
// 자동 합성 구매 / 켜기·끄기: POST /api/box/auto-craft { enabled }
// -------------------------------
// 아직 잠겨 있으면 골드를 내고 해금(켜진 상태로 시작)하고, 해금돼 있으면 enabled 값으로 켜고 끕니다.
router.post('/auto-craft', handle('서버 오류로 자동 합성 설정에 실패했습니다.', async (req) => {
  const userId = req.user.userId;
  const auto = AUTO_CRAFT;

  return withSave(userId, async (client, mode, save) => {
    const gold = save.claim.total_treasure;

    if (!save.claim[auto.unlockedColumn]) {
      if (gold < auto.cost) throw new HttpError(400, `골드가 부족합니다. (필요: ${auto.cost.toLocaleString()}G)`);
      await store.updateClaim(client, userId, mode, {
        total_treasure: gold - auto.cost,
        [auto.unlockedColumn]: true,
        [auto.enabledColumn]: true,
      });
      return { message: `${auto.emoji} ${auto.name} 해금!`, mode, unlocked: true, enabled: true, totalTreasure: gold - auto.cost };
    }

    const on = Boolean(req.body.enabled);
    await store.updateClaim(client, userId, mode, { [auto.enabledColumn]: on });
    return { message: `${auto.emoji} ${auto.name} ${on ? 'ON' : 'OFF'}`, mode, unlocked: true, enabled: on, totalTreasure: gold };
  });
}));

// -------------------------------
// 아이템 잠금: POST /api/box/lock { itemKey, locked }
// -------------------------------
// 잠근 아이템은 수동 합성·전체 합성·자동 합성의 재료로 쓰이지 않습니다.
router.post('/lock', handle('서버 오류로 잠금 설정에 실패했습니다.', async (req) => {
  const userId = req.user.userId;
  const { itemKey } = req.body;
  const item = typeof itemKey === 'string' ? TREASURE_BY_KEY.get(itemKey) : undefined;
  if (!item) throw new HttpError(400, '존재하지 않는 아이템입니다.');

  return withSave(userId, async (client, mode, save) => {
    const locked = store.lockedSet(save.claim);
    const lock = Boolean(req.body.locked);
    if (lock) locked.add(item.key);
    else locked.delete(item.key);
    await store.updateClaim(client, userId, mode, { locked_items: JSON.stringify([...locked]) });
    return {
      message: lock ? `🔒 ${item.name} 잠금 · 합성 재료에서 제외` : `🔓 ${item.name} 잠금 해제`,
      mode,
      itemKey: item.key,
      locked: lock,
    };
  });
}));

// -------------------------------
// 황금 상자 열기: POST /api/box/golden-box
// -------------------------------
function pickGoldenReward() {
  const total = GOLDEN_BOX_REWARDS.reduce((sum, r) => sum + r.weight, 0);
  let rand = Math.random() * total;
  for (const reward of GOLDEN_BOX_REWARDS) {
    if (rand < reward.weight) return reward.key;
    rand -= reward.weight;
  }
  return GOLDEN_BOX_REWARDS[0].key;
}

router.post('/golden-box', handle('서버 오류로 황금 상자를 열지 못했습니다.', async (req) => {
  const userId = req.user.userId;

  return withSave(userId, async (client, mode, save) => {
    const box = goldenBoxResponse(save);
    if (!box.available) {
      throw new HttpError(400, box.appearsInMs > 0
        ? '아직 황금 상자가 등장하지 않았습니다.'
        : '황금 상자가 사라졌습니다. 다음 기회를 노려 보십시오!');
    }

    const { claim, now } = save;
    const fields = { golden_box_next_at: new Date(now.getTime() + randomGoldenGap(save)) };
    const result = { reward: pickGoldenReward() };
    let gold = claim.total_treasure;
    const statDeltas = { golden: 1 };

    // 은하의 구슬: 황금 상자 보상 +N%
    const bonus = (value) => Math.floor(value * (100 + save.stats.goldenBonusPercent) / 100);
    const goldenBoxes = bonus(GOLDEN_BOXES);
    const giveGold = () => {
      const amount = bonus(Math.max(GOLDEN_GOLD_MIN, save.income.perMinuteIncome * GOLDEN_GOLD_MINUTES));
      gold += amount;
      fields.total_treasure = gold;
      fields.run_gold_earned = claim.run_gold_earned + amount;
      result.reward = 'gold';
      result.gold = amount;
      result.message = `💰 황금 상자! +${amount.toLocaleString()}G`;
    };

    const giveBoxes = async () => {
      const { counts, pity, pityTriggered } = rollBoxes(claim.mythic_pity, goldenBoxes, store.rollContextOf(save));
      await store.addItems(client, userId, mode, counts);
      fields.mythic_pity = pity;
      Object.assign(statDeltas, store.boxStatDeltas(goldenBoxes, counts));
      result.obtained = toObtainedList(counts);
      result.mythicPityTriggered = pityTriggered;
      result.reward = 'boxes';
      result.message = `📦 황금 상자! 상자 ${goldenBoxes}개 개봉`;
    };

    if (result.reward === 'boxes') {
      await giveBoxes();
    } else if (result.reward === 'boost') {
      const current = claim.income_boost_until ? new Date(claim.income_boost_until) : now;
      const boostMs = bonus(INCOME_BOOST_MS);
      const until = new Date(Math.max(now.getTime(), current.getTime()) + boostMs);
      fields.income_boost_until = until;
      result.boostUntil = until;
      result.message = `⚡ 황금 상자! ${Math.round(boostMs / 60000)}분간 수입 ${INCOME_BOOST_MULTIPLIER}배`;
    } else if (result.reward === 'autoOpen') {
      const remaining = Number(claim.auto_open_remaining_ms);
      const add = Math.min(HOUR_MS, save.stats.storageMs - remaining);
      if (add <= 0) {
        // 보관 시간이 꽉 찼으면 대신 골드
        giveGold();
      } else {
        fields.auto_open_remaining_ms = remaining + add;
        fields.auto_open_enabled = true;
        result.message = `⏳ 황금 상자! 자동 개봉 +${formatHours(add)}`;
      }
    } else {
      giveGold();
    }

    await store.updateClaim(client, userId, mode, fields);
    await store.saveStats(client, userId, mode, claim, statDeltas);
    await store.bumpMission(client, userId, mode, claim, save.day, 'golden');
    return { ...result, mode, totalTreasure: gold };
  });
}));

// -------------------------------
// 업적 보상 받기: POST /api/box/achievement { key }
// -------------------------------
router.post('/achievement', handle('서버 오류로 업적 보상을 받지 못했습니다.', async (req) => {
  const userId = req.user.userId;
  const achievement = ACHIEVEMENTS.find(a => a.key === req.body.key);
  if (!achievement) throw new HttpError(400, '존재하지 않는 업적입니다.');

  return withSave(userId, async (client, mode, save) => {
    const { claim } = save;
    const claimedMap = claim.achievements_claimed || {};
    if (claimedMap[achievement.key]) throw new HttpError(400, '이미 보상을 받은 업적입니다.');
    if (getStatValue(claim, achievement.stat) < achievement.goal) throw new HttpError(400, '아직 달성하지 못한 업적입니다.');

    const fields = {
      achievements_claimed: JSON.stringify({ ...claimedMap, [achievement.key]: save.now.toISOString() }),
    };
    let gold = claim.total_treasure;
    if (achievement.reward.gold) {
      gold += achievement.reward.gold;
      fields.total_treasure = gold;
    }
    if (achievement.reward.mythicChoice) {
      fields.mythic_choice_boxes = (claim.mythic_choice_boxes || 0) + achievement.reward.mythicChoice;
    }
    await store.updateClaim(client, userId, mode, fields);

    return {
      message: `🏅 ${achievement.emoji} ${achievement.name} 달성! ${describeReward(achievement.reward)}`,
      mode,
      key: achievement.key,
      totalTreasure: gold,
    };
  });
}));

// -------------------------------
// 아이템 합성: POST /api/box/craft
// -------------------------------
router.post('/craft', handle('서버 오류로 합성에 실패했습니다.', async (req) => {
  const userId = req.user.userId;
  const { itemKey } = req.body;

  const sourceItem = typeof itemKey === 'string' ? TREASURE_BY_KEY.get(itemKey) : undefined;
  if (!sourceItem) {
    throw new HttpError(400, '존재하지 않는 아이템입니다.');
  }

  const nextRarity = getNextCraftRarity(sourceItem);
  if (!nextRarity) {
    throw new HttpError(400, sourceItem.rarity === 'legendary'
      ? '신화 아이템은 합성할 수 없습니다. 오직 상자에서만 등장!'
      : '이미 최고 등급이라 더 합성할 수 없습니다.');
  }

  return withSave(userId, async (client, mode, save) => {
    if (store.lockedSet(save.claim).has(itemKey)) {
      throw new HttpError(400, `🔒 ${sourceItem.name}은(는) 잠겨 있어 합성할 수 없습니다. 잠금을 해제하십시오.`);
    }
    const ownedCount = save.owned[itemKey] || 0;
    if (ownedCount < CRAFT_COST) {
      throw new HttpError(400, `합성하려면 ${sourceItem.name}이(가) ${CRAFT_COST}개 필요합니다. (현재 ${ownedCount}개)`);
    }

    const resultItem = pickRandomFromRarity(nextRarity);
    await store.addItems(client, userId, mode, { [itemKey]: -CRAFT_COST, [resultItem.key]: 1 });
    await store.saveStats(client, userId, mode, save.claim, { crafts: 1, ...store.countRareGains({ [resultItem.key]: 1 }) });
    await store.bumpMission(client, userId, mode, save.claim, save.day, 'craft');

    return {
      message: '합성 성공!',
      mode,
      consumed: { key: sourceItem.key, name: sourceItem.name, amount: CRAFT_COST },
      result: resultItem,
    };
  });
}));

// -------------------------------
// 일괄 합성: POST /api/box/craft-all
// -------------------------------
// 일반 → 희귀 → 영웅 순서로 처리해서, 합성으로 새로 생긴 아이템도 이어서 합성합니다.
router.post('/craft-all', handle('서버 오류로 일괄 합성에 실패했습니다.', async (req) => {
  return withSave(req.user.userId, async (client, mode, save) => {
    const { deltas, results, totalCrafts } = craftCascade(save.owned, store.lockedSet(save.claim));
    if (totalCrafts === 0) {
      return { message: '합성 가능한 아이템이 없습니다.', mode, totalCrafts: 0, results: [] };
    }

    await store.addItems(client, req.user.userId, mode, deltas);
    await store.saveStats(client, req.user.userId, mode, save.claim, { crafts: totalCrafts, ...store.countRareGains(deltas) });
    await store.bumpMission(client, req.user.userId, mode, save.claim, save.day, 'craft', totalCrafts);
    return {
      message: `총 ${totalCrafts}번 합성했습니다!`,
      mode,
      totalCrafts,
      results: results.map(r => ({
        consumedKey: r.sourceKey,
        consumedName: TREASURE_BY_KEY.get(r.sourceKey).name,
        craftCount: r.craftCount,
        obtained: toObtainedList(r.obtained, ['name', 'emoji', 'rarity']),
      })),
    };
  });
}));

// -------------------------------
// 도감 조회: GET /api/box/collection
// -------------------------------
router.get('/collection', handle('서버 오류가 발생했습니다.', async (req) => {
  const userId = req.user.userId;

  return withSave(userId, async (client, mode, save) => {
    // 발견 기록 (영구)
    const discoveryResult = await client.query(
      'SELECT item_key, first_discovered_at FROM user_discoveries WHERE user_id = $1 AND mode = $2',
      [userId, mode]
    );
    const discoveryMap = {};
    discoveryResult.rows.forEach(row => { discoveryMap[row.item_key] = row.first_discovered_at; });
    const incomeByKey = {};
    save.income.items.forEach(item => { incomeByKey[item.key] = item.incomePerMinute; });

    // 가방 목록: 일반~전설 전부 + 이번 주 신화 10종 + 그 밖에 갖고 있는 신화
    // (신화 100종 전체는 GET /codex 로 따로 봅니다)
    // 아이템 숙련도(★): 같은 아이템을 많이 모을수록 붙고, 그 아이템의 수입이 올라갑니다.
    const locked = store.lockedSet(save.claim);
    const dexItems = getSeasonDexItems(save.rotation);
    const dexKeys = new Set(dexItems.map(t => t.key));
    const extraMythics = MYTHICS.filter(m => !dexKeys.has(m.key) && (save.owned[m.key] || 0) > 0);
    const collection = [...dexItems, ...extraMythics].map(item => {
      const count = save.owned[item.key] || 0;
      return {
        locked: locked.has(item.key),
        // 고유 효과: 1개당 효과(per) / 지금 적용 중인 효과(now) / 이 아이템 최대치(max)
        effect: itemEffectInfo(item.key, count, save.claim.mythic_awaken),
        inSeasonDex: dexKeys.has(item.key),
        tier: item.tier || null,
        key: item.key,
        name: item.name,
        rarity: item.rarity,
        emoji: item.emoji,
        flavor: item.flavor,
        count,
        obtained: Boolean(discoveryMap[item.key]),
        firstDiscoveredAt: discoveryMap[item.key] || null,
        stars: getItemStars(count),
        maxStars: MASTERY_THRESHOLDS.length,
        nextStarAt: MASTERY_THRESHOLDS.find(t => t > count) || null,
        incomePerMinute: incomeByKey[item.key] || 0,
      };
    });

    return {
      mode,
      collection,
      totalTreasure: save.claim.total_treasure,
      itemEffects: activeItemEffects(save),
      daily: dailyResponse(save),
      codex: codexSummary(save),
      collectorRank: getCollectorRank(save.codex.size),
      income: incomeResponse(save),
    };
  });
}));

// 수집가 칭호 (랭킹에서 닉네임 옆에 표시): userId → { emoji, name }
const MYTHIC_KEYS = MYTHICS.map(m => m.key);
function collectorTitle(count) {
  let title = COLLECTOR_RANKS[0];
  for (const rank of COLLECTOR_RANKS) if (count >= rank.minObtained) title = rank;
  return { emoji: title.emoji, name: title.name };
}
// 초월 횟수도 함께 실어 보내서, 화면이 이름 옆에 초월 배지를 그립니다. { emoji, name, transcend }
async function collectorTitlesFor(userIds) {
  if (userIds.length === 0) return {};
  const transcendResult = await db.query(
    'SELECT id, transcend_count FROM users WHERE id = ANY($1::int[])',
    [userIds]
  );
  const transcends = Object.fromEntries(transcendResult.rows.map(r => [r.id, Number(r.transcend_count) || 0]));
  const result = await db.query(
    `SELECT user_id, COUNT(*) AS cnt FROM user_discoveries
     WHERE mode = 'collection' AND item_key = ANY($1::text[]) AND user_id = ANY($2::int[])
     GROUP BY user_id`,
    [MYTHIC_KEYS, userIds]
  );
  const counts = Object.fromEntries(result.rows.map(r => [r.user_id, parseInt(r.cnt, 10)]));
  return Object.fromEntries(userIds.map(id => [id, { ...collectorTitle(counts[id] || 0), transcend: transcends[id] || 0 }]));
}

// -------------------------------
// 신화 도감 조회: GET /api/box/codex (영구)
// -------------------------------
// 얻은 신화 100종을 날짜별 묶음(10종씩)으로 나눠서, 얻었는지와 다음에 언제 나오는지를 알려줍니다.
router.get('/codex', handle('서버 오류가 발생했습니다.', async (req) => {
  const userId = req.user.userId;
  const result = await db.query(
    `SELECT item_key, first_discovered_at FROM user_discoveries
     WHERE user_id = $1 AND mode = 'collection' AND item_key = ANY($2::text[])`,
    [userId, MYTHIC_KEYS]
  );
  const found = new Map(result.rows.map(r => [r.item_key, r]));
  const today = getDay();
  const claimRow = await db.query(
    `SELECT mythic_awaken, mythic_shards FROM box_claims WHERE user_id = $1 AND mode = 'collection'`,
    [userId]
  );
  const awaken = (claimRow.rows[0] && claimRow.rows[0].mythic_awaken) || {};
  const bonus = collection.getCollectionBonus(new Set(found.keys()), awaken);

  const groups = [];
  for (const m of MYTHICS) {
    let group = groups[m.rotation];
    if (!group) {
      const nextDay = getNextDayForRotation(m.rotation, today);
      group = groups[m.rotation] = {
        rotation: m.rotation,
        isCurrent: nextDay === today,
        daysUntil: nextDay - today,
        nextStartsAt: getDayStart(nextDay),
        items: [],
      };
    }
    const row = found.get(m.key);
    group.items.push({
      key: m.key,
      name: row ? m.name : null,
      emoji: m.emoji,
      tier: m.tier,
      flavor: row ? m.flavor : null,
      // 효과는 아직 못 얻었어도 보여줘서 "무엇을 노릴지" 정할 수 있게 합니다.
      effect: itemEffectInfo(m.key, 0),
      // 각성까지 반영한 지금 효과 (도감 카드에 표시)
      effectNow: row ? describeItemEffect(ITEM_EFFECTS[m.key].type, getAwakenedEffectValue(m.key, 1, awaken)) : null,
      obtained: Boolean(row),
      firstObtainedAt: row ? row.first_discovered_at : null,
      awaken: row ? collection.awakenLevel(awaken, m.key) : 0,
      theme: m.theme,
      motif: m.motif,
    });
  }
  // 오늘 묶음을 맨 앞에, 그 뒤로는 다음에 나오는 순서대로
  groups.sort((a, b) => a.daysUntil - b.daysUntil);

  return {
    dayEndsAt: getDayEnd(today),
    obtained: found.size,
    total: MYTHICS.length,
    collectorRank: getCollectorRank(found.size),
    groups,
    shards: claimRow.rows[0] ? claimRow.rows[0].mythic_shards : 0,
    awakenCosts: collection.AWAKEN_COSTS,
    awakenMax: collection.AWAKEN_MAX,
    awakenEffectPercent: collection.AWAKEN_EFFECT_PERCENT,
    stars: bonus.stars,
    milestones: collection.getMilestones(found.size).list,
    sets: {
      motifBonusPercent: collection.MOTIF_SET_INCOME_PERCENT,
      motifs: bonus.motifs,
      themes: bonus.themes.map(t => ({ ...t, bonusText: describeItemEffect(t.bonus.type, t.bonus.value) })),
    },
  };
}));

module.exports = router;
// 방명록에서도 닉네임 옆 칭호를 보여주려고 같이 내보냅니다.
module.exports.collectorTitlesFor = collectorTitlesFor;
