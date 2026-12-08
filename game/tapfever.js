// game/tapfever.js
// 두드리기 재미 요소 (서버 계산, routes/box.js POST /tap)
// 1) 처음 가속: 지금 모드에서 연 상자가 적을 때는 게이지가 빨리 참 (처음 몇 분이 지루하지 않게)
//    30개 미만 5번 · 100개 미만 10번 · 그 뒤 TAPS_PER_BOX(20)번에 상자 1개
// 2) 피버 타임: 쌓인 상자가 없을 때 두드려서(게이지로) 연 상자가 FEVER_GAUGE개 모이면
//    FEVER_MS 동안 게이지가 2배 빨리 참. 1분 넘게 안 두드리면 모은 칸은 사라짐
// 주말 "두드리기 피버" 이벤트와 겹치면 둘 다 적용 (최소 MIN_TAPS번)
// 상태: box_claims.tap_fever = { gauge, until(ms), lastAt(ms) }

const { TAPS_PER_BOX } = require('./config');

const NEWBIE_STEPS = [{ below: 30, taps: 5 }, { below: 100, taps: 10 }];
const FEVER_GAUGE = 8;
const FEVER_MS = 20 * 1000;
const FEVER_IDLE_RESET_MS = 60 * 1000;
const MIN_TAPS = 3;
// 3) 대박 상자: 두드려서(게이지로) 연 상자 하나하나가 낮은 확률로 상자 JACKPOT_BOXES개를 한 번에 엶 (피버 중엔 2배 확률)
const JACKPOT_CHANCE = 0.03;
const JACKPOT_BOXES = 5;
// boxesFromTaps 개 중 대박 개수 (rand 는 시험에서 바꿔 넣음)
function rollJackpots(boxesFromTaps, feverOn, rand = Math.random) {
  const chance = feverOn ? JACKPOT_CHANCE * 2 : JACKPOT_CHANCE;
  let n = 0;
  for (let i = 0; i < boxesFromTaps; i++) if (rand() < chance) n++;
  return n;
}

// 피버 빼고 기본 몇 번에 1개인지 (처음 가속 · 주말 이벤트)
function baseTapsPerBox(lifetimeBoxes, tapFeverEvent) {
  const boxes = Number(lifetimeBoxes) || 0;
  const step = NEWBIE_STEPS.find(s => boxes < s.below);
  let taps = step ? step.taps : TAPS_PER_BOX;
  if (tapFeverEvent) taps = Math.round(taps / 2);
  return Math.max(MIN_TAPS, taps);
}

// 저장된 값 정리 (오래 쉬었으면 모은 칸은 사라짐)
function feverState(raw, nowMs) {
  const o = raw && typeof raw === 'object' ? raw : {};
  let gauge = Math.max(0, Math.min(FEVER_GAUGE, Math.floor(Number(o.gauge) || 0)));
  const until = Number(o.until) || 0;
  const lastAt = Number(o.lastAt) || 0;
  if (gauge > 0 && nowMs - lastAt > FEVER_IDLE_RESET_MS) gauge = 0;
  return { gauge, until, lastAt };
}
const feverActive = (state, nowMs) => state.until > nowMs;

// 지금 몇 번에 1개인지 (피버면 절반)
function tapsPerBox(state, nowMs, lifetimeBoxes, tapFeverEvent) {
  const base = baseTapsPerBox(lifetimeBoxes, tapFeverEvent);
  return feverActive(state, nowMs) ? Math.max(MIN_TAPS, Math.round(base / 2)) : base;
}

// 두드리기 한 묶음 뒤: 게이지로 연 상자 수만큼 칸을 채우고, 다 차면 피버 시작
// tapped = 이번에 게이지 쪽으로 두드린 횟수(쌓인 상자를 연 것은 빼고)
function advance(state, nowMs, { tapped, boxesFromTaps }) {
  const next = { ...state };
  if (tapped > 0) next.lastAt = nowMs;
  let started = false;
  if (!feverActive(state, nowMs) && boxesFromTaps > 0) {
    next.gauge = state.gauge + boxesFromTaps;
    if (next.gauge >= FEVER_GAUGE) { next.gauge = 0; next.until = nowMs + FEVER_MS; started = true; }
  }
  return { state: next, started };
}

// 화면용
function feverResponse(state, nowMs, started = false) {
  const active = feverActive(state, nowMs);
  return { gauge: state.gauge, max: FEVER_GAUGE, active, endsInMs: active ? state.until - nowMs : 0, durationMs: FEVER_MS, started };
}

module.exports = { rollJackpots, JACKPOT_CHANCE, JACKPOT_BOXES, baseTapsPerBox, feverState, feverActive, tapsPerBox, advance, feverResponse, FEVER_GAUGE, FEVER_MS, FEVER_IDLE_RESET_MS, NEWBIE_STEPS, MIN_TAPS };
