// public/fx.js
// 연출 모음: 파편(캔버스 한 장) · 떠오르는 글자 · 효과음(파일 없이 합성) · 진동.
// - 파편은 화면 전체를 덮는 캔버스 하나에 그리고, 살아 있는 파편이 있을 때만 그립니다(배터리 절약).
// - 신화는 테마 10종마다 모양·움직임이 다르고, 단계(Ⅰ~Ⅳ)가 높을수록 많고 오래 갑니다.
// - "동작 줄이기"를 켠 기기는 파편 없이 빛만 짧게 보여 줍니다.
// - 효과음·진동은 설정에서 끌 수 있습니다(localStorage fxSound · fxVibrate, 기본 켜짐).

(function () {
  const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const MAX_PARTICLES = 320;

  // ---------- 설정 ----------
  function pref(key) {
    try { return localStorage.getItem(key) !== '0'; } catch (e) { return true; }
  }
  function setPref(key, on) {
    try { localStorage.setItem(key, on ? '1' : '0'); } catch (e) { /* 무시 */ }
  }

  // ---------- 캔버스 ----------
  let canvas = null;
  let ctx = null;
  let dpr = 1;
  let particles = [];
  let running = false;
  let lastT = 0;

  function ensureCanvas() {
    if (canvas) return;
    canvas = document.createElement('canvas');
    canvas.className = 'fx-canvas';
    document.body.appendChild(canvas);
    ctx = canvas.getContext('2d');
    resize();
    window.addEventListener('resize', resize);
  }
  function resize() {
    if (!canvas) return;
    dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(window.innerWidth * dpr);
    canvas.height = Math.round(window.innerHeight * dpr);
  }

  function rand(a, b) { return a + Math.random() * (b - a); }
  function pick(list) { return list[Math.floor(Math.random() * list.length)]; }

  function add(p) {
    if (particles.length >= MAX_PARTICLES) particles.shift();
    particles.push(p);
    if (!running) { running = true; lastT = performance.now(); requestAnimationFrame(loop); }
  }

  function loop(t) {
    const dt = Math.min(0.05, (t - lastT) / 1000);
    lastT = t;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, canvas.width / dpr, canvas.height / dpr);
    const next = [];
    for (const p of particles) {
      p.age += dt;
      if (p.age >= p.life) continue;
      p.vx *= 1 - p.drag * dt;
      p.vy = p.vy * (1 - p.drag * dt) + p.gravity * dt;
      if (p.sway) p.vx += Math.sin((p.age + p.seed) * p.sway) * 40 * dt;
      if (p.pull) { // 심연: 처음 위치로 빨려 들어감
        p.vx += (p.ox - p.x) * p.pull * dt;
        p.vy += (p.oy - p.y) * p.pull * dt;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.spin * dt;
      draw(p);
      next.push(p);
    }
    particles = next;
    if (particles.length) requestAnimationFrame(loop);
    else { running = false; ctx.clearRect(0, 0, canvas.width, canvas.height); }
  }

  function draw(p) {
    const k = p.age / p.life;
    const alpha = p.fadeIn ? Math.min(1, k * 6) * (1 - k) : 1 - k * k;
    const size = p.size * (p.grow ? 1 + k * p.grow : 1 - k * 0.35);
    ctx.save();
    ctx.globalAlpha = Math.max(0, alpha) * (p.alpha || 1);
    ctx.globalCompositeOperation = p.add ? 'lighter' : 'source-over';
    ctx.translate(p.x, p.y);
    ctx.rotate(p.rot);
    ctx.fillStyle = p.color;
    ctx.strokeStyle = p.color;
    SHAPES[p.shape](size, p);
    ctx.restore();
  }

  // ---------- 모양 ----------
  function star(r, points, inner) {
    ctx.beginPath();
    for (let i = 0; i < points * 2; i++) {
      const rr = i % 2 ? r * inner : r;
      const a = (Math.PI * i) / points - Math.PI / 2;
      ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
    }
    ctx.closePath();
    ctx.fill();
  }
  const SHAPES = {
    dot(s) { ctx.beginPath(); ctx.arc(0, 0, s, 0, Math.PI * 2); ctx.fill(); },
    glow(s) {
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, s);
      g.addColorStop(0, ctx.fillStyle); g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, s, 0, Math.PI * 2); ctx.fill();
    },
    spark(s) { star(s, 4, 0.28); },
    star5(s) { star(s, 5, 0.45); },
    snow(s) {
      ctx.lineWidth = Math.max(1, s * 0.18); ctx.lineCap = 'round';
      for (let i = 0; i < 6; i++) {
        ctx.rotate(Math.PI / 3);
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -s);
        ctx.moveTo(0, -s * 0.55); ctx.lineTo(s * 0.25, -s * 0.78);
        ctx.moveTo(0, -s * 0.55); ctx.lineTo(-s * 0.25, -s * 0.78);
        ctx.stroke();
      }
    },
    bolt(s, p) {
      ctx.lineWidth = Math.max(1.5, s * 0.16); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.beginPath(); ctx.moveTo(0, 0);
      for (let i = 1; i <= 5; i++) ctx.lineTo(p.zig[i - 1] * s * 0.35, -s * i * 0.55);
      ctx.stroke();
    },
    bubble(s) {
      ctx.lineWidth = Math.max(1, s * 0.16);
      ctx.beginPath(); ctx.arc(0, 0, s, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.arc(-s * 0.35, -s * 0.35, s * 0.22, 0, Math.PI * 2); ctx.fill();
    },
    coin(s, p) {
      ctx.scale(Math.abs(Math.cos((p.age + p.seed) * 9)) * 0.85 + 0.15, 1);
      ctx.beginPath(); ctx.arc(0, 0, s, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(120,70,0,0.55)';
      ctx.beginPath(); ctx.arc(0, 0, s * 0.55, 0, Math.PI * 2); ctx.fill();
    },
    petal(s) {
      ctx.beginPath(); ctx.ellipse(0, 0, s * 0.55, s, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.45)';
      ctx.beginPath(); ctx.ellipse(0, -s * 0.3, s * 0.18, s * 0.4, 0, 0, Math.PI * 2); ctx.fill();
    },
    leaf(s) {
      ctx.beginPath(); ctx.moveTo(0, -s);
      ctx.quadraticCurveTo(s * 0.8, 0, 0, s); ctx.quadraticCurveTo(-s * 0.8, 0, 0, -s); ctx.fill();
      ctx.strokeStyle = 'rgba(20,60,10,0.5)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(0, -s * 0.8); ctx.lineTo(0, s * 0.8); ctx.stroke();
    },
    ring(s) { ctx.lineWidth = Math.max(1.5, s * 0.08); ctx.beginPath(); ctx.arc(0, 0, s, 0, Math.PI * 2); ctx.stroke(); },
  };

  function particle(x, y, o) {
    const a = o.angle != null ? o.angle + rand(-o.spread, o.spread) : rand(0, Math.PI * 2);
    const v = rand(o.speed[0], o.speed[1]);
    return {
      x, y, ox: x, oy: y, vx: Math.cos(a) * v, vy: Math.sin(a) * v,
      gravity: o.gravity || 0, drag: o.drag != null ? o.drag : 1.2, sway: o.sway || 0, pull: o.pull || 0,
      size: rand(o.size[0], o.size[1]), color: pick(o.colors), shape: o.shape, add: Boolean(o.add),
      life: rand(o.life[0], o.life[1]), age: 0, rot: rand(0, Math.PI * 2), spin: rand(-o.spin, o.spin),
      seed: Math.random() * 10, grow: o.grow || 0, fadeIn: Boolean(o.fadeIn), alpha: o.alpha,
      zig: [rand(-1, 1), rand(-1, 1), rand(-1, 1), rand(-1, 1), rand(-1, 1)],
    };
  }

  function burst(x, y, o, count) {
    if (reduceMotion) return;
    ensureCanvas();
    for (let i = 0; i < count; i++) add(particle(x + rand(-(o.jitter || 0), o.jitter || 0), y + rand(-(o.jitter || 0), o.jitter || 0), o));
  }

  // ---------- 등급 ----------
  const UP = -Math.PI / 2;
  const RARITY_FX = {
    common: { colors: ['#c9d1de', '#ffffff'], shape: 'dot', speed: [80, 180], size: [1.5, 3], life: [0.4, 0.7], gravity: 260, spin: 0, count: 8, angle: UP, spread: 1.1 },
    rare: { colors: ['#7fb2ff', '#cfe1ff', '#4c8cf0'], shape: 'spark', speed: [120, 260], size: [3, 6], life: [0.5, 0.9], gravity: 220, spin: 4, count: 14, angle: UP, spread: 1.1, add: true },
    epic: { colors: ['#d79bff', '#b15cf0', '#f0d8ff'], shape: 'spark', speed: [150, 320], size: [3, 7], life: [0.6, 1.1], gravity: 200, spin: 5, count: 22, angle: UP, spread: 1.2, add: true },
    legendary: { colors: ['#ffe28c', '#e3b23c', '#fff6d0'], shape: 'star5', speed: [180, 380], size: [4, 9], life: [0.8, 1.4], gravity: 180, spin: 5, count: 34, angle: UP, spread: 1.3, add: true },
    mythic: { colors: ['#ff9ec4', '#f06292', '#ffe1ee', '#ffffff'], shape: 'spark', speed: [200, 420], size: [4, 10], life: [0.9, 1.6], gravity: 160, spin: 6, count: 40, angle: UP, spread: 1.4, add: true },
  };

  // ---------- 신화 테마 10종 ----------
  // color: 화면 번쩍임 · 카드 빛 색 / fx: 파편 설정 목록
  const THEME_FX = {
    frost: { color: '#9fdcff', fx: [
      { colors: ['#ffffff', '#cdeeff', '#9fdcff'], shape: 'snow', speed: [40, 160], size: [5, 11], life: [1.6, 2.6], gravity: 40, drag: 1.4, sway: 3, spin: 2, count: 18 },
      { colors: ['#e6f7ff'], shape: 'spark', speed: [60, 200], size: [2, 4], life: [0.6, 1.2], gravity: 0, spin: 3, count: 10, add: true },
    ] },
    storm: { color: '#ffe95a', fx: [
      { colors: ['#fff7a8', '#ffe95a', '#bcd6ff'], shape: 'bolt', speed: [0, 20], size: [18, 34], life: [0.18, 0.35], gravity: 0, spin: 3.2, count: 7, add: true },
      { colors: ['#ffe95a', '#ffffff', '#7fa8ff'], shape: 'dot', speed: [260, 520], size: [1.5, 3], life: [0.3, 0.6], gravity: 0, drag: 3, spin: 0, count: 26, add: true },
    ] },
    tide: { color: '#5fe0d2', fx: [
      { colors: ['#b8fff5', '#5fe0d2', '#ffffff'], shape: 'bubble', speed: [30, 110], size: [3, 9], life: [1.4, 2.4], gravity: -120, drag: 1.5, sway: 4, spin: 0, count: 20, jitter: 20 },
      { colors: ['#5fe0d2'], shape: 'ring', speed: [0, 0], size: [12, 18], life: [0.9, 1.1], gravity: 0, spin: 0, count: 2, grow: 4 },
    ] },
    gold: { color: '#ffd24a', fx: [
      { colors: ['#ffd24a', '#ffe58f', '#e3a92c'], shape: 'coin', speed: [220, 420], size: [5, 9], life: [1.2, 1.8], gravity: 520, drag: 0.6, spin: 0, count: 22, angle: UP, spread: 0.9 },
      { colors: ['#fff6d0'], shape: 'star5', speed: [80, 220], size: [3, 6], life: [0.6, 1.0], gravity: 0, spin: 4, count: 10, add: true },
    ] },
    galaxy: { color: '#b58cff', fx: [
      { colors: ['#ffffff', '#c9b3ff', '#8fb8ff', '#ff9ef0'], shape: 'spark', speed: [60, 260], size: [2, 7], life: [1.2, 2.2], gravity: 0, drag: 0.9, spin: 6, count: 34, add: true },
      { colors: ['rgba(140,100,255,0.6)', 'rgba(80,120,255,0.6)'], shape: 'glow', speed: [10, 60], size: [24, 46], life: [1.2, 1.8], gravity: 0, spin: 0, count: 4, add: true, fadeIn: true },
    ] },
    flame: { color: '#ff8a3d', fx: [
      { colors: ['#ffd27a', '#ff8a3d', '#ff4b2b', '#fff0c0'], shape: 'glow', speed: [40, 140], size: [5, 11], life: [0.9, 1.6], gravity: -260, drag: 1.2, sway: 6, spin: 0, count: 30, add: true, jitter: 18 },
      { colors: ['#ffe9a0'], shape: 'dot', speed: [120, 300], size: [1, 2.2], life: [0.6, 1.1], gravity: -180, spin: 0, count: 16, add: true },
    ] },
    blossom: { color: '#ffb3d1', fx: [
      { colors: ['#ffc6dc', '#ffb3d1', '#ffe6ef', '#ff8fb8'], shape: 'petal', speed: [80, 220], size: [4, 8], life: [1.8, 2.8], gravity: 70, drag: 1.6, sway: 5, spin: 4, count: 26 },
    ] },
    verdant: { color: '#6fd36a', fx: [
      { colors: ['#7ee07a', '#4fb84a', '#b6f0a0'], shape: 'leaf', speed: [80, 220], size: [5, 10], life: [1.6, 2.6], gravity: 90, drag: 1.5, sway: 4, spin: 5, count: 22 },
      { colors: ['#e9ffb0'], shape: 'spark', speed: [40, 160], size: [2, 4], life: [0.8, 1.4], gravity: -40, spin: 3, count: 10, add: true },
    ] },
    shadow: { color: '#9b6bd6', fx: [
      { colors: ['rgba(60,30,90,0.7)', 'rgba(110,60,160,0.6)', 'rgba(30,20,50,0.7)'], shape: 'glow', speed: [30, 110], size: [18, 34], life: [1.4, 2.2], gravity: -30, drag: 1.2, sway: 3, spin: 0, count: 16, grow: 1.2, fadeIn: true },
      { colors: ['#c9a3ff'], shape: 'spark', speed: [60, 180], size: [2, 4], life: [0.7, 1.2], gravity: 0, spin: 3, count: 10, add: true },
    ] },
    abyss: { color: '#38e1ff', fx: [
      { colors: ['#38e1ff', '#1a7dff'], shape: 'ring', speed: [0, 0], size: [10, 16], life: [1.0, 1.4], gravity: 0, spin: 0, count: 3, grow: 5, add: true },
      { colors: ['#9ff3ff', '#38e1ff', '#2a3cff'], shape: 'dot', speed: [180, 320], size: [1.5, 3.5], life: [1.2, 1.8], gravity: 0, drag: 0.4, pull: 6, spin: 0, count: 30, add: true },
    ] },
  };

  // 신화 한 개 연출: 테마 파편 + 단계(1~4)만큼 양·크기 증가
  function mythicAt(x, y, theme, tier) {
    const t = THEME_FX[theme] || THEME_FX.galaxy;
    const scale = 0.7 + 0.2 * (tier || 1); // Ⅰ 0.9 ~ Ⅳ 1.5
    for (const o of t.fx) {
      const tuned = { ...o, size: [o.size[0] * (0.85 + 0.1 * tier), o.size[1] * (0.85 + 0.1 * tier)] };
      burst(x, y, tuned, Math.round(o.count * scale));
    }
  }

  // ---------- 떠오르는 글자 ----------
  function floatText(text, x, y, cls) {
    const el = document.createElement('div');
    el.className = `fx-float ${cls || ''}`;
    el.textContent = text;
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 1300);
  }

  // ---------- 화면 번쩍임 ----------
  function flash(color, strength) {
    const el = document.createElement('div');
    el.className = 'fx-flash';
    el.style.background = `radial-gradient(circle at 50% 45%, ${color}, transparent 70%)`;
    el.style.setProperty('--fx-flash-op', String(strength || 0.55));
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 900);
  }

  // ---------- 효과음 (Web Audio로 합성, 파일 없음) ----------
  let audio = null;
  function ac() {
    if (!pref('fxSound')) return null;
    try {
      if (!audio) audio = new (window.AudioContext || window.webkitAudioContext)();
      if (audio.state === 'suspended') audio.resume();
      return audio;
    } catch (e) { return null; }
  }
  function tone(freq, start, dur, type, vol, slideTo) {
    const a = ac();
    if (!a) return;
    const t0 = a.currentTime + start;
    const osc = a.createOscillator();
    const gain = a.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(vol || 0.08, t0 + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain).connect(a.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }
  function noise(start, dur, vol, from, to) {
    const a = ac();
    if (!a) return;
    const len = Math.floor(a.sampleRate * dur);
    const buf = a.createBuffer(1, len, a.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const src = a.createBufferSource();
    src.buffer = buf;
    const filter = a.createBiquadFilter();
    filter.type = 'bandpass';
    const t0 = a.currentTime + start;
    filter.frequency.setValueAtTime(from, t0);
    filter.frequency.exponentialRampToValueAtTime(to, t0 + dur);
    const gain = a.createGain();
    gain.gain.setValueAtTime(vol, t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(filter).connect(gain).connect(a.destination);
    src.start(t0);
  }
  const NOTES = { C5: 523.25, E5: 659.25, G5: 783.99, A5: 880, C6: 1046.5, E6: 1318.5, G6: 1568, B5: 987.77, D6: 1174.7 };
  const SOUNDS = {
    tap() { noise(0, 0.08, 0.05, 900, 300); },
    open() { noise(0, 0.22, 0.09, 400, 2400); tone(330, 0.05, 0.18, 'triangle', 0.06, 660); },
    common() { tone(NOTES.E5, 0.12, 0.18, 'sine', 0.06); },
    rare() { tone(NOTES.E5, 0.12, 0.16, 'sine', 0.07); tone(NOTES.A5, 0.2, 0.22, 'sine', 0.07); },
    epic() { [NOTES.C5, NOTES.E5, NOTES.G5].forEach((f, i) => tone(f, 0.12 + i * 0.07, 0.3, 'triangle', 0.06)); },
    legendary() {
      [NOTES.C5, NOTES.E5, NOTES.G5, NOTES.C6].forEach((f, i) => tone(f, 0.12 + i * 0.08, 0.5, 'triangle', 0.07));
      noise(0.4, 0.5, 0.03, 4000, 9000);
    },
    mythic() {
      [NOTES.C5, NOTES.G5, NOTES.C6, NOTES.E6, NOTES.G6].forEach((f, i) => tone(f, 0.1 + i * 0.09, 0.8, 'sine', 0.07));
      [NOTES.E5, NOTES.B5, NOTES.D6].forEach(f => tone(f, 0.55, 1.1, 'triangle', 0.035));
      noise(0.5, 0.9, 0.035, 5000, 11000);
    },
    coin() { tone(NOTES.B5, 0, 0.06, 'square', 0.025); tone(NOTES.E6, 0.06, 0.16, 'square', 0.025); },
    fail() { tone(260, 0, 0.25, 'triangle', 0.06, 160); },
    success() { [NOTES.G5, NOTES.C6, NOTES.E6].forEach((f, i) => tone(f, i * 0.07, 0.25, 'triangle', 0.06)); },
    // 피버 타임 시작: 빠르게 올라가는 소리
    fever() { [NOTES.C5, NOTES.E5, NOTES.G5, NOTES.C6, NOTES.E6, NOTES.G6].forEach((f, i) => tone(f, i * 0.045, 0.18, 'square', 0.03)); noise(0.25, 0.35, 0.03, 3000, 8000); },
  };
  function sound(name) {
    try { if (SOUNDS[name]) SOUNDS[name](); } catch (e) { /* 소리는 실패해도 게임에 영향 없음 */ }
  }

  // ---------- 진동 ----------
  const VIBES = { tap: 12, rare: 18, epic: [20, 30, 25], legendary: [40, 40, 90], mythic: [60, 40, 120, 60, 160] };
  function vibrate(pattern) {
    if (!pref('fxVibrate') || !navigator.vibrate) return;
    try { navigator.vibrate(typeof pattern === 'string' ? VIBES[pattern] : pattern); } catch (e) { /* 무시 */ }
  }

  // ---------- 한 번에 쓰는 묶음 ----------
  function centerOf(el) {
    if (!el) return null;
    const r = el.getBoundingClientRect();
    if (!r.width && !r.height) return null;
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }

  // 상자에서 나온 결과: 가장 높은 등급 연출 (신화는 테마별)
  function openResult(chestEl, obtained) {
    const list = obtained || [];
    const order = ['mythic', 'legendary', 'epic', 'rare', 'common'];
    const top = order.find(r => list.some(o => o.rarity === r)) || 'common';
    const c = centerOf(chestEl);
    sound('open');
    sound(top);
    if (top !== 'common') vibrate(top);
    if (!c) return top;
    const o = RARITY_FX[top];
    burst(c.x, c.y - 10, o, o.count);
    if (top === 'mythic') {
      const mythics = list.filter(m => m.rarity === 'mythic').slice(0, 3);
      mythics.forEach((m, i) => setTimeout(() => mythicAt(c.x, c.y - 20, m.theme, m.tier), 120 + i * 220));
      const first = THEME_FX[(mythics[0] || {}).theme];
      flash(first ? first.color : '#f06292', 0.6);
    }
    // 전설의 화면 빛은 app.js triggerLegendaryEffect가 이미 보여 줍니다
    return top;
  }

  window.FX = {
    burst, mythicAt, floatText, flash, sound, vibrate, openResult, centerOf,
    THEME_FX, RARITY_FX, reduceMotion,
    get soundOn() { return pref('fxSound'); },
    set soundOn(v) { setPref('fxSound', v); },
    get vibrateOn() { return pref('fxVibrate'); },
    set vibrateOn(v) { setPref('fxVibrate', v); },
  };
})();
