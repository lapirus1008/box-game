// 가상 시계: Date · setTimeout · setInterval 을 한 줄로 세워 "다음 일이 생기는 시각"으로 바로 건너뜁니다.
// 서버 코드(server.js)를 같은 프로세스에서 그대로 돌리고, DB · HTTP 처럼 진짜 시간이 걸리는 일은 끝날 때까지 시계를 멈춥니다.
const path = require('path');
const REPO = path.resolve(process.env.SRC || path.join(__dirname, '..', '..')); // SRC: 다른 폴더의 코드로 돌려 비교할 때
const RealDate = Date;
const realImmediate = setImmediate;
const vt = { REPO, now: RealDate.now(), pending: 0, heap: [], seq: 0, fired: 0 };
function VDate(...a) {
  if (!new.target) return new RealDate(vt.now).toString();
  return Reflect.construct(RealDate, a.length ? a : [vt.now], new.target);
}
VDate.prototype = RealDate.prototype;
VDate.now = () => Math.floor(vt.now);
VDate.UTC = RealDate.UTC; VDate.parse = RealDate.parse;
globalThis.Date = VDate;

// 힙 (시각, 순서)
const less = (a, b) => a.at < b.at || (a.at === b.at && a.seq < b.seq);
function push(t) {
  const h = vt.heap; let i = h.length; h.push(t);
  while (i > 0) { const p = (i - 1) >> 1; if (!less(h[i], h[p])) break; [h[i], h[p]] = [h[p], h[i]]; i = p; }
}
function pop() {
  const h = vt.heap; if (!h.length) return null;
  const top = h[0], last = h.pop();
  if (h.length) { h[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < h.length && less(h[l], h[m])) m = l; if (r < h.length && less(h[r], h[m])) m = r; if (m === i) break; [h[i], h[m]] = [h[m], h[i]]; i = m; } }
  return top;
}
class Timer {
  constructor(fn, ms, args, repeat) { this.fn = fn; this.ms = Math.max(1, Number(ms) || 1); this.args = args; this.repeat = repeat; this.dead = false; this.arm(); }
  arm() { this.at = vt.now + this.ms; this.seq = ++vt.seq; push(this); }
  ref() { return this; } unref() { return this; } hasRef() { return true; }
  refresh() { if (!this.dead) { this.dead = true; const n = new Timer(this.fn, this.ms, this.args, this.repeat); this.next = n; } return this; }
  close() { this.dead = true; if (this.next) this.next.dead = true; }
  [Symbol.toPrimitive]() { return this.seq; }
}
globalThis.setTimeout = (fn, ms, ...a) => new Timer(fn, ms, a, false);
globalThis.setInterval = (fn, ms, ...a) => new Timer(fn, ms, a, true);
globalThis.clearTimeout = globalThis.clearInterval = (t) => { if (t && typeof t === 'object' && 'dead' in t) { t.dead = true; if (t.next) t.next.dead = true; } };
const imm = () => new Promise(r => realImmediate(r));

vt.sleep = (ms) => new Promise(r => setTimeout(r, ms));
vt.track = async (p) => { vt.pending++; try { return await p; } finally { vt.pending--; } };
// promise 가 끝날 때까지 가상 시계를 돌림
vt.run = async (promise) => {
  let done = false, result, error;
  promise.then(r => { done = true; result = r; }, e => { done = true; error = e; });
  for (;;) {
    do { await imm(); } while (vt.pending > 0);
    if (done) break;
    let t; do { t = pop(); } while (t && t.dead);
    if (!t) { await imm(); continue; }
    if (t.at > vt.now) vt.now = t.at;
    vt.fired++;
    if (t.repeat) { t.at = vt.now + t.ms; t.seq = ++vt.seq; push(t); } else t.dead = true;
    t.fn(...t.args);
  }
  if (error) throw error;
  return result;
};
// 게임을 끈 시간: 시계만 앞으로 (그 사이 예약된 일은 한 번씩만 실행)
vt.jump = (ms) => { vt.now += ms; };
vt.settleIo = async () => { do { await imm(); } while (vt.pending > 0); };

// pg: 쿼리 · 연결을 기다리는 동안 시계를 멈춤. 쉬는 연결을 끊지 않게
const pg = require(require.resolve('pg', { paths: [REPO] }));
const origQuery = pg.Client.prototype.query;
pg.Client.prototype.query = function (...args) {
  const cb = args[args.length - 1];
  vt.pending++;
  if (typeof cb === 'function') { args[args.length - 1] = (...r) => { vt.pending--; cb(...r); }; return origQuery.apply(this, args); }
  const out = origQuery.apply(this, args);
  if (out && typeof out.then === 'function') return out.then(r => { vt.pending--; return r; }, e => { vt.pending--; throw e; });
  vt.pending--; return out;
};
const OrigPool = pg.Pool;
class SimPool extends OrigPool {
  constructor(o) { super({ ...o, idleTimeoutMillis: 0, connectionTimeoutMillis: 0, query_timeout: 0 }); }
  connect(cb) {
    vt.pending++;
    if (cb) return super.connect((...r) => { vt.pending--; cb(...r); });
    return super.connect().then(r => { vt.pending--; return r; }, e => { vt.pending--; throw e; });
  }
}
Object.defineProperty(pg, 'Pool', { value: SimPool, configurable: true, writable: true });

// ws: 진짜 소켓 대신 같은 프로세스에서 바로 부름
const { EventEmitter } = require('events');
const wsLib = require(require.resolve('ws', { paths: [REPO] }));
const OrigWss = wsLib.WebSocketServer;
vt.wss = null;
class SimWss extends OrigWss { constructor(o) { super(o); vt.wss = this; } }
wsLib.WebSocketServer = SimWss;
class FakeWs extends EventEmitter {
  constructor(onMsg, onClose) { super(); this.OPEN = 1; this.readyState = 1; this.onMsg = onMsg; this.onEnd = onClose; }
  send(data) { if (this.readyState === 1) this.onMsg(JSON.parse(data)); }
  close(code) { if (this.readyState !== 1) return; this.readyState = 3; this.code = code; realImmediate(() => { this.emit('close', code); if (this.onEnd) this.onEnd(code); }); }
  terminate() { this.close(1006); }
  ping() {}
}
vt.connect = (token, onMsg, onClose) => {
  const ws = new FakeWs(onMsg, onClose);
  vt.wss.emit('connection', ws, { url: `/lobby?token=${encodeURIComponent(token)}`, headers: {}, socket: { remoteAddress: '127.0.0.1' }, ip: '127.0.0.1' });
  return ws;
};
module.exports = vt;
