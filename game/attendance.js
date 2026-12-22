// game/attendance.js
// 출석 보상: 하루 한 번(오전 9시 기준) 받기. 연속으로 출석하면 1일차 → 7일차로 보상이 커지고,
// 7일차 다음 날은 다시 1일차. 하루라도 빠지면 1일차부터 다시 시작합니다.
// users.attendance = { collection: { lastDay, streak, total } } (없어진 기록모드의 record 칸이 남아 있을 수 있음)
// 더 예전 형식(계정 하나 { lastDay, streak, total })도 읽습니다.

const ATTENDANCE_CYCLE = 7;

// type: gold = 분당 수입 × minutes (최소 min) / autoOpen = 자동 개봉 hours시간 (보관 시간까지, 넘치면 골드)
// grand = 7일차 큰 보상: 신화 선택 상자 1개 + 신화 조각 shards
const ATTENDANCE_REWARDS = [
  { day: 1, type: 'gold', minutes: 30, min: 3000 },
  { day: 2, type: 'autoOpen', hours: 1 },
  { day: 3, type: 'gold', minutes: 60, min: 6000 },
  { day: 4, type: 'autoOpen', hours: 2 },
  { day: 5, type: 'gold', minutes: 120, min: 12000 },
  { day: 6, type: 'autoOpen', hours: 3 },
  { day: 7, type: 'grand', shards: 30 },
];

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

// 출석 기록 꺼내기 / 넣기
function readRecord(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  return r.record || r.collection ? r.collection || {} : r;
}
function writeRecord(raw, record) {
  return { ...(raw && raw.record ? { record: raw.record } : {}), collection: record };
}

function nextRecord(raw, today) {
  const s = attendanceState(raw, today);
  return { lastDay: today, streak: s.streak, total: normalize(raw).total + 1 };
}

module.exports = { ATTENDANCE_CYCLE, ATTENDANCE_REWARDS, attendanceState, nextRecord, readRecord, writeRecord };
