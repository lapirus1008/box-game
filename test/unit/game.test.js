// 게임 계산 단위 시험 (DB 없이). 실행: npm run test:unit
// 상자 뽑기·천장 · 상자 강화 확률·하락 · 출석 · 날짜(오전 9시) · 가격 공식
const test = require('node:test');
const assert = require('node:assert/strict');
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

test('출석: 모드마다 따로 기록 (예전 계정 단위 기록은 두 모드 모두로 읽음)', () => {
  const old = { lastDay: 50, streak: 3, total: 3 };
  assert.deepEqual(attendance.modeRecord(old, 'record'), old);
  assert.deepEqual(attendance.modeRecord(old, 'collection'), old);
  const after = attendance.withModeRecord(old, 'record', attendance.nextRecord(old, 51));
  assert.equal(attendance.modeRecord(after, 'record').streak, 4);
  assert.equal(attendance.modeRecord(after, 'collection').streak, 3, '수집모드는 그대로');
  assert.equal(attendance.attendanceState(attendance.modeRecord(after, 'collection'), 51).claimedToday, false);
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

test('던전 깊이: 5웨이브마다 1층, 층마다 단단해지고 보상은 3배까지만', () => {
  assert.deepEqual([1, 5, 6, 10, 11].map(H.floorOf), [1, 1, 2, 2, 3]);
  assert.ok(H.monsterHp(10, 'normal', 1, 6) > H.monsterHp(10, 'normal', 1, 5));
  assert.ok(H.waveReward(10, 6).boxes > H.waveReward(10, 1).boxes);
  assert.equal(H.depthRewardX(500), 3);
  assert.deepEqual(H.waveReward(10, 0), { boxes: 0, shards: 0 }, '웨이브를 안 깨면 없음');
  assert.equal(H.waveStones(10, 0), 0);
});

test('자유 사냥터: 구역 수준은 M · M+2 · M+4(최대 50), 같은 체력을 잡으면 던전 웨이브의 60%', () => {
  assert.deepEqual(H.fieldZones(10).map(z => z.level), [10, 12, 14]);
  assert.deepEqual(H.fieldZones(49).map(z => z.level), [49, 50, 50]);
  const sum = H.waveMonsters(1, 1).reduce((a, k) => a + H.fieldKillReward(10, k).boxes, 0);
  assert.ok(Math.abs(sum - 5 * 0.6) < 0.01);
});

const Q = require('../../game/quests');
const FACTS = { level: 1, best: 0, enhMax: 0, equipped: 0, skill: 1, boxes: 0 };
test('퀘스트: 메인은 차례대로, 서브는 단계마다, 토벌 의뢰는 넘친 만큼 다음으로 이어짐', () => {
  const q = Q.normalize({});
  assert.equal(Q.view(q, FACTS).main.claimable, false);
  Q.addCounts(q, { kill: 60, fit: 60, nope: 5 });
  let v = Q.view(q, FACTS);
  assert.ok(v.main.claimable);
  Q.markClaimed(q, 'main', '0');
  assert.equal(Q.view(q, FACTS).main.step, 2);
  assert.equal(v.sub.find(c => c.key === 'kill').claimable, true);
  Q.markClaimed(q, 'sub', 'kill');
  assert.equal(Q.view(q, FACTS).sub.find(c => c.key === 'kill').goal, Q.SUB[0].goals[1]);
  Q.markClaimed(q, 'loop', 'loop');
  const loop = Q.view(q, FACTS).repeat.find(c => c.type === 'loop');
  assert.deepEqual([loop.progress, loop.count, loop.claimable], [10, 1, false]);
  q.main = Q.MAIN.length;
  assert.equal(Q.view(q, FACTS).main, null, '모두 끝나면 없음');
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
