// game/season.js
// 오늘(매일) 계산입니다. 한국 시간 오전 9시(= 00:00 UTC)에 바뀝니다.
//
// - 상자에서 나오는 신화 10종과 오늘의 규칙이 매일 바뀝니다. 10일이면 신화 100종이 한 바퀴 돕니다.
// - DB에 저장하지 않고 "지금 시각"으로 계산합니다. (서버를 켜두지 않아도 정확함)
// - 매주 목요일 시즌(기록모드 초기화·랭킹)은 2026-12-22에 없앴습니다.

const { ROTATION_COUNT } = require('./mythics');

const DAY_MS = 24 * 60 * 60 * 1000;
// 매일 바뀌는 신화·규칙의 기준일: 2026-10-14 09:00 KST = 0일째 (신화 묶음 0번)
const DAILY_ANCHOR = Date.UTC(2026, 9, 14, 0, 0, 0);

// 오늘이 기준일로부터 며칠째인지 (매일 오전 9시에 1씩 늘어남)
function getDay(now = new Date()) {
  const t = now instanceof Date ? now.getTime() : now;
  return Math.floor((t - DAILY_ANCHOR) / DAY_MS);
}
function getDayStart(day) {
  return new Date(DAILY_ANCHOR + day * DAY_MS);
}
function getDayEnd(day) {
  return new Date(DAILY_ANCHOR + (day + 1) * DAY_MS);
}

// 오늘 상자에서 나오는 신화 묶음 번호 (0~9)
function getRotation(day) {
  return ((day % ROTATION_COUNT) + ROTATION_COUNT) % ROTATION_COUNT;
}

// 이 묶음이 다음에 나오는 날 (오늘이 그 묶음이면 오늘)
function getNextDayForRotation(rotation, today) {
  const diff = (rotation - getRotation(today) + ROTATION_COUNT) % ROTATION_COUNT;
  return today + diff;
}

module.exports = {
  getDay,
  getDayStart,
  getDayEnd,
  getRotation,
  getNextDayForRotation,
};
