// 게임 계산 단위 시험 (DB 없이). 실행: npm run test:unit
// 상자 뽑기·천장 · 상자 강화 확률·하락 · 출석 · 날짜(오전 9시) · 가격 공식
const test = require('node:test');
const assert = require('node:assert/strict');
// 계산 시험은 DB를 쓰지 않습니다. db.js는 불러오기만 해도 접속을 시도해 CI에서 1분을 기다리게 되므로 빈 것으로 바꿔 둡니다.
const dbPath = require.resolve('../../db');
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: {} };
const { rollBoxes, makeRollContext, getBoxPrice, getUpgradeCost } = require('../../game/logic');
const { TREASURE_BY_KEY, MYTHIC_PITY_LIMIT, UPGRADES } = require('../../game/config');
const transcend = require('../../game/transcend');
const attendance = require('../../game/attendance');
const season = require('../../game/season');

test('상자 뽑기: 연 개수만큼 나오고 모두 존재하는 아이템', () => {
  const { counts } = rollBoxes(0, 500, makeRollContext());
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  assert.equal(total, 500);
  for (const key of Object.keys(counts)) assert.ok(TREASURE_BY_KEY.get(key), `없는 아이템: ${key}`);
});

test('천장: 천장 직전이면 다음 상자는 신화 확정, 카운터 0', () => {
  const ctx = makeRollContext({ pityLimit: MYTHIC_PITY_LIMIT });
  const { counts, pity, pityTriggered } = rollBoxes(MYTHIC_PITY_LIMIT - 1, 1, ctx);
  assert.equal(pityTriggered, true);
  assert.equal(pity, 0);
  const [key] = Object.keys(counts);
  assert.equal(TREASURE_BY_KEY.get(key).rarity, 'mythic');
});

test('천장: 아직 없는 신화부터 주고, 한 번에 여러 번 터져도 겹치지 않음', () => {
  const ctx = makeRollContext({ pityLimit: 1 }); // 매 상자 천장
  const { counts } = rollBoxes(0, 10, ctx);
  assert.equal(Object.keys(counts).length, 10, '오늘의 신화 10종이 한 번씩');
  for (const n of Object.values(counts)) assert.equal(n, 1);
});

test('천장 카운터: 신화 없이 열면 연 만큼 늘어남', () => {
  // 행운 0, 천장 아주 큼 → 신화가 안 나온 상자 수만큼 증가
  const { counts, pity } = rollBoxes(5, 3, makeRollContext({ pityLimit: 1e9 }));
  const mythics = Object.entries(counts).filter(([k]) => TREASURE_BY_KEY.get(k).rarity === 'mythic').length;
  if (mythics === 0) assert.equal(pity, 8);
});

test('상자 강화: 확률표·비용표 길이와 범위', () => {
  assert.equal(transcend.ENHANCE_CHANCES.length, transcend.ENHANCE_MAX);
  for (const c of transcend.ENHANCE_CHANCES) assert.ok(c > 0 && c <= 100);
  assert.ok(transcend.ENHANCE_COSTS.length >= transcend.ENHANCE_MAX || transcend.ENHANCE_COSTS.length > 0);
});

test('상자 강화: 성공하면 +1, 하락 구간 전 실패는 유지, 하락 구간 실패는 -1', () => {
  const always = () => 0;        // 0 < 확률 → 성공
  const never = () => 0.9999;    // 99.99 ≥ 확률 → 실패 (100% 구간 제외)
  assert.deepEqual(transcend.rollEnhance(0, always), { success: true, dropped: false, level: 1 });
  const before = transcend.ENHANCE_DROP_FROM - 1;
  if (transcend.ENHANCE_CHANCES[before] < 100) {
    const r = transcend.rollEnhance(before, never);
    assert.equal(r.success, false);
    assert.equal(r.level, before);
  }
  const from = transcend.ENHANCE_DROP_FROM;
  const r2 = transcend.rollEnhance(from, never);
  assert.equal(r2.success, false);
  assert.equal(r2.dropped, true);
  assert.equal(r2.level, from - 1);
});

test('상자 강화: 실제 성공률이 확률표와 비슷 (단계별 2만 번)', () => {
  for (let level = 0; level < transcend.ENHANCE_MAX; level++) {
    let ok = 0;
    const n = 20000;
    for (let i = 0; i < n; i++) if (transcend.rollEnhance(level).success) ok++;
    const rate = ok / n * 100;
    assert.ok(Math.abs(rate - transcend.ENHANCE_CHANCES[level]) < 1.5, `+${level}: ${rate.toFixed(1)}% vs ${transcend.ENHANCE_CHANCES[level]}%`);
  }
});

test('출석: 연속이면 1→7일차, 7일차 다음은 1일차, 하루 빠지면 1일차', () => {
  let rec = {};
  const days = [];
  for (let d = 100; d < 109; d++) {
    days.push(attendance.attendanceState(rec, d).cycleDay);
    rec = attendance.nextRecord(rec, d);
  }
  assert.deepEqual(days, [1, 2, 3, 4, 5, 6, 7, 1, 2]);
  const s = attendance.attendanceState(rec, 110); // 109를 건너뜀
  assert.equal(s.cycleDay, 1);
  assert.equal(s.broken, true);
  assert.equal(attendance.attendanceState(rec, 108).claimedToday, true);
  assert.equal(attendance.ATTENDANCE_REWARDS.length, attendance.ATTENDANCE_CYCLE);
});

test('날짜: 한국 시간 오전 9시(= 00:00 UTC)에 하루가 바뀜', () => {
  const before = season.getDay(new Date('2026-12-02T23:59:59Z'));
  const after = season.getDay(new Date('2026-12-03T00:00:00Z'));
  assert.equal(after, before + 1);
  assert.equal(season.getDayStart(after).toISOString(), '2026-12-03T00:00:00.000Z');
});

test('가격: 상자 가격은 수입이 늘면 오르지만 수입보다 완만하게', () => {
  const p1 = getBoxPrice(1000, 0);
  const p10 = getBoxPrice(10000, 0);
  assert.ok(p10 > p1);
  assert.ok(p10 / p1 < 10);
  assert.ok(getBoxPrice(10000, 20) < p10, '할인이 있으면 더 쌈');
});

test('가격: 업그레이드 비용은 레벨마다 오르고, 할인하면 내려감', () => {
  for (const u of UPGRADES) {
    assert.ok(getUpgradeCost(u, 5) > getUpgradeCost(u, 0), u.key);
    assert.ok(getUpgradeCost(u, 5, 10) < getUpgradeCost(u, 5), `${u.key} 할인`);
  }
});

test('출석: 예전 형식(계정 하나 · 모드마다 따로)도 읽고, 이어서 기록함', () => {
  const old = { lastDay: 50, streak: 3, total: 3 };
  assert.deepEqual(attendance.readRecord(old), old);
  const both = { record: { lastDay: 51, streak: 9, total: 9 }, collection: old };
  assert.deepEqual(attendance.readRecord(both), old);
  assert.deepEqual(attendance.readRecord({ record: old }), {});
  assert.deepEqual(attendance.readRecord(null), {});
  const after = attendance.writeRecord(both, attendance.nextRecord(old, 51));
  assert.equal(attendance.readRecord(after).streak, 4);
  assert.deepEqual(after.record, both.record, '예전 기록모드 칸은 그대로');
});

test('욕설 검사: 띄어쓰기·기호를 넣어도 걸리고, 멀쩡한 말은 안 걸림', () => {
  const P = require('../../public/profanity.js');
  for (const bad of ['시발', '시 1 발', 'ㅅ.ㅂ', '이 개새끼야', 'Fuck', '느금마']) assert.ok(P.maxLevel(bad) > 0, bad);
  for (const ok of ['안녕하세요', '시발점', '시바견 귀여워', '새끼 고양이', '책도 보지 못했다', '가자지구', '호로록', '애자일']) assert.equal(P.maxLevel(ok), 0, ok);
  assert.equal(P.mask('오늘 존나 덥다'), '오늘 ●● 덥다');
});

test('제재 추천: 점수가 높을수록 강한 조치', () => {
  const { recommend } = require('../../lib/moderation');
  const base = { score_day: 0, hits_week: 0, severe_week: 0, reporters_day: 0, reporters_week: 0, past_sanctions: 0 };
  assert.equal(recommend(base).level, 0);
  assert.equal(recommend({ ...base, score_day: 2 }).level, 0);
  assert.equal(recommend({ ...base, score_day: 4, reporters_week: 1 }).level, 2);
  assert.equal(recommend({ ...base, score_day: 6, severe_week: 3 }).level, 3);
  assert.equal(recommend({ ...base, score_day: 6, reporters_week: 3, past_sanctions: 2 }).level, 4);
});

test('푸시: 밤 11시~아침 8시(한국)는 아침 8시로 미룸', () => {
  const { outsideQuietHours } = require('../../lib/push');
  const kst = (h, m = 0) => new Date(Date.UTC(2026, 11, 2, h - 9, m)); // 2026-12-02 한국 h시
  assert.equal(outsideQuietHours(kst(14)).toISOString(), kst(14).toISOString(), '낮은 그대로');
  assert.equal(outsideQuietHours(kst(23, 30)).toISOString(), new Date(Date.UTC(2026, 11, 2, 23)).toISOString(), '밤 11시 반 → 다음 날 8시');
  assert.equal(outsideQuietHours(kst(3)).toISOString(), kst(8).toISOString(), '새벽 3시 → 그날 8시');
});

test('신화 효과: 같은 신화는 1개분만, 각성 ★마다 그 신화 효과 +20% (★5 = 2배, ★10 = 3배)', () => {
  const { getItemEffects } = require('../../game/logic');
  const { ITEM_EFFECTS } = require('../../game/config');
  const key = 'frost_crown';
  const e = ITEM_EFFECTS[key];
  const base = getItemEffects({ [key]: 1 })[e.type];
  assert.equal(base, e.perItem);
  assert.equal(getItemEffects({ [key]: 3 })[e.type], e.perItem, '여러 개 있어도 1개분');
  assert.equal(getItemEffects({ [key]: 1 }, { [key]: 5 })[e.type], e.perItem * 2);
  assert.equal(getItemEffects({ [key]: 1 }, { [key]: 10 })[e.type], e.perItem * 3);
  assert.equal(getItemEffects({}, { [key]: 10 })[e.type], 0, '없으면 각성해도 효과 없음');
});

test('중복 신화: 2개째부터 분해 대상', () => {
  const { getDismantlable } = require('../../game/collection');
  const d = getDismantlable({ frost_crown: 3, flame_sun: 1 });
  assert.equal(d.count, 2);
  assert.deepEqual(d.list.map(x => x.key), ['frost_crown']);
});

test('첫 신화 천장: 신화를 한 번도 못 얻었으면 150개 안에 확정', () => {
  const { getClaimStats, rollBoxes, makeRollContext } = require('../../game/logic');
  const { FIRST_MYTHIC_PITY_LIMIT, MYTHIC_PITY_LIMIT, TREASURE_BY_KEY } = require('../../game/config');
  const base = { upgrade_capacity: 0, upgrade_charge_speed: 0, upgrade_luck: 0, prestige_perks: {} };
  assert.equal(getClaimStats({ ...base, lifetime_stats: {} }, {}).pityLimit, FIRST_MYTHIC_PITY_LIMIT);
  assert.equal(getClaimStats({ ...base, lifetime_stats: { mythic: 1 } }, {}).pityLimit, MYTHIC_PITY_LIMIT);
  const { counts } = rollBoxes(0, FIRST_MYTHIC_PITY_LIMIT, makeRollContext({ pityLimit: FIRST_MYTHIC_PITY_LIMIT }));
  assert.ok(Object.keys(counts).some(k => TREASURE_BY_KEY.get(k).rarity === 'mythic'), '150개 안에 신화가 있어야 함');
});

test('주간 이벤트: 금요일 오후 6시 ~ 월요일 0시(한국 시간)에만 열리고, 효과가 능력치에 반영', () => {
  const { eventWindow, activeEventKey } = require('../../game/events');
  const { getClaimStats } = require('../../game/logic');
  assert.equal(activeEventKey(new Date('2026-12-04T08:59:00Z')), null);          // 금 17:59
  assert.ok(activeEventKey(new Date('2026-12-04T09:00:00Z')));                    // 금 18:00
  assert.ok(activeEventKey(new Date('2026-12-06T14:59:00Z')));                    // 일 23:59
  assert.equal(activeEventKey(new Date('2026-12-06T15:00:00Z')), null);           // 월 00:00
  assert.notEqual(eventWindow(new Date('2026-12-04T10:00:00Z')).event.key, eventWindow(new Date('2026-12-11T10:00:00Z')).event.key, '주마다 바뀜');
  const base = { upgrade_capacity: 0, upgrade_charge_speed: 0, upgrade_luck: 0, prestige_perks: {}, lifetime_stats: { mythic: 1 } };
  assert.equal(getClaimStats({ ...base, active_event: 'mythicHunt' }, {}).mythicRateX, 2);
  assert.equal(getClaimStats({ ...base, active_event: null }, {}).mythicRateX, 1);
  assert.equal(getClaimStats({ ...base, active_event: 'goldenFest' }, {}).goldenBonusPercent, 100);
});

test('매크로 감지: 기계처럼 일정한 간격만 잡고, 사람처럼 흔들리는 간격은 통과', () => {
  const tg = require('../../game/tapguard');
  const now = new Date();
  let g = {};
  for (let i = 0; i < 10; i++) g = tg.observe(g, { taps: 10, iv: { n: 9, mean: 150, sd: 28 } }, now, { pity: 0, progress: 0 });
  assert.ok(!g.flaggedAt, '사람 손 (표준편차 28ms)');
  g = {};
  for (let i = 0; i < 4; i++) g = tg.observe(g, { taps: 10, iv: { n: 9, mean: 100, sd: 1.2 } }, now, { pity: 7, progress: 3 });
  assert.ok(g.flaggedAt, '기계 간격 (표준편차 1ms)');
  assert.equal(g.reason, 'robot');
  assert.equal(g.ledger.pityBefore, 7);
  g = tg.record(g, { rusty_coin: 2 }, 2);
  assert.equal(g.ledger.boxes, 2);
  assert.equal(tg.due(g, now), false);
  assert.equal(tg.due(g, new Date(now.getTime() + tg.HOLD_MS)), true);
});

// 사냥터 밸런스 (game/hunt.js) · 광장 스킬 포인트 (game/lobbyskills.js)
const H = require('../../game/hunt');
const LS = require('../../game/lobbyskills');

test('사냥: 경험치 → 레벨, 필요 경험치는 레벨마다 늘어남', () => {
  assert.equal(H.levelOf(0).level, 1);
  assert.equal(H.levelOf(H.xpToNext(1)).level, 2);
  for (let L = 1; L < H.LEVEL_MAX - 1; L++) assert.ok(H.xpToNext(L + 1) > H.xpToNext(L));
  assert.equal(H.levelOf(1e15).level, H.LEVEL_MAX);
  assert.equal(H.levelOf(1e15).next, null);
});

test('사냥: 같은 레벨 · 같은 레벨 일반 무기면 처치 시간이 레벨과 상관없이 거의 같음', () => {
  for (const L of [1, 10, 25, 50]) {
    const taps = H.monsterHp(L, 'normal', 1) / H.tapDamage(L, H.gearStat('weapon', L, 'common'));
    assert.ok(taps >= 18 && taps <= 22, `L${L}: ${taps}번`);
  }
  // 파티는 인원만큼은 아니지만 체력이 늘어남
  assert.ok(H.monsterHp(10, 'normal', 4) < H.monsterHp(10, 'normal', 1) * 4);
});

test('사냥 장비: 등급 · 강화가 높을수록 능력치가 높음 (+11부터 단계마다 더 크게)', () => {
  let prev = 0;
  for (const r of H.GEAR_RARITIES) { const v = H.gearStat('weapon', 10, r); assert.ok(v > prev); prev = v; }
  assert.ok(H.gearStat('weapon', 10, 'common', 10) > H.gearStat('weapon', 10, 'common', 0));
  assert.ok(H.gearStat('boots', 50, 'mythic', 10) <= 40, '치명타 상한');
  assert.ok(H.gearStat('weapon', 10, 'common', 15) > H.gearStat('weapon', 10, 'common', 10), '+15까지');
  assert.equal(H.enhanceMult(10), 1.6);
  assert.equal(Math.round(H.enhanceMult(15) * 100) / 100, 2.1);
});

test('사냥 보상: 높은 방 · 보스 웨이브일수록 크고, 부적이 있으면 늘어남', () => {
  assert.ok(H.waveReward(20, 1).boxes > H.waveReward(5, 1).boxes);
  assert.equal(H.waveReward(10, 5).boxes, H.waveReward(10, 1).boxes * 3);
  assert.ok(H.waveReward(10, 1, 50).boxes > H.waveReward(10, 1).boxes);
  assert.deepEqual(H.waveMonsters(5, 2), ['boss', 'fast', 'fast']);
});

test('던전 깊이: 5웨이브마다 1층, 층마다 단단해지고 보상은 4배까지만', () => {
  assert.deepEqual([1, 5, 6, 10, 11].map(H.floorOf), [1, 1, 2, 2, 3]);
  assert.ok(H.monsterHp(10, 'normal', 1, 6) > H.monsterHp(10, 'normal', 1, 5));
  assert.ok(H.waveReward(10, 6).boxes > H.waveReward(10, 1).boxes);
  assert.equal(H.depthRewardX(500), 4);
  assert.ok(H.depthRewardX(100) < 4 && H.depthRewardX(101) === 4, '21층부터 4배');
  assert.deepEqual(H.waveReward(10, 0), { boxes: 0, shards: 0 }, '웨이브를 안 깨면 없음');
  assert.equal(H.waveStones(10, 0), 0);
});

test('던전 시작 층: 최고 기록의 절반까지, 다른 수준의 기록은 한 수준 낮을 때마다 1층씩 깎아서 셈', () => {
  assert.equal(H.startFloorMax({}, 10), 1, '기록이 없으면 1층');
  assert.equal(H.startFloorMax(undefined, 10), 1);
  assert.equal(H.startFloorMax({ 10: 9 }, 10), 1);
  assert.equal(H.startFloorMax({ 10: 10 }, 10), 2, '10웨이브면 2층(6웨이브)부터');
  assert.equal(H.startFloorMax({ 50: 119 }, 50), 12);
  for (const best of [10, 25, 60, 119]) { // 시작 웨이브는 늘 기록의 절반 언저리 이하
    const from = H.floorFirstWave(H.startFloorMax({ 20: best }, 20));
    assert.ok(from <= best / 2 + 1, `기록 ${best} → ${from}웨이브`);
  }
  assert.equal(H.startFloorMax({ 50: 119 }, 30), 12, '더 높은 방의 기록은 그대로');
  assert.equal(H.startFloorMax({ 45: 89 }, 48), 8, '낮은 방의 기록은 3수준 = 15웨이브 깎음');
  assert.equal(H.startFloorMax({ 3: 40 }, 20), 1, '너무 낮은 방의 기록은 소용없음');
  assert.deepEqual([1, 2, 12].map(H.floorFirstWave), [1, 6, 56]);
});

test('함께 하면 이득: 한 사람마다 상자 · 강화석 · 조각 +20%, 4명까지', () => {
  assert.deepEqual([0, 1, 2, 4, 9].map(n => Math.round(H.partyRewardX(n) * 100)), [100, 100, 120, 160, 160]);
  assert.ok(H.waveReward(20, 5, 0, 4).boxes > H.waveReward(20, 5).boxes);
  assert.ok(H.waveReward(20, 5, 0, 4).shards > H.waveReward(20, 5).shards);
  assert.ok(H.waveStones(20, 5, 0, 2) > H.waveStones(20, 5));
  const one = H.fieldKillReward(20, 'normal'), two = H.fieldKillReward(20, 'normal', 0, 2);
  for (const k of ['boxes', 'shards', 'stones']) assert.ok(Math.abs(two[k] / one[k] - 1.2) < 1e-9, k);
});

test('신화 조각: 던전은 대장 웨이브에서만, 예전의 약 1/10 (한 달 플레이에서 각성이 보름이면 끝나던 문제)', () => {
  for (const M of [1, 10, 20, 35, 50]) {
    const five = [1, 2, 3, 4, 5].map(w => H.waveReward(M, w).shards);
    assert.deepEqual(five.slice(0, 4), [0, 0, 0, 0]);
    const old = Math.max(1, M / 4) * 7; // 예전 5웨이브 합계
    assert.ok(five[4] >= 1 && five[4] <= Math.max(1, old * 0.12), `Lv ${M}: ${old} → ${five[4]}`);
  }
  assert.equal(H.dismantleShards(1, 'common'), 1, '장비 분해는 적어도 1개');
  assert.equal(H.dismantleShards(50, 'mythic'), 6);
});

test('자유 사냥터: 구역 수준은 M · M+2 · M+4(최대 50), 같은 체력을 잡으면 던전 웨이브의 40%', () => {
  assert.deepEqual(H.fieldZones(10).map(z => z.level), [10, 12, 14]);
  assert.deepEqual(H.fieldZones(49).map(z => z.level), [49, 50, 50]);
  const sum = H.waveMonsters(1, 1).reduce((a, k) => a + H.fieldKillReward(10, k).boxes, 0);
  assert.ok(Math.abs(sum - 5 * 0.4) < 0.01);
  assert.ok(H.fieldKillXp(10, 'normal') < H.killXp(10, 'normal') && H.fieldKillXp(1, 'normal') >= 1, '경험치도 던전보다 적게');
});

test('장비 칸 정리: 지금 낀 것보다 기본 능력치가 낮고 강화하지 않은 것만 골라냄', () => {
  const g = (id, slot, rarity, level, more = {}) => ({ id, slot, rarity, level, enhance: 0, equipped: false, ...more });
  const bag = [
    g(1, 'weapon', 'epic', 20, { equipped: true, enhance: 10 }),
    g(2, 'weapon', 'common', 20),
    g(3, 'weapon', 'common', 10, { enhance: 3 }), // 강화한 것은 남김
    g(4, 'weapon', 'mythic', 20),                 // 지금은 약해도 강화하면 더 셈
    g(5, 'charm', 'common', 1),                   // 낀 부적이 없음
  ];
  assert.deepEqual(H.spareGear(bag).map(x => x.id), [2]);
  assert.equal(H.weakestGear(bag, g(0, 'weapon', 'mythic', 30)).id, 2);
  const junk = g(0, 'weapon', 'common', 1);
  assert.equal(H.weakestGear(bag, junk), junk, '새 장비가 가장 약하면 새 장비를 분해');
  // 강화해 둔 것만 남아 있으면: 평범한 새 장비는 새 장비를, 지금 낀 것보다 좋은 새 장비는 예전 장비를 분해
  const kept = [bag[0], bag[2]], plain = g(0, 'weapon', 'common', 20);
  assert.equal(H.weakestGear(kept, plain), plain);
  assert.equal(H.weakestGear(kept, g(0, 'weapon', 'mythic', 20)).id, 3);
});

const Q = require('../../game/quests');
const FACTS = { level: 1, best: {}, enhMax: 0, equipped: 0, skill: 1, boxes: 0, crafts: 0, upgrades: 0 };
test('퀘스트: 메인은 차례대로, 서브는 단계마다, 토벌 의뢰는 넘친 만큼 다음으로 이어짐', () => {
  const q = Q.normalize({});
  assert.equal(Q.view(q, FACTS).main.claimable, false);
  // 첫 단계는 들르기: 맞는 곳을 봐야 통과, 두 번 통과하지 않음
  assert.equal(Q.passVisit(q, 'rank'), false);
  assert.equal(Q.passVisit(q, 'talk'), true);
  assert.equal(Q.passVisit(q, 'talk'), false);
  Q.addCounts(q, { kill: 60, fit: 60, nope: 5 });
  const v = Q.view(q, FACTS);
  assert.ok(v.main.claimable);
  Q.markClaimed(q, 'main', '0');
  Q.startMain(q, FACTS);
  const m = Q.view(q, FACTS).main;
  assert.deepEqual([m.step, m.stat, m.claimable, m.chapter.no], [2, 'kill', true, 1]);
  assert.equal(v.sub.find(c => c.key === 'kill').claimable, true);
  Q.markClaimed(q, 'sub', 'kill');
  assert.equal(Q.view(q, FACTS).sub.find(c => c.key === 'kill').goal, Q.SUB[0].goals[1]);
  Q.markClaimed(q, 'loop', 'loop');
  const loop = Q.view(q, FACTS).repeat.find(c => c.type === 'loop');
  assert.deepEqual([loop.progress, loop.count, loop.claimable], [10, 1, false]);
});
test('메인 이야기: "지금부터" 목표는 그 단계가 시작된 뒤부터 세고, 던전 기록은 정한 수준 이상 방만, 예전 이야기 진행은 버림', () => {
  const at = (stat, more = () => true) => Q.MAIN.findIndex(m => m.stat === stat && more(m));
  const q = Q.normalize({ mv: 2, main: at('boxes') });
  Q.startMain(q, { ...FACTS, boxes: 50 });
  assert.equal(Q.view(q, { ...FACTS, boxes: 53 }).main.progress, 3);
  q.main = at('best', m => m.room === 10);
  Q.startMain(q, FACTS);
  assert.equal(Q.view(q, { ...FACTS, best: { 5: 40, 10: 7, 12: 9 } }).main.progress, 9);
  // 저장했다 읽어도 그대로, 예전 버전(mv 없음)은 메인만 처음부터 · 누적 횟수와 서브는 유지
  assert.equal(Q.normalize(JSON.parse(JSON.stringify(q))).main, q.main);
  const old = Q.normalize({ s: { kill: 9 }, main: 12, sub: { kill: 1 } });
  assert.deepEqual([old.main, old.s.kill, old.sub.kill], [0, 9, 1]);
});
test('메인 이야기: 장이 끝날 때마다 조각이 늘고, 모두 끝내면 완주 보상을 한 번 받음', () => {
  const q = Q.normalize({ mv: 2, main: Q.CHAPTERS[0].steps.length });
  let v = Q.view(q, FACTS);
  assert.deepEqual([v.shards, v.main.chapter.no, v.main.step, v.final.main.claimable], [1, 2, 1, false]);
  assert.deepEqual(Q.story(q).map(c => [c.no, Boolean(c.close)]), [[1, true], [2, false]], '끝난 장은 끝까지, 지금 장은 처음만');
  q.main = Q.MAIN.length;
  v = Q.view(q, FACTS);
  assert.equal(v.main, null, '모두 끝나면 없음');
  assert.deepEqual([v.shards, v.final.main.claimable, v.final.sub.claimable], [5, true, false]);
  Q.markClaimed(q, 'final', 'main');
  assert.deepEqual([Q.view(q, FACTS).final.main.claimable, Q.view(q, FACTS).final.main.done], [false, true]);
  assert.equal(Q.story(q).length, 5);
  for (const d of Q.SUB) q.sub[d.key] = d.goals.length;
  assert.equal(Q.view(q, FACTS).final.sub.claimable, true);
});
test('메인 이야기: 모든 단계가 셀 수 있는 목표이고, 문구는 합쇼체이며 목표 한 줄은 짧음', () => {
  const known = [...Q.COUNTERS, 'visit', 'loop', 'best', 'level', 'enhMax', 'equipped', 'skill', 'boxes', 'crafts', 'upgrades'];
  const lines = [];
  for (const c of Q.CHAPTERS) lines.push(...[...c.open, ...c.close].map(x => (Array.isArray(x) ? x[1] : x)));
  for (const m of Q.MAIN) {
    assert.ok(known.includes(m.stat), m.text);
    assert.ok(['chief', 'smith', 'clerk'].includes(m.npc) && m.goal >= 1 && m.reward.stones > 0, m.text);
    assert.ok([...m.text].length <= 20, `목표가 김: ${m.text}`);
    lines.push(m.say);
  }
  for (const t of lines) for (const s of t.replace(/"/g, '').split(/(?<=[.?!])\s+/)) assert.match(s, /(다|까|오|고)[.?]$/, `합쇼체가 아님: ${s}`);
});

test('사냥 피해: 1레벨에도 좋은 무기 · 강화 한 번의 차이가 피해에 보이고, 몬스터를 잡는 데 드는 횟수는 레벨마다 비슷함', () => {
  const hit = (rarity, enh) => Math.round(H.tapDamage(1, H.gearStat('weapon', 1, rarity, enh)));
  const list = [Math.round(H.tapDamage(1)), hit('rare', 0), hit('rare', 2), hit('epic', 2), hit('legendary', 2)];
  assert.equal(list[0], 10, '맨손');
  for (let i = 1; i < list.length; i++) assert.ok(list[i] > list[i - 1], list.join(' '));
  assert.ok(H.gearStat('weapon', 1, 'rare', 1) > H.gearStat('weapon', 1, 'rare', 0), '+1 도 숫자가 오름');
  for (const L of [1, 10, 30]) assert.ok(Math.abs(H.monsterHp(L, 'normal', 1) / H.refDamage(L) - H.monsterHp(1, 'normal', 1) / H.refDamage(1)) < 0.2);
});

test('퀘스트 문서(docs/QUESTS.md)가 지금 표와 같음 — 다르면 node scripts/quest-doc.js 를 실행하십시오', () => {
  const doc = require('../../scripts/quest-doc');
  assert.equal(require('node:fs').readFileSync(doc.FILE, 'utf8'), doc.build());
});

const HR = require('../../game/huntrank');
test('주간 랭킹 점수: 내 레벨에 맞는 몬스터는 레벨이 달라도 같은 점수, 높은 몬스터는 최대 1.5배, 너무 낮으면 0점', () => {
  const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} != ${b}`);
  near(HR.killScore(3, 'normal', 3), HR.killScore(40, 'normal', 40));
  near(HR.killScore(5, 'normal', 5, { wave: 1 }), 10);
  near(HR.killScore(5, 'normal', 5), 6);                               // 자유 사냥터 0.6배
  near(HR.killScore(5, 'normal', 5, { share: 0.5 }), 3);               // 준 피해만큼
  near(HR.killScore(10, 'boss', 5, { wave: 5 }), 10 * 12 * 1.5);       // 수준 차이 상한
  assert.ok(HR.killScore(5, 'normal', 10, { wave: 1 }) > 0 && HR.killScore(5, 'normal', 10, { wave: 1 }) < 10);
  assert.equal(HR.killScore(4, 'normal', 10, { wave: 1 }), 0);
  assert.ok(HR.killScore(5, 'normal', 5, { wave: 21 }) > HR.killScore(5, 'normal', 5, { wave: 1 }), '깊을수록 높음');
});
test('주간 랭킹 보상: 순위가 높을수록 크고, 끝 순위까지 빈칸이 없음', () => {
  const at = (r) => HR.rankReward(r, 10);
  assert.equal(at(1).gear.rarity, 'legendary');
  assert.equal(at(2).gear.rarity, 'epic');
  assert.ok(!at(4).gear);
  for (const [a, b] of [[1, 2], [3, 4], [10, 11], [50, 51]]) assert.ok(at(a).stones > at(b).stones && at(a).shards > at(b).shards);
  assert.deepEqual(at(51), at(999999));
  assert.ok(HR.rankReward(1, 30).stones > at(1).stones, '레벨이 높으면 강화석도 많음');
});
test('퀘스트: 매일 · 매주 의뢰는 날짜가 바뀌면 그때부터 다시 셈 (주는 월요일 오전 9시)', () => {
  const mon = Date.UTC(2026, 11, 21, 0, 0), D = 86400000;
  assert.equal(Q.weekId(mon), Q.weekId(mon + 6 * D));
  assert.equal(Q.weekId(mon - 1), Q.weekId(mon) - 1);
  const q = Q.addCounts(Q.normalize({}, mon), { fit: 40 });
  Q.markClaimed(q, 'day', 'd_fit');
  const next = Q.normalize(JSON.parse(JSON.stringify(q)), mon + D);
  const v = Q.view(next, FACTS, mon + D);
  const day = v.repeat.find(c => c.key === 'd_fit'), week = v.repeat.find(c => c.key === 'w_fit');
  assert.deepEqual([day.progress, day.done], [0, false]);
  assert.equal(week.progress, 40, '주간은 이어짐');
  assert.deepEqual(v.resets, { day: D, week: 6 * D });
});

test('스킬 포인트: 초월 · 사냥 레벨 5마다 늘고, 조각 구매는 초월 횟수까지', () => {
  assert.equal(LS.totalPoints(0, 0, 1), 1);
  assert.equal(LS.totalPoints(2, 1, 10), 1 + 2 + 2 + 1);
  assert.equal(LS.buyCap(0), 0);
  assert.equal(LS.buyCap(3), 3);
  assert.equal(LS.buyCap(99), LS.SP_BUY_MAX);
  assert.equal(LS.skillState({}, 0, 0).points.buyCost, null, '초월 전엔 못 삼');
  assert.ok(LS.skillState({}, 1, 0).points.buyCost > 0);
});

// ── 레벨 50 이후 (docs/ENDGAME_DESIGN.md) ──
const E = require('../../game/extra');
const M = require('../../game/mastery');
const XP50 = Array.from({ length: H.LEVEL_MAX - 1 }, (_, i) => H.xpToNext(i + 1)).reduce((a, b) => a + b, 0);

test('추가 능력: 확률은 합이 100%, 부위마다 3줄, 신화가 표에 적은 최대 크기', () => {
  assert.equal(E.GRADE_RATE.reduce((a, b) => a + b, 0), 100);
  const at = (r) => E.roll(0, () => r);
  assert.deepEqual([0, 0.449, 0.451, 0.779, 0.781, 0.939, 0.941, 0.989, 0.991, 0.9999].map(at), [1, 1, 2, 2, 3, 3, 4, 4, 5, 5]);
  for (const slot of H.SLOT_KEYS) assert.equal(E.LINES[slot].length, 3);
  const full = Object.fromEntries(H.SLOT_KEYS.map(s => [s, [1, 2, 3].map(() => ({ g: 5, n: 9 }))]));
  assert.deepEqual(E.totals(full), { atk: 20, critDmg: 50, bossDmg: 30, skill: 40, cool: 20, area: 30, speed: 15, range: 30, stun: 50, boxes: 30, stones: 30, xp: 30 });
  assert.deepEqual([E.totals({ weapon: [{ g: 2, n: 1 }] }).atk, E.totals(null).atk, E.totals({ weapon: 'x', gloves: [{ g: 99 }, { g: -3 }] }).skill], [8, 0, 40], '이상한 값은 0 ~ 신화 사이로');
});
test('추가 능력: 더 좋은 등급이 나올 때만 바뀌고 거기서 멈춤, 150번 안에는 반드시 신화', () => {
  const seq = (...v) => () => v.shift();
  assert.deepEqual(E.rollMany({ g: 2, n: 7 }, 10, seq(0.1, 0.5, 0.1, 0.8, 0.999)), { line: { g: 3, n: 11 }, rolls: [1, 2, 1, 3] }, '영웅이 나온 4번째에서 멈춤');
  assert.deepEqual(E.rollMany({ g: 3, n: 0 }, 3, () => 0.1), { line: { g: 3, n: 3 }, rolls: [1, 1, 1] }, '나쁜 등급이 나와도 그대로');
  assert.deepEqual(E.rollMany({ g: 5, n: 3 }, 10, () => 0.1).rolls, [], '신화는 더 뽑지 않음');
  assert.equal(E.roll(E.PITY - 2, () => 0), 1);
  assert.equal(E.roll(E.PITY - 1, () => 0), 5, '150번째');
  const v = E.view({ weapon: [{ g: 4, n: 63 }] }, 45).slots.weapon;
  assert.deepEqual(v.map(l => [l.open, l.need, l.cost, l.value, l.left]), [[true, 40, 2000, '+16%', 87], [true, 45, 4000, null, 150], [false, 50, 6000, null, 150]]);
});
test('숙련: 사냥 레벨 50 뒤에만 오르고, 레벨마다 필요한 경험치가 처음의 10%씩 늘어남', () => {
  assert.deepEqual([M.progressOf(XP50 - 1).level, M.progressOf(XP50 - 1).mastery], [49, null]);
  assert.deepEqual(M.progressOf(XP50).mastery, { level: 0, into: 0, next: 600000 });
  assert.deepEqual(M.progressOf(XP50 + 600000).mastery, { level: 1, into: 0, next: 660000 });
  assert.deepEqual(M.progressOf(XP50 + 600000 + 660000 + 5).mastery, { level: 2, into: 5, next: 720000 });
  assert.deepEqual([M.levelOf(XP50 - 1), M.levelOf(XP50 + 1260000), M.skillPoints(4), M.skillPoints(12)], [0, 2, 0, 2]);
});
test('숙련 포인트: 공격력은 끝이 없고, 사냥 보상 100% · 이동 속도 10%까지', () => {
  assert.deepEqual(M.totals({ atk: 7, reward: 999, speed: 999, zzz: 3 }), { atk: 7, reward: 100, speed: 10 });
  assert.deepEqual(M.totals(null), { atk: 0, reward: 0, speed: 0 });
  const v = M.view(XP50 + 600000 + 660000, { atk: 1 });
  assert.deepEqual([v.open, v.level, v.free, v.spent, v.perks.map(p => p.now)], [true, 2, 1, 1, [1, 0, 0]]);
  assert.deepEqual([M.view(0, {}).open, M.view(0, {}).free], [false, 0]);
});
test('스킬 6~10단계: 5단계까지 1점, 그 뒤 2 · 3 · 4 · 5 · 6점. 10단계 크기와 특별 효과', () => {
  const all = (lv) => Object.fromEntries(LS.SKILL_KEYS.map(k => [k, lv]));
  assert.deepEqual([0, 4, 5, 6, 7, 8, 9].map(LS.learnCost), [1, 1, 2, 3, 4, 5, 6]);
  assert.deepEqual([LS.spentPoints(LS.normalizeSkills({})), LS.spentPoints(all(5)), LS.spentPoints(all(10))], [0, 19, 99], '강타 1단계는 공짜');
  assert.deepEqual([5, 10].map(lv => [LS.smashMult(lv), LS.whirlMult(lv), LS.freezeMs(lv), LS.hasteSpeedPct(lv)]), [[14, 7, 4000, 30], [19, 9.5, 5000, 40]]);
  assert.deepEqual([LS.normalizeSkills({ smash: 99 }).smash, LS.isTop(9), LS.isTop(10)], [10, false, true]);
  assert.equal(LS.totalPoints(3, 2, 50, 4), 1 + 3 + 10 + 4 + 2, '숙련 5레벨마다 1점');
  const s = LS.skillState({ ...all(5), whirl: 10 }, 0, 0, 50);
  assert.equal(s.skills.find(x => x.key === 'smash').cost, 2);
  assert.equal(s.skills.find(x => x.key === 'whirl').next, null);
});
test('사냥 보상 +%: 상자 · 조각 · 강화석을 따로 올릴 수 있음', () => {
  const base = H.waveReward(50, 5), up = H.waveReward(50, 5, { boxes: 50, shards: 0, stones: 100 });
  assert.deepEqual([up.boxes, up.shards], [Math.round((1 + 50 * 0.4) * 3 * 1.5), base.shards]);
  assert.equal(H.waveStones(50, 5, { boxes: 50, stones: 100 }), H.waveStones(50, 5, 100));
  assert.deepEqual(H.fieldKillReward(50, 'tank', { boxes: 20, shards: 20, stones: 20 }), H.fieldKillReward(50, 'tank', 20));
});
test('깊은 층: 레벨 48부터 보이고, 25 · 30 · 35 · 40층마다 한 번, 2 · 4단계에서 이름표. 서브 완주에는 안 들어감', () => {
  const at = (wave, level = 50) => ({ ...FACTS, level, best: { 50: wave, 49: 900 } });
  const q = Q.normalize({});
  const card = (f) => Q.view(q, f).sub.find(c => c.key === 'depth');
  assert.equal(card(at(200, 47)), undefined);
  assert.deepEqual([card(at(124, 48)).progress, card(at(124)).claimable, card(at(125)).claimable], [24, false, true], '125웨이브 = 25층, 다른 수준의 기록은 안 셈');
  assert.deepEqual([card(at(125)).reward.stones, card(at(125)).title, card(at(125)).unit, card(at(125)).room], [5000, null, '층', 50]);
  Q.markClaimed(q, 'sub', 'depth');
  assert.deepEqual([card(at(125)).goal, card(at(125)).title, card(at(125)).claimable], [30, '깊은 층의 탐험가', false]);
  for (let i = 0; i < 3; i++) Q.markClaimed(q, 'sub', 'depth');
  assert.deepEqual([card(at(200)).done, card(at(200)).claimable], [true, false]);
  assert.deepEqual([0, 1, 2, 3, 4, null, '4'].map(Q.depthTag), [null, null, 'explorer', 'explorer', 'abyss', null, 'abyss']);
  const full = Q.view(Q.normalize({ sub: Object.fromEntries(Q.SUB.filter(d => !d.apart).map(d => [d.key, d.goals.length])) }), at(0));
  assert.equal(full.final.sub.claimable, true, '깊은 층을 못 가도 서브 완주');
});

test('사냥 하루 상한: 기본은 꺼짐(null), 환경변수로 켤 수 있음', () => {
  assert.equal(H.DAILY_CAP, null);
});

test('앱 알림(FCM): "fcm:" 구독만 Firebase로, 설정이 없으면 꺼짐', () => {
  const fcm = require('../../lib/fcm');
  assert.equal(fcm.isFcm('fcm:abc'), true);
  assert.equal(fcm.isFcm('https://fcm.googleapis.com/fcm/send/abc'), false);
  assert.equal(fcm.enabled(), Boolean(process.env.FIREBASE_SERVICE_ACCOUNT));
});

test('두드리기 재미 계산: 처음 가속 · 주말 이벤트 · 피버 · 최소 3번', () => {
  const F = require('../../game/tapfever');
  const none = F.feverState({}, 0);
  assert.equal(F.tapsPerBox(none, 0, 0, false), 5);
  assert.equal(F.tapsPerBox(none, 0, 29, false), 5);
  assert.equal(F.tapsPerBox(none, 0, 30, false), 10);
  assert.equal(F.tapsPerBox(none, 0, 100, false), 20);
  assert.equal(F.tapsPerBox(none, 0, 100, true), 10, '주말 이벤트 절반');
  const { state, started } = F.advance(none, 1000, { tapped: 40, boxesFromTaps: F.FEVER_GAUGE });
  assert.equal(started, true);
  assert.equal(state.gauge, 0);
  assert.equal(F.tapsPerBox(state, 2000, 100, false), 10, '피버 절반');
  assert.equal(F.tapsPerBox(state, 2000, 0, true), 3, '최소 3번');
  assert.equal(F.tapsPerBox(state, 1000 + F.FEVER_MS + 1, 100, false), 20, '끝나면 원래대로');
  // 피버 중에는 칸이 차지 않음
  assert.equal(F.advance(state, 3000, { tapped: 10, boxesFromTaps: 3 }).state.gauge, 0);
  // 오래 쉬면 칸 사라짐
  assert.equal(F.feverState({ gauge: 5, lastAt: 0 }, F.FEVER_IDLE_RESET_MS + 1).gauge, 0);
  assert.equal(F.feverState({ gauge: 5, lastAt: 0 }, 1000).gauge, 5);
});

test('대박 상자 확률: 평소 3%, 피버 중 6%', () => {
  const F = require('../../game/tapfever');
  assert.equal(F.rollJackpots(10, false, () => 0.029), 10);
  assert.equal(F.rollJackpots(10, false, () => 0.031), 0);
  assert.equal(F.rollJackpots(10, true, () => 0.059), 10);
  let n = 0; for (let i = 0; i < 20; i++) n += F.rollJackpots(1000, false);
  assert.ok(n > 450 && n < 750, `20000개 중 대박 ${n} (기대 600)`);
});

test('장비 강화: 성공률 표 · 장인의 기운 · 합성해도 재료 점수 그대로 · 분해 환급', () => {
  const { CRAFT_COST } = require('../../game/config');
  assert.equal(H.ENHANCE_TABLE.length, H.GEAR_ENHANCE_MAX);
  for (let i = 1; i < H.ENHANCE_TABLE.length; i++) {
    assert.ok(H.ENHANCE_TABLE[i].rate <= H.ENHANCE_TABLE[i - 1].rate, '성공률은 내려감');
    assert.ok(H.ENHANCE_TABLE[i].stones > H.ENHANCE_TABLE[i - 1].stones, '비용은 올라감');
  }
  assert.ok(H.enhanceCost(5, 30).stones > H.enhanceCost(5, 10).stones, '높은 레벨 장비일수록 비쌈');
  assert.equal(H.enhanceCost(16, 10), null);
  // 실패: 기운이 성공률 × 0.5만큼 참 · 100이면 확정
  assert.deepEqual(H.rollEnhance(15, 0, () => 0.99), { ok: false, gauge: 2.5, guaranteed: false });
  assert.deepEqual(H.rollEnhance(15, 100, () => 0.99), { ok: true, gauge: 0, guaranteed: true });
  assert.equal(H.rollEnhance(1, 0, () => 0.999).ok, true, '+1은 100%');
  let gauge = 0, tries = 0;
  while (true) { tries++; const r = H.rollEnhance(15, gauge, () => 0.99); if (r.ok) break; gauge = r.gauge; }
  assert.equal(tries, 41, '5% 구간도 40번 실패하면 확정');
  // 합성(같은 것 3개 → 다음 등급 1개)해도 재료 점수가 같음 → 자동 합성이 강화 재료를 줄이지 않음
  assert.equal(H.MAT_VALUE.rare, H.MAT_VALUE.common * CRAFT_COST);
  assert.equal(H.MAT_VALUE.epic, H.MAT_VALUE.rare * CRAFT_COST);
  assert.equal(H.MAT_VALUE.legendary, H.MAT_VALUE.epic * CRAFT_COST);
  // 분해: 강화에 쓴 강화석의 절반을 돌려줌
  const spent = [1, 2, 3, 4, 5].reduce((a, n) => a + H.enhanceCost(n, 20).stones, 0);
  assert.equal(H.dismantleStones(20, 'rare', 5) - H.dismantleStones(20, 'rare', 0), Math.floor(spent / 2));
  assert.ok(H.waveStones(10, 5) === 3 * H.waveStones(10, 4), '보스 웨이브 3배');
});

test('접속한 사람의 IP: Render에서는 Cloudflare가 붙인 값만 믿고, 없으면 모르는 것으로 봄', () => {
  const { realIp, ipKey } = require('../../lib/rateLimit');
  const req = (ip, cf) => ({ ip, headers: cf === undefined ? {} : { 'cf-connecting-ip': cf } });
  const before = process.env.RENDER;
  try {
    delete process.env.RENDER;
    assert.equal(realIp(req('10.0.0.1', '1.2.3.4')), '10.0.0.1', '로컬에서는 보내는 사람이 지어낼 수 있어 안 믿음');
    process.env.RENDER = 'true';
    assert.equal(realIp(req('10.0.0.1', '1.2.3.4')), '1.2.3.4');
    assert.equal(realIp(req('10.0.0.1')), null);
    assert.equal(realIp(req('10.0.0.1', 'abc')), null);
    assert.notEqual(ipKey(req('10.0.0.1', '1.2.3.4')), ipKey(req('10.0.0.1', '1.2.3.5')), '중간 서버가 같아도 사람마다 따로 셈');
    assert.equal(ipKey(req('10.0.0.1', '2001:db8:1:2::1')), ipKey(req('10.0.0.1', '2001:db8:1:2::ffff')), 'IPv6는 한 집을 한 사람으로');
  } finally {
    if (before === undefined) delete process.env.RENDER; else process.env.RENDER = before;
  }
});

test('사용자 글 정리: 제어 문자 · 방향 뒤집기 · 겹친 부호를 지우고, 안 보이는 글은 빈 글', () => {
  const { cleanText } = require('../../lib/text');
  assert.equal(cleanText('  안녕\u0000\n하십니까 '), '안녕 하십니까');
  assert.equal(cleanText('a\u202Ebc'), 'abc');
  assert.equal(cleanText('시'.normalize('NFD')), '시', '풀어 쓴 글자는 합침');
  assert.ok(cleanText(`a${'\u0301'.repeat(50)}`).length <= 4);
  assert.equal(cleanText('\u200B\u3164 '), '');
  assert.equal(cleanText('첫 줄\r\n둘째 줄', { multiline: true }), '첫 줄\n둘째 줄');
  for (const x of [null, undefined, 5, {}, ['a']]) assert.equal(cleanText(x), '');
});

test('제재 추천: 만든 지 하루가 안 된 계정의 신고는 아무리 많아도 낮게 셈', () => {
  const { recommend } = require('../../lib/moderation');
  const none = { score_day: 0, reporters_week: 0, severe_week: 0, past_sanctions: 0 };
  const fake = recommend({ ...none, new_reporters_week: 50 });
  assert.equal(fake.score, 3);
  assert.ok(fake.score < recommend({ ...none, reporters_week: 3 }).score);
});
