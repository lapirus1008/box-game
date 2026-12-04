// game/events.js
// 주간 이벤트: 매주 금요일 오후 6시 ~ 월요일 0시(한국 시간) 주말 동안 이벤트 하나가 열립니다. 주마다 돌아가며 바뀜.
// 효과는 서버가 적용합니다 (정산 store.settle → claim.active_event, 두드리기, 황금 상자, 광장 레이드).
// 로컬 시험: EVENT_FORCE=키 (예: tapFever) 를 넣으면 지금 그 이벤트가 열린 것으로 봅니다. EVENT_FORCE=off 는 주말에도 이벤트 없음(자동 시험용). 운영에서는 넣지 마십시오.

const HOUR = 3600 * 1000;
const DAY = 24 * HOUR;
const KST = 9 * HOUR;

const EVENTS = [
  { key: 'goldenFest', name: '황금 상자 축제', emoji: '🎁', desc: '황금 상자가 2배 자주 나타나고, 보상도 2배입니다.' },
  { key: 'tapFever',   name: '두드리기 피버', emoji: '⚡', desc: '게이지가 2배 빨리 찹니다. 10번 두드리면 상자 1개.' },
  { key: 'mythicHunt', name: '신화 사냥',     emoji: '🔮', desc: '상자에서 신화가 나올 확률 2배, 신화 천장 20% 감소.' },
  { key: 'raidRush',   name: '레이드 러시',   emoji: '🐉', desc: '광장 레이드가 2배 자주 나오고, 보상이 1.5배입니다.' },
];
const BY_KEY = Object.fromEntries(EVENTS.map(e => [e.key, e]));

// 이번 주(월요일 0시 기준) 정보: 이벤트 · 시작(금 18시) · 끝(다음 월 0시) · 지금 열려 있는지
function eventWindow(now = new Date()) {
  const t = (now instanceof Date ? now.getTime() : now);
  const kst = t + KST;
  const dayIndex = Math.floor(kst / DAY);              // 1970-01-01(목)부터 날 수
  const weekday = (dayIndex + 3) % 7;                  // 0 = 월요일
  const weekStartKst = (dayIndex - weekday) * DAY;     // 이번 주 월요일 0시 (KST 기준 시각)
  const startsAt = new Date(weekStartKst + 4 * DAY + 18 * HOUR - KST);
  const endsAt = new Date(weekStartKst + 7 * DAY - KST);
  const weekNo = Math.floor(weekStartKst / (7 * DAY));
  let event = EVENTS[((weekNo % EVENTS.length) + EVENTS.length) % EVENTS.length];
  let active = t >= startsAt.getTime() && t < endsAt.getTime();
  if (process.env.EVENT_FORCE && BY_KEY[process.env.EVENT_FORCE]) { event = BY_KEY[process.env.EVENT_FORCE]; active = true; }
  if (process.env.EVENT_FORCE === 'off') active = false;
  return { event, startsAt, endsAt, active };
}

// 지금 열린 이벤트 키 (없으면 null)
function activeEventKey(now) {
  const w = eventWindow(now);
  return w.active ? w.event.key : null;
}

// 화면용
function eventResponse(now = new Date()) {
  const w = eventWindow(now);
  return { key: w.event.key, name: w.event.name, emoji: w.event.emoji, desc: w.event.desc, active: w.active, startsAt: w.startsAt, endsAt: w.endsAt };
}

module.exports = { EVENTS, eventWindow, activeEventKey, eventResponse };
