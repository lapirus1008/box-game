// game/tapguard.js
// 두드리기 매크로·자동 클릭 감지 (사람이 할 수 없는 조작)
// - 화면이 묶음마다 두드린 간격의 평균·표준편차를 보냅니다 (routes/box.js POST /tap 의 iv)
// - 바로 막지 않습니다. 감지되면 그때부터 얻은 것을 장부에 적어 두고(그대로 진행),
//   HOLD_MS가 지나면 감지된 시점으로 되돌리고(장부만큼 빼기) 경고합니다.
// 기준 (사람 손으로는 어려운 것만)
//   1) 간격이 기계처럼 일정함: 6번 이상 두드린 묶음의 표준편차가 6ms 미만인 묶음이 연달아 4번 (사람은 보통 20ms 이상 흔들림)
//   2) 너무 빠름: 평균 간격 60ms 미만(초당 16번 이상)인 묶음이 연달아 3번
//   3) 너무 오래: 15초 넘게 쉬지 않고 20분 넘게 초당 4번 이상 계속
const HOLD_MS = 3 * 60 * 1000;
const ROBOT_SD_MS = 6;
const ROBOT_STREAK = 4;
const FAST_MEAN_MS = 60;
const FAST_STREAK = 3;
const SESSION_GAP_MS = 15 * 1000;
const ENDURANCE_MS = 20 * 60 * 1000;
const ENDURANCE_RATE = 4;

// 묶음 하나를 보고 상태를 갱신합니다. 반환: 새 guard (flaggedAt 이 생기면 감지)
function observe(guard, { taps, iv }, now, snapshot) {
  const g = { ...guard };
  const t = now.getTime();
  // 연속 두드리기 구간 (쉬는 틈이 15초 넘으면 새 구간)
  if (!g.sessionStart || !g.lastAt || t - g.lastAt > SESSION_GAP_MS) { g.sessionStart = t; g.sessionTaps = 0; }
  g.sessionTaps = (g.sessionTaps || 0) + taps;
  g.lastAt = t;
  const n = iv && Number(iv.n) || 0;
  const mean = iv && Number(iv.mean) || 0;
  const sd = iv && Number(iv.sd);
  if (n >= 6 && Number.isFinite(sd)) {
    g.robot = sd < ROBOT_SD_MS ? (g.robot || 0) + 1 : Math.max(0, (g.robot || 0) - 1);
    g.fast = mean > 0 && mean < FAST_MEAN_MS ? (g.fast || 0) + 1 : 0;
  }
  const sessionMs = t - g.sessionStart;
  const endurance = sessionMs > ENDURANCE_MS && g.sessionTaps / (sessionMs / 1000) >= ENDURANCE_RATE;
  if (!g.flaggedAt && ((g.robot || 0) >= ROBOT_STREAK || (g.fast || 0) >= FAST_STREAK || endurance)) {
    g.flaggedAt = t;
    g.reason = (g.robot || 0) >= ROBOT_STREAK ? 'robot' : (g.fast || 0) >= FAST_STREAK ? 'fast' : 'endurance';
    g.ledger = { items: {}, boxes: 0, pityBefore: snapshot.pity, progressBefore: snapshot.progress };
  }
  return g;
}

// 감지된 뒤 얻은 것을 장부에 더함
function record(guard, counts, boxes) {
  if (!guard.flaggedAt || !guard.ledger) return guard;
  const items = { ...guard.ledger.items };
  for (const [k, v] of Object.entries(counts || {})) items[k] = (items[k] || 0) + v;
  return { ...guard, ledger: { ...guard.ledger, items, boxes: (guard.ledger.boxes || 0) + boxes } };
}

// 되돌릴 때가 됐는지
function due(guard, now) {
  return Boolean(guard.flaggedAt && now.getTime() - guard.flaggedAt >= HOLD_MS);
}

module.exports = { observe, record, due, HOLD_MS };
