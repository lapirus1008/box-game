// game/attendance.js
// 출석 보상: 하루 한 번(오전 9시 기준) 받기. 연속으로 출석하면 1일차 → 7일차로 보상이 커지고,
// 7일차 다음 날은 다시 1일차. 하루라도 빠지면 1일차부터 다시 시작합니다.
// 모드마다 따로 받습니다(2026-12-01 변경). users.attendance = { record: {…}, collection: {…} }
// 예전 형식(계정 하나 { lastDay, streak, total })은 두 모드 모두의 기록으로 읽습니다.

const ATTENDANCE_CYCLE = 7;

// type: gold = 분당 수입 × minutes (최소 min) / autoOpen = 자동 개봉 hours시간 (보관 시간까지, 넘치면 골드)
// grand = 7일차 큰 보상: 수집모드 신화 선택 상자 1개 + 신화 조각 shards (기록모드는 아래 RECORD_AUTO_OPEN_HOURS)
const ATTENDANCE_REWARDS = [
  { day: 1, type: 'gold', minutes: 30, min: 3000 },
  { day: 2, type: 'autoOpen', hours: 1 },
  { day: 3, type: 'gold', minutes: 60, min: 6000 },
  { day: 4, type: 'autoOpen', hours: 2 },
  { day: 5, type: 'gold', minutes: 120, min: 12000 },
  { day: 6, type: 'autoOpen', hours: 3 },
  { day: 7, type: 'grand', minutes: 240, min: 24000, hours: 3, shards: 30 },
];

// 기록모드(30만G 레이스)는 랭킹 공정성을 위해 골드 없이 자동 개봉 시간만 (일차별 시간)
const RECORD_AUTO_OPEN_HOURS = [1, 1, 2, 2, 3, 3, 5];

function normalize(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  return {
    lastDay: Number.isInteger(r.lastDay) ? r.lastDay : null,
    streak: Math.max(0, Number(r.streak) || 0),
    total: Math.max(0, Number(r.total) || 0),
  };
}

// 오늘 기준 출석 상태
// claimedToday: 오늘 이미 받음 / streak: 오늘 받으면(받았으면) 연속 일수 / cycleDay: 오늘 보상 차례(1~7)
function attendanceState(raw, today) {
  const a = normalize(raw);
  const claimedToday = a.lastDay === today;
  const continued = a.lastDay === today - 1;
  const streak = claimedToday ? a.streak : (continued ? a.streak + 1 : 1);
  const cycleDay = ((Math.max(1, streak) - 1) % ATTENDANCE_CYCLE) + 1;
  return { claimedToday, streak, cycleDay, total: a.total, broken: !claimedToday && !continued && a.lastDay != null };
}

// 이 모드의 출석 기록 꺼내기 / 넣기
function modeRecord(raw, mode) {
  const r = raw && typeof raw === 'object' ? raw : {};
  if (r.record || r.collection) return r[mode] || {};
  return r; // 예전 계정 단위 형식
}
function withModeRecord(raw, mode, record) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const base = (r.record || r.collection) ? { record: r.record, collection: r.collection } : { record: r, collection: r };
  return { ...base, [mode]: record };
}

function nextRecord(raw, today) {
  const s = attendanceState(raw, today);
  return { lastDay: today, streak: s.streak, total: normalize(raw).total + 1 };
}

module.exports = { ATTENDANCE_CYCLE, ATTENDANCE_REWARDS, RECORD_AUTO_OPEN_HOURS, attendanceState, nextRecord, modeRecord, withModeRecord };
