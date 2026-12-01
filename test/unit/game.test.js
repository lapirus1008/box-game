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
