// 닫힌 상자 그림 (광장 손님·강화 카드). AI 그림이 없으면 예전 SVG
const CHEST_IMG = (window.GameIcons && GameIcons.artSrc('chest/closed')) || 'icons/app/chest-only.svg';
// 광장 상자 그림: 전용 AI 그림(docs/ART_PROMPTS.md L05)이 있으면 그것, 없으면 아이템 "황금 보물 상자" 그림
const lobbyArt = (path, fallbackItem) => (window.GameIcons && (GameIcons.artSrc(path) || (fallbackItem && GameIcons.itemArtSrc(fallbackItem)))) || 'icons/items/gold_chest.svg';

const API_BASE = 'https://box-game-6y1g.onrender.com';

// ===== 앱 전용 (서버 APP_ONLY=1이면 웹 브라우저에서는 "앱으로 받기" 안내만) =====
// 앱(TWA)으로 열면 첫 화면의 referrer가 android-app://패키지 입니다. 한 번 앱으로 열린 기기는 기억합니다
// (TWA는 이 기기 크롬과 저장소를 같이 써서, 알림을 눌러 새 창으로 열려도 통과). 화면에서만 막는 가벼운 장치입니다.
const APP_PACKAGE = 'com.lapirus.boxgame';
// 새 앱(Capacitor, android-app/)은 앱 안의 화면(WebView)에 window.Capacitor가 있습니다.
// NATIVE_PUSH: 빌드할 때 Firebase 설정(google-services.json)을 넣은 앱만 "BoxGameApp/fcm"을 붙입니다 (.github/workflows/android.yml)
const NATIVE_APP = Boolean(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
const NATIVE_PUSH = NATIVE_APP && /BoxGameApp\/fcm/.test(navigator.userAgent);
// 화면은 웹 주소(Vercel)라 @capacitor/core 자바스크립트가 없어 Capacitor.Plugins.App 같은 것이 비어 있습니다.
// 그래서 앱이 넣어 주는 다리(native-bridge)의 기본 함수로 직접 부릅니다. (예전엔 비어 있어 뒤로 버튼을 못 받고 바로 앱이 꺼졌음 · 2026-12-09 제보)
const nativePlugin = (name) => {
  if (!NATIVE_APP) return null;
  const cap = window.Capacitor;
  if (cap.Plugins && cap.Plugins[name]) return cap.Plugins[name];
  if (typeof cap.nativePromise !== 'function' || typeof cap.addListener !== 'function') return null;
  if (Array.isArray(cap.PluginHeaders) && !cap.PluginHeaders.some(h => h.name === name)) return null; // 앱에 없는 플러그인
  return new Proxy({}, { get: (_, method) => {
    if (method === 'then' || typeof method !== 'string') return undefined; // await 해도 멈추지 않게
    if (method === 'addListener') return (eventName, cb) => cap.addListener(name, eventName, cb);
    return (options) => cap.nativePromise(name, method, options || {});
  } });
};
const IN_APP = (() => {
  try {
    if (NATIVE_APP) localStorage.setItem('boxGameInApp', '1');
    if (document.referrer.startsWith(`android-app://${APP_PACKAGE}`)) localStorage.setItem('boxGameInApp', '1');
    return localStorage.getItem('boxGameInApp') === '1';
  } catch (e) { return false; }
})();
const APP_CONFIG = { appOnly: false, playUrl: `https://play.google.com/store/apps/details?id=${APP_PACKAGE}` };
// 서버가 잠들어 있으면 늦게 오므로, 못 받으면 막지 않고 진행합니다
const configReady = fetch(`${API_BASE}/api/config`).then(r => r.json()).then(c => Object.assign(APP_CONFIG, c)).catch(() => {});
let appGateAdminLogin = false; // "운영자 로그인"을 눌러 로그인 화면을 연 상태

// 지금 화면 파일의 버전 (index.html이 붙인 app.js?v=…). 배포되면 public/version.json과 달라집니다.
const APP_VERSION = (document.currentScript && new URL(document.currentScript.src).searchParams.get('v')) || 'dev';

const DEFAULT_CHARGE_INTERVAL_MS = 15 * 1000; // 서버에서 실제 값(업그레이드 반영)을 받기 전까지 쓰는 기본값
const MAX_BOX_CHARGES = 100;
let REBIRTH_GOLD_REQUIRED = 300000; // 서버 상태 응답(rebirthGoldRequired)으로 갱신됩니다
const CRAFT_COST = 3;
const RANK_PAGE_SIZE = 10;

let authToken = localStorage.getItem('boxGameToken');
let currentUser = null;
let currentMode = 'record'; // 'record' | 'collection'
let statusInterval = null;
let resyncInterval = null;
let isOpening = false;

// 캐시된 상태값 (0.2초마다 로컬에서 다시 그릴 때 사용)
let cachedCharges = 0;
let cachedMaxCharges = MAX_BOX_CHARGES;
let cachedNextChargeAt = null;
let cachedChargeIntervalMs = DEFAULT_CHARGE_INTERVAL_MS;
let toastTimer = null;          // 짧은 알림(토스트) 닫기 타이머 (탭을 바꾸면 바로 닫음)
let cachedAutoOpenMs = 0;          // 자리 비움 자동 개봉 남은 시간 (접속 중에는 줄지 않음)
// 골드는 서버가 마지막으로 정산한 값(cachedGold, 정산 시각) + 그 뒤로 흐른 시간 × 분당 수입으로 실시간 표시합니다.
let cachedGold = 0;
let cachedLastIncomeCollectedAt = null;
let cachedPerMinuteIncome = 60;
let cachedIncome = null;
let lastStatus = null; // 강화 화면 등에서 쓰는 마지막 상태 응답
let cachedBoostUntil = null;      // 수입 2배가 끝나는 시각
let cachedBoostMultiplier = 2;
let goldenBoxAppearAt = null;     // 황금 상자가 나타나는 시각
let goldenBoxExpireAt = null;     // 황금 상자가 사라지는 시각
let cachedRunStartedAt = null;
let cachedRebirthCount = 0;
let serverTimeOffset = 0;
let currentRankPage = 1;
let currentRankSeason = null; // null이면 현재 시즌
let cachedPityReduction = 0;

const authScreen = document.getElementById('authScreen');
const gameScreen = document.getElementById('gameScreen');
const collectionScreen = document.getElementById('collectionScreen');
const rankingScreen = document.getElementById('rankingScreen');
const upgradeScreen = document.getElementById('upgradeScreen');
const lobbyScreen = document.getElementById('lobbyScreen');
const authError = document.getElementById('authError');

// 골드는 소수점 없이 표시합니다. 10만 미만은 쉼표(95,003), 그 이상은 한국식 단위로
// 큰 단위 두 개까지 보여줘요(12만 3,456 · 1억 2,345만 · 3조 20억 · 5경).
const KOREAN_UNITS = [[1e20, '해'], [1e16, '경'], [1e12, '조'], [1e8, '억'], [1e4, '만']];
function formatGold(value){
  const n = Math.floor(Number(value) || 0);
  const abs = Math.abs(n);
  if (abs < 100000) return n.toLocaleString();
  const sign = n < 0 ? '-' : '';
  const i = KOREAN_UNITS.findIndex(([unit]) => abs >= unit);
  const [unit, name] = KOREAN_UNITS[i];
  const head = Math.floor(abs / unit);
  const subUnit = unit / 1e4;
  const rest = Math.floor((abs % unit) / subUnit);
  const restName = KOREAN_UNITS[i + 1] ? KOREAN_UNITS[i + 1][1] : '';
  return `${sign}${head.toLocaleString()}${name}${rest > 0 ? ` ${rest.toLocaleString()}${restName}` : ''}`;
}

// 지금 이 순간의 골드 (서버 정산값 + 정산 이후 쌓인 골드). 서버와 같은 방식으로 내림 계산합니다.
function liveGold(){
  if (!cachedLastIncomeCollectedAt) return cachedGold;
  const now = adjustedNow();
  const elapsedMs = Math.max(0, now - cachedLastIncomeCollectedAt);
  // 수입 2배 버프가 걸려 있던 구간은 한 번 더 셉니다 (서버와 같은 계산)
  const boostedMs = cachedBoostUntil
    ? Math.min(elapsedMs, Math.max(0, Math.min(now, cachedBoostUntil) - cachedLastIncomeCollectedAt)) * (cachedBoostMultiplier - 1)
    : 0;
  return cachedGold + Math.floor((elapsedMs + boostedMs) / 1000 * cachedPerMinuteIncome / 60);
}

function boostRemainingMs(){
  return cachedBoostUntil ? Math.max(0, cachedBoostUntil - adjustedNow()) : 0;
}

// 서버 응답의 골드로 기준값을 맞춥니다. (서버는 응답 직전에 정산하므로 기본 정산 시각은 "지금")
// 골드가 한 번에 늘면 숫자가 0.7초 동안 올라가고 "+G"가 떠오릅니다.
// (분당 수입으로 조금씩 느는 것은 바로 보여 줌)
const GOLD_TWEEN_MS = 700;
let goldTween = null;     // { from, start }
let shownGold = null;     // 마지막으로 화면에 그린 값
let goldTweenFrame = 0;
function setGold(total, collectedAt){
  const before = shownGold;
  cachedGold = Number(total) || 0;
  cachedLastIncomeCollectedAt = collectedAt ? new Date(collectedAt) : adjustedNow();
  const gain = before == null ? 0 : liveGold() - before;
  if (gain > Math.max(1, (cachedPerMinuteIncome || 0) * 0.25)) {
    goldTween = { from: before, start: performance.now() };
    const el = document.getElementById('totalTreasure');
    // 안내 창이 덮고 있으면 숫자만 올리고 "+G"는 생략 (안내 창에 이미 금액이 나옴)
    const covered = document.querySelector('.info-overlay.show, #awayOverlay.show');
    const c = !covered && window.FX && FX.centerOf(el);
    if (c) {
      FX.floatText(`+${formatGold(gain)}G`, c.x, c.y - 6, 'gold');
      FX.sound('coin');
    }
  }
  renderGold();
}

function renderGold(){
  let value = liveGold();
  if (goldTween) {
    const k = Math.min(1, (performance.now() - goldTween.start) / GOLD_TWEEN_MS);
    if (k >= 1 || value < goldTween.from) goldTween = null;
    else {
      value = goldTween.from + (value - goldTween.from) * (1 - Math.pow(1 - k, 3));
      if (!goldTweenFrame) goldTweenFrame = requestAnimationFrame(() => { goldTweenFrame = 0; renderGold(); });
    }
  }
  shownGold = value;
  const text = formatGold(value);
  document.getElementById('totalTreasure').textContent = text;
  // 숫자가 길어지면(억·조 단위) 글자를 줄여서 '분당 +G'가 잘리지 않게 합니다.
  const goldAmount = document.querySelector('#gameScreen .gold-amount');
  goldAmount.classList.toggle('long', text.length > 10);
  goldAmount.classList.toggle('xlong', text.length > 13);
  document.getElementById('shopGold').textContent = text;
  document.getElementById('upgradeGold').textContent = text;
}

function applyIncome(income){
  if (!income) return;
  cachedIncome = income;
  cachedPerMinuteIncome = income.perMinuteIncome;
  cachedBoostUntil = income.boostUntil ? new Date(income.boostUntil) : null;
  if (income.boostMultiplier) cachedBoostMultiplier = income.boostMultiplier;
  if (income.lastCollectedAt) {
    cachedLastIncomeCollectedAt = new Date(income.lastCollectedAt);
  }
}

// 칭호(수집가 등급)를 메인 화면과 가방·도감 화면에 표시합니다.
function renderCollectorRank(rank){
  const main = document.getElementById('collectorRankMain');
  const detail = document.getElementById('collectorRankCollection');
  if (!rank) {
    main.classList.add('hidden');
    detail.classList.add('hidden');
    return;
  }
  const title = `${rank.emoji} ${rank.name}`;
  const nextText = rank.next
    ? `다음 칭호 ${rank.next.emoji} ${rank.next.name}까지 ${rank.next.remaining}종`
    : '최고 칭호 달성!';

  // 수집모드에서는 맨 위 도감 카드에 칭호를 보여주므로 닉네임 아래 칩은 쓰지 않습니다.
  main.classList.add('hidden');
  document.getElementById('heroRankText').textContent = rank.next
    ? `${title} · ${rank.next.emoji} ${rank.next.name}까지 ${rank.next.remaining}종`
    : `${title} · 최고 칭호!`;

  detail.innerHTML = '';
  detail.append(title);
  const next = document.createElement('span');
  next.className = 'rank-next';
  next.textContent = nextText;
  detail.appendChild(next);
  detail.classList.remove('hidden');
}

// ★ 표시: 채운 별 + 빈 별
function renderStars(stars, maxStars){
  return '★'.repeat(stars) + `<span class="off">${'★'.repeat(Math.max(0, maxStars - stars))}</span>`;
}

function syncServerTime(serverTimeStr){
  if (!serverTimeStr) return;
  serverTimeOffset = new Date(serverTimeStr).getTime() - Date.now();
}
function adjustedNow(){
  return new Date(Date.now() + serverTimeOffset);
}
function formatDuration(totalSeconds){
  const h = String(Math.floor(totalSeconds / 3600)).padStart(2, '0');
  const m = String(Math.floor((totalSeconds % 3600) / 60)).padStart(2, '0');
  const s = String(Math.floor(totalSeconds % 60)).padStart(2, '0');
  return `${h}:${m}:${s}`;
}

// 페이지를 열자마자 저장된 토큰으로 자동 로그인합니다.
// - 토큰이 정말 무효(401·404)일 때만 지우고 로그인 화면을 보여줍니다.
// - 서버가 잠들어 있거나(무료 서버는 한동안 안 쓰면 깨우는 데 30초~1분) 네트워크가 끊긴 경우엔
//   토큰을 지우지 않고 잠시 기다렸다 다시 시도합니다. 그래서 앱을 오랜만에 열어도 로그인이 풀리지 않아요.
// - 성공하면 서버가 유효기간을 늘린 새 토큰을 주므로 저장해 둡니다.
const AUTO_LOGIN_RETRY_DELAYS_MS = [2000, 3000, 5000, 8000, 10000, 10000, 15000, 15000];
// 서버가 깨어나는 동안(최대 1분) 섞어서 돌려 보여주는 문구
const WAITING_LINES = [
  '📦 상자 먼지 닦는 중...',
  '🔑 열쇠 꾸러미 뒤지는 중...',
  '⏳ 모래시계 뒤집는 중...',
  '🧭 신화 지도 펼치는 중...',
  '💰 금화 한 닢씩 세는 중...',
  '🐉 상자 지키는 용 깨우는 중...',
  '🕯 보물 창고에 불 밝히는 중...',
  '🔮 오늘의 신화 점치는 중...',
  '🧹 창고 거미줄 걷어내는 중...',
  '✨ 황금 상자 광내는 중...',
];
(async function tryAutoLogin(){
  await Promise.race([configReady, new Promise(r => setTimeout(r, 4000))]);
  // 처음 화면에서 걸어 둔 "자동 로그인 중" 표시(boot-login)는 여기서 실제 상태로 넘겨줌
  const endBoot = () => document.documentElement.classList.remove('boot-login');
  if (!authToken && !guestCreds() && appGateActive()) { endBoot(); showAppGate(); return; }
  if (!authToken) {
    // 토큰이 없어도 이 기기에 손님 계정이 있으면 그것으로 들어옵니다 (아래 게스트 코드가 읽힌 뒤)
    await new Promise(resolve => setTimeout(resolve, 0));
    if (!guestCreds()) { endBoot(); return; }
    try { if (!(await guestRelogin())) { endBoot(); return; } } catch (e) { endBoot(); return; }
  }
  const box = document.getElementById('autoLoginBox');
  const text = document.getElementById('autoLoginText');
  authScreen.classList.add('auto-login');
  box.classList.remove('hidden');
  endBoot();
  // 잠든 서버는 오류 대신 한참 동안 응답을 안 주기도 해서, 3초가 넘으면 기다리는 문구를 돌립니다.
  let funTimer = null;
  const startWaitingFun = () => {
    if (funTimer) return;
    document.getElementById('autoLoginNote').classList.remove('hidden');
    const lines = [...WAITING_LINES].sort(() => Math.random() - 0.5);
    let i = 0;
    const show = () => {
      text.classList.remove('swap');
      void text.offsetWidth; // 문구가 바뀔 때마다 살짝 떠오르는 효과를 다시 재생
      text.textContent = lines[i++ % lines.length];
      text.classList.add('swap');
    };
    show();
    funTimer = setInterval(show, 2600);
  };
  const slowTimer = setTimeout(startWaitingFun, 3000);
  const stop = () => {
    clearTimeout(slowTimer);
    clearInterval(funTimer);
    authScreen.classList.remove('auto-login');
    box.classList.add('hidden');
  };

  for (let attempt = 0; ; attempt++) {
    try {
      const res = await authFetch('/api/auth/me');
      if (res.status === 401 || res.status === 404) {
        localStorage.removeItem('boxGameToken');
        authToken = null;
        // 토큰이 만료된 손님 계정이면 저장된 비밀값으로 다시 들어와서 이어서 확인
        if (await guestRelogin().catch(() => false)) continue;
        stop();
        return;
      }
      if (!res.ok) throw new Error(`서버 응답 ${res.status}`);
      const data = await res.json();
      if (data.token) {
        authToken = data.token;
        localStorage.setItem('boxGameToken', data.token);
      }
      currentUser = data.user;
      stop();
      enterGame();
      return;
    } catch (err) {
      if (attempt >= AUTO_LOGIN_RETRY_DELAYS_MS.length) {
        // 오래 기다려도 안 되면 로그인 화면을 보여주되, 저장된 로그인은 지우지 않습니다(새로고침하면 다시 시도).
        stop();
        showAuthError('서버에 연결하지 못했습니다. 잠시 후 다시 실행해 주십시오. (로그인 정보는 유지됩니다)');
        return;
      }
      startWaitingFun();
      await new Promise(resolve => setTimeout(resolve, AUTO_LOGIN_RETRY_DELAYS_MS[attempt]));
    }
  }
})();

function showAuthError(message){
  authError.textContent = message;
  authError.style.display = 'block';
}
function clearAuthError(){ authError.style.display = 'none'; }

document.getElementById('emailOpenBtn').addEventListener('click', () => {
  authScreen.classList.remove('auth-collapsed');
  document.getElementById('loginEmail').focus();
});
document.getElementById('switchToSignup').addEventListener('click', () => {
  document.getElementById('loginForm').classList.add('hidden');
  document.getElementById('signupForm').classList.remove('hidden');
  document.getElementById('switchToSignupLine').classList.add('hidden');
  document.getElementById('switchToLoginLine').classList.remove('hidden');
  clearAuthError();
});
document.getElementById('switchToLogin').addEventListener('click', () => {
  document.getElementById('signupForm').classList.add('hidden');
  document.getElementById('loginForm').classList.remove('hidden');
  document.getElementById('switchToLoginLine').classList.add('hidden');
  document.getElementById('switchToSignupLine').classList.remove('hidden');
  clearAuthError();
});

// 로그인/회원가입 중에는 버튼을 잠그고 "…중" 표시 (서버가 잠들어 있으면 첫 응답이 수십 초 걸릴 수 있어서)
function setAuthBusy(button, busy, busyText){
  if (busy) {
    button.dataset.label = button.textContent;
    button.textContent = busyText;
  } else if (button.dataset.label) {
    button.textContent = button.dataset.label;
  }
  button.disabled = busy;
}

// 입력칸에서 엔터를 누르면: 마지막 칸이면 바로 제출, 아니면 다음 칸으로 이동
// (대부분의 브라우저는 기본으로 제출하지만, 일부 모바일 키보드/브라우저를 위해 직접 처리합니다)
['loginForm', 'signupForm'].forEach(formId => {
  const form = document.getElementById(formId);
  const inputs = [...form.querySelectorAll('input')];
  inputs.forEach((input, i) => {
    input.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' || e.isComposing) return;
      e.preventDefault();
      const next = inputs[i + 1];
      if (next && !input.value) return;
      if (next && !next.value) next.focus();
      else form.requestSubmit();
    });
  });
});

// 비밀번호 찾기는 단계마다 보이는 칸이 달라서, 지금 보이는 칸만 기준으로 다음 칸·제출
document.getElementById('forgotForm').addEventListener('keydown', (e) => {
  if (e.key !== 'Enter' || e.isComposing || e.target.tagName !== 'INPUT') return;
  e.preventDefault();
  const inputs = [...e.currentTarget.querySelectorAll('input')].filter(el => el.offsetParent !== null);
  const i = inputs.indexOf(e.target);
  const next = inputs[i + 1];
  if (next && !e.target.value) return;
  if (next && !next.value) next.focus();
  else e.currentTarget.requestSubmit();
});

document.getElementById('signupForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const button = document.getElementById('signupSubmitBtn');
  if (button.disabled) return;
  clearAuthError();
  setAuthBusy(button, true, '가입 중...');
  const nickname = document.getElementById('signupNickname').value;
  const email = document.getElementById('signupEmail').value;
  const password = document.getElementById('signupPassword').value;
  try {
    const res = await fetch(`${API_BASE}/api/auth/signup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password, nickname }),
    });
    const data = await res.json();
    if (!res.ok) return showAuthError(data.message || '회원가입에 실패했습니다.');
    authToken = data.token;
    localStorage.setItem('boxGameToken', data.token);
    currentUser = data.user;
    enterGame();
  } catch (err) {
    showAuthError('서버에 연결할 수 없습니다.');
  } finally {
    setAuthBusy(button, false);
  }
});

document.getElementById('loginForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const button = document.getElementById('loginSubmitBtn');
  if (button.disabled) return;
  clearAuthError();
  setAuthBusy(button, true, '로그인 중...');
  const email = document.getElementById('loginEmail').value;
  const password = document.getElementById('loginPassword').value;
  try {
    const res = await fetch(`${API_BASE}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    const data = await res.json();
    if (!res.ok) return showAuthError(data.message || '로그인에 실패했습니다.');
    authToken = data.token;
    localStorage.setItem('boxGameToken', data.token);
    currentUser = data.user;
    enterGame();
  } catch (err) {
    showAuthError('서버에 연결할 수 없습니다.');
  } finally {
    setAuthBusy(button, false);
  }
});

// -------------------------------
// 비밀번호 찾기: ① 이메일로 인증 코드 받기 → ② 코드 + 새 비밀번호 → 바로 로그인
// -------------------------------
const forgotForm = document.getElementById('forgotForm');
let forgotStep = 1;
function setForgotStep(step){
  forgotStep = step;
  document.getElementById('forgotStep2').classList.toggle('hidden', step !== 2);
  document.getElementById('forgotResendBtn').classList.toggle('hidden', step !== 2);
  document.getElementById('forgotSubmitBtn').textContent = step === 2 ? '비밀번호 바꾸기' : '인증 코드 받기';
  document.getElementById('forgotDesc').textContent = step === 2
    ? '메일로 받은 6자리 코드와 새 비밀번호를 입력해 주십시오. (메일이 안 보이면 스팸함도 확인해 주십시오)'
    : '가입한 이메일로 6자리 인증 코드를 보내 드립니다.';
}
function showForgot(open){
  clearAuthError();
  forgotForm.classList.toggle('hidden', !open);
  document.getElementById('loginForm').classList.toggle('hidden', open);
  document.querySelector('#authScreen .switch-line').classList.toggle('hidden', open);
  if (open) {
    setForgotStep(1);
    document.getElementById('forgotEmail').value = document.getElementById('loginEmail').value;
  }
}
document.getElementById('openForgotBtn').addEventListener('click', () => showForgot(true));
document.getElementById('closeForgotBtn').addEventListener('click', () => showForgot(false));
async function requestResetCode(){
  const email = document.getElementById('forgotEmail').value.trim();
  if (!email) return showAuthError('이메일을 입력해 주십시오.');
  const res = await fetch(`${API_BASE}/api/auth/forgot`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) return showAuthError(data.message || '인증 코드를 보내지 못했습니다.');
  showToast(data.message);
  setForgotStep(2);
  document.getElementById('forgotCode').focus();
}
document.getElementById('forgotResendBtn').addEventListener('click', async function(){
  this.disabled = true;
  clearAuthError();
  try { await requestResetCode(); } catch (e) { showAuthError('서버에 연결할 수 없습니다.'); }
  finally { setTimeout(() => { this.disabled = false; }, 30000); } // 다시 받기는 30초 뒤부터
});
forgotForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const button = document.getElementById('forgotSubmitBtn');
  if (button.disabled) return;
  clearAuthError();
  setAuthBusy(button, true, forgotStep === 2 ? '바꾸는 중...' : '보내는 중...');
  try {
    if (forgotStep === 1) { await requestResetCode(); return; }
    const res = await fetch(`${API_BASE}/api/auth/reset`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: document.getElementById('forgotEmail').value.trim(),
        code: document.getElementById('forgotCode').value.trim(),
        newPassword: document.getElementById('forgotNewPassword').value,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return showAuthError(data.message || '비밀번호를 바꾸지 못했습니다.');
    authToken = data.token;
    localStorage.setItem('boxGameToken', data.token);
    currentUser = data.user;
    showToast(data.message);
    resetAuthForms();
    enterGame();
  } catch (err) {
    showAuthError('서버에 연결할 수 없습니다.');
  } finally {
    setAuthBusy(button, false);
    setForgotStep(forgotStep); // 단계가 바뀌었으면 버튼 문구도 그 단계에 맞게
  }
});

// 계정이 바뀔 때 이전 결과/이펙트 흔적이 남지 않도록 초기화
function resetGameResultUI(){
  document.getElementById('resultBox').style.display = 'none';
  document.getElementById('craftResult').style.display = 'none';
  document.getElementById('chest').classList.remove('open');
  document.getElementById('rankingHistoryList')?.classList.add('hidden');
}

// 로그아웃 (게스트 비밀값은 지우지 않음 → 첫 화면에서 "이어하기"로 다시 들어옴)
function performLogout(){
  authToken = null;
  currentUser = null;
  localStorage.removeItem('boxGameToken');
  shownGold = null; goldTween = null; // 다른 계정으로 로그인할 때 "+G"가 뜨지 않게
  clearInterval(statusInterval);
  clearInterval(resyncInterval);
  setStatusFailed(false);
  goldenBoxAppearAt = null;
  goldenBoxExpireAt = null;
  document.getElementById('goldenBox').classList.add('hidden');
  resetGameResultUI();
  [gameScreen, collectionScreen, upgradeScreen, lobbyScreen, rankingScreen, document.getElementById('guestbookScreen')].forEach(el => el.classList.add('hidden'));
  document.body.classList.remove('in-game');
  // 광장에 있었다면 실시간 연결도 끊고, 이 계정의 차단 목록도 비웁니다.
  lobbyDisconnect();
  blockedIds = new Set();
  resetAuthForms();
  authScreen.classList.remove('hidden');
}
document.getElementById('logoutBtn').addEventListener('click', async () => {
  if (currentUser && currentUser.is_guest) {
    const ok = await askConfirm({ title: '로그아웃', text: '아직 계정을 저장하지 않았습니다.\n이 기기에서는 첫 화면의 "이어하기"로 다시 들어올 수 있습니다.\n앱을 지우거나 기기를 바꾸면 되찾을 수 없습니다.', ok: '로그아웃' });
    if (!ok) return;
  }
  performLogout();
});


// 로그인 화면을 처음 상태로: 로그인 창을 보여주고, 입력칸(특히 비밀번호)을 모두 비웁니다.
// (회원가입 직후 로그아웃하면 회원가입 창과 입력값이 그대로 남아 있었습니다)
function resetAuthForms(){
  if (typeof renderGuestStart === 'function') renderGuestStart(); // 로그아웃 뒤 "이어하기" 표시
  ['loginEmail', 'loginPassword', 'signupNickname', 'signupEmail', 'signupPassword',
    'forgotEmail', 'forgotCode', 'forgotNewPassword'].forEach(id => {
    document.getElementById(id).value = '';
  });
  setForgotStep(1);
  document.getElementById('forgotForm').classList.add('hidden');
  document.getElementById('signupForm').classList.add('hidden');
  document.getElementById('loginForm').classList.remove('hidden');
  document.getElementById('switchToLoginLine').classList.add('hidden');
  document.getElementById('switchToSignupLine').classList.remove('hidden');
  clearAuthError();
}

// 현재 모드에 맞춰 화면 전체를 갱신 (배지, 색상, 기록모드 전용 요소 표시 여부, 문구)
function applyModeUI(mode){
  if (currentMode !== mode) { shownGold = null; goldTween = null; } // 모드를 바꾸면 골드가 달라져도 "+G"를 띄우지 않음
  currentMode = mode;
  const isRecord = mode === 'record';
  document.body.classList.toggle('mode-collection', !isRecord);

  document.getElementById('modeBadge').textContent = isRecord ? '🏁 기록모드' : '📖 수집모드';
  document.getElementById('switchModeBtn').textContent = isRecord ? '📖 수집모드도 해보기' : '🏁 기록모드도 해보기';

  document.getElementById('collectionModeSubtext').textContent = isRecord
    ? '가방은 환생 시 초기화'
    : '도감은 영구 보존';
  // 기록모드에는 도감·업적이 없으므로, 모드를 바꾸면 가방 탭으로 돌아갑니다.
  if (isRecord) showCollectionTab('run');
  if (isRecord && typeof currentTab !== 'undefined' && currentTab === 'dex') goTab('bag');
  // 업적도 수집모드 전용이에요.

  document.getElementById('modeTabRun').textContent = '🎒 가방';
  document.getElementById('runModeHint').textContent = '같은 아이템 3개 → 한 등급 위로 합성 · 🔓 잠그면 재료에서 제외';
}

async function switchMode(targetMode){
  const btn = document.getElementById('switchModeBtn');
  btn.disabled = true;
  try {
    const res = await authFetch('/api/box/mode', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: targetMode }),
    });
    const data = await res.json();
    if (!res.ok) { showToast(data.message, true); return; }

    applyModeUI(data.mode);
    resetGameResultUI();
    document.getElementById('craftResult').style.display = 'none';

    // 화면에 남아있던 이전 모드의 잔상(수입, 환생 진행도 등)을 지우고 새로 불러옴
    cachedIncome = null;
    await refreshStatus();
    if (!collectionScreen.classList.contains('hidden')) await loadCollection(true);
  } catch (err) {
    showToast('모드를 전환하지 못했습니다.', true);
  } finally {
    btn.disabled = false;
  }
}

// 모드 선택 창: 두 모드를 나란히 보여주고 고르게 합니다. (모드 칩 · 아래 전환 버튼 · 처음 들어올 때)
const modePickerOverlay = document.getElementById('modePickerOverlay');
function openModePicker(){
  document.querySelectorAll('[data-pick-mode]').forEach(btn => {
    const isCurrent = btn.dataset.pickMode === currentMode;
    btn.classList.toggle('current', isCurrent);
    btn.querySelector('.mode-option-cta').textContent = isCurrent ? '✔ 지금 하는 중' : '이 모드로 하기 →';
  });
  modePickerOverlay.classList.add('show');
}
document.querySelectorAll('[data-pick-mode]').forEach(btn => btn.addEventListener('click', async () => {
  modePickerOverlay.classList.remove('show');
  if (btn.dataset.pickMode !== currentMode) await switchMode(btn.dataset.pickMode);
}));
document.getElementById('modePickerCloseBtn').addEventListener('click', () => {
  modePickerOverlay.classList.remove('show');
});
document.getElementById('switchModeBtn').addEventListener('click', openModePicker);
document.getElementById('modeBadge').addEventListener('click', openModePicker);

// -------------------------------
// 아래 고정 탭 바: 홈 · 가방(도감 포함) · 강화 · 광장
// 랭킹 · 방명록은 홈의 바로가기 줄에서 엽니다 (탭이 많아 2026-12-07 줄임)
// -------------------------------
const TAB_OPENERS = {
  bag: 'openCollectionBtn',
  dex: 'openCollectionBtn',
  upgrade: 'openUpgradeBtn',
  ranking: 'openRankingBtn',
};
// 첫 화면은 광장(대화 · 던전), 'home'은 광장에서 들어가는 "내 상자방" (2026-12-22 사용자 결정)
const MAIN_TAB = 'lobby';
let currentTab = MAIN_TAB;
let rootTab = MAIN_TAB; // 가방 · 랭킹 등에서 돌아갈 곳 (마지막으로 있던 광장 또는 상자방)
function goTab(tab){
  // 다른 탭으로 가면 떠 있던 알림은 바로 닫습니다 (다른 곳을 보려는 것이라)
  clearTimeout(toastTimer);
  document.getElementById('toast').classList.remove('show');
  // 광장을 떠나면 실시간 연결을 닫아 배터리·데이터를 아낍니다. 사냥방에 있을 때는 가방 · 상자방을 보고 와도 방에 그대로 남음
  if (tab !== 'lobby') { if (hunt.room) resetLobbySteering(); else lobbyDisconnect(); }
  currentTab = tab;
  document.body.dataset.tab = tab;
  if (tab === 'home' || tab === 'lobby') rootTab = tab;
  // 화면마다 안쪽 스크롤이라(style.css "화면 안쪽만 스크롤") 탭을 바꾸면 각 화면을 맨 위로
  [gameScreen, collectionScreen, upgradeScreen, lobbyScreen, rankingScreen, document.getElementById('guestbookScreen')].forEach(el => { el.classList.add('hidden'); el.scrollTop = 0; });
  if (tab === 'home') {
    gameScreen.classList.remove('hidden');
    refreshStatus();
    return;
  }
  // 각 화면을 여는 기존 버튼 동작(데이터 불러오기 포함)을 그대로 씁니다.
  if (tab === 'guestbook') { document.getElementById('guestbookScreen').classList.remove('hidden'); loadGuestbook(); return; }
  if (tab === 'lobby') { lobbyScreen.classList.remove('hidden'); requestAnimationFrame(relayoutLobby); lobbyConnect(); return; }
  document.getElementById(TAB_OPENERS[tab]).click();
  if (tab === 'bag' || tab === 'dex') showCollectionTab(tab === 'dex' ? 'dex' : 'run');
}
document.getElementById('qRankBtn').addEventListener('click', () => goTab('ranking'));
document.getElementById('qGuestbookBtn').addEventListener('click', () => goTab('guestbook'));
// 아래 탭 바는 없앰 (2026-12-22 사용자 요청): 광장에서 상자방 · 가방으로 가고, 강화는 가방 안에 있음. data-go 가 붙은 단추는 그 화면으로
document.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-go]');
  if (btn && !(btn.closest('#lobbyStage') && lobbySuppressClick)) goTab(btn.dataset.go);
});
// 돌아가기: 가방 · 강화 · 랭킹 등 → 들어온 곳(광장 또는 상자방), 상자방 → 광장
function goBack(){ goTab(currentTab === 'home' ? MAIN_TAB : rootTab); }
['backToGameBtn', 'backFromUpgradeBtn', 'backFromRankingBtn', 'backFromGuestbookBtn', 'backToPlazaBtn'].forEach(id => document.getElementById(id).addEventListener('click', goBack));

function renderMyNickname(){
  document.getElementById('userNickname').innerHTML =
    escapeHtml(currentUser.nickname || currentUser.email) + transcendBadgeHtml(currentUser.transcend_count);
}
function appGateActive(){ return APP_CONFIG.appOnly && !IN_APP; }

// 앱 전용 안내를 보여줍니다 (로그인 화면 자리에)
function showAppGate(message){
  document.getElementById('appGatePlayBtn').href = APP_CONFIG.playUrl;
  document.getElementById('appGateGuest').classList.toggle('hidden', !(currentUser && currentUser.is_guest));
  if (message) document.getElementById('appGateText').textContent = message;
  appGateAdminLogin = false;
  authScreen.classList.remove('hidden');
  authScreen.classList.add('gated');
  document.getElementById('appGate').classList.remove('hidden');
}
function hideAppGate(){
  authScreen.classList.remove('gated');
  document.getElementById('appGate').classList.add('hidden');
}

function enterGame(){
  if (!appGateActive()) { enterGameNow(); return; }
  // 웹 브라우저: 운영자 계정만 통과. 로그인 응답에는 표시가 없어서 /me로 한 번 더 확인
  (async () => {
    if (!(currentUser && currentUser.web_ok) && authToken) {
      try {
        const res = await authFetch('/api/auth/me');
        if (res.ok) currentUser = (await res.json()).user;
      } catch (e) { /* 아래에서 안내 */ }
    }
    if (currentUser && currentUser.web_ok) { hideAppGate(); enterGameNow(); return; }
    showAppGate(appGateAdminLogin && currentUser && !currentUser.is_guest ? '웹에서는 운영자 계정만 들어갈 수 있습니다. 앱에서 이 계정으로 로그인하십시오.' : null);
  })();
}

function enterGameNow(){
  renderMyNickname();
  renderEmailState();
  loadBlocks();
  authScreen.classList.add('hidden');
  document.body.classList.add('in-game');
  armBackGuard();
  goTab(MAIN_TAB);
  resetGameResultUI();

  // /me 응답에 담겨온 현재 모드로 즉시 UI를 맞춰서, 첫 상태 조회가 끝나기 전에도
  // 깜빡임 없이 올바른 모드로 보이게 합니다.
  applyModeUI(currentUser.active_mode || 'record');

  refreshStatus();
  showTapCoachIfNew();
  clearInterval(statusInterval);
  statusInterval = setInterval(renderTick, 200);
  clearInterval(resyncInterval);
  // 화면이 가려져 있으면 동기화하지 않습니다. 서버가 "자리 비움"으로 보고 자동 개봉을 돌리게 (2분 뒤부터)
  resyncInterval = setInterval(() => { if (!document.hidden) refreshStatus(); }, 15000);
  setTimeout(() => { if (typeof resyncPushSubscription === 'function') resyncPushSubscription(); }, 3000);
}

async function authFetch(path, options = {}){
  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: { ...(options.headers || {}), 'Authorization': `Bearer ${authToken}` },
  });
  // 게임 중에 로그인이 풀림(다른 기기에서 비밀번호를 바꿈 · 계정 삭제): 안내 후 처음 화면으로.
  // 시작 확인(/api/auth/me)은 자체 처리(손님 다시 들어오기)가 있어 제외합니다.
  if (res.status === 401 && authToken && currentUser && path !== '/api/auth/me' && !sessionExpiredShown) {
    sessionExpiredShown = true;
    localStorage.removeItem('boxGameToken');
    showToast('로그인이 풀렸습니다. 다시 로그인해 주십시오.');
    setTimeout(() => location.reload(), 1800);
  }
  return res;
}
let sessionExpiredShown = false;

// 화면에서 난 오류를 서버(Render 로그)로 보내 둡니다. 사용자가 캡처해 주지 않아도 원인을 볼 수 있게.
// 같은 오류는 한 번만, 한 번 접속에 최대 5번까지만 보냅니다. 보내기에 실패해도 게임에는 영향이 없습니다.
const reportedClientErrors = new Set();
function reportClientError(where, err){
  try {
    const message = String(err && err.message || err).slice(0, 300);
    const dedupeKey = `${where}|${message}`;
    if (reportedClientErrors.has(dedupeKey) || reportedClientErrors.size >= 5) return;
    reportedClientErrors.add(dedupeKey);
    const headers = { 'Content-Type': 'application/json' };
    if (authToken) headers.Authorization = `Bearer ${authToken}`;
    fetch(`${API_BASE}/api/client-error`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ where, message, stack: String(err && err.stack || '').slice(0, 600) }),
      keepalive: true,
    }).catch(() => {});
  } catch (e) { /* 보고 자체가 실패해도 무시 */ }
}
// 네트워크 끊김(요청 실패·시간 초과)은 화면 오류가 아니라 연결 문제라 보내지 않습니다. (연결 안내 배너가 따로 뜸)
const isNetworkError = (err) => err && (err.name === 'AbortError' || /Failed to fetch|NetworkError|Load failed/i.test(err.message || ''));
window.addEventListener('error', (event) => {
  if (!event.error && !event.message) return; // 이미지 등 파일을 못 불러온 경우
  reportClientError('window', event.error || event.message);
});
window.addEventListener('unhandledrejection', (event) => {
  if (!isNetworkError(event.reason)) reportClientError('promise', event.reason);
});

// 서버에서 정확한 상태를 받아와 기준값을 갱신
// 상태를 못 받아오면(서버 재시작·요청 제한·네트워크) 화면이 멈춘 것처럼 보이므로
// 위에 안내를 띄우고, 15초 주기를 기다리지 않고 몇 초 뒤 다시 시도합니다.
const connBanner = document.getElementById('connBanner');
let statusRetryTimer = null;
// reason: 안내 뒤에 붙는 짧은 원인 (응답 코드 · 응답 없음 · 네트워크) — 문제 제보용
function setStatusFailed(failed, reason, title = '서버 연결이 원활하지 않습니다'){
  connBanner.textContent = `${title} · 다시 시도 중${reason ? ` (${reason})` : ''}`;
  connBanner.classList.toggle('show', failed);
  clearTimeout(statusRetryTimer);
  statusRetryTimer = failed ? setTimeout(() => { if (authToken) refreshStatus(); }, 4000) : null;
}

const STATUS_TIMEOUT_MS = 12000;
async function refreshStatus(){
  // 응답이 오지 않고 멈춰 있으면 기다리지 않고 실패로 처리합니다.
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), STATUS_TIMEOUT_MS);
  let res, data;
  try {
    res = await authFetch('/api/box/status', { signal: controller.signal });
    data = await res.json().catch(() => ({}));
  } catch (err) {
    setStatusFailed(true, err.name === 'AbortError' ? '응답 없음' : '네트워크');
    return;
  } finally {
    clearTimeout(timer);
  }
  if (!res.ok) {
    // 429: 짧은 시간에 요청이 몰려 서버가 잠시 막은 것 (잠시 뒤 자동으로 다시 시도)
    if (res.status === 429) setStatusFailed(true, '요청이 너무 많음', '요청이 잠시 많습니다');
    else setStatusFailed(true, res.status);
    return;
  }
  setStatusFailed(false);

  try {
    syncServerTime(data.serverTime);
    if (data.mode && data.mode !== currentMode) applyModeUI(data.mode);
    lastStatus = data;
    applyIncome(data.income);
    setGold(data.totalTreasure, data.income && data.income.lastCollectedAt);
    if (data.chargeIntervalMs) cachedChargeIntervalMs = data.chargeIntervalMs;
    if (data.boxPrice) cachedBoxPrice = data.boxPrice;
    if (data.boxPricing) cachedBoxPricing = data.boxPricing;
    if (data.rebirthGoldRequired) applyRebirthGoal(data.rebirthGoldRequired);
    renderItemEffects(data.itemEffects);
    applyAutoOpen(data.autoOpen);
    // 두드리기 응답을 기다리는 중이면 충전 수는 그 응답으로 맞춥니다 (서로 덮어써서 숫자가 튀지 않게)
    if (!tapInFlight && pendingTaps === 0) { applyChargeInfo(data); applyTapInfo(data); }
    if (data.event) applyEvent(data.event);
    if (data.tapWarning) showTapWarning(data.tapWarning);
    if (typeof data.pityReduction === 'number') cachedPityReduction = data.pityReduction;
    updatePityUI(data.mythicPity, data.mythicPityLimit);

    renderAttendance(data.attendance);
    renderCollectorRank(data.collectorRank);
    applyChoiceBox(data.choiceBox, data.rankReward);
    applySkills(data.skills);
    if (data.dailyGrant) {
      const parts = [];
      if (data.dailyGrant.autoOpenMs) parts.push(`⏳ 자동 개봉 +${Math.round(data.dailyGrant.autoOpenMs / 3600000)}시간`);
      if (data.dailyGrant.shards) parts.push(`💎 +${data.dailyGrant.shards}`);
      if (parts.length) showToast(`📖 도감 보상 · ${parts.join(' · ')}`);
    }
    applySeason(data.season, data.seasonChange, data.codex);
    renderPace(data.pace, data.seasonBest);
    applySealed(data.sealed);
    renderPrestigeHint(data.prestige);
    applyGoldenBox(data.goldenBox);
    renderAchievementBadge((data.claimableAchievements || 0) + (data.collection ? data.collection.missions.claimable : 0));
    renderHomeMissions();
    if (data.awaySummary) showAwaySummary(data.awaySummary, data.autoOpened);
    else handleAutoEvents(data);
    // 오래 쉬었다 오면 돌아온 선물 상자가 열림 (요약 창 위에 알림 + 상자 연출)
    if (data.comeback) {
      const cb = data.comeback;
      setTimeout(() => {
        showToast(`돌아오신 것을 환영합니다! 선물 상자 ${cb.quantity}개를 열었습니다.`);
        playChestOpen(cb.obtained);
        spawnTapPops(cb.obtained);
        showOpenResult(`돌아온 선물 ${cb.quantity}개`, cb.obtained);
        checkAndTriggerLegendary(cb.obtained, cb.pityTriggered);
      }, 600);
    }
    if (!upgradeScreen.classList.contains('hidden')) renderUpgradeScreen();
    if (data.runStartedAt) cachedRunStartedAt = new Date(data.runStartedAt);
    if (typeof data.rebirthCount === 'number') {
      cachedRebirthCount = data.rebirthCount;
      document.getElementById('rebirthCount').textContent = cachedRebirthCount;
      // 가방의 환생 칸은 첫 환생 뒤에 (그 전엔 홈의 레이스 카드로 충분)
      document.getElementById('rebirthBox').classList.toggle('not-yet', cachedRebirthCount === 0);
    }

    renderTick();
  } catch (err) {
    // 받은 값을 화면에 그리다 오류가 난 경우: 원인을 짧게 보여줘서 제보받을 수 있게 합니다.
    console.error(err);
    reportClientError('refreshStatus', err);
    setStatusFailed(true, String(err && err.message || err).slice(0, 60), '화면을 그리지 못했습니다');
  }
}

function applyAutoOpen(autoOpen){
  if (!autoOpen) return;
  // 자동 개봉은 자리를 비웠을 때만 돌아서, 접속 중에는 남은 시간이 줄지 않습니다
  cachedAutoOpenMs = autoOpen.remainingMs;
}

function autoOpenRemainingMs(){
  return Math.max(0, cachedAutoOpenMs);
}

function applyChargeInfo(data){
  if (typeof data.charges !== 'number') return;
  cachedCharges = data.charges;
  cachedMaxCharges = data.maxCharges;
  cachedNextChargeAt = data.nextChargeInMs != null ? new Date(adjustedNow().getTime() + data.nextChargeInMs) : null;
}

// 상자 뚜껑이 열리는 연출 (직접 열 때와 자동 개봉 때 공통)
// obtained를 넘기면 가장 높은 등급 색으로 빛나고 파편·효과음·진동이 나옵니다 (public/fx.js)
function playChestOpen(obtained){
  const chest = document.getElementById('chest');
  chest.classList.remove('shaking');
  if (obtained && window.FX) chest.dataset.rarity = FX.openResult(chest, obtained);
  chest.classList.remove('open');
  void chest.offsetWidth; // 연달아 열려도 애니메이션이 처음부터 다시 나오게
  chest.classList.add('open');
  clearTimeout(playChestOpen.timer);
  playChestOpen.timer = setTimeout(() => chest.classList.remove('open'), 1200);
}

// 정산 중에 자동 개봉이 일어났으면 직접 열 때처럼 상자가 열리고 결과 칸에 보여줍니다.
// 신화 상자 도착·자동 합성은 화면 위 짧은 알림으로 알려줘요.
function handleAutoEvents(data){
  const lines = [];
  if (data.autoOpened && data.autoOpened.count > 0) {
    playChestOpen(data.autoOpened.obtained);
    showOpenResult(`🤖 자동 개봉 ${data.autoOpened.count}개`, data.autoOpened.obtained);
    checkAndTriggerLegendary(data.autoOpened.obtained, data.autoOpened.pityTriggered);
  }
  if (data.autoOpened && data.autoOpened.sealed > 0) {
    lines.push(`🔮 신화 상자 +${data.autoOpened.sealed} 도착! 위 버튼으로 개봉`);
  }
  // 광장 · 사냥 중에는 자동 분해 · 자동 합성 알림을 띄우지 않음 (놀이를 가리지 않게, 2026-12-04 사용자 요청)
  const inLobby = Boolean(document.getElementById('lobbyView')?.offsetParent);
  if (!inLobby && data.autoDismantled && data.autoDismantled.count > 0) {
    lines.push(`💎 중복 신화 ${data.autoDismantled.count}개 → 신화 조각 +${data.autoDismantled.shards}`);
  }
  if (!inLobby && data.autoCrafted && data.autoCrafted.count > 0) {
    lines.push(`⚙️ 자동 합성 ${data.autoCrafted.count}번`);
  }
  // 결과 칸(직접 연 상자 결과)을 덮어쓰지 않도록, 화면 위 짧은 알림으로만 보여줍니다.
  if (lines.length === 0) return;
  showToast(lines.join(' · '));
}

// 자리 비운 동안 일어난 일을 팝업으로 보여줍니다.
function showAwaySummary(summary, autoOpened){
  const minutes = Math.floor(summary.awayMs / 60000);
  const awayText = minutes >= 60 ? `${Math.floor(minutes / 60)}시간 ${minutes % 60}분` : `${minutes}분`;
  document.getElementById('awayTime').textContent = `${awayText} 동안 자리 비움`;
  document.getElementById('awayGold').textContent = `+${formatGold(summary.goldEarned)}G`;

  const details = [];
  if (summary.storageCapped) details.push(`📦 보관 시간 ${summary.storageText}까지만 적립 (강화 → 창고로 확장 가능)`);
  if (summary.autoOpenedCount > 0) details.push(`⏳ 상자 ${formatGold(summary.autoOpenedCount)}개 자동 개봉`);
  if (summary.autoCraftCount > 0) details.push(`⚙️ ${formatGold(summary.autoCraftCount)}번 자동 합성`);
  if (summary.sealedGained > 0) details.push(`🔮 신화 상자 ${summary.sealedGained}개 도착! 확인 후 직접 개봉`);
  summary.notable.forEach(item => details.push({ html: `${itemIconHtml(item.key, 'chip-icon')} ${escapeHtml(item.name)} x${item.count}` }));
  if (summary.autoOpenedCount === 0) details.push('💡 강화에서 자동 개봉 시간을 구매하면 자리 비운 동안에도 상자 자동 개봉');

  const list = document.getElementById('awayDetails');
  list.innerHTML = '';
  details.forEach(entry => {
    const li = document.createElement('li');
    if (typeof entry === 'string') li.textContent = entry;
    else { li.innerHTML = entry.html; li.classList.add('with-icon'); }
    list.appendChild(li);
  });
  document.getElementById('awayOverlay').classList.add('show');
  pendingAwayAutoOpened = autoOpened;
}
let pendingAwayAutoOpened = null;
document.getElementById('awayCloseBtn').addEventListener('click', () => {
  document.getElementById('awayOverlay').classList.remove('show');
  // 자리 비운 동안 신화가 나왔다면 팝업을 닫은 뒤 신화 연출을 보여줍니다.
  if (pendingAwayAutoOpened) checkAndTriggerLegendary(pendingAwayAutoOpened.obtained, pendingAwayAutoOpened.pityTriggered);
  pendingAwayAutoOpened = null;
});

// 환생 조건(골드)을 서버 값으로 맞추고 버튼 문구도 갱신
function applyRebirthGoal(goal){
  REBIRTH_GOLD_REQUIRED = goal;
  const text = `${formatGold(goal)}G`;
  document.getElementById('mainRebirthBtn').textContent = `✨ 환생하기! (${text})`;
  document.getElementById('rebirthBtn').textContent = `✨ 환생하기 (${text})`;
}

// 환생 목표 칸 아래: 환생 포인트 안내 (기록모드 전용)
function renderPrestigeHint(prestige){
  const el = document.getElementById('prestigeHint');
  if (!prestige || !prestige.enabled) { el.textContent = ''; return; }
  const mythicText = prestige.mythicBonus > 0 ? ` (신화 ${prestige.mythicBonus}종 +${prestige.mythicBonus}P 포함)` : ' · 신화 1종마다 +1P';
  el.textContent = prestige.pointsOnRebirth > 0
    ? `✨ 지금 환생하면 특성 포인트 +${prestige.pointsOnRebirth}P${mythicText}`
    : `✨ ${formatGold(prestige.nextPointAt - prestige.runGoldEarned)}G 더 벌면 특성 포인트 +1P${mythicText}`;
}

// 0.2초마다 호출: 네트워크 없이 로컬 계산만으로 화면을 그림
function renderTick(){
  const statusText = document.getElementById('statusText');
  const chest = document.getElementById('chest');

  // 충전 로컬 시뮬레이션: 다음 충전 시각이 지났으면 1개씩 늘려줌
  // (자동 개봉은 자리를 비웠을 때만 서버가 하므로, 접속 중에는 늘 충전이 쌓입니다)
  if (cachedCharges < cachedMaxCharges && cachedNextChargeAt) {
    while (cachedNextChargeAt && adjustedNow() >= cachedNextChargeAt && cachedCharges < cachedMaxCharges) {
      cachedCharges++;
      cachedNextChargeAt = new Date(cachedNextChargeAt.getTime() + cachedChargeIntervalMs);
    }
    if (cachedCharges >= cachedMaxCharges) cachedNextChargeAt = null;
  }

  chest.classList.toggle('ready', stockLeft() > 0);
  statusText.classList.toggle('ready', stockLeft() > 0);
  renderTapGauge();

  // 저절로 쌓이는 상자: 다음 충전까지 몇 초 (꽉 찼으면 안내)
  const nextChargeText = document.getElementById('nextChargeText');
  if (cachedCharges >= cachedMaxCharges) {
    nextChargeText.textContent = `저절로 쌓인 상자 가득 (${cachedMaxCharges}개)`;
  } else if (cachedNextChargeAt) {
    const secondsLeft = Math.max(0, Math.ceil((cachedNextChargeAt - adjustedNow()) / 1000));
    nextChargeText.textContent = `${secondsLeft}초 뒤 상자 1개가 저절로 쌓입니다`;
  }

  // 플레이타임 (기록모드 레이스 카드의 큰 타이머도 같은 값)
  if (cachedRunStartedAt) {
    const playSeconds = Math.floor((adjustedNow() - cachedRunStartedAt) / 1000);
    document.getElementById('heroRunTimer').textContent = `⏱ ${formatDuration(Math.max(0, playSeconds))}`;
    document.getElementById('playtimeDisplay').textContent = formatDuration(Math.max(0, playSeconds));
  }

  // 골드는 실시간으로 쌓입니다 (받기 버튼 없이 자동 정산)
  renderGold();
  const boostLeft = boostRemainingMs();
  const rateText = boostLeft > 0
    ? `⚡ 분당 +${formatGold(cachedPerMinuteIncome * cachedBoostMultiplier)}G · 수입 ${cachedBoostMultiplier}배 ${formatDuration(Math.floor(boostLeft / 1000)).slice(3)} 남음`
    : `💰 분당 +${formatGold(cachedPerMinuteIncome)}G 자동으로 쌓이는 중`;
  let breakdownText = '';
  if (cachedIncome) {
    const parts = [`기본 ${formatGold(cachedIncome.baseIncome)}`, `아이템 ${formatGold(cachedIncome.itemIncome)}`];
    const bonuses = [];
    if (cachedIncome.upgradeBonusPercent > 0) bonuses.push(`강화 +${cachedIncome.upgradeBonusPercent}%`);
    if (cachedIncome.prestigeBonusPercent > 0) bonuses.push(`환생 +${cachedIncome.prestigeBonusPercent}%`);
    if (cachedIncome.mythicBonusPercent > 0) bonuses.push(`신화 +${cachedIncome.mythicBonusPercent}%`);
    breakdownText = `${parts.join(' + ')}${bonuses.length ? ` · ${bonuses.join(' · ')}` : ''}`;
  }
  document.querySelectorAll('[data-income="pending"]').forEach(el => { el.textContent = rateText; });
  document.getElementById('goldRate').textContent = boostLeft > 0
    ? `⚡ 분당 +${formatGold(cachedPerMinuteIncome * cachedBoostMultiplier)}G (2배)`
    : `분당 +${formatGold(cachedPerMinuteIncome)}G`;
  document.querySelectorAll('[data-income="rate"]').forEach(el => { el.textContent = breakdownText; });

  // 환생 목표 진행바
  const goldNow = liveGold();
  const pct = Math.min(100, (goldNow / REBIRTH_GOLD_REQUIRED) * 100);
  document.getElementById('rebirthGoalText').textContent = `${formatGold(goldNow)} / ${formatGold(REBIRTH_GOLD_REQUIRED)}G`;
  document.getElementById('rebirthGoalBar').style.width = `${pct}%`;

  const goalBox = document.getElementById('rebirthGoalBox');
  const goalReady = goldNow >= REBIRTH_GOLD_REQUIRED;
  goalBox.classList.toggle('ready', goalReady);
  const mainRebirthBtn = document.getElementById('mainRebirthBtn');
  mainRebirthBtn.disabled = !goalReady;
  mainRebirthBtn.classList.toggle('hidden', !goalReady); // 환생 가능할 때만 버튼 노출

  const rebirthProgressText = document.getElementById('rebirthProgressText');
  rebirthProgressText.textContent = `${formatGold(goldNow)} / ${formatGold(REBIRTH_GOLD_REQUIRED)}G`;
  const rebirthBtn = document.getElementById('rebirthBtn');
  rebirthBtn.disabled = !goalReady;
  rebirthBtn.classList.toggle('hidden', !goalReady);

  clampBuyBoxQty();
  if (!upgradeScreen.classList.contains('hidden')) {
    updateUpgradeAffordability();
    renderAutoOpenTimer();
  }
  renderGoldenBox();
  renderSeasonCountdown();
  renderSkillTimers();
}

// 골드 상자 가격은 수입에 따라 바뀌므로 서버가 알려준 기준값으로 계산합니다 (상태 조회 때마다 갱신)
// 여러 개를 사면 하나씩 산 것처럼 상자마다 가격이 조금씩 올라갑니다 (서버와 같은 계산)
let cachedBoxPrice = 75;
let cachedBoxPricing = null;

function boxPriceAt(k){
  const p = cachedBoxPricing;
  if (!p) return cachedBoxPrice;
  // 서버(game/logic.js getBoxPrice)와 같은 공식: 최소 가격 × (수입 ÷ 기준 수입)^지수
  const scaled = p.minPrice * Math.pow(Math.max(0, p.income + k * p.step) / p.refIncome, p.exponent);
  const base = Math.max(p.minPrice, Math.floor(scaled));
  return Math.max(1, Math.floor(base * (100 - p.discountPercent) / 100));
}

function boxPurchaseCost(quantity){
  let total = 0;
  for (let k = 0; k < quantity; k++) total += boxPriceAt(k);
  return total;
}
const MAX_GOLD_BOX_PURCHASE = 2000; // 서버의 MAX_GOLD_BOX_PURCHASE와 반드시 일치시켜야 함

function getMaxBuyableQty(){
  const gold = liveGold();
  let total = 0;
  for (let k = 0; k < MAX_GOLD_BOX_PURCHASE; k++) {
    total += boxPriceAt(k);
    if (total > gold) return k;
  }
  return MAX_GOLD_BOX_PURCHASE;
}

function clampBuyBoxQty(){
  const input = document.getElementById('buyBoxQty');
  const max = getMaxBuyableQty();
  let value = parseInt(input.value, 10);
  if (isNaN(value) || value < 1) value = 1;
  if (value > max) value = max;
  input.value = max === 0 ? 0 : value;

  const cost = boxPurchaseCost(Math.max(0, value));
  document.getElementById('buyBoxCostText').textContent =
    `총 ${formatGold(cost)}G · 최대 ${max}개 (개당 ${formatGold(boxPriceAt(0))}G~)`;

  document.getElementById('buyBoxBtn').disabled = max === 0 || value < 1 || isOpening;
  document.getElementById('maxBuyQtyBtn').disabled = max === 0;
}

document.getElementById('buyBoxQty').addEventListener('input', clampBuyBoxQty);

document.getElementById('maxBuyQtyBtn').addEventListener('click', () => {
  document.getElementById('buyBoxQty').value = getMaxBuyableQty();
  clampBuyBoxQty();
});

document.getElementById('buyBoxBtn').addEventListener('click', async function(){
  if (isOpening) return;
  const quantity = parseInt(document.getElementById('buyBoxQty').value, 10);
  if (!quantity || quantity < 1) return;
  // 최대 개수로 사는 경우: 그 사이 가격이 조금 올라도 서버가 살 수 있는 만큼으로 맞춰서 삽니다.
  const upTo = quantity >= getMaxBuyableQty();

  isOpening = true;
  this.disabled = true;
  const originalText = this.textContent;
  this.textContent = '구매 중...';

  try {
    const res = await authFetch('/api/box/buy-boxes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ quantity, upTo }),
    });
    const data = await res.json();

    if (!res.ok){
      showToast(data.message, true);
      return;
    }
    if (data.quantity < quantity) showToast(`가격이 올라 ${data.quantity}개만 구매했습니다`);

    setGold(data.totalTreasure);
    playChestOpen(data.obtained);
    showOpenResult(`💰 ${data.quantity}개 구매 오픈`, data.obtained);

    updatePityUI(data.mythicPity, data.mythicPityLimit);
    checkAndTriggerLegendary(data.obtained, data.mythicPityTriggered);
    if (data.autoOpened) checkAndTriggerLegendary(data.autoOpened.obtained, data.autoOpened.pityTriggered);
    clampBuyBoxQty();
    refreshStatus();
  } catch (err) {
    // 네트워크 실패 시 별도 처리 없이 다음 시도에 맡김
  } finally {
    isOpening = false;
    this.textContent = originalText;
    clampBuyBoxQty();
  }
});

// -------------------------------
// 전설 아이템 이펙트
// -------------------------------
function triggerLegendaryEffect(){
  const flash = document.getElementById('legendaryFlash');
  flash.classList.remove('play');
  void flash.offsetWidth; // 리플로우 강제 (같은 애니메이션 다시 재생하려고)
  flash.classList.add('play');

  const resultBox = document.getElementById('resultBox');
  resultBox.classList.remove('legendary-glow');
  void resultBox.offsetWidth;
  resultBox.classList.add('legendary-glow');
  setTimeout(() => resultBox.classList.remove('legendary-glow'), 2600);

  const wrap = document.querySelector('.chest-wrap');
  for (let i = 0; i < 6; i++) {
    const sparkle = document.createElement('div');
    sparkle.className = 'legendary-sparkle';
    sparkle.textContent = '✨';
    sparkle.style.left = `${40 + Math.random() * 60}px`;
    sparkle.style.top = `${20 + Math.random() * 40}px`;
    sparkle.style.animationDelay = `${Math.random() * 0.3}s`;
    wrap.appendChild(sparkle);
    setTimeout(() => sparkle.remove(), 1600);
  }
}

// -------------------------------
// 신화 이벤트 화면 (상자에서 신화가 나왔을 때만 풀스크린으로 등장)
// -------------------------------
// 신화 천장 표시 갱신: 남은 개수, 진행바, 확정 임박 시 강조
function updatePityUI(pity, limit){
  if (typeof pity !== 'number' || !limit) return;
  // 자리 비운 동안 자동 개봉 중에 별의 파편을 얻으면 천장이 줄어서 진행도가 천장을 넘을 수 있습니다.
  // 이때도 다음 상자는 신화 확정이므로, 표시는 천장에 맞춰 보여줍니다.
  const shownPity = Math.min(pity, limit);
  const remaining = limit - pity; // 이 개수만큼 더 열면(=마지막 상자가) 신화 확정 (0 이하면 다음 상자 확정)
  document.getElementById('pityText').textContent = `${shownPity.toLocaleString()} / ${limit.toLocaleString()}`;
  document.getElementById('pityBarFill').style.width = `${Math.min(100, (shownPity / limit) * 100)}%`;
  const box = document.getElementById('pityBox');
  const hint = document.getElementById('pityHint');
  const imminent = remaining <= 1;
  box.classList.toggle('imminent', imminent);
  const reductionText = cachedPityReduction > 0 ? ` · ✨ 효과로 천장 -${cachedPityReduction.toLocaleString()}` : '';
  hint.textContent = imminent ? '🔥 다음 상자 확정!' : `${remaining.toLocaleString()}개 남음`;
  hint.title = reductionText ? reductionText.replace(/^ · /, '') : '';
}

// -------------------------------
// 신화 획득 팝업: 2초쯤 떴다가 사라지는 작은 창에 3칸씩 줄줄이 (누르면 바로 닫힘)
// 짧은 시간에 여러 번 얻으면 하나로 모아서 보여줍니다.
// -------------------------------
const MYTHIC_POPUP_MS = 2200;
let mythicPopupTimer = null;
let mythicPopupItems = [];
let mythicPopupPity = false;

let mythicPopupAddTimers = [];
function showMythicPopup(mythics, pityTriggered, title){
  // 이미 떠 있으면 합쳐서 다시 그림 (같은 신화는 개수만 더함)
  for (const m of mythics) {
    const same = mythicPopupItems.find(x => x.key === m.key);
    if (same) same.count += m.count || 1;
    else mythicPopupItems.push({ ...m, count: m.count || 1 });
  }
  mythicPopupPity = mythicPopupPity || Boolean(pityTriggered);
  const total = mythicPopupItems.reduce((sum, m) => sum + m.count, 0);
  document.getElementById('mythicPopupTitle').textContent = title
    || `${mythicPopupPity ? '✦ 천장 달성! ' : '✦ '}신화 ${total}개 획득! ✦`;
  // 하나씩 차례로 튀어나오게 (많으면 최대 1.2초 안에 모두 등장)
  // 카드를 등장 순서에 맞춰 실제로 하나씩 넣습니다. 한 번에 다 넣으면 아이콘 20개를 첫 프레임에
  // 몰아서 그리느라 팝업이 뜨는 순간 0.4초가량 멈췄습니다.
  const grid = document.getElementById('mythicPopupGrid');
  const stepMs = Math.min(120, 1200 / Math.max(1, mythicPopupItems.length));
  mythicPopupAddTimers.forEach(clearTimeout);
  mythicPopupAddTimers = [];
  grid.innerHTML = '';
  mythicPopupItems.forEach((m, i) => {
    const add = () => {
      grid.insertAdjacentHTML('beforeend', `
      <div class="mythic-popup-item theme-${escapeHtml(m.theme || 'galaxy')} tier-${Number(m.tier) || 1}" title="${escapeHtml(m.effectText || '')}">
        ${itemIconHtml(m.key, 'mythic-popup-icon', false, 'eager')}
        <span class="mythic-popup-name">${escapeHtml(m.name)}${m.count > 1 ? ` x${m.count}` : ''}</span>
      </div>`);
      // 카드 자리에서 그 신화의 테마 연출 (많이 나오면 앞의 6개만)
      if (window.FX && i < 6) {
        const c = FX.centerOf(grid.lastElementChild);
        if (c) FX.mythicAt(c.x, c.y, m.theme, Number(m.tier) || 1);
      }
    };
    if (i === 0) add();
    else mythicPopupAddTimers.push(setTimeout(add, Math.round(i * stepMs)));
  });
  const popup = document.getElementById('mythicPopup');
  popup.classList.remove('show');
  void popup.offsetWidth; // 애니메이션 다시 재생
  popup.classList.add('show');
  if (window.FX) FX.vibrate('mythic');
  clearTimeout(mythicPopupTimer);
  // 많이 나오면 조금 더 오래 보여줍니다 (최대 +3초)
  mythicPopupTimer = setTimeout(hideMythicPopup, MYTHIC_POPUP_MS + Math.min(3000, (mythicPopupItems.length - 1) * 250));
}
function hideMythicPopup(){
  if (document.getElementById('mythicPopup').classList.contains('show')) setTimeout(maybeAskRating, 900);
  clearTimeout(mythicPopupTimer);
  mythicPopupAddTimers.forEach(clearTimeout);
  mythicPopupAddTimers = [];
  document.getElementById('mythicPopup').classList.remove('show');
  mythicPopupItems = [];
  mythicPopupPity = false;
}
document.getElementById('mythicPopup').addEventListener('click', hideMythicPopup);

function checkAndTriggerLegendary(items, pityTriggered){
  // items: 단일 아이템 객체 또는 아이템 배열 둘 다 받을 수 있게
  const list = (Array.isArray(items) ? items : [items]).filter(Boolean);
  const mythics = list.filter(item => item.rarity === 'mythic');

  if (mythics.length > 0) {
    showMythicPopup(mythics, pityTriggered);
  } else if (list.some(item => item.rarity === 'legendary')) {
    triggerLegendaryEffect();
  }
}

// 여러 개를 연 결과: 가장 높은 등급의 아이템만 보여줍니다. (같은 등급이 여러 종류면 그것만 전부)
function showOpenResult(title, obtained){
  const list = obtained || [];
  const top = RARITY_ORDER_UI.find(r => list.some(o => o.rarity === r));
  const best = list.filter(o => o.rarity === top);
  const rarityBadge = document.getElementById('rarityBadge');
  rarityBadge.textContent = top ? `최고 등급 · ${RARITY_LABEL[top]}` : '';
  rarityBadge.className = `rarity-badge ${top || ''}`;
  setResultIcon(best.length === 1 ? best[0].key : null);
  document.getElementById('treasureName').textContent = title;
  document.getElementById('treasureDetail').innerHTML = obtainedChipsHtml(best);
  document.getElementById('resultBox').style.display = 'block';
}

const RARITY_LABEL = { common: '일반', rare: '희귀', epic: '영웅', legendary: '전설', mythic: '신화' };

// -------------------------------
// 두드리기 (접속 중 직접 하는 플레이, routes/box.js POST /tap)
// - 쌓인 상자가 있으면 두드릴 때마다 1개씩 열리고, 없으면 게이지가 차서 tapsPerBox번마다 1개가 열립니다.
// - 두드린 횟수를 모아서 짧은 간격으로 서버에 보냅니다. 화면은 먼저 반응하고(게이지·흔들림), 결과는 서버 응답으로 보여줌
// -------------------------------
let cachedTapProgress = 0;
let cachedTapsPerBox = 20;
let pendingTaps = 0;
let pendingStockTaps = 0;   // 아직 안 보낸 두드리기 중 쌓인 상자를 연 횟수
let inflightStockTaps = 0;  // 보냈지만 응답을 기다리는 두드리기 중 쌓인 상자를 연 횟수
let tapInFlight = false;
// 게이지 두드리기 속도 제한 (서버와 같은 토큰 통: 초당 tapRate번, 쉬었다 오면 tapBurst번까지). 넘친 두드리기는 흔들림만
let cachedTapRate = 6;
let cachedTapBurst = 24;
let tapTokens = 24;
let tapTokensAt = 0;
// 화면에 보이는 쌓인 상자 수 = 서버가 알려준 수 - 응답 기다리는 것 - 아직 안 보낸 것
function stockLeft(){ return Math.max(0, cachedCharges - inflightStockTaps - pendingStockTaps); }
let tapFlushTimer = null;
const TAP_FLUSH_MS = 280;

// 피버 타임 (game/tapfever.js): 게이지로 상자 max개를 열면 잠깐 2배 빠르게
let feverInfo = { gauge: 0, max: 8, active: false, endsAt: 0 };
let cachedTapsPerBoxNormal = 20;
let feverTimer = null;
function applyFever(f){
  if (!f || typeof f !== 'object') return;
  const endsAt = f.active ? Date.now() + (Number(f.endsInMs) || 0) : 0;
  feverInfo = { gauge: Number(f.gauge) || 0, max: Number(f.max) || 8, active: Boolean(f.active), endsAt };
  clearTimeout(feverTimer);
  if (feverInfo.active) feverTimer = setTimeout(endFeverLocally, Math.max(0, endsAt - Date.now()) + 50);
  if (f.started) celebrateFever(f.durationMs);
}
// 화면 시계로 피버가 끝나면 원래 칸 수로 (서버도 같은 시각에 끝남)
function endFeverLocally(){
  feverInfo.active = false;
  cachedTapsPerBox = cachedTapsPerBoxNormal;
  if (cachedTapProgress >= cachedTapsPerBox) cachedTapProgress = 0;
  renderTapGauge();
}
function celebrateFever(ms){
  const chest = document.getElementById('chest');
  if (window.FX) {
    FX.sound('fever'); FX.vibrate([30, 30, 60]);
    const c = FX.centerOf(chest);
    if (c) {
      FX.burst(c.x, c.y, { ...FX.RARITY_FX.legendary, colors: ['#ff9d3c', '#ffd36b', '#ff5e3a'] }, 40);
      FX.flash('rgba(255,140,60,.55)', 0.5);
      FX.floatText('피버 타임!', c.x, c.y - 70, 'fever');
    }
  }
  showToast(`피버 타임! ${Math.round((ms || 20000) / 1000)}초 동안 2배 빠르게 열립니다`);
}
// 대박 상자: 두드려서 연 상자가 한 번에 여러 개로 (game/tapfever.js rollJackpots)
function celebrateJackpot(count, boxes){
  if (!window.FX) return;
  const c = FX.centerOf(document.getElementById('chest'));
  FX.sound('success'); FX.sound('coin'); FX.vibrate([20, 30, 40]);
  if (!c) return;
  FX.burst(c.x, c.y - 10, { ...FX.RARITY_FX.legendary, colors: ['#ffe28c', '#ffd36b', '#fff6d0', '#e3b23c'] }, 46);
  FX.floatText(count > 1 ? `대박 ×${count}` : `대박! 상자 ${boxes}개`, c.x, c.y - 90, 'jackpot');
}
function applyTapInfo(data){
  if (typeof data.tapsPerBoxNormal === 'number') cachedTapsPerBoxNormal = data.tapsPerBoxNormal;
  applyFever(data.fever);
  if (typeof data.tapsPerBox === 'number') cachedTapsPerBox = data.tapsPerBox;
  if (typeof data.tapRate === 'number') cachedTapRate = data.tapRate;
  if (typeof data.tapBurst === 'number') cachedTapBurst = data.tapBurst;
  if (typeof data.tapProgress === 'number') cachedTapProgress = (data.tapProgress + (pendingTaps - pendingStockTaps)) % cachedTapsPerBox;
}

let lastChestTapAt = 0;
// 두드린 간격 기록 (서버 매크로 감지용, game/tapguard.js). 2초 넘게 쉰 간격은 빼고 셈
let tapIntervals = [];
let lastTapPerf = 0;
function tapIntervalStats(){
  const list = tapIntervals.filter(v => v > 0 && v < 2000);
  tapIntervals = [];
  if (list.length < 2) return { n: list.length, mean: 0, sd: null };
  const mean = list.reduce((a, b) => a + b, 0) / list.length;
  const sd = Math.sqrt(list.reduce((a, b) => a + (b - mean) ** 2, 0) / list.length);
  return { n: list.length, mean: Math.round(mean), sd: Math.round(sd * 10) / 10 };
}
// 매크로로 보여 되돌렸을 때 경고
function showTapWarning(w){
  if (!w) return;
  askConfirm({
    title: '⚠️ 비정상적인 두드리기 감지',
    text: `자동 클릭·매크로로 보이는 두드리기가 감지되어, 최근 ${w.minutes}분 동안 두드리기로 얻은 상자 ${formatGold(w.boxes)}개를 되돌렸습니다.\n손으로 직접 두드려 주십시오. 계속되면 이용이 제한될 수 있습니다.`,
    ok: '확인', cancel: null,
  });
  refreshStatus();
}
function onChestTap(e){
  if (e) e.preventDefault();
  lastChestTapAt = Date.now();
  const tperf = performance.now();
  if (lastTapPerf) tapIntervals.push(tperf - lastTapPerf);
  lastTapPerf = tperf;
  if (tapIntervals.length > 200) tapIntervals.shift();
  const chest = document.getElementById('chest');
  // 흔들림은 매번 처음부터
  chest.classList.remove('bump');
  void chest.offsetWidth;
  chest.classList.add('bump');
  if (window.FX) { FX.sound('tap'); FX.vibrate('tap'); }
  hideTapCoach();
  if (stockLeft() > 0) {
    pendingStockTaps++;
  } else {
    const now = Date.now();
    tapTokens = Math.min(cachedTapBurst, tapTokens + (now - tapTokensAt) / 1000 * cachedTapRate);
    tapTokensAt = now;
    if (tapTokens < 1) return; // 너무 빠름: 흔들림만 (서버도 세지 않음)
    tapTokens -= 1;
    cachedTapProgress++;
    if (cachedTapProgress >= cachedTapsPerBox) cachedTapProgress = 0;
  }
  pendingTaps++;
  renderTapGauge();
  if (!tapFlushTimer) tapFlushTimer = setTimeout(flushTaps, TAP_FLUSH_MS);
}

async function flushTaps(){
  tapFlushTimer = null;
  if (tapInFlight || pendingTaps === 0) return;
  const taps = pendingTaps;
  pendingTaps = 0;
  inflightStockTaps = pendingStockTaps;
  pendingStockTaps = 0;
  tapInFlight = true;
  try {
    const res = await authFetch('/api/box/tap', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ taps, iv: tapIntervalStats() }),
    });
    const data = await res.json();
    if (!res.ok) { inflightStockTaps = 0; refreshStatus(); return; }
    if (data.tapWarning) { inflightStockTaps = 0; pendingTaps = 0; pendingStockTaps = 0; showTapWarning(data.tapWarning); return; }
    syncServerTime(data.serverTime);
    applyChargeInfo(data);   // 서버 수에는 이번에 보낸 두드리기가 이미 빠져 있음
    inflightStockTaps = 0;
    applyTapInfo(data);
    setGold(data.totalTreasure);
    if (data.quantity > 0) {
      bumpQuestLocal({ boxes: data.quantity });
      playChestOpen(data.obtained);
      spawnTapPops(data.obtained);
      if (data.jackpots > 0) celebrateJackpot(data.jackpots, data.jackpotBoxes);
      showOpenResult(data.jackpots > 0 ? `대박! 상자 ${data.quantity}개` : data.quantity > 1 ? `상자 ${data.quantity}개` : '상자 1개', data.obtained);
      updatePityUI(data.mythicPity, data.mythicPityLimit);
      checkAndTriggerLegendary(data.obtained, data.mythicPityTriggered);
      markFirstOpen();
    }
    handleAutoEvents(data);
    renderTick();
  } catch (err) {
    // 연결이 끊기면 보낸 두드리기는 버리고 상태를 다시 맞춥니다
    inflightStockTaps = 0;
    refreshStatus();
  } finally {
    tapInFlight = false;
    if (pendingTaps > 0 && !tapFlushTimer) tapFlushTimer = setTimeout(flushTaps, TAP_FLUSH_MS);
  }
}

// 얻은 아이템이 상자 위로 떠오릅니다 (높은 등급 먼저, 최대 3개)
function spawnTapPops(obtained){
  const layer = document.getElementById('tapPops');
  const list = [...(obtained || [])].sort((a, b) => RARITY_ORDER_UI.indexOf(a.rarity) - RARITY_ORDER_UI.indexOf(b.rarity)).slice(0, 3);
  list.forEach((o, i) => {
    const el = document.createElement('div');
    el.className = `tap-pop ${o.rarity}`;
    // 빠르게 두드려 여러 번 떠올라도 겹치지 않게 좌우로 흩뿌림
    el.style.setProperty('--dx', `${(i - (list.length - 1) / 2) * 70 + (Math.random() * 120 - 60)}px`);
    el.style.animationDelay = `${i * 70}ms`;
    const src = window.GameIcons ? GameIcons.itemArtSrc(o.key) : '';
    el.innerHTML = `${src ? `<img src="${src}" alt="">` : ''}<span>${escapeHtml(o.name)}${o.count > 1 ? ` ×${o.count}` : ''}</span>`;
    layer.appendChild(el);
    setTimeout(() => el.remove(), 1500 + i * 70);
  });
  while (layer.children.length > 9) layer.firstChild.remove();
}

// 두드리기 게이지 · 안내 문구
function renderTapGauge(){
  const stock = stockLeft();
  const fill = document.getElementById('tapGaugeFill');
  const text = document.getElementById('statusText');
  const gauge = document.getElementById('tapGauge');
  gauge.classList.toggle('stock', stock > 0);
  if (stock > 0) {
    fill.style.width = '100%';
    text.textContent = `쌓인 상자 ${stock}개 · 두드릴 때마다 1개`;
  } else {
    fill.style.width = `${(cachedTapProgress / cachedTapsPerBox) * 100}%`;
    text.textContent = feverInfo.active
      ? `피버! ${cachedTapProgress} / ${cachedTapsPerBox} · ${Math.max(0, Math.ceil((feverInfo.endsAt - Date.now()) / 1000))}초`
      : `두드려서 열기 ${cachedTapProgress} / ${cachedTapsPerBox}`;
  }
  // 피버 칸: 두드려서 연 상자 수 (쌓인 상자를 열 때는 숨김)
  gauge.classList.toggle('fever', feverInfo.active && stock === 0);
  document.getElementById('chest').classList.toggle('fever', feverInfo.active && stock === 0);
  const pips = document.getElementById('feverPips');
  pips.classList.toggle('hidden', stock > 0 || feverInfo.active);
  if (pips.children.length !== feverInfo.max) pips.innerHTML = '<i></i>'.repeat(feverInfo.max);
  [...pips.children].forEach((el, i) => el.classList.toggle('on', i < feverInfo.gauge));
  const openAllBtn = document.getElementById('openAllBtn');
  openAllBtn.classList.toggle('hidden', stock < 1);
  renderBoxRoomBtn(stock);
  if (stock >= 1) openAllBtn.textContent = `${formatGold(stock)}개 모두 열기`;
}

// 쌓인 상자 모두 열기 (오래 비웠다 오면 상자가 많이 쌓여 있을 때)
async function openAllCharges(){
  if (cachedCharges < 1 || isOpening) return;
  isOpening = true;
  const btn = document.getElementById('openAllBtn');
  btn.disabled = true;
  const chest = document.getElementById('chest');
  chest.classList.add('shaking');
  try {
    await flushTaps();
    const res = await authFetch('/api/box/open-all', { method: 'POST' });
    const data = await res.json();
    if (!res.ok){ refreshStatus(); return; }
    syncServerTime(data.serverTime);
    applyChargeInfo(data);
    setGold(data.totalTreasure);
    playChestOpen(data.obtained);
    spawnTapPops(data.obtained);
    showOpenResult(`상자 ${data.quantity}개`, data.obtained);
    bumpQuestLocal({ boxes: data.quantity });
    updatePityUI(data.mythicPity, data.mythicPityLimit);
    checkAndTriggerLegendary(data.obtained, data.mythicPityTriggered);
    markFirstOpen();
    renderTick();
    refreshStatus();
  } catch (err) {
    refreshStatus();
  } finally {
    isOpening = false;
    btn.disabled = false;
    chest.classList.remove('shaking');
  }
}

document.getElementById('chest').addEventListener('pointerdown', onChestTap);
// 키보드(Enter·Space)로도 두드리기
document.getElementById('chest').tabIndex = 0;
document.getElementById('chest').addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') onChestTap(e); });
document.getElementById('openAllBtn').addEventListener('click', openAllCharges);

// -------------------------------
// 홈 바로가기 (출석 · 오늘의 신화 · 상자 구매 · 미션) 와 기록 레이스 설명 창
// -------------------------------
const HOME_SHEETS = { mythicInfoOverlay: 'mythicInfoCloseBtn', buyBoxOverlay: 'buyBoxCloseBtn', missionOverlay: 'missionCloseBtn', raceInfoOverlay: 'raceInfoCloseBtn' };
for (const [overlayId, closeId] of Object.entries(HOME_SHEETS)) {
  document.getElementById(closeId).addEventListener('click', () => {
    document.getElementById(overlayId).classList.remove('show');
    if (overlayId === 'missionOverlay') homeMissionsOpen = false;
  });
}
document.getElementById('openAttendBtn').addEventListener('click', () => { settingsOverlay.classList.remove('show'); openAttendance(); });
document.getElementById('qMythicBtn').addEventListener('click', () => document.getElementById('mythicInfoOverlay').classList.add('show'));
document.getElementById('qBuyBtn').addEventListener('click', () => document.getElementById('buyBoxOverlay').classList.add('show'));
document.getElementById('qMissionBtn').addEventListener('click', () => {
  homeMissionsOpen = true;
  document.getElementById('achievementResult').style.display = 'none';
  renderAchievements();
  document.getElementById('missionOverlay').classList.add('show');
});
document.getElementById('raceInfoBtn').addEventListener('click', () => document.getElementById('raceInfoOverlay').classList.add('show'));
// 화면으로 돌아오면 바로 동기화 (자리 비운 동안 자동 개봉된 것 보여주기)
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && document.body.classList.contains('in-game')) refreshStatus();
});

// -------------------------------
// 주간 이벤트 (game/events.js): 열려 있으면 홈에 한 줄 + 남은 시간, 아니면 "오늘의 신화" 창에 다음 이벤트 안내
// -------------------------------
let cachedEvent = null;
function applyEvent(ev){
  cachedEvent = ev;
  renderEventBar();
  const next = document.getElementById('eventNext');
  if (ev.active) next.textContent = `${ev.name} 진행 중 · ${ev.desc}`;
  else {
    const d = new Date(ev.startsAt);
    next.textContent = `이번 주말 이벤트: ${ev.name} · ${d.getMonth() + 1}/${d.getDate()}(금) 오후 6시 시작`;
  }
}
function renderEventBar(){
  const ev = cachedEvent;
  const bar = document.getElementById('eventBar');
  const on = Boolean(ev && ev.active && new Date(ev.endsAt) > adjustedNow());
  bar.classList.toggle('hidden', !on);
  if (!on) return;
  document.getElementById('eventName').textContent = `${ev.name}`;
  document.getElementById('eventTime').textContent = `${formatRemaining(new Date(ev.endsAt) - adjustedNow())} 남음`;
}
document.getElementById('eventBar').addEventListener('click', () => {
  if (!cachedEvent) return;
  askConfirm({ title: `${cachedEvent.emoji} ${cachedEvent.name}`, text: `${cachedEvent.desc}\n매주 금요일 오후 6시부터 일요일 밤 12시까지 열립니다. 주마다 다른 이벤트가 돌아옵니다.`, ok: '확인', cancel: null });
});
setInterval(() => { if (cachedEvent && cachedEvent.active) renderEventBar(); }, 30000);

// 처음 하는 사람: 상자 위에 "두드려 보십시오" 안내 (첫 상자를 열면 사라짐)
function tapCoachKey(){ return `boxGameTapCoach:${currentUser && currentUser.id}`; }
function tapCoachDone(){ try { return Boolean(localStorage.getItem(tapCoachKey())); } catch (e) { return true; } }
function showTapCoachIfNew(){ document.getElementById('tapCoach').classList.toggle('hidden', tapCoachDone()); }
function hideTapCoach(){ document.getElementById('tapCoach').classList.add('hidden'); }
function markFirstOpen(){
  if (tapCoachDone()) return;
  try { localStorage.setItem(tapCoachKey(), '1'); } catch (e) { /* 무시 */ }
  setTimeout(() => showToast('아이템이 매분 골드를 벌어 줍니다. 골드로 강화하고 상자를 더 살 수 있습니다.'), 900);
}

// -------------------------------
// 환생 / 초심으로 돌아가기
// -------------------------------
async function performRebirth(btnEl){
  btnEl.disabled = true;
  try {
    const res = await authFetch('/api/box/rebirth', { method: 'POST' });
    const data = await res.json();

    if (!res.ok) {
      showToast(data.message, true);
    } else {
      const vsBest = data.previousBestMs == null
        ? '🏁 이번 시즌 첫 기록!'
        : data.isNewBest
          ? `🏆 시즌 최고 기록 경신! (${formatDuration(Math.floor((data.previousBestMs - data.durationMs) / 1000))} 단축)`
          : `최고 기록보다 ${formatDuration(Math.floor((data.durationMs - data.previousBestMs) / 1000))} 느림`;
      const recordText = `기록: ${formatDuration(Math.floor(data.durationMs / 1000))} · ${vsBest} · 환생 포인트 +${data.prestigeGained} (보유 ${data.prestigePoints}개 → 강화의 환생 상점에서 특성 구매 시 다음 판이 더 빨라집니다)`;
      const msg = `✨ ${data.rebirthNumber}번째 환생! ${recordText}`;
      showToast(msg);
      cachedRunStartedAt = new Date(data.runStartedAt);
      cachedRebirthCount = data.rebirthNumber;
      document.getElementById('rebirthCount').textContent = cachedRebirthCount;
      setGold(data.totalTreasure);
    }
    if (!collectionScreen.classList.contains('hidden')) await loadCollection(false, false);
    await refreshStatus();
  } finally {
    btnEl.disabled = false;
  }
}
document.getElementById('rebirthBtn').addEventListener('click', function(){ performRebirth(this); });
document.getElementById('mainRebirthBtn').addEventListener('click', function(){ performRebirth(this); });

document.getElementById('resetRunBtn').addEventListener('click', async function(){
  const confirmed = await askConfirm({
    title: '🔄 초심으로 돌아가기',
    text: '골드·아이템·강화·자동화가 모두 사라지고 2,000G부터 다시 시작합니다.\n이번 판은 기록되지 않고, 가진 환생 포인트는 그대로 남습니다.',
    ok: '처음부터', danger: true,
  });
  if (!confirmed) return;

  this.disabled = true;
  try {
    const res = await authFetch('/api/box/reset-run', { method: 'POST' });
    const data = await res.json();
    if (!res.ok) { showToast(data.message, true); return; }

    cachedRunStartedAt = new Date(data.runStartedAt);
    setGold(data.totalTreasure);
    document.getElementById('resultBox').style.display = 'none';
    renderTick();
    await refreshStatus();
  } finally {
    this.disabled = false;
  }
});

// -------------------------------
// 도감 화면
// -------------------------------
document.getElementById('openCollectionBtn').addEventListener('click', async () => {
  gameScreen.classList.add('hidden');
  collectionScreen.classList.remove('hidden');
  document.getElementById('craftResult').style.display = 'none';
  showBagTab(); // 열 때마다 기본 화면은 가방
  await loadCollection();
});


async function loadCollection(showLoadingText = true){
  const collectionGrid = document.getElementById('collectionGrid');
  const runGrid = document.getElementById('runInventoryGrid');
  if (showLoadingText) {
    collectionGrid.innerHTML = '<p style="color:var(--ink-dim); font-size:13px;">불러오는 중...</p>';
    runGrid.innerHTML = '';
  }

  try {
    const res = await authFetch('/api/box/collection');
    const data = await res.json();
    if (!res.ok) return;

    if (data.mode && data.mode !== currentMode) applyModeUI(data.mode);
    applyIncome(data.income);
    setGold(data.totalTreasure, data.income && data.income.lastCollectedAt);
    renderCollectorRank(data.collectorRank);
    if (data.itemEffects) renderItemEffects(data.itemEffects);
    renderTick();

    // ── 도감(수집모드): 일반~전설 발견 기록 (신화 100종은 loadCodex가 위쪽에 따로 그림) ──
    collectionGrid.innerHTML = '';
    data.collection.filter(item => item.rarity !== 'mythic').forEach(item => {
      const card = document.createElement('div');
      card.className = `item-card ${item.rarity} ${item.obtained ? '' : 'locked'}`;
      card.title = item.obtained
        ? (item.firstDiscoveredAt ? `${item.flavor} (${new Date(item.firstDiscoveredAt).toLocaleDateString()} 발견)` : item.flavor)
        : '아직 발견하지 못한 아이템입니다';

      card.innerHTML = `
        ${itemIconHtml(item.key, 'item-icon', !item.obtained)}
        <div class="item-name">${item.obtained ? item.name : '???'}</div>
        ${item.obtained ? `
          <div class="item-stars">${renderStars(item.stars, item.maxStars)}</div>
          <div class="item-next-star">${item.nextStarAt ? `다음 ★ ${item.count}/${item.nextStarAt}` : '★ 최대'}</div>
          ${item.effect ? `<div class="item-effect">1개당 ${escapeHtml(item.effect.per)}<br>최대 ${escapeHtml(item.effect.max.replace(/^.*?([+-][^ ]+)$/, '$1'))} (${item.effect.maxCount}개)</div>` : ''}
        ` : ''}
      `;
      collectionGrid.appendChild(card);
    });

    // ── 가방: 게임 인벤토리처럼 아이콘 칸만 (이름·설명은 칸을 누르면 툴팁으로) ──
    // 모든 아이템을 항상 같은 순서·같은 칸에 둡니다. (0개가 돼도 칸이 사라지지 않아 위치가 바뀌지 않음)
    bagItems = new Map(data.collection.map(item => [item.key, item]));
    // 신화는 가진 것만 보여 줍니다. 못 모은 신화(회색 점선 칸)는 "오늘 신화" · 도감에서 봅니다 (2026-12-15 사용자 요청)
    const bagList = data.collection.filter(item => item.rarity !== 'mythic' || item.count > 0);
    const mythicsMissing = data.collection.some(item => item.rarity === 'mythic' && item.count === 0);
    runGrid.innerHTML = bagList.map(item => {
      const known = item.obtained || item.count > 0; // 한 번도 발견 못 한 아이템은 가립니다
      const canCraft = item.count >= CRAFT_COST && isCraftable(item) && !item.locked;
      const cls = [
        'inv-slot', item.rarity,
        item.count === 0 ? 'is-empty' : '',
        item.locked && isCraftable(item) ? 'is-locked' : '',
        canCraft ? 'can-craft' : '',
        item.key === openTipKey ? 'selected' : '',
      ].join(' ');
      return `<button class="${cls}" data-slot="${item.key}" aria-label="${escapeHtml(known ? item.name : '미발견 아이템')}">
        ${itemIconHtml(item.key, 'inv-icon', !known)}
        ${item.count > 0 ? `<span class="inv-count">${formatGold(item.count)}</span>` : ''}
        ${item.stars > 0 ? `<span class="inv-stars">${'★'.repeat(item.stars)}</span>` : ''}
        ${item.locked && isCraftable(item) ? '<span class="inv-lock">🔒</span>' : ''}
        ${canCraft ? '<span class="inv-up" title="합성 가능">▲</span>' : ''}
      </button>`;
    }).join('') + (mythicsMissing ? '<button class="inv-slot inv-more" id="bagMythicMoreBtn">오늘 신화<br>보기</button>' : '');
    if (openTipKey && bagItems.has(openTipKey)) showItemTip(openTipKey);
    else hideItemTip();
  } catch (err) {
    collectionGrid.innerHTML = '<p style="color:var(--danger); font-size:13px;">불러오지 못했습니다.</p>';
  }
}

// -------------------------------
// 가방 툴팁: 칸을 누르면 그 칸 바로 위(공간이 없으면 아래)에 설명과 합성·잠금 버튼
// -------------------------------
let bagItems = new Map();
let openTipKey = null;
// 신화는 상자에서만 나오므로 전설도 합성 재료가 될 수 없음 (일반/희귀/영웅만 합성 가능)
function isCraftable(item){ return item.rarity !== 'legendary' && item.rarity !== 'mythic'; }

function showItemTip(key){
  const item = bagItems.get(key);
  const slot = document.querySelector(`#runInventoryGrid [data-slot="${key}"]`);
  const tip = document.getElementById('itemTip');
  if (!item || !slot) { hideItemTip(); return; }
  openTipKey = key;
  document.querySelectorAll('#runInventoryGrid .inv-slot.selected').forEach(el => el.classList.remove('selected'));
  slot.classList.add('selected');

  const known = item.obtained || item.count > 0;
  if (!known) {
    tip.innerHTML = `<div class="tip-name">???</div><p class="tip-flavor">아직 발견하지 못한 아이템입니다</p>`;
  } else {
    const canCraft = item.count >= CRAFT_COST && isCraftable(item) && !item.locked;
    const craftLabel = item.locked ? '🔒 잠김'
      : item.count < CRAFT_COST ? `${CRAFT_COST - item.count}개 더 모으면 합성` : `⚒ 합성 (${CRAFT_COST}개 → 1개)`;
    // 전설·신화는 합성하지 않으므로 잠금·합성 버튼 대신 이유를 보여줍니다 (잠금은 합성 재료로 쓰이지 않게 지키는 기능이라 필요 없음)
    const actions = isCraftable(item)
      ? `<div class="tip-actions">
        <button class="tip-lock" data-tip-lock="${item.locked ? 'off' : 'on'}">${item.locked ? '🔓 잠금 해제' : '🔒 잠금'}</button>
        <button class="tip-craft" data-tip-craft ${canCraft ? '' : 'disabled'}>${craftLabel}</button>
      </div>`
      : `<p class="tip-note">${item.rarity === 'mythic'
        ? '신화는 가장 높은 등급이라 합성하지 않습니다.'
        : '전설은 합성할 수 없습니다. 신화는 상자에서만 나옵니다.'}</p>`;
    const lines = [
      `<span>보유</span><strong>${formatGold(item.count)}개</strong>`,
      `<span>분당 수입</span><strong>+${formatGold(item.incomePerMinute || 0)}G</strong>`,
    ];
    if (item.effect) lines.push(`<span>효과</span><strong>${escapeHtml(item.effect.now || item.effect.per)}</strong>`);
    tip.innerHTML = `
      <div class="tip-head">
        <span class="tip-name ${item.rarity}">${escapeHtml(item.name)}</span>
        <span class="tip-rarity ${item.rarity}">${RARITY_LABEL[item.rarity] || ''}</span>
      </div>
      <div class="tip-stars">${renderStars(item.stars, item.maxStars)}${item.nextStarAt ? `<small> 다음 ★ ${formatGold(item.count)}/${formatGold(item.nextStarAt)}</small>` : ''}</div>
      <p class="tip-star-note">같은 아이템 10·30·100·300개마다 ★ 하나<br>★마다 이 아이템 수입 +10%</p>
      <div class="tip-lines">${lines.map(l => `<div>${l}</div>`).join('')}</div>
      ${item.effect ? `<p class="tip-sub">${item.effect.mythic
        ? `효과는 1개분만 적용${currentMode === 'collection' ? ` · 각성 ★마다 +20% (지금 ★${item.effect.awaken})` : ''}`
        : `1개당 ${escapeHtml(item.effect.per)} · 최대 ${item.effect.maxCount}개까지 겹침`}</p>` : ''}
      <p class="tip-flavor">${escapeHtml(item.flavor || '')}</p>
      ${actions}`;
  }
  // 칸 기준으로 위치 잡기 (가방 화면 기준 좌표)
  tip.classList.remove('hidden', 'below');
  const host = tip.offsetParent || document.body;
  const hostRect = host.getBoundingClientRect();
  const r = slot.getBoundingClientRect();
  const tipW = tip.offsetWidth;
  const tipH = tip.offsetHeight;
  let left = r.left + r.width / 2 - tipW / 2 - hostRect.left;
  left = Math.max(4, Math.min(left, hostRect.width - tipW - 4));
  const scrolled = host.scrollTop || 0; // 기준 칸이 스크롤되는 화면이면 스크롤만큼 보정
  let top = r.top - hostRect.top + scrolled - tipH - 8;
  if (r.top - tipH - 8 < 60) { top = r.bottom - hostRect.top + scrolled + 8; tip.classList.add('below'); }
  tip.style.left = `${left}px`;
  tip.style.top = `${top}px`;
  tip.style.setProperty('--arrow-x', `${r.left + r.width / 2 - hostRect.left - left}px`);
}
function hideItemTip(){
  openTipKey = null;
  document.getElementById('itemTip').classList.add('hidden');
  document.querySelectorAll('#runInventoryGrid .inv-slot.selected').forEach(el => el.classList.remove('selected'));
}
document.getElementById('runInventoryGrid').addEventListener('click', (e) => {
  if (e.target.closest('#bagMythicMoreBtn')) { hideItemTip(); document.getElementById('qMythicBtn').click(); return; }
  const slot = e.target.closest('[data-slot]');
  if (!slot) return;
  if (openTipKey === slot.dataset.slot) hideItemTip();
  else showItemTip(slot.dataset.slot);
});
document.getElementById('itemTip').addEventListener('click', (e) => {
  const key = openTipKey;
  if (!key) return;
  const lockBtn = e.target.closest('[data-tip-lock]');
  const craftBtn = e.target.closest('[data-tip-craft]');
  if (lockBtn) toggleItemLock(key, lockBtn.dataset.tipLock === 'on', lockBtn);
  if (craftBtn) craftItem(key, craftBtn);
});
// 툴팁 바깥을 누르면 닫기
document.addEventListener('click', (e) => {
  if (!openTipKey) return;
  if (e.target.closest('#itemTip') || e.target.closest('#runInventoryGrid [data-slot]')) return;
  hideItemTip();
});
window.addEventListener('resize', () => { if (openTipKey) showItemTip(openTipKey); });

// 아이템 잠금 켜기/끄기
async function toggleItemLock(itemKey, locked, btn){
  btn.disabled = true;
  try {
    const res = await authFetch('/api/box/lock', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ itemKey, locked }),
    });
    const data = await res.json();
    showToast(data.message, !res.ok);
  } catch (err) {
    showToast('서버에 연결할 수 없습니다.', true);
  } finally {
    await loadCollection(false);
  }
}

// 효과 문구를 이름과 수치로 나눕니다: "보관 시간 +1시간 50분" → ["보관 시간", "+1시간 50분"]
// 수치가 없으면 [문구, ''] (이름은 왼쪽, 수치는 오른쪽 끝에 맞춰 보여 주기 위해)
function splitEffectText(text){
  const m = String(text).match(/^(.*?)\s+([+\-−×][\d.,]+.*)$/);
  return m ? [m[1], m[2]] : [String(text), ''];
}

// 좁은 칸(도감 카드)용: 이름 한 줄, 수치 한 줄 (아무 데서나 줄이 꺾이지 않게)
function effectStackHtml(text){
  const [label, value] = splitEffectText(text);
  return `<span class="ef-label">${escapeHtml(label)}</span>${value ? `<span class="ef-value">${escapeHtml(value)}</span>` : ''}`;
}

// 가방·도감 화면 위쪽: 지금 적용 중인 아이템 효과 요약
function renderItemEffects(effects){
  const box = document.getElementById('itemEffectsBox');
  if (!box) return;
  const more = document.getElementById('effectsFoldMore');
  if (more) more.textContent = effects && effects.length ? `효과 ${effects.length}개` : '효과 보기';
  if (!effects || effects.length === 0) {
    box.innerHTML = '<span class="item-effects-empty">✨ 신화(와 별의 파편·시간의 모래) 보유 시 효과 발동 · 수입·행운·할인·천장 등 9가지</span>';
    return;
  }
  box.innerHTML = effects.map(e => {
    const [label, value] = splitEffectText(e.text);
    return `<div class="effect-row ${e.maxed ? 'maxed' : ''}" title="${escapeHtml(e.sources.join(', '))} · 최대 ${escapeHtml(e.maxText)}">
      <span class="ef-label"><span class="ef-ic">${e.emoji}</span>${escapeHtml(label)}</span><span class="ef-value">${escapeHtml(value)}${e.maxed ? '<small>최대</small>' : ''}</span>
    </div>`;
  }).join('');
}

// 효과 접기: 펼침 상태를 기억합니다 (기본은 접힘 → 아이템 칸이 바로 보임)
(function initEffectsFold(){
  const fold = document.getElementById('effectsFold');
  if (!fold) return;
  try { fold.open = localStorage.getItem('effectsFoldOpen') === '1'; } catch (e) { /* 무시 */ }
  fold.addEventListener('toggle', () => {
    try { localStorage.setItem('effectsFoldOpen', fold.open ? '1' : '0'); } catch (e) { /* 무시 */ }
  });
})();

// 가방 / 시즌 도감 / 신화 도감 탭 전환 (기본은 가방)
const COLLECTION_TABS = {
  run: ['modeTabRun', 'runModeView'],
  dex: ['modeTabCollection', 'collectionModeView'],
};
function showCollectionTab(which){
  for (const [name, [tabId, viewId]] of Object.entries(COLLECTION_TABS)) {
    document.getElementById(tabId).classList.toggle('active', name === which);
    document.getElementById(viewId).classList.toggle('hidden', name !== which);
  }
  document.getElementById('collectionTitle').textContent = which === 'dex' ? '도감' : '가방';
  if (which === 'dex') loadCodex();
}
function showBagTab(){ showCollectionTab('run'); }

// 가방·도감 화면 탭 전환
document.getElementById('dexToCollectionBtn').addEventListener('click', async () => {
  await switchMode('collection');
  goTab('dex');
});
document.getElementById('modeTabRun').addEventListener('click', () => showCollectionTab('run'));
document.getElementById('modeTabCollection').addEventListener('click', () => showCollectionTab('dex'));

document.getElementById('craftAllBtn').addEventListener('click', async function(){
  this.disabled = true;
  const originalText = this.textContent;
  this.textContent = '합성 중...';
  try {
    const res = await authFetch('/api/box/craft-all', { method: 'POST' });
    const data = await res.json();
    // 결과는 화면 위 짧은 알림으로 (가방 칸이 밀리지 않도록)
    if (!res.ok || data.totalCrafts === 0) {
      showToast(data.message, !res.ok);
    } else {
      // 한눈에: "합성 12번 · 전설 1 · 영웅 3 · 희귀 5" (어떤 아이템인지 같은 자잘한 내용은 생략)
      const byRarity = {};
      data.results.forEach(r => r.obtained.forEach(o => { byRarity[o.rarity] = (byRarity[o.rarity] || 0) + o.count; }));
      const parts = RARITY_ORDER_UI.filter(r => byRarity[r]).map(r => `${RARITY_LABEL[r]} ${formatGold(byRarity[r])}`);
      showToast(`합성 ${formatGold(data.totalCrafts)}번 · ${parts.join(' · ')}`);
      refreshQuestsSoon();
    }
    await loadCollection(false);
  } finally {
    this.disabled = false;
    this.textContent = originalText;
  }
});

async function craftItem(itemKey, btnEl){
  btnEl.disabled = true;
  btnEl.textContent = '합성 중...';
  try {
    const res = await authFetch('/api/box/craft', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ itemKey }),
    });
    const data = await res.json();
    // 결과는 화면 위 짧은 알림으로 (연달아 눌러도 가방 칸이 밀리지 않도록)
    showToast(res.ok
      ? `${data.consumed.name} x${data.consumed.amount} → ${data.result.emoji} ${data.result.name} 획득!`
      : data.message, !res.ok);
    if (res.ok) refreshQuestsSoon();
    await loadCollection(false);
  } finally {
    btnEl.disabled = false;
  }
}

document.getElementById('toggleRebirthHistoryBtn').addEventListener('click', async () => {
  const listEl = document.getElementById('rebirthHistoryList');
  if (!listEl.classList.contains('hidden')) { listEl.classList.add('hidden'); return; }

  listEl.classList.remove('hidden');
  listEl.textContent = '불러오는 중...';
  try {
    const res = await authFetch('/api/box/rebirth/history');
    const data = await res.json();
    if (!res.ok || data.history.length === 0) {
      listEl.textContent = '아직 환생 기록이 없습니다.';
      return;
    }
    listEl.innerHTML = data.history.map(h => {
      const date = new Date(h.completedAt).toLocaleString();
      const seasonTag = h.season && h.season !== data.season ? ` · 시즌${h.season}` : '';
      return `<div style="padding:4px 0; border-bottom:1px solid #22335C;">#${h.rebirthNumber} — ${formatDuration(Math.floor(h.durationMs / 1000))} (${date}${seasonTag})</div>`;
    }).join('');
  } catch (err) {
    listEl.textContent = '불러오지 못했습니다.';
  }
});

// -------------------------------
// 강화 화면 (업그레이드 · 자동화 · 환생 포인트)
// -------------------------------
document.getElementById('openUpgradeBtn').addEventListener('click', async () => {
  gameScreen.classList.add('hidden');
  upgradeScreen.classList.remove('hidden');
  renderUpgradeScreen();
  await refreshStatus();
});

// 강화 가격 버튼: '장인의 손'이 걸려 있으면 원래 가격에 줄을 긋고 할인가(또는 무료)를 보여줍니다
function upgradePriceHtml(u, isMax){
  if (isMax) return 'MAX';
  if (u.baseCost && u.cost < u.baseCost) {
    return `<s class="price-was">${formatGold(u.baseCost)}G</s><span>${u.cost === 0 ? '무료' : `${formatGold(u.cost)}G`}</span>`;
  }
  return `${formatGold(u.cost)}G`;
}
function renderUpgradeScreen(){
  if (!lastStatus || !lastStatus.upgrades) return;
  renderEnhancePanel();

  const upgradeList = document.getElementById('upgradeList');
  upgradeList.innerHTML = '';
  lastStatus.upgrades.forEach(u => {
    const row = document.createElement('div');
    row.className = 'shop-row';
    const isMax = u.cost === null;
    row.innerHTML = `
      <div class="shop-info">
        <div class="shop-title">${u.emoji} ${u.name} <span class="shop-level">Lv.${u.level}/${u.maxLevel}</span></div>
        ${u.hint ? `<div class="shop-hint">${escapeHtml(u.hint)}</div>` : ''}
        <div class="shop-desc">${isMax ? `${u.effect} · 최대 레벨` : `${u.effect} → <strong>${u.nextEffect}</strong>`}</div>
      </div>
      <button class="shop-btn${!isMax && u.cost < u.baseCost ? ' skill-sale' : ''}" data-upgrade="${u.key}" data-cost="${isMax ? '' : u.cost}" ${isMax ? 'disabled' : ''}>${upgradePriceHtml(u, isMax)}</button>
    `;
    upgradeList.appendChild(row);
  });
  if (lastStatus.upgradeDiscountPercent > 0) {
    upgradeList.insertAdjacentHTML('afterbegin', `<p class="discount-note">🔨 신화 효과로 강화 비용 -${lastStatus.upgradeDiscountPercent}% 적용 중</p>`);
  }
  // 신화 스킬 '장인의 손': 다음 강화 1회 할인·무료 (수집가의 연구 제외)
  const skillSale = lastStatus.skills && lastStatus.skills.active && lastStatus.skills.active.upgradeDiscount;
  if (skillSale > 0) {
    upgradeList.insertAdjacentHTML('afterbegin', `<p class="discount-note skill-note">✨ 장인의 손: 다음 강화 1회 ${skillSale >= 100 ? '<strong>무료</strong>' : `<strong>-${skillSale}%</strong>`} · 하나 사면 사라집니다 (수집가의 연구 제외)</p>`);
  }

  const autoList = document.getElementById('automationList');
  autoList.innerHTML = '';
  if (lastStatus.autoOpen && lastStatus.autoOpen.discountPercent > 0) {
    autoList.insertAdjacentHTML('afterbegin', `<p class="discount-note">⏳ 신화 효과로 자동 개봉 가격 -${lastStatus.autoOpen.discountPercent}% 적용 중</p>`);
  }

  // 자리 비움 자동 개봉 시간: 남은 시간 / 최대(보관 시간), +1시간 · 가득 채우기 (켜기·끄기 없음, 접속 중엔 줄지 않음)
  const ao = lastStatus.autoOpen;
  const remainingMs = ao.remainingMs;
  const spaceMs = Math.max(0, ao.maxMs - remainingMs);
  const fillCost = Math.ceil(ao.costPerHour * spaceMs / 3600000);
  const autoOpenRow = document.createElement('div');
  autoOpenRow.className = 'shop-row shop-row-wide';
  autoOpenRow.innerHTML = `
    <div class="shop-info">
      <div class="shop-title">⏳ 자리 비움 자동 개봉 <span class="shop-level" id="autoOpenRemainingText"></span></div>
      <div class="shop-desc">접속하지 않은 동안 쌓이는 상자를 대신 엽니다. 산 시간만큼 쓰입니다.<br>최대 ${formatHoursText(ao.maxMs)} = ${storagePartsText(ao)}</div>
      <div class="time-bar-wrap"><div class="time-bar-fill" id="autoOpenBar"></div></div>
    </div>
    <div class="shop-actions">
      <button class="shop-btn shop-btn-stack" data-autoopen="1" data-cost="${spaceMs >= 3600000 ? ao.costPerHour : ''}" ${spaceMs >= 3600000 ? '' : 'disabled'}>
        <span>+1시간</span><small>${formatGold(ao.costPerHour)}G</small>
      </button>
      <button class="shop-btn shop-btn-stack" data-autoopen="max" data-cost="${spaceMs > 0 ? fillCost : ''}" ${spaceMs > 0 ? '' : 'disabled'}>
        <span>가득 채우기</span><small>${spaceMs > 0 ? `${formatGold(fillCost)}G` : '가득 참'}</small>
      </button>
    </div>
  `;
  autoList.appendChild(autoOpenRow);

  // 자동 합성: 한 번 해금 후 켜기/끄기
  const ac = lastStatus.autoCraft;
  const craftRow = document.createElement('div');
  craftRow.className = 'shop-row';
  craftRow.innerHTML = `
    <div class="shop-info">
      <div class="shop-title">${ac.emoji} ${ac.name}${ac.unlocked ? ` <span class="toggle-state ${ac.enabled ? 'on' : 'off'}">${ac.enabled ? '켜짐' : '꺼짐'}</span>` : ''}</div>
      <div class="shop-desc">${ac.desc}</div>
    </div>
    <!-- 버튼에는 "누르면 할 일"을, 지금 상태는 이름 옆 표시로 (켜짐/꺼짐이 상태인지 버튼인지 헷갈리지 않게) -->
    <button class="shop-btn ${ac.unlocked ? (ac.enabled ? 'on' : 'off') : ''}" data-autocraft="1"
      data-cost="${ac.unlocked ? '' : ac.cost}" data-enabled="${ac.enabled}">${!ac.unlocked ? `${formatGold(ac.cost)}G` : (ac.enabled ? '끄기' : '켜기')}</button>
  `;
  autoList.appendChild(craftRow);
  renderAutoOpenTimer();

  // 환생 상점 (기록모드 전용)
  const prestigeBox = document.getElementById('prestigeBox');
  const p = lastStatus.prestige;
  prestigeBox.classList.toggle('hidden', !p || !p.enabled);
  if (p && p.enabled) {
    // 아직 포인트·특성이 없으면 설명과 특성 목록은 접고 한 줄만 (초반에 못 쓰는 것은 잘 안 보이게)
    const early = p.points === 0 && p.perks.every(k => k.level === 0);
    prestigeBox.classList.toggle('early', early);
    document.getElementById('prestigeInfo').textContent = early ? '환생하면 포인트로 영구 특성을 살 수 있습니다' : `보유 포인트 ${p.points}개`;
    document.getElementById('prestigeNext').textContent = p.pointsOnRebirth > 0
      ? `지금 환생하면 +${p.pointsOnRebirth}개 · 이번 판 ${formatGold(p.runGoldEarned)}G 획득`
      : `이번 판 ${formatGold(p.runGoldEarned)} / ${formatGold(p.nextPointAt)}G 달성 시 첫 포인트`;
    const perkList = document.getElementById('perkList');
    perkList.innerHTML = '';
    p.perks.forEach(perk => {
      const isMax = perk.level >= perk.maxLevel;
      const row = document.createElement('div');
      row.className = 'shop-row';
      row.innerHTML = `
        <div class="shop-info">
          <div class="shop-title">${perk.emoji} ${perk.name} <span class="shop-level">Lv.${perk.level}/${perk.maxLevel}</span></div>
          <div class="shop-desc">${perk.desc}${perk.maxLevel > 1 ? ' (레벨당)' : ''}</div>
        </div>
        <button class="shop-btn perk-btn" data-perk="${perk.key}" data-points="${isMax ? '' : perk.cost}" ${isMax || p.points < perk.cost ? 'disabled' : ''}>${isMax ? 'MAX' : `✨ ${perk.cost}`}</button>
      `;
      perkList.appendChild(row);
    });
    perkList.querySelectorAll('[data-perk]').forEach(btn => {
      btn.addEventListener('click', () => postShopAction('/api/box/prestige-shop', { key: btn.dataset.perk }, btn));
    });
  }

  upgradeList.querySelectorAll('[data-upgrade]').forEach(btn => {
    btn.addEventListener('click', () => buyUpgrade(btn.dataset.upgrade, btn));
  });
  autoList.querySelectorAll('[data-autoopen]').forEach(btn => {
    btn.addEventListener('click', () => {
      const hours = btn.dataset.autoopen === 'max' ? 'max' : 1;
      postShopAction('/api/box/auto-open', { hours }, btn);
    });
  });
  autoList.querySelectorAll('[data-autocraft]').forEach(btn => {
    btn.addEventListener('click', () => postShopAction('/api/box/auto-craft', { enabled: btn.dataset.enabled !== 'true' }, btn));
  });
  updateUpgradeAffordability();
}

function formatHoursText(ms){
  const totalMinutes = Math.round(ms / 60000);
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  if (h === 0) return `${m}분`;
  return m === 0 ? `${h}시간` : `${h}시간 ${m}분`;
}

// 최대 보관 시간이 어디서 왔는지 (예: "창고 5시간 + 신화·아이템 효과 2시간 10분")
function storagePartsText(ao){
  const p = ao.storageParts;
  if (!p) return '보관 시간';
  const parts = [`창고 ${formatHoursText(p.upgradeMs)}`];
  if (p.perkMs > 0) parts.push(`환생 특성 ${formatHoursText(p.perkMs)}`);
  if (p.effectMs > 0) parts.push(`신화·아이템 효과 ${formatHoursText(p.effectMs)}`);
  return parts.join(' + ');
}

// 강화 화면의 자동 개봉 남은 시간 표시 (매 틱마다 갱신)
function renderAutoOpenTimer(){
  const textEl = document.getElementById('autoOpenRemainingText');
  if (!textEl || !lastStatus || !lastStatus.autoOpen) return;
  const ao = lastStatus.autoOpen;
  const remainingMs = ao.remainingMs;
  textEl.textContent = remainingMs > 0 ? `${formatHoursText(remainingMs)} 남음` : '남은 시간 없음';
  document.getElementById('autoOpenBar').style.width = `${Math.min(100, (remainingMs / ao.maxMs) * 100)}%`;
}

// 골드가 실시간으로 늘어나므로, 살 수 있게 되는 순간 버튼을 켜줍니다.
function updateUpgradeAffordability(){
  const gold = liveGold();
  upgradeScreen.querySelectorAll('.shop-btn[data-cost]').forEach(btn => {
    if (btn.dataset.busy) return;
    const cost = btn.dataset.cost;
    // 가격이 없는 버튼: 최대 레벨/더 채울 수 없는 상태는 계속 잠그고, 해금된 자동 합성 켜기·끄기만 열어둡니다.
    if (cost === '') { btn.disabled = !btn.dataset.autocraft; return; }
    btn.disabled = gold < Number(cost);
  });
}

// 강화 화면의 결과(구매·자동 합성 켜기/끄기 등)는 화면 위에 잠깐 뜨는 알림으로 (버튼처럼 보이는 글 상자 대신)
function showUpgradeResult(message, isError){
  if (message) showToast(message, isError);
}

async function postShopAction(path, body, btn){
  btn.dataset.busy = '1';
  btn.disabled = true;
  try {
    const res = await authFetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = await res.json();
    showUpgradeResult(data.message, !res.ok);
    if (res.ok && typeof data.totalTreasure === 'number') setGold(data.totalTreasure);
    // 강화는 바뀐 목록이 응답에 같이 와서 바로 다시 그립니다 (연타해도 요청이 클릭당 1번)
    if (res.ok && data.upgrades && lastStatus) {
      lastStatus.upgrades = data.upgrades;
      if (typeof data.totalTreasure === 'number') lastStatus.totalTreasure = data.totalTreasure;
      renderUpgradeScreen();
      refreshQuestsSoon();
    }
  } catch (err) {
    showUpgradeResult('서버에 연결할 수 없습니다.', true);
  } finally {
    delete btn.dataset.busy;
    scheduleShopRefresh();
  }
}
// 상점 버튼을 연달아 누르면 상태 전체 새로고침은 마지막 클릭 뒤 한 번만 합니다
let shopRefreshTimer = null;
function scheduleShopRefresh(){
  clearTimeout(shopRefreshTimer);
  shopRefreshTimer = setTimeout(refreshStatus, 700);
}

function buyUpgrade(key, btn){
  return postShopAction('/api/box/upgrade', { key }, btn);
}


// -------------------------------
// 짧은 알림 (화면 위쪽에 잠깐 떴다 사라짐)
// -------------------------------
function showToast(message, isError){
  const toast = document.getElementById('toast');
  toast.textContent = message;
  // 광장 · 사냥방에서는 위쪽 정보 칸에 묻히지 않게 화면 가운데 쪽(내 캐릭터 위)에 띄움
  // (창이 떠 있으면 창 아래쪽 단추를 가리지 않게 맨 위에)
  const lobbyView = document.getElementById('lobbyView');
  toast.classList.toggle('in-lobby', Boolean(lobbyView && lobbyView.offsetParent) && !document.querySelector('.info-overlay.show'));
  toast.classList.toggle('error', Boolean(isError));
  toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('show'), 3200);
}

// -------------------------------
// 황금 상자
// -------------------------------
let goldenBoxInfo = null;
function applyGoldenBox(box){
  if (!box) return;
  if (box.info) goldenBoxInfo = box.info;
  const now = adjustedNow().getTime();
  if (box.available) {
    goldenBoxAppearAt = new Date(now);
    goldenBoxExpireAt = new Date(now + box.expiresInMs);
  } else if (box.appearsInMs != null) {
    goldenBoxAppearAt = new Date(now + box.appearsInMs);
    goldenBoxExpireAt = new Date(now + box.expiresInMs);
  }
}

function renderGoldenBox(){
  const el = document.getElementById('goldenBox');
  const loggedIn = authScreen.classList.contains('hidden');
  const now = adjustedNow();
  const visible = loggedIn && goldenBoxAppearAt && now >= goldenBoxAppearAt && now < goldenBoxExpireAt;
  el.classList.toggle('hidden', !visible);
  if (visible) {
    const secondsLeft = Math.ceil((goldenBoxExpireAt - now) / 1000);
    document.getElementById('goldenBoxTimer').textContent = `${secondsLeft}초 안에 터치!`;
  }
}

// 보유 골드 옆 ? : 분당 수입이 어떻게 계산되는지 보여줍니다.
function renderIncomeHelp(){
  const inc = cachedIncome;
  if (!inc) return;
  const boostLeft = boostRemainingMs();
  document.getElementById('incomeHelpRate').textContent = `분당 +${formatGold(inc.perMinuteIncome)}G`;
  const rows = [];
  rows.push(['기본 수입', `${formatGold(inc.baseIncome)}G`]);
  const items = [...(inc.items || [])].sort((a, b) => b.incomePerMinute - a.incomePerMinute);
  rows.push([`아이템 ${items.length}종`, `+${formatGold(inc.itemIncome)}G`]);
  items.slice(0, 3).forEach(it => rows.push([`　└ ${it.name} x${formatGold(it.count)}${it.stars ? ` ★${it.stars}` : ''}`, `+${formatGold(it.incomePerMinute)}G`]));
  if (inc.upgradeBonusPercent > 0) rows.push(['🛠 수입 강화', `×${(100 + inc.upgradeBonusPercent) / 100}`]);
  if (inc.prestigeBonusPercent > 0) rows.push(['✨ 환생 특성', `×${(100 + inc.prestigeBonusPercent) / 100}`]);
  if (inc.mythicBonusPercent > 0) rows.push(['🌟 아이템 효과·오늘의 규칙', `×${(100 + inc.mythicBonusPercent) / 100}`]);
  if (boostLeft > 0) rows.push([`⚡ 수입 2배 (${formatDuration(Math.floor(boostLeft / 1000)).slice(3)} 남음)`, `×${cachedBoostMultiplier}`]);
  const list = document.getElementById('incomeHelpList');
  list.innerHTML = rows.map(([k, v]) => `<li><span>${escapeHtml(k)}</span><span class="golden-chance">${escapeHtml(v)}</span></li>`).join('');
  const storage = lastStatus && lastStatus.storageMs ? formatHoursText(lastStatus.storageMs) : '';
  document.getElementById('incomeHelpNote').textContent =
    `(기본 + 아이템) × 배율 = 분당 수입. 아이템은 등급이 높을수록, ★(같은 아이템 10·30·100·300개)가 붙을수록 수입 증가.`
    + (storage ? ` 접속하지 않아도 최대 ${storage}까지 적립(강화의 창고로 확장).` : '');
}
// 상자 가격 설명: 가격은 분당 수입에 비례 → 수입이 오를수록(아이템이 늘수록) 비싸집니다.
function renderBoxPriceHelp(){
  const p = cachedBoxPricing;
  document.getElementById('boxPriceNow').textContent = `지금 1개 ${formatGold(boxPriceAt(0))}G`;
  const rows = [];
  if (p) {
    rows.push(['기준', `분당 수입 ${formatGold(p.refIncome)}G까지 최소 가격`]);
    rows.push(['내 분당 수입', `${formatGold(p.income)}G`]);
    rows.push(['최소 가격 (할인 전)', `${formatGold(p.minPrice)}G`]);
    if (p.discountPercent > 0) rows.push(['🏷 할인 (아이템 효과·오늘의 규칙)', `-${p.discountPercent}%`]);
    const ten = boxPurchaseCost(10);
    rows.push(['10개 한 번에', `${formatGold(ten)}G (개당 평균 ${formatGold(Math.round(ten / 10))}G)`]);
  }
  document.getElementById('boxPriceList').innerHTML =
    rows.map(([k, v]) => `<li><span>${escapeHtml(k)}</span><span class="golden-chance">${escapeHtml(v)}</span></li>`).join('');
  document.getElementById('boxPriceNote').textContent =
    `상자 가격은 분당 수입에 따라 오르지만 수입보다 완만하게 오릅니다(수입 10배 → 가격 약 ${Math.round(Math.pow(10, p ? p.exponent : 0.75) * 10) / 10}배). 성장할수록 같은 시간에 더 많은 상자를 살 수 있습니다. `
    + '여러 개를 한 번에 사면 뒤의 상자일수록 조금씩 비싸집니다(앞 상자로 오를 수입만큼). '
    + '자동 개봉 중에는 수입이 계속 올라 가격도 수시로 바뀝니다. 충전된 상자는 공짜이니 먼저 여는 것이 이득!';
}
document.getElementById('boxPriceHelpBtn').addEventListener('click', () => {
  renderBoxPriceHelp();
  document.getElementById('boxPriceOverlay').classList.add('show');
});
document.getElementById('boxPriceCloseBtn').addEventListener('click', () => {
  document.getElementById('boxPriceOverlay').classList.remove('show');
});
document.getElementById('incomeHelpBtn').addEventListener('click', () => {
  renderIncomeHelp();
  document.getElementById('incomeOverlay').classList.add('show');
});
document.getElementById('incomeHelpCloseBtn').addEventListener('click', () => {
  document.getElementById('incomeOverlay').classList.remove('show');
});

// 황금 상자 안내 팝업 (골드 설명 안의 "황금 상자란?")
document.getElementById('goldenHintBtn').addEventListener('click', () => {
  document.getElementById('incomeOverlay').classList.remove('show');
  const info = goldenBoxInfo;
  document.getElementById('goldenInfoTiming').textContent = info
    ? `접속해 있는 동안 ${info.minGapMinutes}~${info.maxGapMinutes}분마다 등장. 등장 후 ${info.windowSeconds}초 안에 터치!`
    : '접속 중 가끔 등장. 금방 사라지니 빠르게 터치!';
  const list = document.getElementById('goldenInfoRewards');
  list.innerHTML = '';
  (info ? info.rewards : []).forEach(r => {
    const li = document.createElement('li');
    li.innerHTML = `<span></span><span class="golden-chance">${r.chancePercent}%</span>`;
    li.firstChild.textContent = r.text;
    list.appendChild(li);
  });
  document.getElementById('goldenInfoOverlay').classList.add('show');
});
document.getElementById('goldenInfoCloseBtn').addEventListener('click', () => {
  document.getElementById('goldenInfoOverlay').classList.remove('show');
});

document.getElementById('goldenBox').addEventListener('click', async function(){
  this.disabled = true;
  if (window.FX) {
    const c = FX.centerOf(this);
    if (c) FX.mythicAt(c.x, c.y, 'gold', 2);
    FX.sound('legendary');
    FX.vibrate('epic');
  }
  try {
    const res = await authFetch('/api/box/golden-box', { method: 'POST' });
    const data = await res.json();
    showToast(data.message, !res.ok);
    goldenBoxAppearAt = null;
    goldenBoxExpireAt = null;
    renderGoldenBox();
    if (res.ok) {
      setGold(data.totalTreasure);
      if (data.boostUntil) cachedBoostUntil = new Date(data.boostUntil);
      if (data.obtained) checkAndTriggerLegendary(data.obtained, data.mythicPityTriggered);
      else triggerLegendaryEffect();
    }
  } catch (err) {
    showToast('서버에 연결할 수 없습니다.', true);
  } finally {
    this.disabled = false;
    refreshStatus();
  }
});

// -------------------------------
// 업적 화면
// -------------------------------
// 받을 미션·업적 보상 수: 광장의 상자방 단추에 숫자로 표시 (미션은 상자방에서 받음)
function renderAchievementBadge(count){
  const homeTab = document.getElementById('boxRoomBtn');
  let badge = homeTab.querySelector('.nav-badge');
  if (!badge) { badge = document.createElement('span'); badge.className = 'nav-badge hidden'; homeTab.appendChild(badge); }
  badge.textContent = count > 0 ? count : '';
  badge.classList.toggle('hidden', !(count > 0));
}

// 홈의 "오늘의 미션 · 업적" 접이식 칸: 접혀 있을 때는 받을 보상 수만, 펴면 목록 전체
let homeMissionsOpen = false;
function renderHomeMissions(){
  const c = lastStatus && lastStatus.collection;
  const claimable = (lastStatus && lastStatus.claimableAchievements || 0) + (c ? c.missions.claimable : 0);
  const summary = document.getElementById('homeMissionsSummary');
  if (claimable > 0) summary.innerHTML = `<span class="home-missions-claim">🎁 받을 보상 ${claimable}</span>`;
  else if (c) {
    const done = c.missions.list.filter(m => m.claimed).length;
    summary.textContent = `오늘 ${done}/${c.missions.list.length}`;
  } else summary.textContent = '';
  document.getElementById('homeMissions').classList.toggle('has-claim', claimable > 0);
  document.getElementById('qMissionDot').classList.toggle('hidden', !(claimable > 0));
  if (homeMissionsOpen) renderAchievements();
}
document.getElementById('homeMissionsToggle').addEventListener('click', function(){
  homeMissionsOpen = !homeMissionsOpen;
  this.setAttribute('aria-expanded', String(homeMissionsOpen));
  document.getElementById('homeMissions').classList.toggle('open', homeMissionsOpen);
  document.getElementById('homeMissionsBody').classList.toggle('hidden', !homeMissionsOpen);
  if (homeMissionsOpen) { document.getElementById('achievementResult').style.display = 'none'; renderAchievements(); }
});

const STAT_UNIT = { boxes: '개', crafts: '번', legendary: '개', mythic: '개', golden: '번', bestIncome: 'G/분', rebirths: '번' };

function renderAchievements(){
  if (!lastStatus || !lastStatus.achievements) return;
  renderMissions();
  const list = document.getElementById('achievementList');
  // 종류(stat)별로 묶어서, 받을 수 있는 단계 + 지금 도전 중인 단계 하나만 보여줍니다.
  const groups = {};
  lastStatus.achievements.forEach(a => { (groups[a.stat] = groups[a.stat] || []).push(a); });
  const visible = [];
  Object.values(groups).forEach(tiers => {
    const claimable = tiers.filter(a => a.claimable);
    const next = tiers.find(a => !a.claimed && !a.claimable);
    const doneCount = tiers.filter(a => a.claimed).length;
    claimable.forEach(a => visible.push({ ...a, tierText: `${tiers.indexOf(a) + 1}/${tiers.length}단계` }));
    if (next && claimable.length === 0) visible.push({ ...next, tierText: `${tiers.indexOf(next) + 1}/${tiers.length}단계` });
    if (!next && claimable.length === 0) visible.push({ ...tiers[tiers.length - 1], tierText: `${doneCount}/${tiers.length}단계 모두 완료` });
  });
  // 받을 수 있는 것 → 진행 중 → 완료 순서
  const order = a => (a.claimable ? 0 : a.claimed ? 2 : 1);
  visible.sort((a, b) => order(a) - order(b));
  list.innerHTML = '';
  visible.forEach(a => {
    const row = document.createElement('div');
    row.className = `achievement-row ${a.claimable ? 'claimable' : ''} ${a.claimed ? 'done' : ''}`;
    const pct = Math.min(100, (a.progress / a.goal) * 100);
    const unit = STAT_UNIT[a.stat] || '';
    row.innerHTML = `
      <span class="achievement-emoji">${a.emoji}</span>
      <div class="achievement-info">
        <div class="achievement-title">${a.name} <span class="shop-level">${a.tierText}</span></div>
        <div class="achievement-goal">${formatGold(a.progress)} / ${formatGold(a.goal)}${unit} · 보상 ${a.rewardText}</div>
        <div class="time-bar-wrap"><div class="time-bar-fill" style="width:${pct}%"></div></div>
      </div>
      ${a.claimable
        ? `<button class="shop-btn achievement-btn" data-achievement="${a.key}">받기</button>`
        : `<span class="achievement-state">${a.claimed ? '✔ 완료' : '진행 중'}</span>`}
    `;
    list.appendChild(row);
  });
  list.querySelectorAll('[data-achievement]').forEach(btn => {
    btn.addEventListener('click', async () => {
      btn.disabled = true;
      try {
        const res = await authFetch('/api/box/achievement', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ key: btn.dataset.achievement }),
        });
        const data = await res.json();
        showToast(data.message, !res.ok);
        if (res.ok) setGold(data.totalTreasure);
      } catch (err) {
        showToast('서버에 연결할 수 없습니다.', true);
      } finally {
        await refreshStatus();
      }
    });
  });
}

// -------------------------------
// 랭킹 화면
// -------------------------------
document.getElementById('openRankingBtn').addEventListener('click', async () => {
  gameScreen.classList.add('hidden');
  rankingScreen.classList.remove('hidden');
  // 광장에서 열면 주간 사냥, 상자방에서 열면 지금 모드의 랭킹
  setRankType(rootTab === 'lobby' ? 'hunt' : currentMode === 'collection' ? 'collection' : 'record');
});
document.getElementById('rankPrevBtn').addEventListener('click', async () => {
  if (currentRankPage > 1) { currentRankPage--; await loadRanking(); }
});
document.getElementById('rankNextBtn').addEventListener('click', async () => {
  currentRankPage++;
  await loadRanking();
});

// 랭킹 시즌 선택 (드롭다운: 시즌이 늘어나도 한 줄로 유지, 현재 시즌이 맨 위·기본값)
// 시즌은 칩으로 나열해서 눌러서 바로 바꿉니다 (최신 시즌이 맨 앞).
function renderSeasonTabs(currentSeason, shownSeason){
  const wrap = document.getElementById('seasonPicker');
  wrap.innerHTML = '';
  for (let s = currentSeason; s >= 1; s--) {
    const chip = document.createElement('button');
    chip.className = `season-chip${s === shownSeason ? ' active' : ''}`;
    chip.textContent = s === currentSeason ? `시즌 ${s} · 지금` : `시즌 ${s}`;
    chip.addEventListener('click', () => {
      if (s === shownSeason) return;
      currentRankSeason = s === currentSeason ? null : s;
      currentRankPage = 1;
      loadRanking();
    });
    wrap.appendChild(chip);
  }
}

// -------------------------------
// 아이템 아이콘
// -------------------------------
const RARITY_ORDER_UI = ['mythic', 'legendary', 'epic', 'rare', 'common'];
// 아이템 그림 경로: AI 그림(art/items)이 있으면 그것, 없으면 예전 SVG (public/icons.js)
function iconSrc(key){ return window.GameIcons ? GameIcons.itemArtSrc(key) : `icons/items/${key}.svg`; }
// unknown: 아직 발견하지 못한 아이템 → 실루엣으로 표시
// loading: 목록은 'lazy'(화면에 보일 때 불러옴), 바로 보여줄 팝업은 'eager'
function itemIconHtml(key, cls = 'item-icon', unknown = false, loading = 'lazy'){
  return `<img class="${cls}${unknown ? ' unknown' : ''}" src="${iconSrc(key)}" alt="" loading="${loading}" decoding="async" draggable="false">`;
}
// 얻은 아이템 묶음을 아이콘 칩으로 (등급 높은 것부터)
function obtainedChipsHtml(list){
  return [...(list || [])]
    .sort((a, b) => RARITY_ORDER_UI.indexOf(a.rarity) - RARITY_ORDER_UI.indexOf(b.rarity))
    .map(o => `<span class="obtained-chip ${o.rarity || ''}">${itemIconHtml(o.key, 'chip-icon')}${escapeHtml(o.name)} x${formatGold(o.count)}</span>`)
    .join('');
}
// 결과 칸 위쪽 큰 아이콘 (key가 없으면 숨김)
function setResultIcon(key){
  const img = document.getElementById('treasureIcon');
  if (!key) { img.classList.add('hidden'); return; }
  img.src = iconSrc(key);
  img.classList.remove('hidden');
}

// -------------------------------
// 시즌(매주 목요일) · 오늘의 신화와 규칙(매일) — 둘 다 오전 9시에 바뀜
// -------------------------------
let cachedSeasonEndsAt = null;   // 오늘의 신화·규칙이 바뀌는 시각 (배너 카운트다운)
let lastSeasonInfo = null;

function formatRemaining(ms){
  const totalMinutes = Math.max(0, Math.floor(ms / 60000));
  const days = Math.floor(totalMinutes / 1440);
  const hours = Math.floor((totalMinutes % 1440) / 60);
  const minutes = totalMinutes % 60;
  if (days > 0) return `${days}일 ${hours}시간`;
  if (hours > 0) return `${hours}시간 ${minutes}분`;
  return `${minutes}분`;
}
function formatSeasonDate(iso){
  const d = new Date(iso);
  return `${d.getMonth() + 1}/${d.getDate()}(${'일월화수목금토'[d.getDay()]})`;
}

function seasonIconsHtml(mythics, cls){
  return mythics.map(m => `<span class="${cls} ${m.have ? 'have' : ''}" title="${escapeHtml(m.have ? m.name : '아직 없는 신화')} · ${escapeHtml(m.effect)}">${itemIconHtml(m.key, 'season-icon', !m.have)}</span>`).join('');
}

function applySeason(season, seasonChange, codex){
  if (!season) return;
  if (codex) {
    document.getElementById('heroCodexCount').textContent = codex.obtained;
    document.getElementById('heroCodexBar').style.width = `${(codex.obtained / codex.total) * 100}%`;
    document.getElementById('heroTodayMythic').textContent = `오늘 ${season.haveCount}/${season.mythics.length}`;
  }
  lastSeasonInfo = season;
  cachedSeasonEndsAt = season.dayEndsAt ? new Date(season.dayEndsAt) : null;
  document.getElementById('seasonBannerNo').textContent = `시즌 ${season.number}`;
  document.getElementById('seasonRule').textContent = season.rule
    ? `📜 오늘의 규칙 ${season.rule.emoji} ${season.rule.name}: ${season.rule.text}` : '';
  document.getElementById('seasonBannerIcons').innerHTML = seasonIconsHtml(season.mythics, 'season-slot');
  const seasonLeft = season.endsAt ? ` · 시즌 종료 ${formatRemaining(new Date(season.endsAt) - adjustedNow())}` : '';
  document.getElementById('seasonBannerSub').textContent = codex
    ? `오늘의 신화 ${season.haveCount}/${season.mythics.length} · 신화 도감 ${codex.obtained}/${codex.total} ›`
    : `이번 판 신화 ${season.haveCount}/${season.mythics.length}${seasonLeft} ›`;
  document.getElementById('seasonBanner').classList.remove('hidden');
  renderSeasonCountdown();
  maybeShowSeasonOverlay(season, seasonChange);
}

function renderSeasonCountdown(){
  const el = document.getElementById('seasonCountdown');
  if (!el) return;
  el.textContent = cachedSeasonEndsAt ? `⏰ ${formatRemaining(cachedSeasonEndsAt - adjustedNow())}` : '';
  // 오늘의 신화가 바뀌는 순간 서버에서 새 정보를 받아옵니다 (중복 호출 방지)
  if (cachedSeasonEndsAt && adjustedNow() >= cachedSeasonEndsAt) {
    cachedSeasonEndsAt = null;
    setTimeout(refreshStatus, 1500);
  }
}

// 새 시즌 / 새로운 날을 처음 볼 때 한 번 안내합니다. (모드별로 따로 기억)
function seasonSeenKey(){
  return `boxGameDaySeen:${currentUser && currentUser.id}:${currentMode}`;
}
function maybeShowSeasonOverlay(season, seasonChange){
  let seen = null;
  try { seen = JSON.parse(localStorage.getItem(seasonSeenKey())); } catch (e) { /* 저장소를 못 쓰면 무시 */ }
  const newSeason = Boolean(seasonChange) || (seen && seen.season < season.number);
  const newDay = newSeason || (seen && seen.day < season.day);
  try { localStorage.setItem(seasonSeenKey(), JSON.stringify({ season: season.number, day: season.day })); } catch (e) { /* 무시 */ }
  if (!newDay) return;

  const ruleText = season.rule ? ` 오늘의 규칙은 ${season.rule.emoji} ${season.rule.name}(${season.rule.text})!` : '';
  let title;
  let text;
  if (newSeason) {
    const reset = seasonChange ? seasonChange.reset : currentMode === 'record';
    title = `🎉 시즌 ${season.number} 시작!`;
    text = reset
      ? '기록모드 초기화! 모두 같은 출발선에서 이번 시즌 랭킹에 도전하십시오. (지난 시즌 기록은 랭킹에서 확인 가능)'
        + (seasonChange && seasonChange.convertedShards
          ? ` 남은 환생 포인트 ${seasonChange.leftoverPoints}개는 수집모드 신화 조각 💎${seasonChange.convertedShards}개로 바뀌었습니다.`
          : '')
      : '수집모드 진행과 신화 도감은 그대로 유지됩니다.';
  } else {
    title = '☀️ 오늘의 신화 교체';
    text = '오늘만 등장하는 신화 10종. 놓치면 10일 뒤 재등장.';
  }
  document.getElementById('seasonOverlayTitle').textContent = title;
  document.getElementById('seasonOverlayText').textContent = text + ruleText;
  document.getElementById('seasonOverlayIcons').innerHTML = season.mythics.map(m => `
    <div class="season-overlay-item ${m.have ? 'have' : ''}">
      ${itemIconHtml(m.key, 'season-icon', !m.have)}
      <small>${escapeHtml(m.effect)}</small>
    </div>`).join('');
  document.getElementById('seasonOverlay').classList.add('show');
}
document.getElementById('seasonOverlayCloseBtn').addEventListener('click', () => {
  document.getElementById('seasonOverlay').classList.remove('show');
});

// 시즌 배너를 누르면 수집모드는 도감, 기록모드는 가방으로
document.getElementById('seasonBanner').addEventListener('click', () => {
  goTab(currentMode === 'collection' ? 'dex' : 'bag');
});

// -------------------------------
// 기록모드 페이스 (시즌 최고 기록과 구간 비교)
// -------------------------------
function signedDuration(ms){
  const sign = ms < 0 ? '-' : '+';
  const total = Math.floor(Math.abs(ms) / 1000);
  const m = Math.floor(total / 60);
  const sec = String(total % 60).padStart(2, '0');
  return `${sign}${m}:${sec}`;
}
function renderPace(pace, seasonBest){
  const line = document.getElementById('paceLine');
  const bestLine = document.getElementById('seasonBestLine');
  if (!pace) { line.classList.add('hidden'); bestLine.textContent = ''; return; }

  bestLine.textContent = seasonBest
    ? `🏆 최고 ${formatDuration(Math.floor(seasonBest.bestDurationMs / 1000))} · ${seasonBest.rank}위`
    : '첫 기록에 도전!';

  if (pace.bestRunMs == null) {
    line.textContent = pace.reached > 0
      ? `🏁 구간 기록 ${pace.reached * 10}% 지점 통과 · ${formatDuration(Math.floor(pace.lastSplitMs / 1000))}`
      : '🏁 목표의 10%마다 구간 기록 저장 · 첫 환생 후부터 최고 기록과 비교';
    line.className = 'pace-line';
    return;
  }
  if (pace.deltaMs == null) {
    line.textContent = `🏁 최고 기록 페이스: ${pace.nextSplitBestMs != null ? `10% 지점을 ${formatDuration(Math.floor(pace.nextSplitBestMs / 1000))}에 통과` : '비교 중'}`;
    line.className = 'pace-line';
    return;
  }
  const faster = pace.deltaMs <= 0;
  line.textContent = `🏁 ${pace.reached * 10}% 지점 · 최고 기록보다 ${signedDuration(pace.deltaMs).slice(1)} ${faster ? '빠름' : '느림'}`;
  line.className = `pace-line ${faster ? 'ahead' : 'behind'}`;
}

// -------------------------------
// 신화 도감 (계정 전체 · 영구)
// -------------------------------
async function loadCodex(){
  const groupsEl = document.getElementById('codexGroups');
  const headEl = document.getElementById('codexHead');
  if (!groupsEl.children.length) groupsEl.innerHTML = '<p style="color:var(--ink-dim); font-size:13px;">불러오는 중...</p>';
  try {
    const res = await authFetch('/api/box/codex');
    const data = await res.json();
    if (!res.ok) { groupsEl.innerHTML = `<p style="color:var(--danger); font-size:13px;">${escapeHtml(data.message || '불러오지 못했습니다.')}</p>`; return; }

    const pct = Math.round(data.obtained / data.total * 100);
    const rank = data.collectorRank;
    const nextText = rank.next ? `다음 칭호 ${rank.next.emoji} ${rank.next.name}까지 ${rank.next.remaining}종` : '최고 칭호 달성!';
    headEl.innerHTML = `
      <div class="codex-progress"><span>🌟 신화 도감 <strong>${data.obtained}</strong> / ${data.total}</span><span class="codex-bonus">${rank.emoji} ${escapeHtml(rank.name)}</span></div>
      <div class="goal-bar-wrap"><div class="goal-bar-fill codex-bar" style="width:${pct}%"></div></div>
      <p class="codex-rule">${nextText} <button class="help-btn mini" id="codexRuleBtn" aria-label="도감 설명">?</button></p>`;

    document.getElementById('codexRuleBtn').addEventListener('click', () => askConfirm({
      title: '📖 신화 도감',
      text: '칭호는 랭킹에서 닉네임 옆에 표시됩니다.\n매일 오전 9시에 신화 10종이 바뀌고, 놓친 신화는 10일 뒤 다시 나옵니다.\n신화 천장에 닿으면 아직 없는 신화부터 드립니다.',
      ok: '확인', cancel: null,
    }));
    lastCodex = data;
    renderShardBar();
    renderSetPanel(data);
    groupsEl.innerHTML = data.groups.map(g => {
      const have = g.items.filter(i => i.obtained).length;
      const when = g.isCurrent
        ? `<span class="codex-when now">오늘 등장 중 · 교체까지 ${formatRemaining(new Date(data.dayEndsAt) - adjustedNow())}</span>`
        : `<span class="codex-when">${g.daysUntil === 1 ? '내일' : `${g.daysUntil}일 뒤`} · ${formatSeasonDate(g.nextStartsAt)} 오전 9시 등장</span>`;
      const cards = g.items.map(i => `
        <div class="codex-card ${i.obtained ? 'have' : ''} ${i.awaken ? `awaken-${i.awaken}` : ''}" ${i.obtained ? `data-awaken-key="${i.key}"` : ''} title="${escapeHtml(i.obtained ? `${i.flavor} (${new Date(i.firstObtainedAt).toLocaleDateString()} 획득)` : '아직 얻지 못한 신화')}">
          <span class="tier-badge">${'Ⅰ Ⅱ Ⅲ Ⅳ'.split(' ')[i.tier - 1]}</span>
          ${i.awaken ? `<span class="awaken-badge">★${i.awaken}</span>` : ''}
          ${itemIconHtml(i.key, 'codex-icon', !i.obtained)}
          <div class="codex-name">${i.obtained ? escapeHtml(i.name) : '???'}</div>
          <div class="codex-effect">${effectStackHtml(i.effectNow || i.effect.per)}</div>
        </div>`).join('');
      return `<section class="codex-group ${g.isCurrent ? 'current' : ''}">
        <div class="codex-group-head"><strong>${have}/${g.items.length}</strong>${when}</div>
        <div class="codex-grid">${cards}</div>
      </section>`;
    }).join('');
  } catch (err) {
    groupsEl.innerHTML = '<p style="color:var(--danger); font-size:13px;">불러오지 못했습니다.</p>';
  }
}

// -------------------------------
// 수집모드 성장: 오늘의 미션 · 신화 조각(분해·상점) · 세트 효과 · 각성
// -------------------------------
let lastCodex = null;
function collectionPost(path, body){
  return authFetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) })
    .then(async res => ({ ok: res.ok, data: await res.json() }));
}

function renderMissions(){
  const box = document.getElementById('missionBox');
  const c = lastStatus && lastStatus.collection;
  if (!c) { box.innerHTML = ''; return; }
  const m = c.missions;
  const rows = m.list.map(x => {
    const pct = Math.min(100, x.progress / x.goal * 100);
    const action = x.claimable
      ? `<button class="shop-btn achievement-btn" data-mission="${x.key}">받기</button>`
      : `<span class="achievement-state">${x.claimed ? '✔ 완료' : `${x.progress}/${x.goal}`}</span>`;
    return `<div class="achievement-row ${x.claimable ? 'claimable' : ''} ${x.claimed ? 'done' : ''}">
      <span class="achievement-emoji">${x.emoji}</span>
      <div class="achievement-info">
        <div class="achievement-title">${escapeHtml(x.text)}</div>
        <div class="achievement-goal">보상 💎 ${x.shards}</div>
        <div class="time-bar-wrap"><div class="time-bar-fill" style="width:${pct}%"></div></div>
      </div>${action}</div>`;
  }).join('');
  const all = m.allClear;
  const allAction = all.claimable
    ? `<button class="shop-btn achievement-btn" data-mission="allClear">받기</button>`
    : `<span class="achievement-state">${all.claimed ? '✔ 완료' : '보너스'}</span>`;
  box.innerHTML = `
    <div class="mission-head"><span>📅 오늘의 미션</span><span class="mission-shards">💎 ${formatGold(c.shards)}</span></div>
    <p class="mission-sub">교체까지 ${formatRemaining(new Date(m.resetsAt) - adjustedNow())} · 자리 비운 동안의 자동 개봉·합성은 집계되지 않음</p>
    ${rows}
    <div class="achievement-row mission-all ${all.claimable ? 'claimable' : ''} ${all.claimed ? 'done' : ''}">
      <span class="achievement-emoji">🏆</span>
      <div class="achievement-info"><div class="achievement-title">오늘의 미션 모두 완료</div><div class="achievement-goal">보상 💎 ${all.shards}</div></div>
      ${allAction}</div>`;
}
document.getElementById('missionBox').addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-mission]');
  if (!btn) return;
  btn.disabled = true;
  const { ok, data } = await collectionPost('/api/box/mission', { key: btn.dataset.mission });
  showToast(data.message, !ok);
  await refreshStatus();
  renderAchievements();
});

function renderShardBar(){
  const bar = document.getElementById('shardBar');
  const c = lastStatus && lastStatus.collection;
  if (!c) { bar.innerHTML = ''; return; }
  bar.innerHTML = `
    <div class="shard-top"><span>💎 신화 조각 <strong>${formatGold(c.shards)}</strong></span><span class="shard-stars">각성 ★${c.stars}</span></div>
    <div class="shard-actions">
      <button class="shard-btn" id="shardShopBtn" ${c.shards >= c.choiceBoxPrice ? '' : 'disabled'}>🎁 선택 상자 (💎${c.choiceBoxPrice})</button>
    </div>
`;
}
document.getElementById('shardBar').addEventListener('click', async (e) => {
  // 중복 신화는 정산 때 저절로 조각이 되므로 분해 버튼은 없앴습니다. 여기서는 조각 상점만
  const btn = e.target.closest('#shardShopBtn');
  if (!btn || btn.disabled) return;
  btn.disabled = true;
  const { ok, data } = await collectionPost('/api/box/shard-shop', { item: 'choiceBox' });
  showToast(data.message, !ok);
  await refreshStatus();
  renderShardBar();
});

function renderSetPanel(data){
  const panel = document.getElementById('setPanel');
  const sets = data.sets;
  if (!sets) { panel.innerHTML = ''; return; }
  const motifDone = sets.motifs.filter(m => m.complete).length;
  const themeChips = sets.themes.map(t => `
    <div class="set-chip ${t.complete ? 'done' : ''}">
      <span class="set-chip-name">${t.emoji} ${escapeHtml(t.name)} <small>${t.have}/${t.total}</small></span>
      <span class="set-chip-bonus">${(([label, value]) => `<span class="ef-label">${escapeHtml(label)}</span><span class="ef-value">${escapeHtml(value)}</span>`)(splitEffectText(t.bonusText))}</span>
    </div>`).join('');
  const motifChips = sets.motifs.map(m => `<span class="motif-chip ${m.complete ? 'done' : ''}">${m.emoji}<span class="motif-name">${escapeHtml(m.name)}</span><small>${m.have}/${m.total}</small></span>`).join('');
  const milestones = (data.milestones || []).map(m => `
    <div class="milestone ${m.reached ? 'done' : ''}">
      <span class="milestone-count">${m.count}종</span>
      <span class="milestone-text">${m.emoji} ${escapeHtml(m.text)}</span>
      <span class="milestone-state">${m.reached ? '✔' : `${Math.max(0, m.count - data.obtained)}종 남음`}</span>
    </div>`).join('');
  panel.innerHTML = `
    <h3 class="dex-heading">🏁 도감 마일스톤</h3>
    <div class="milestone-list">${milestones}</div>
    <h3 class="dex-heading">🧩 세트 효과</h3>
    <div class="set-section">
      <p class="set-title">테마 세트 <small>같은 색 테마를 모두 모으면 보너스</small></p>
      <div class="set-chips">${themeChips}</div>
      <p class="set-title">모양 세트 <strong>${motifDone}/${sets.motifs.length}</strong> <small>같은 모양 4종 완성마다 전체 수입 +${sets.motifBonusPercent}%</small></p>
      <div class="motif-chips">${motifChips}</div>
    </div>`;
}

// 각성 창
let awakenKey = null;
function openAwaken(key){
  if (!lastCodex) return;
  const item = lastCodex.groups.flatMap(g => g.items).find(i => i.key === key);
  if (!item) return;
  awakenKey = key;
  const level = item.awaken || 0;
  const max = lastCodex.awakenMax;
  const shards = lastStatus && lastStatus.collection ? lastStatus.collection.shards : lastCodex.shards;
  document.getElementById('awakenIcon').innerHTML = itemIconHtml(key, 'awaken-icon');
  document.getElementById('awakenName').textContent = item.name;
  document.getElementById('awakenStars').innerHTML = `${'★'.repeat(level)}<span class="off">${'★'.repeat(max - level)}</span>`;
  document.getElementById('awakenEffect').textContent = `지금 효과 ${item.effectNow || item.effect.per}\n각성 ★마다 효과 +${lastCodex.awakenEffectPercent}% · ★10이면 3배`;
  const btn = document.getElementById('awakenBtn');
  if (level >= max) {
    document.getElementById('awakenCost').textContent = '최고 단계 달성!';
    btn.disabled = true;
  } else {
    const cost = lastCodex.awakenCosts[level];
    document.getElementById('awakenCost').textContent = `★${level + 1} 각성: 💎 ${cost} (보유 ${formatGold(shards)})`;
    btn.disabled = shards < cost;
  }
  document.getElementById('awakenOverlay').classList.add('show');
}
document.getElementById('codexGroups').addEventListener('click', (e) => {
  if (currentMode !== 'collection') return; // 각성은 수집모드에서만
  const card = e.target.closest('[data-awaken-key]');
  if (card) openAwaken(card.dataset.awakenKey);
});
document.getElementById('awakenCloseBtn').addEventListener('click', () => document.getElementById('awakenOverlay').classList.remove('show'));
document.getElementById('awakenBtn').addEventListener('click', async function(){
  if (!awakenKey) return;
  this.disabled = true;
  const { ok, data } = await collectionPost('/api/box/awaken', { key: awakenKey });
  showToast(data.message, !ok);
  await refreshStatus();
  await loadCodex();
  openAwaken(awakenKey);
});

// -------------------------------
// 신화 스킬 (홈 화면 스킬 줄)
// 효과 종류별 신화를 가지면 열리고, 누르면 사용 → 대기시간. 높은 단계 신화일수록 강함.
// -------------------------------
let cachedSkills = [];
let skillReadyAt = {};
let skillBuffEnds = {};
const TIER_MARKS = ['Ⅰ', 'Ⅱ', 'Ⅲ', 'Ⅳ'];
function applySkills(skills){
  if (!skills) return;
  cachedSkills = skills.list;
  const now = adjustedNow().getTime();
  skillReadyAt = Object.fromEntries(skills.list.map(s => [s.type, now + s.remainingMs]));
  skillBuffEnds = {
    luck: skills.active.luck ? { value: skills.active.luck.value, until: new Date(skills.active.luck.until).getTime() } : null,
    boxDiscount: skills.active.boxDiscount ? { value: skills.active.boxDiscount.value, until: new Date(skills.active.boxDiscount.until).getTime() } : null,
    upgradeDiscount: skills.active.upgradeDiscount,
  };
  // 아직 못 여는 스킬은 홈에 보이지 않게 (열린 것만, 하나도 없으면 스킬 칸 자체를 숨김)
  const unlocked = skills.list.filter(s => s.unlocked);
  document.getElementById('skillBar').classList.toggle('hidden', unlocked.length === 0);
  document.getElementById('skillRow').innerHTML = unlocked.map(s => `
    <button class="skill-btn ${s.unlocked ? '' : 'locked'}" data-skill="${s.type}" aria-label="${escapeHtml(s.name)}">
      <span class="skill-emoji" data-fb="${s.unlocked ? escapeHtml(s.name) : '잠김'}">${s.unlocked ? s.emoji : '🔒'}</span>
      ${s.unlocked ? `<span class="skill-tier">${TIER_MARKS[s.tier - 1]}</span>` : ''}
      <span class="skill-cd" data-skill-cd="${s.type}"></span>
    </button>`).join('');
  renderSkillTimers();
}
function renderSkillTimers(){
  if (!cachedSkills.length) return;
  const now = adjustedNow().getTime();
  for (const s of cachedSkills) {
    const el = document.querySelector(`[data-skill-cd="${s.type}"]`);
    if (!el) continue;
    const left = s.unlocked ? Math.max(0, skillReadyAt[s.type] - now) : 0;
    el.textContent = left <= 0 ? ''
      : left >= 3600000 ? `${Math.floor(left / 3600000)}h${String(Math.floor(left % 3600000 / 60000)).padStart(2, '0')}`
      : `${Math.ceil(left / 60000)}분`;
    el.parentElement.classList.toggle('cooling', left > 0);
    el.parentElement.classList.toggle('ready', s.unlocked && left === 0);
  }
  const buffs = [];
  const clock = (ms) => `${Math.floor(ms / 60000)}:${String(Math.floor(ms % 60000 / 1000)).padStart(2, '0')}`;
  if (skillBuffEnds.luck && skillBuffEnds.luck.until > now) buffs.push(`🍀 +${skillBuffEnds.luck.value}% ${clock(skillBuffEnds.luck.until - now)}`);
  if (skillBuffEnds.boxDiscount && skillBuffEnds.boxDiscount.until > now) buffs.push(`🏷️ -${skillBuffEnds.boxDiscount.value}% ${clock(skillBuffEnds.boxDiscount.until - now)}`);
  if (skillBuffEnds.upgradeDiscount) buffs.push(skillBuffEnds.upgradeDiscount >= 100 ? '🔨 다음 강화 무료' : `🔨 다음 강화 -${skillBuffEnds.upgradeDiscount}%`);
  document.getElementById('skillBuffs').textContent = buffs.join(' · ');
}
document.getElementById('skillRow').addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-skill]');
  if (!btn) return;
  const s = cachedSkills.find(x => x.type === btn.dataset.skill);
  if (!s) return;
  if (!s.unlocked) {
    askConfirm({ title: `🔒 ${s.name}`, text: `${s.desc}\n이 종류의 신화를 하나라도 가지면 열립니다.\n높은 단계(Ⅰ~Ⅳ) 신화일수록 강해집니다.`, ok: '확인', cancel: null });
    return;
  }
  const left = Math.max(0, skillReadyAt[s.type] - adjustedNow().getTime());
  if (left > 0) {
    showToast(`${s.emoji} ${s.name}: ${Math.ceil(left / 60000)}분 뒤 사용 가능`);
    return;
  }
  const hours = Math.floor(s.cooldownMs / 3600000);
  const mins = Math.round(s.cooldownMs % 3600000 / 60000);
  const cdText = `${hours ? `${hours}시간` : ''}${hours && mins ? ' ' : ''}${mins ? `${mins}분` : ''}`;
  const ok = await askConfirm({
    title: `${s.emoji} ${s.name} ${TIER_MARKS[s.tier - 1]}`,
    text: `${s.desc}\n사용 후 대기시간 ${cdText}${s.stars ? ` (각성 ★${s.stars} 단축)` : ''}`,
    ok: '사용',
  });
  if (!ok) return;
  const { ok: done, data } = await collectionPost('/api/box/skill', { type: s.type });
  showToast(data.message, !done);
  if (done && data.totalTreasure != null) setGold(data.totalTreasure);
  await refreshStatus();
});

// -------------------------------
// 방명록
// -------------------------------
const guestbookInput = document.getElementById('guestbookInput');
let guestbookOldestId = null;

function formatTimeAgo(iso){
  const sec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (sec < 60) return '방금';
  if (sec < 3600) return `${Math.floor(sec / 60)}분 전`;
  if (sec < 86400) return `${Math.floor(sec / 3600)}시간 전`;
  if (sec < 86400 * 7) return `${Math.floor(sec / 86400)}일 전`;
  const d = new Date(iso);
  return `${d.getMonth() + 1}월 ${d.getDate()}일`;
}
function renderGuestbookEntry(e){
  const title = e.title ? `<span class="rank-title" title="${escapeHtml(e.title.name)}">${e.title.emoji}</span>` : '';
  const action = e.isMine
    ? `<button class="link-btn" data-gb-delete="${e.id}">삭제</button>`
    : `<span class="gb-actions"><button class="link-btn" data-gb-report="${e.id}">신고</button><button class="link-btn" data-gb-block="${e.authorId}" data-gb-name="${escapeHtml(e.nickname)}">차단</button></span>`;
  return `
    <div class="guestbook-entry${e.isMine ? ' mine' : ''}">
      <div class="guestbook-meta"><strong>${title}${escapeHtml(e.nickname)}${transcendBadgeHtml(e.title && e.title.transcend)}</strong><small>${formatTimeAgo(e.createdAt)}</small>${action}</div>
      <p class="guestbook-text" data-user-text>${escapeHtml(filterChat(e.message))}</p>
    </div>`;
}
async function loadGuestbook(more = false){
  const listEl = document.getElementById('guestbookList');
  const moreBtn = document.getElementById('guestbookMoreBtn');
  // 이미 글이 보이고 있으면 지우지 않고 새 목록이 오면 한 번에 바꿉니다(깜빡임 방지).
  if (!more && !listEl.querySelector('.guestbook-entry')) listEl.innerHTML = '<p class="guestbook-empty">불러오는 중...</p>';
  try {
    const res = await authFetch(`/api/guestbook${more && guestbookOldestId ? `?before=${guestbookOldestId}` : ''}`);
    const data = await res.json();
    if (!res.ok) throw new Error(data.message);
    const html = data.entries.map(renderGuestbookEntry).join('');
    if (more) listEl.insertAdjacentHTML('beforeend', html);
    else listEl.innerHTML = html || '<p class="guestbook-empty">아직 글이 없습니다. 첫 인사를 남겨 보십시오!</p>';
    if (data.entries.length) guestbookOldestId = data.entries[data.entries.length - 1].id;
    moreBtn.classList.toggle('hidden', !data.hasMore);
  } catch (err) {
    if (!more && !listEl.querySelector('.guestbook-entry')) listEl.innerHTML = '<p class="guestbook-empty">방명록을 불러오지 못했습니다.</p>';
  }
}
guestbookInput.addEventListener('input', () => {
  document.getElementById('guestbookCount').textContent = `${[...guestbookInput.value].length} / 200`;
});
document.getElementById('guestbookForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = document.getElementById('guestbookSubmitBtn');
  if (!guestbookInput.value.trim()) return;
  btn.disabled = true;
  try {
    const res = await authFetch('/api/guestbook', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: guestbookInput.value }),
    });
    const data = await res.json();
    if (!res.ok) { showToast(data.message, true); return; }
    guestbookInput.value = '';
    document.getElementById('guestbookCount').textContent = '0 / 200';
    // 목록을 다시 불러오지 않고 방금 쓴 글만 맨 위에 추가합니다.
    const listEl = document.getElementById('guestbookList');
    listEl.querySelector('.guestbook-empty')?.remove();
    listEl.insertAdjacentHTML('afterbegin', renderGuestbookEntry(data.entry));
    listEl.firstElementChild.classList.add('just-added');
  } finally {
    btn.disabled = false;
  }
});
document.getElementById('guestbookMoreBtn').addEventListener('click', () => loadGuestbook(true));
document.getElementById('guestbookList').addEventListener('click', async (e) => {
  const block = e.target.closest('[data-gb-block]');
  if (block) { blockUser(Number(block.dataset.gbBlock), block.dataset.gbName); return; }
  const del = e.target.closest('[data-gb-delete]');
  const rep = e.target.closest('[data-gb-report]');
  if (!del && !rep) return;
  const ok = del
    ? await askConfirm({ title: '글 삭제', text: '삭제한 글은 되돌릴 수 없습니다.', ok: '삭제', danger: true })
    : await askConfirm({ title: '🚩 글 신고', text: '신고한 글은 바로 숨겨지고, 여러 명이 신고하면 모두에게 숨겨집니다.', ok: '신고', danger: true });
  if (!ok) return;
  const id = (del || rep).dataset[del ? 'gbDelete' : 'gbReport'];
  const res = await authFetch(del ? `/api/guestbook/${id}` : `/api/guestbook/${id}/report`, { method: del ? 'DELETE' : 'POST' });
  const data = await res.json();
  showToast(data.message, !res.ok);
  if (res.ok) (del || rep).closest('.guestbook-entry').remove();
});

// -------------------------------
// 신화 선택 상자 (수집모드): 칭호 달성·큰 업적 보상. 아직 도감에 없는 신화 중 1종을 골라 받습니다.
// -------------------------------
const choiceOverlay = document.getElementById('choiceOverlay');
let choiceBoxCount = 0;
let pickedChoiceKey = null;
function applyChoiceBox(choiceBox, rankReward){
  if (rankReward) showToast(`${rankReward.rank.emoji} ${rankReward.rank.name} 달성! 🎁 신화 선택 상자 +${rankReward.count}`);
  choiceBoxCount = choiceBox ? choiceBox.count : 0;
  const usable = choiceBox && choiceBox.count > 0 && choiceBox.remainingMythics > 0;
  document.getElementById('choiceBoxCount').textContent = choiceBoxCount;
  document.getElementById('choiceBoxBtn').classList.toggle('hidden', !usable);
}
async function openChoiceBox(){
  pickedChoiceKey = null;
  const grid = document.getElementById('choiceGrid');
  const confirmBtn = document.getElementById('choiceConfirmBtn');
  confirmBtn.disabled = true;
  document.getElementById('choicePicked').textContent = '받을 신화를 선택하십시오';
  document.getElementById('choiceSub').textContent = `아직 없는 신화 중 1종 선택 · 보유 ${choiceBoxCount}개`;
  grid.innerHTML = '<p class="guestbook-empty">불러오는 중...</p>';
  choiceOverlay.classList.add('show');
  try {
    const res = await authFetch('/api/box/codex');
    const data = await res.json();
    if (!res.ok) throw new Error(data.message);
    // 오늘 등장 중인 묶음이 맨 앞 (서버가 이미 그 순서로 줌)
    const missing = data.groups.flatMap(g => g.items.filter(i => !i.obtained).map(i => ({ ...i, isToday: g.isCurrent })));
    grid.innerHTML = missing.map(i => `
      <button class="codex-card choice-option" data-choice="${i.key}" data-effect="${escapeHtml(i.effect.per)}">
        <span class="tier-badge">${'Ⅰ Ⅱ Ⅲ Ⅳ'.split(' ')[i.tier - 1]}</span>
        ${i.isToday ? '<span class="choice-today">오늘</span>' : ''}
        ${itemIconHtml(i.key, 'codex-icon', true)}
        <div class="codex-effect">${effectStackHtml(i.effect.per)}</div>
      </button>`).join('') || '<p class="guestbook-empty">도감을 모두 채웠습니다!</p>';
  } catch (err) {
    grid.innerHTML = '<p class="guestbook-empty">불러오지 못했습니다.</p>';
  }
}
document.getElementById('choiceBoxBtn').addEventListener('click', openChoiceBox);
document.getElementById('choiceCloseBtn').addEventListener('click', () => choiceOverlay.classList.remove('show'));
document.getElementById('choiceGrid').addEventListener('click', (e) => {
  const card = e.target.closest('[data-choice]');
  if (!card) return;
  pickedChoiceKey = card.dataset.choice;
  document.querySelectorAll('#choiceGrid [data-choice]').forEach(el => el.classList.toggle('picked', el === card));
  document.getElementById('choicePicked').textContent = `선택: ${card.dataset.effect} 효과의 신화`;
  document.getElementById('choiceConfirmBtn').disabled = false;
});
document.getElementById('choiceConfirmBtn').addEventListener('click', async function(){
  if (!pickedChoiceKey) return;
  this.disabled = true;
  try {
    const res = await authFetch('/api/box/choose-mythic', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key: pickedChoiceKey }),
    });
    const data = await res.json();
    if (!res.ok) { showToast(data.message, true); this.disabled = false; return; }
    choiceOverlay.classList.remove('show');
    showMythicPopup(data.obtained, false, '🎁 신화 선택 상자 ✦');
    await refreshStatus();
    if (currentTab === 'dex') loadCodex();
  } catch (err) {
    this.disabled = false;
  }
});

// -------------------------------
// 게임 안 확인창: askConfirm({ title, text, ok, cancel, danger }) → 확인하면 true
// (브라우저 기본 confirm/alert 창은 쓰지 않습니다. cancel: null 이면 확인 버튼만)
// -------------------------------
const confirmOverlay = document.getElementById('confirmOverlay');
let confirmResolve = null;
function askConfirm({ title, text, ok = '확인', cancel = '취소', danger = false }){
  if (confirmResolve) confirmResolve(false);
  document.getElementById('confirmTitle').textContent = title || '';
  document.getElementById('confirmText').textContent = text || '';
  const okBtn = document.getElementById('confirmOkBtn');
  const cancelBtn = document.getElementById('confirmCancelBtn');
  okBtn.textContent = ok;
  okBtn.classList.toggle('danger', danger);
  cancelBtn.textContent = cancel || '';
  cancelBtn.classList.toggle('hidden', !cancel);
  confirmOverlay.classList.add('show');
  return new Promise(resolve => { confirmResolve = resolve; });
}
function closeConfirm(result){
  confirmOverlay.classList.remove('show');
  if (confirmResolve) { const r = confirmResolve; confirmResolve = null; r(result); }
}
document.getElementById('confirmOkBtn').addEventListener('click', () => closeConfirm(true));
document.getElementById('confirmCancelBtn').addEventListener('click', () => closeConfirm(false));
confirmOverlay.addEventListener('click', (e) => { if (e.target === confirmOverlay) closeConfirm(false); });

// -------------------------------
// 뒤로가기 (안드로이드 뒤로 버튼 · 브라우저 뒤로)
// 게임에 들어오면 history에 "보호용" 기록을 하나 쌓아 두고, 뒤로가기가 그 기록을 지우면(popstate) 직접 처리합니다.
//   1) 창(오버레이)이 열려 있으면 → 그 창만 닫기
//   2) 광장이 아닌 화면이면 → 들어온 곳으로 (상자방은 광장으로)
//   3) 광장이면 → "종료하시겠습니까?" 창. 이때는 보호용 기록을 다시 쌓지 않으므로 뒤로가기를 한 번 더 누르면 그대로 종료됩니다.
// -------------------------------
const exitOverlay = document.getElementById('exitOverlay');
const OVERLAY_CLOSE_BUTTONS = {
  awayOverlay: 'awayCloseBtn', goldenInfoOverlay: 'goldenInfoCloseBtn', seasonOverlay: 'seasonOverlayCloseBtn',
  incomeOverlay: 'incomeHelpCloseBtn', settingsOverlay: 'settingsCloseBtn', modePickerOverlay: 'modePickerCloseBtn',
  choiceOverlay: 'choiceCloseBtn', deleteAccountOverlay: 'deleteAccountCancelBtn', boxPriceOverlay: 'boxPriceCloseBtn',
  awakenOverlay: 'awakenCloseBtn', userActionOverlay: 'userActionCloseBtn', blockListOverlay: 'blockListCloseBtn',
  emailOverlay: 'emailCloseBtn',
};
// 보호용 기록에는 이 페이지만의 표시를 붙입니다. 새 버전 안내로 다시 불러오면 이전 기록(표시가 다름)이 지금 칸이 되므로
// 그 위에 새로 쌓아야 합니다. (예전엔 true 하나라 다시 불러온 뒤 보호 기록이 없어 뒤로가기로 앱이 꺼졌음)
const BACK_GUARD_ID = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
// 크롬(TWA 앱 포함)은 사람이 화면을 만지지 않은 채(뒤로가기 처리 중 등) 쌓인 기록을 뒤로가기에서 건너뜀 → 그 기록은 믿을 수 없음
// guardByTouch: 지금 보호 기록이 화면을 만지는 중에 쌓였는지. 아니면 다음에 화면을 만질 때 새로 한 번 더 쌓음
// (예전: 보호 기록이 이미 있으면 다시 안 쌓아서, 팝업을 뒤로가기로 닫은 다음 팝업에서 뒤로가기를 누르면 앱이 꺼졌음 · 2026-12-06 제보)
let guardByTouch = false;
function armBackGuard(force = false){
  if (NATIVE_APP) return; // 새 앱은 뒤로 버튼을 직접 받음 (아래 backButton)
  if (!force && history.state && history.state.boxGameGuard === BACK_GUARD_ID) return;
  history.pushState({ boxGameGuard: BACK_GUARD_ID }, '');
  guardByTouch = Boolean(navigator.userActivation ? navigator.userActivation.isActive : true);
}
// 손가락은 떼는 순간(pointerup)부터 '사람이 만짐'으로 쳐짐 → 그때 다시 쌓아야 건너뛰지 않음
document.addEventListener('pointerup', () => {
  if (!document.body.classList.contains('in-game') || exitOverlay.classList.contains('show')) return;
  const guarded = history.state && history.state.boxGameGuard === BACK_GUARD_ID;
  if (!guarded || !guardByTouch) armBackGuard(true);
}, true);
// 뒤로가기 처리. false = 처리할 것이 없음(종료해도 됨)
function handleBack(){
  if (!document.body.classList.contains('in-game')) return false; // 로그인 화면에서는 기본 동작(종료)
  if (exitOverlay.classList.contains('show')) return false; // 종료 창에서 한 번 더 누름 → 종료
  if (!guideLayer.classList.contains('hidden')) { endGuide(); armBackGuard(); return true; }
  if (confirmOverlay.classList.contains('show')) { closeConfirm(false); armBackGuard(); return true; }
  // 사냥방: 창이 열려 있지 않으면 나가기 확인
  if (typeof hunt !== 'undefined' && hunt.room && currentTab === 'lobby' && !document.querySelector('.info-overlay.show, .overlay.show')) {
    armBackGuard();
    document.getElementById('huntLeaveBtn').click();
    return true;
  }
  const openOverlay = Object.keys(OVERLAY_CLOSE_BUTTONS).find(id => document.getElementById(id).classList.contains('show'));
  if (openOverlay) {
    document.getElementById(OVERLAY_CLOSE_BUTTONS[openOverlay]).click();
    armBackGuard();
    return true;
  }
  // 목록에 없는 창(미션·출석·오늘의 신화·상자 구매·알림 설정 등)도 열려 있으면 그 창만 닫습니다.
  // 창 안의 "…CloseBtn" 버튼이 있으면 그것을 눌러 닫고(닫을 때 하는 일까지), 없으면 그냥 숨김
  const anyOpen = [...document.querySelectorAll('.info-overlay.show, .overlay.show, #mythicPopup.show')].pop();
  if (anyOpen) {
    const closeBtn = anyOpen.querySelector('[id$="CloseBtn"]');
    if (closeBtn) closeBtn.click(); else anyOpen.classList.remove('show');
    armBackGuard();
    return true;
  }
  if (currentTab !== MAIN_TAB) {
    goBack();
    armBackGuard();
    return true;
  }
  exitOverlay.classList.add('show'); // 보호용 기록 없이 띄움: 다음 뒤로가기는 종료
  return true;
}
window.addEventListener('popstate', () => { if (!NATIVE_APP) handleBack(); });
// 새 앱(Capacitor): 안드로이드 뒤로 버튼을 직접 받음. 처리할 것이 없으면 앱 종료
if (nativePlugin('App')) {
  nativePlugin('App').addListener('backButton', () => { if (!handleBack()) nativePlugin('App').exitApp(); });
}
document.getElementById('exitStayBtn').addEventListener('click', () => {
  exitOverlay.classList.remove('show');
  armBackGuard();
});
document.getElementById('exitQuitBtn').addEventListener('click', () => {
  if (nativePlugin('App')) { nativePlugin('App').exitApp(); return; }
  // 앱(TWA·설치 앱)에서는 첫 화면에서 뒤로 가면 종료됩니다. 안 되는 환경이면 창 닫기를 시도하고, 그래도 남아 있으면 안내.
  history.back();
  setTimeout(() => { window.close(); }, 150);
  setTimeout(() => { if (!document.hidden) showToast('뒤로가기를 한 번 더 누르면 종료됩니다'); }, 600);
});

// -------------------------------
// 화면 가이드 (설정 → 게임 가이드). 처음 들어오면 대신 상자 위 "두드려 보십시오" 안내만 나옵니다
// 실제 화면의 해당 부분을 밝게 비추고(나머지는 어둡게) 설명 말풍선을 띄웁니다.
// -------------------------------
const GUIDE_STEPS = [
  { target: '#backToPlazaBtn', title: '광장', text: '게임의 중심입니다. 다른 사람과 대화하고, 방을 만들어 던전과 사냥터에서 함께 사냥합니다.' },
  { target: '#chest', title: '📦 상자 두드리기', text: '상자를 두드리면 게이지가 차고, 가득 차면 상자가 열립니다. 저절로 쌓인 상자는 두드릴 때마다 1개씩 열립니다. 두드려서 상자 8개를 열면 피버 타임(20초 동안 2배 빠르게)이 됩니다. 가끔 상자 5개가 한 번에 열리는 대박 상자도 나옵니다.' },
  { target: '.gold-row', title: '💰 골드 수입', text: '모은 아이템이 매 분 골드를 벌어 줍니다. 접속하지 않아도 쌓입니다.' },
  { target: () => currentMode === 'collection' ? '#homeBagBtn' : '#rebirthGoalBox',
    title: () => currentMode === 'collection' ? '📖 수집모드 목표' : '🏁 기록모드 목표',
    text: () => currentMode === 'collection'
      ? '신화 100종 도감을 채우는 모드. 가방 위쪽의 도감에서 진행을 봅니다. 도감이 늘어날수록 칭호가 오르고 선택 상자를 받습니다.'
      : '30만 골드를 가장 빨리 모으는 레이스. 다 모으면 환생하고 기록이 랭킹에 올라갑니다.' },
  { target: '#quickRow', title: '바로가기', text: '오늘의 신화, 골드로 상자 구매, 미션, 랭킹, 방명록을 여기서 엽니다. 출석 보상은 설정에 있고, 받을 것이 있으면 빨간 점이 표시됩니다.' },
  { target: '#homeBagBtn', title: '가방 · 강화', text: '모은 아이템을 보고 합성합니다. 가방 위쪽의 강화에서 골드로 수입·상자 생성 속도·창고·행운을 올립니다. 자리 비움 자동 개봉을 사 두면 접속하지 않은 동안에도 상자가 열립니다.' },
  { target: '#modeBadge', title: '🎮 모드 전환', text: '기록모드와 수집모드는 따로 저장됩니다. 여기를 눌러 언제든 오갈 수 있습니다.' },
];
const guideLayer = document.getElementById('guideLayer');
let guideSteps = [];
let guideIndex = 0;
const guideValue = (v) => (typeof v === 'function' ? v() : v);
function guideKey(){ return `boxGameGuide:${currentUser && currentUser.id}`; }
function startGuide(){
  if (currentTab !== 'home') goTab('home');
  try { localStorage.setItem(guideKey(), '1'); } catch (e) { /* 무시 */ }
  // 지금 화면에 보이는 대상만 안내합니다 (예: 기록모드엔 도감 카드가 없음)
  guideSteps = GUIDE_STEPS.filter(step => {
    const el = document.querySelector(guideValue(step.target));
    return el && el.offsetParent !== null;
  });
  if (guideSteps.length === 0) return;
  guideIndex = 0;
  guideLayer.classList.remove('hidden');
  showGuideStep();
}
function endGuide(){
  guideLayer.classList.add('hidden');
  const screen = document.querySelector('body > .card:not(.hidden)');
  if (screen) screen.scrollTo({ top: 0, behavior: 'smooth' });
}
function showGuideStep(){
  const step = guideSteps[guideIndex];
  const el = document.querySelector(guideValue(step.target));
  if (!el) { nextGuideStep(); return; }
  document.getElementById('guideStep').textContent = `${guideIndex + 1} / ${guideSteps.length}`;
  document.getElementById('guideTitle').textContent = guideValue(step.title);
  document.getElementById('guideText').textContent = guideValue(step.text);
  document.getElementById('guideNextBtn').textContent = guideIndex === guideSteps.length - 1 ? '시작하기' : '다음';
  el.scrollIntoView({ block: 'center', behavior: 'smooth' });
  // 스크롤이 길면 350ms 안에 안 끝나서, 스크롤 중에는 scroll 이벤트로 계속 따라가고 끝난 뒤 한 번 더 맞춥니다.
  placeGuide();
  setTimeout(placeGuide, 350);
  setTimeout(placeGuide, 800);
}
function placeGuide(){
  if (guideLayer.classList.contains('hidden')) return;
  const step = guideSteps[guideIndex];
  const el = document.querySelector(guideValue(step.target));
  if (!el) return;
  const r = el.getBoundingClientRect();
  const pad = 6;
  const spot = document.getElementById('guideSpot');
  spot.style.left = `${r.left - pad}px`;
  spot.style.top = `${r.top - pad}px`;
  spot.style.width = `${r.width + pad * 2}px`;
  spot.style.height = `${r.height + pad * 2}px`;
  // 대상이 화면 아래쪽이면 말풍선을 위에, 위쪽이면 아래에 띄웁니다.
  const tip = document.getElementById('guideTip');
  const below = r.top + r.height / 2 < window.innerHeight / 2;
  tip.style.top = below ? `${Math.min(r.bottom + 14, window.innerHeight - tip.offsetHeight - 12)}px` : '';
  tip.style.bottom = below ? '' : `${Math.max(window.innerHeight - r.top + 14, 12)}px`;
}
function nextGuideStep(){
  guideIndex++;
  if (guideIndex >= guideSteps.length) endGuide();
  else showGuideStep();
}
document.getElementById('guideNextBtn').addEventListener('click', nextGuideStep);
document.getElementById('guideSkipBtn').addEventListener('click', endGuide);
window.addEventListener('resize', placeGuide);
let guideScrollFrame = 0;
// 화면 안쪽 스크롤도 잡도록 capture (scroll 이벤트는 위로 전달되지 않음)
document.addEventListener('scroll', () => {
  if (guideLayer.classList.contains('hidden') || guideScrollFrame) return;
  guideScrollFrame = requestAnimationFrame(() => { guideScrollFrame = 0; placeGuide(); });
}, { passive: true, capture: true });
document.getElementById('openGuideBtn').addEventListener('click', () => {
  settingsOverlay.classList.remove('show');
  setTimeout(startGuide, 200);
});

// -------------------------------
// 설정 (상단 ⚙️): 초심으로 돌아가기, 로그아웃, 개인정보처리방침, 계정 삭제
// -------------------------------
const settingsOverlay = document.getElementById('settingsOverlay');
document.getElementById('settingsBtn').addEventListener('click', () => {
  document.getElementById('settingsNickname').textContent = currentUser ? currentUser.nickname : '';
  document.getElementById('settingsEmail').textContent = currentUser ? (currentUser.is_guest ? '손님 계정 · 이 기기에만 저장됨' : currentUser.email) : '';
  renderEmailState();
  settingsOverlay.classList.add('show');
});
document.getElementById('settingsCloseBtn').addEventListener('click', () => settingsOverlay.classList.remove('show'));
// 설정 창이 닫히면(어떻게 닫히든) 빨간 점은 본 것으로 → 7일 동안 숨김
new MutationObserver(() => {
  if (settingsOverlay.classList.contains('show') || !guestDotOn) return;
  try { localStorage.setItem(SETTINGS_DOT_KEY, String(Date.now())); } catch (e) { /* 무시 */ }
  renderEmailState();
}).observe(settingsOverlay, { attributes: true, attributeFilter: ['class'] });
// 설정 안의 버튼을 누르면 창을 닫고 진행합니다(확인창·계정 삭제 창이 그 위에 뜨도록).
['installAppBtn', 'resetRunBtn', 'logoutBtn', 'openDeleteAccountBtn', 'openBlockListBtn', 'openEmailVerifyBtn', 'openEmailChangeBtn'].forEach(id =>
  document.getElementById(id).addEventListener('click', () => settingsOverlay.classList.remove('show'), true));

// -------------------------------
// 앱으로 설치 (설정 안 버튼)
// - 안드로이드 크롬 등: 브라우저가 "설치 가능"을 알려줄 때(beforeinstallprompt)만 버튼을 보여주고, 누르면 설치 창을 띄웁니다.
// - 아이폰 사파리: 설치 창을 띄울 수 없어서 "홈 화면에 추가" 방법을 안내합니다.
// - 이미 앱으로 실행 중이면 버튼을 숨깁니다.
// -------------------------------
const installAppBtn = document.getElementById('installAppBtn');
let deferredInstallPrompt = null;
const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
const isIosSafari = () => /iphone|ipad|ipod/i.test(navigator.userAgent) && !/crios|fxios|kakaotalk|naver/i.test(navigator.userAgent);
function updateInstallButton(){
  installAppBtn.classList.toggle('hidden', isStandalone() || !(deferredInstallPrompt || isIosSafari()));
}
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault(); // 크롬 기본 안내 대신 설정의 버튼으로 설치합니다.
  deferredInstallPrompt = e;
  updateInstallButton();
});
window.addEventListener('appinstalled', () => {
  deferredInstallPrompt = null;
  updateInstallButton();
  showToast('📲 앱 설치 완료! 홈 화면에서 실행하십시오');
});
installAppBtn.addEventListener('click', async () => {
  if (deferredInstallPrompt) {
    deferredInstallPrompt.prompt();
    await deferredInstallPrompt.userChoice.catch(() => null);
    deferredInstallPrompt = null; // 한 번 쓴 설치 창은 다시 쓸 수 없습니다.
    updateInstallButton();
  } else if (isIosSafari()) {
    askConfirm({ title: '📲 홈 화면에 추가', text: 'Safari 아래쪽 공유 버튼(□↑)\n→ "홈 화면에 추가"', ok: '확인', cancel: null });
  }
});
updateInstallButton();

// -------------------------------
// 계정 삭제 (스토어 정책: 앱 안에서 계정을 지울 수 있어야 함)
// -------------------------------
document.getElementById('openDeleteAccountBtn').addEventListener('click', async () => {
  // 게스트는 비밀번호가 없으므로 확인만 받고 삭제
  if (currentUser && currentUser.is_guest) {
    const sure = await askConfirm({ title: '⚠️ 계정 삭제', text: '모든 기록이 즉시 삭제되고 복구할 수 없습니다.', ok: '영구 삭제', danger: true });
    if (!sure) return;
    const res = await authFetch('/api/auth/guest/delete', { method: 'POST' });
    const data = await res.json().catch(() => ({}));
    showToast(data.message || '삭제하지 못했습니다.', !res.ok);
    if (res.ok) { clearGuestCreds(); settingsOverlay.classList.remove('show'); performLogout(); }
    return;
  }
  document.getElementById('deleteAccountPassword').value = '';
  document.getElementById('deleteAccountError').style.display = 'none';
  document.getElementById('deleteAccountOverlay').classList.add('show');
});
document.getElementById('deleteAccountCancelBtn').addEventListener('click', () => {
  document.getElementById('deleteAccountOverlay').classList.remove('show');
});
document.getElementById('deleteAccountForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = document.getElementById('deleteAccountSubmitBtn');
  const errorEl = document.getElementById('deleteAccountError');
  const sure = await askConfirm({ title: '⚠️ 계정 삭제', text: '모든 기록이 즉시 삭제되고 복구할 수 없습니다.', ok: '영구 삭제', danger: true });
  if (!sure) return;
  btn.disabled = true;
  try {
    const res = await fetch(`${API_BASE}/api/auth/delete-account`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: currentUser.email, password: document.getElementById('deleteAccountPassword').value }),
    });
    const data = await res.json();
    if (!res.ok) {
      errorEl.textContent = data.message;
      errorEl.style.display = 'block';
      return;
    }
    document.getElementById('deleteAccountOverlay').classList.remove('show');
    showToast(data.message);
    performLogout();
  } catch (err) {
    errorEl.textContent = '서버에 연결할 수 없습니다.';
    errorEl.style.display = 'block';
  } finally {
    btn.disabled = false;
  }
});

// -------------------------------
// 🔮 신화 상자 (자동 개봉 중에 나온 신화. 내용물은 이미 정해져 있고, 유효기간 없음)
// -------------------------------
function applySealed(sealed){
  const btn = document.getElementById('sealedBtn');
  if (!sealed || sealed.count === 0) { btn.classList.add('hidden'); return; }
  document.getElementById('sealedCount').textContent = sealed.count;
  const since = sealed.since ? new Date(sealed.since) : null;
  document.getElementById('sealedSince').textContent = since
    ? `${since.getMonth() + 1}/${since.getDate()} ${String(since.getHours()).padStart(2, '0')}:${String(since.getMinutes()).padStart(2, '0')}부터 자동 개봉으로 획득`
    : '자리 비운 사이 도착';
  btn.classList.remove('hidden');
}

document.getElementById('sealedBtn').addEventListener('click', async function(){
  if (this.disabled) return;
  this.disabled = true;
  try {
    const res = await authFetch('/api/box/open-sealed', { method: 'POST' });
    const data = await res.json();
    if (!res.ok) { showToast(data.message, true); return; }
    this.classList.add('hidden');
    showOpenResult(`🔮 신화 상자 ${data.quantity}개 오픈`, data.obtained);
    if (window.FX) { FX.sound('mythic'); FX.vibrate('mythic'); }
    showMythicPopup(data.obtained, data.pityTriggered, `🔮 신화 상자에서 신화 ${data.quantity}개! ✦`);
    refreshStatus();
  } catch (err) {
    showToast('서버에 연결할 수 없습니다.', true);
  } finally {
    this.disabled = false;
  }
});

// 서버에서 받은 문자열(닉네임 등)을 innerHTML에 넣을 때는 반드시 이스케이프합니다. (저장형 XSS 방지)
function escapeHtml(str){
  return String(str).replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
}

// value: 기록 랭킹은 걸린 시간, 수집 랭킹은 "신화 N종"
function renderRankRow(rank, nickname, value, isMe, title){
  const titleHtml = title ? `<span class="rank-title" title="${escapeHtml(title.name)}">${title.emoji}</span>` : '';
  return `
    <div class="rank-row ${isMe ? 'me' : ''}">
      <span class="rank-num">#${rank}</span>
      <span class="rank-name">${titleHtml}${escapeHtml(nickname)}${transcendBadgeHtml(title && title.transcend)}${isMe ? ' (나)' : ''}</span>
      <span class="rank-time">${value}</span>
    </div>
  `;
}
function rankValue(type, r){
  return type === 'collection' ? `신화 ${r.count}종` : formatDuration(Math.floor(r.bestDurationMs / 1000));
}

// 랭킹 세 가지: 주간 사냥(광장에서 열면 처음) · 기록모드 = 시즌 환생 기록 · 수집모드 = 신화 수집
let currentRankType = 'record';
function setRankType(type){
  currentRankType = type;
  currentRankPage = 1;
  currentRankSeason = null;
  document.querySelectorAll('[data-rank-type]').forEach(btn => btn.classList.toggle('active', btn.dataset.rankType === type));
  document.getElementById('seasonPicker').classList.toggle('hidden', type !== 'record');
  document.getElementById('huntRankTop').innerHTML = '';
  document.getElementById('huntRankRewards').innerHTML = '';
  loadRanking();
}
document.querySelectorAll('[data-rank-type]').forEach(btn =>
  btn.addEventListener('click', () => { if (btn.dataset.rankType !== currentRankType) setRankType(btn.dataset.rankType); }));
function renderEmptyRankRow(type){
  return `<div class="rank-row empty"><span class="rank-num"></span><span class="rank-name">-</span><span class="rank-time">${type === 'collection' ? '-' : '--:--:--'}</span></div>`;
}

async function loadRanking(){
  const listEl = document.getElementById('rankingList');
  const footerEl = document.getElementById('myRankFooter');
  const paginationEl = document.getElementById('rankPagination');
  listEl.innerHTML = '<p style="color:var(--ink-dim); font-size:13px;">불러오는 중...</p>';
  footerEl.classList.add('hidden');
  paginationEl.classList.add('hidden');
  if (currentRankType === 'hunt') { await loadHuntRank(listEl, footerEl, paginationEl); return; }

  try {
    const typeQuery = currentRankType === 'collection' ? '&type=collection' : '';
    const seasonQuery = currentRankSeason ? `&season=${currentRankSeason}` : '';
    const res = await authFetch(`/api/box/leaderboard?page=${currentRankPage}${typeQuery}${seasonQuery}`);
    const data = await res.json();
    if (data.type === 'collection') {
      document.getElementById('rankingSubtitle').textContent =
        `수집모드 신화 도감(${data.total}종)을 가장 많이 모은 순위 · 동률이면 먼저 모은 순`;
    } else if (data.season) {
      const isCurrent = data.season === data.currentSeason;
      const period = data.seasonStartsAt && data.seasonEndsAt
        ? ` (${formatSeasonDate(data.seasonStartsAt)} ~ ${formatSeasonDate(data.seasonEndsAt)} 오전 9시)` : '';
      const ruleText = data.rule ? ` · 규칙 ${data.rule.emoji} ${data.rule.name}` : '';
      document.getElementById('rankingSubtitle').textContent =
        `시즌 ${data.season}${isCurrent ? '' : ' (지난 시즌)'}${period}${ruleText} · ${(data.goldRequired / 10000).toLocaleString()}만 골드까지 가장 빨리 도달한 환생 기록입니다`;
      renderSeasonTabs(data.currentSeason, data.season);
    }
    if (!res.ok) {
      listEl.innerHTML = '<p style="color:var(--danger); font-size:13px;">불러오지 못했습니다.</p>';
      return;
    }

    if (data.totalPlayers === 0) {
      listEl.innerHTML = `<p style="color:var(--ink-dim); font-size:13px; text-align:center; padding:20px 0;">${data.type === 'collection'
        ? '아직 신화를 모은 사람이 없습니다.<br>수집모드에서 첫 신화를 찾아보십시오!'
        : '아직 환생 기록이 없습니다.<br>첫 기록의 주인공이 되어 보십시오!'}</p>`;
      return;
    }

    // 항상 RANK_PAGE_SIZE칸의 틀을 유지: 부족한 줄은 빈 자리로 채움
    let html = data.leaderboard.map(r => renderRankRow(r.rank, r.nickname, rankValue(data.type, r), r.isMe, r.title)).join('');
    for (let i = data.leaderboard.length; i < RANK_PAGE_SIZE; i++) {
      html += renderEmptyRankRow(data.type);
    }
    listEl.innerHTML = html;

    // 페이지네이션
    if (data.totalPages > 1) {
      paginationEl.classList.remove('hidden');
      document.getElementById('rankPageText').textContent = `${data.page} / ${data.totalPages}`;
      document.getElementById('rankPrevBtn').disabled = data.page <= 1;
      document.getElementById('rankNextBtn').disabled = data.page >= data.totalPages;
    }

    // 내가 이 페이지에 없으면 하단에 고정 표시
    if (data.myRank && data.myRank.outsideCurrentPage) {
      footerEl.classList.remove('hidden');
      footerEl.innerHTML = `<p style="font-size:11px; color:var(--ink-dim); margin:0 0 6px; text-align:center;">내 순위</p>` +
        renderRankRow(data.myRank.rank, '나', rankValue(data.type, data.myRank), true);
    } else if (!data.myRank) {
      footerEl.classList.remove('hidden');
      const noRecordText = data.type === 'collection'
        ? '수집모드에서 신화를 얻으면 순위에 등록됩니다.'
        : data.season === data.currentSeason
        ? '아직 환생 기록이 없어 순위에 없습니다.'
        : `시즌 ${data.season}에는 내 기록이 없습니다.`;
      footerEl.innerHTML = `<p style="text-align:center; font-size:12px; color:var(--ink-dim);">${noRecordText}</p>`;
    }
  } catch (err) {
    listEl.innerHTML = '<p style="color:var(--danger); font-size:13px;">불러오지 못했습니다.</p>';
  }
}

// ── 주간 사냥 랭킹 (서버 routes/huntRank.js, 점수 계산은 game/huntrank.js) ──
const huntScore = (n) => `${formatGold(n)}점`;
function dayHourText(ms){
  const h = Math.floor(ms / 3600000);
  return h >= 24 ? `${Math.floor(h / 24)}일 ${h % 24}시간` : h >= 1 ? `${h}시간` : `${Math.max(1, Math.ceil(ms / 60000))}분`;
}
async function loadHuntRank(listEl, footerEl, paginationEl){
  try {
    const res = await authFetch(`/api/hunt-rank?page=${currentRankPage}`);
    const data = await res.json();
    if (currentRankType !== 'hunt') return; // 불러오는 사이 다른 탭으로 바꿈
    if (!res.ok) { listEl.innerHTML = `<p class="guestbook-empty">${escapeHtml(data.message)}</p>`; return; }
    document.getElementById('rankingSubtitle').innerHTML = `<b class="hr-left">이번 주 마감까지 ${dayHourText(data.endsInMs)}</b><br>던전과 사냥터에서 몬스터를 잡으면 점수가 오릅니다. 내 레벨에 맞는 몬스터와 깊은 층일수록 점수가 높습니다.`;
    const last = data.lastWeek;
    const top = data.lastTop.length ? `<div class="hr-last"><small>지난주</small>${data.lastTop.map((r, i) => `<span class="${r.isMe ? 'me' : ''}">${['🥇', '🥈', '🥉'][i]}<b data-user-text>${escapeHtml(r.nickname)}</b></span>`).join('')}</div>` : '';
    document.getElementById('huntRankTop').innerHTML = (last && last.claimable ? `
      <div class="hr-claim"><div><b>지난주 ${formatGold(last.rank)}위 · ${huntScore(last.score)}</b><small>${questRewardText(last.reward)}</small></div>
        <button class="btn-primary" id="huntRankClaimBtn">받기</button></div>` : '') + top;
    listEl.innerHTML = data.leaderboard.length
      ? data.leaderboard.map(r => renderRankRow(r.rank, r.nickname, huntScore(r.score), r.isMe, r.title)).join('')
      : '<p class="guestbook-empty">이번 주는 아직 기록이 없습니다.<br>첫 번째로 이름을 올려 보십시오.</p>';
    if (data.totalPages > 1) {
      paginationEl.classList.remove('hidden');
      document.getElementById('rankPageText').textContent = `${data.page} / ${data.totalPages}`;
      document.getElementById('rankPrevBtn').disabled = data.page <= 1;
      document.getElementById('rankNextBtn').disabled = data.page >= data.totalPages;
    }
    if (!data.myRank || data.myRank.outsideCurrentPage) {
      footerEl.classList.remove('hidden');
      footerEl.innerHTML = data.myRank ? renderRankRow(data.myRank.rank, currentUser.nickname || '나', huntScore(data.myRank.score), true)
        : '<p class="guestbook-empty hr-none">몬스터를 잡으면 순위에 올라갑니다.</p>';
    }
    document.getElementById('huntRankRewards').innerHTML = `<h2 class="shop-heading">순위 보상</h2>
      <p class="hr-note">월요일 오전 9시에 순위가 정해지고, 그다음 한 주 동안 여기서 받습니다.</p>
      ${data.rewards.map(r => `<div class="hr-row"><b>${r.label}</b><span>${questRewardText(r.reward)}</span></div>`).join('')}
      <p class="hr-note">1위는 한 주 동안 광장에서 "사냥왕" 이름표를 답니다.</p>`;
    visitQuest('rank'); // 메인 퀘스트 "주간 사냥 랭킹 보기"
  } catch (err) {
    listEl.innerHTML = '<p class="guestbook-empty">랭킹을 불러오지 못했습니다.</p>';
  }
}
document.getElementById('huntRankTop').addEventListener('click', async (e) => {
  const btn = e.target.closest('#huntRankClaimBtn');
  if (!btn || btn.disabled) return;
  btn.disabled = true;
  try {
    const res = await authFetch('/api/hunt-rank/claim', { method: 'POST' });
    const data = await res.json();
    showToast(res.ok ? `지난주 ${data.rank}위 보상 · ${rewardGotText(data)}` : data.message, !res.ok);
    if (res.ok) { gotRewardFx(data); setRankReward(null); refreshStatus().catch(() => {}); }
    loadRanking();
  } catch (err) {
    showToast('서버에 연결할 수 없습니다.', true);
    btn.disabled = false;
  }
});

// -------------------------------
// 초월 배지: 이름 옆 ✦N (초월 횟수가 많을수록 화려하게 · game/transcend.js 의 TRANSCEND_TIERS 와 같은 기준)
// -------------------------------
const TRANSCEND_TIERS = [1, 3, 5, 10, 20];
function transcendTier(count){
  let tier = 0;
  TRANSCEND_TIERS.forEach((min, i) => { if (count >= min) tier = i + 1; });
  return tier;
}
function transcendBadgeHtml(count){
  const n = Number(count) || 0;
  if (n <= 0) return '';
  return `<span class="tr-badge tr-${transcendTier(n)}" title="초월 ${n}회">✦${n}</span>`;
}

// -------------------------------
// (광장과 방명록은 아래 탭에서 따로 엽니다)
// -------------------------------

// -------------------------------
// 광장: 넓은 지형 위를 상자 캐릭터로 돌아다니며 채팅 (서버 lib/lobby.js 와 WebSocket으로 주고받음)
// - 내 상자는 항상 화면 가운데, 지형(lobbyWorld)이 반대로 움직입니다. (카메라)
// - 위치는 0~1 비율. 지형 크기·걷는 속도는 서버와 같아야 합니다.
// - 이동은 CSS transform 전환으로만 (배치 재계산 없음). 내 이동과 카메라 이동은 같은 시간·같은 속도라
//   걷는 동안에도 내 상자가 가운데에 머뭅니다.
// -------------------------------
const lobbyStage = document.getElementById('lobbyStage');
const lobbyLogEl = document.getElementById('lobbyLog');
const lobbyStatusEl = document.getElementById('lobbyStatus');
let LOBBY_WORLD_W = 1500;
let LOBBY_WORLD_H = 1100;
let LOBBY_WALK_PX_PER_SEC = 160;
const LOBBY_BUBBLE_MS = 5000;
const LOBBY_TAP_RANGE_PX = 120;   // 이 거리 안이면 "톡톡!" (서버 판정은 조금 더 넉넉함) + 초월 사거리 혜택
let lobbyPerks = { speedPct: 0, rangePx: 0, damage: 1, raidRangeBonusPx: 60 };
const lobbyTapRange = (isRaid) => LOBBY_TAP_RANGE_PX + lobbyPerks.rangePx + (isRaid ? lobbyPerks.raidRangeBonusPx : 0);
const LOBBY_WALK = { minX: 0.05, maxX: 0.95, minY: 0.07, maxY: 0.95 };
let lobbyWs = null;
let lobbyWanted = false;
let lobbyMe = null;
let lobbyRetry = 0;
let lobbyRetryTimer = null;
const lobbyPlayers = new Map(); // id → { p: { x, y }, el, motion }
let lobbyWorld = null;
let lobbyGolden = null;        // { id, el, motion, hp, maxHp }
let lobbyRaid = null;          // 거대 황금 상자 레이드 { id, el, motion, hp, maxHp, endsAt, party, myDmg }
let lobbyNearTimer = null;
let lobbyMarker = null;
let lobbyRoomNo = null;        // 지금 들어가 있는 방 (목록에서 대기 중이면 null)
let lobbyRoomList = [];

// 움직임 { x0, y0, x1, y1, t0, dur } 에서 지금 위치 (서버 posAt 과 같은 계산)
function lobbyPosAt(m, now = performance.now()){
  if (!m || !m.dur) return m ? { x: m.x1, y: m.y1 } : { x: 0.5, y: 0.5 };
  const k = Math.min(1, Math.max(0, (now - m.t0) / m.dur));
  return { x: m.x0 + (m.x1 - m.x0) * k, y: m.y0 + (m.y1 - m.y0) * k };
}
function lobbyDistPx(a, b){ return Math.hypot((a.x - b.x) * LOBBY_WORLD_W, (a.y - b.y) * LOBBY_WORLD_H); }

// ── 장애물: 분수 · 연못 · 나무 · 바위 등은 지나갈 수 없음 (화면에서만 막음, buildLobbyWorld 가 목록을 만듦) ──
let lobbyObstacles = [];   // { x, y, rx, ry } 지형 px 단위 타원
function lobbyObstacleAt(px, py){
  for (const o of lobbyObstacles) {
    const dx = (px - o.x) / o.rx, dy = (py - o.y) / o.ry;
    if (dx * dx + dy * dy < 1) return o;
  }
  return null;
}
// 장애물 안이면 가장 가까운 테두리 밖으로 밀어냄
function lobbyPushOut(px, py){
  for (let k = 0; k < 3; k++) {
    const o = lobbyObstacleAt(px, py);
    if (!o) break;
    let dx = (px - o.x) / o.rx, dy = (py - o.y) / o.ry;
    const d = Math.hypot(dx, dy);
    if (d < 1e-6) { dx = 0; dy = 1; } else { dx /= d; dy /= d; }
    px = o.x + dx * o.rx * 1.01;
    py = o.y + dy * o.ry * 1.01;
  }
  return { x: px, y: py };
}
// from 에서 to 쪽으로 최대 maxPx 만큼 걸을 때 실제로 닿는 곳 (장애물에 부딪히면 테두리를 따라 미끄러짐)
// goAround: 정면으로 막혀도 옆으로 돌아감 (누른 곳으로 걸어갈 때)
// 화면은 지금 자리 → 끝점을 곧게 걸으므로, 곧은 선이 장애물을 가로지르면 끝점을 당겨 옴 (둥근 테두리를 돌 때)
function lobbyTraceWalk(from, to, maxPx, goAround){
  let end = lobbyTraceCurve(from, to, maxPx, goAround);
  for (let k = 0; k < 4 && !lobbyLineClear(from, end); k++) {
    maxPx = Math.min(maxPx, lobbyDistPx(from, end)) / 2;
    end = lobbyTraceCurve(from, to, maxPx, goAround);
  }
  return end;
}
function lobbyLineClear(a, b){
  const W = LOBBY_WORLD_W, H = LOBBY_WORLD_H;
  const n = Math.ceil(lobbyDistPx(a, b) / 4);
  for (let i = 1; i < n; i++) {
    const k = i / n;
    if (lobbyObstacleAt((a.x + (b.x - a.x) * k) * W, (a.y + (b.y - a.y) * k) * H)) return false;
  }
  return true;
}
function lobbyTraceCurve(from, to, maxPx, goAround){
  const W = LOBBY_WORLD_W, H = LOBBY_WORLD_H;
  let p = lobbyPushOut(from.x * W, from.y * H);
  const t = { x: to.x * W, y: to.y * H };
  let walked = 0, side = 0;
  while (walked < maxPx) {
    const gx = t.x - p.x, gy = t.y - p.y;
    const dist = Math.hypot(gx, gy);
    if (dist < 0.5) break;
    const step = Math.min(6, dist, maxPx - walked);
    let ux = gx / dist, uy = gy / dist;
    let n = { x: p.x + ux * step, y: p.y + uy * step };
    const o = lobbyObstacleAt(n.x, n.y);
    if (o) {
      // 테두리의 바깥 방향(법선)을 빼고 남은 쪽으로 미끄러짐
      let nx = (n.x - o.x) / (o.rx * o.rx), ny = (n.y - o.y) / (o.ry * o.ry);
      const nl = Math.hypot(nx, ny) || 1;
      nx /= nl; ny /= nl;
      const dot = ux * nx + uy * ny;
      let sx = ux - dot * nx, sy = uy - dot * ny;
      const sl = Math.hypot(sx, sy);
      if (sl < 0.3) {
        if (!goAround) break;
        if (!side) side = (sx * -ny + sy * nx) < 0 ? -1 : 1;
        sx = -ny * side; sy = nx * side;
      } else {
        sx /= sl; sy /= sl;
        if (goAround && !side) side = (sx * -ny + sy * nx) < 0 ? -1 : 1;
      }
      n = lobbyPushOut(p.x + sx * step, p.y + sy * step);
      if (lobbyObstacleAt(n.x, n.y)) break; // 장애물 사이에 끼면 멈춤
    }
    n.x = Math.min(LOBBY_WALK.maxX * W, Math.max(LOBBY_WALK.minX * W, n.x));
    n.y = Math.min(LOBBY_WALK.maxY * H, Math.max(LOBBY_WALK.minY * H, n.y));
    if (Math.hypot(n.x - p.x, n.y - p.y) < 0.3) break;
    p = n;
    walked += step;
  }
  return { x: p.x / W, y: p.y / H };
}

// ── 지형: 섬 · 길 · 가운데 분수 광장 · 연못 · 나무 · 꽃 (한 번만 그리는 정지 그림) ──
// theme 'hunt': 사냥방 (분수 · 연못 · 놀이기구 대신 어두운 숲 · 바위, 가운데는 넓은 사냥 들판)
function buildLobbyWorld(theme){
  lobbyStage.innerHTML = '';
  const world = document.createElement('div');
  world.className = `lobby-world${theme === 'hunt' ? ' hunt-ground' : ''}`;
  world.style.width = `${LOBBY_WORLD_W}px`;
  world.style.height = `${LOBBY_WORLD_H}px`;
  // 항상 같은 모양이 나오도록 고정 씨앗으로 흩뿌립니다
  let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const W = LOBBY_WORLD_W, H = LOBBY_WORLD_H;
  const cx = W / 2, cy = H * 0.55;
  const pond = { x: W * 0.22, y: H * 0.3, rx: 120, ry: 80 };
  const nearPath = (x, y) => Math.abs(x - cx) < 70 || Math.abs(y - cy) < 70
    || Math.hypot(x - cx, y - cy) < 190 || Math.hypot((x - pond.x) / (pond.rx + 40), (y - pond.y) / (pond.ry + 40)) < 1;
  const huntParts = [
    '<div class="lw-island"></div>',
    `<div class="lw-field" style="left:${W * 0.18}px; top:${H * 0.2}px; width:${W * 0.64}px; height:${H * 0.7}px"></div>`,
    `<div class="lw-sign" style="left:${cx - 60}px; top:${H * 0.12}px">⚔ 사냥터</div>`,
  ];
  // 지나갈 수 없는 장애물 (밑동 둘레 타원, 지형 px). 보이는 그림보다 작게 잡아 테두리는 조금 겹쳐도 걸리지 않게 합니다
  // 그림 크기 = 글자 크기 × 1.2, 그림 아래 20% 지점이 (left, top)
  lobbyObstacles = [];
  const block = (x, y, fontPx) => { const s = fontPx * 1.2; lobbyObstacles.push({ x, y: y - s * 0.06, rx: s * 0.32, ry: s * 0.17 }); };
  if (theme !== 'hunt') {
    lobbyObstacles.push({ x: cx, y: cy + 7, rx: 42, ry: 26 });                    // 분수 물받이 (그림 약 100×70)
    lobbyObstacles.push({ x: pond.x, y: pond.y, rx: pond.rx - 24, ry: pond.ry - 20 }); // 연못
    block(W * 0.8, H * 0.25, 56); block(W * 0.78, H * 0.8, 44); block(W * 0.2, H * 0.82, 40); // 관람차 · 천막 · 모닥불
  }
  const parts = theme === 'hunt' ? huntParts : [
    '<div class="lw-island"></div>',
    `<div class="lw-path lw-path-h" style="top:${cy - 34}px"></div>`,
    `<div class="lw-path lw-path-v" style="left:${cx - 34}px"></div>`,
    `<div class="lw-plaza" style="left:${cx - 150}px; top:${cy - 150}px"></div>`,
    `<div class="lw-deco lw-fountain" style="left:${cx}px; top:${cy}px">⛲</div>`,
    `<div class="lw-pond" style="left:${pond.x - pond.rx}px; top:${pond.y - pond.ry}px; width:${pond.rx * 2}px; height:${pond.ry * 2}px"></div>`,
    `<div class="lw-deco" style="left:${pond.x + 30}px; top:${pond.y - 10}px; font-size:26px">🦆</div>`,
    `<div class="lw-deco" style="left:${pond.x - 50}px; top:${pond.y + 20}px; font-size:22px">🪷</div>`,
    `<div class="lw-sign" style="left:${cx + 80}px; top:${cy - 190}px">🎪 상자 광장</div>`,
    ...questNpcHtml(cx, cy),
    `<button class="lw-go" data-go="home" style="left:${cx - 45}px; top:${cy - 125}px"><span class="lw-go-ic">📦</span><b id="boxRoomSign">내 상자방</b></button>`, // 누르면 상자방으로
    `<div class="lw-deco" style="left:${W * 0.8}px; top:${H * 0.25}px; font-size:56px">🎡</div>`,
    `<div class="lw-deco" style="left:${W * 0.78}px; top:${H * 0.8}px; font-size:44px">⛺</div>`,
    `<div class="lw-deco" style="left:${W * 0.2}px; top:${H * 0.82}px; font-size:40px">🏕️</div>`,
  ];
  const trees = theme === 'hunt' ? ['🌲', '🌲', '🌳', '🪨', '🌲'] : ['🌳', '🌲', '🌴', '🌳', '🌲'];
  const small = theme === 'hunt' ? ['🍄', '🪨', '🌿', '🍄', '🌿'] : ['🌼', '🌷', '🍄', '🌸', '🪨', '🌿', '🌻'];
  // 사냥터는 가운데 들판(몬스터가 다니는 곳)을 비워 둠
  const inField = (x, y) => theme === 'hunt' && x > W * 0.16 && x < W * 0.84 && y > H * 0.17 && y < H * 0.92;
  for (let i = 0; i < 46; i++) {
    const x = 60 + rnd() * (W - 120), y = 70 + rnd() * (H - 140);
    if (theme === 'hunt' ? inField(x, y) : nearPath(x, y)) continue;
    const size = Math.round(34 + rnd() * 18);
    block(Math.round(x), Math.round(y), size); // 나무 · 큰 바위
    parts.push(`<div class="lw-deco lw-tree" style="left:${x.toFixed(0)}px; top:${y.toFixed(0)}px; font-size:${size}px">${trees[i % trees.length]}</div>`);
  }
  for (let i = 0; i < 60; i++) {
    const x = 50 + rnd() * (W - 100), y = 60 + rnd() * (H - 120);
    if (theme === 'hunt' ? (inField(x, y) && rnd() < 0.8) : nearPath(x, y)) continue;
    parts.push(`<div class="lw-deco" style="left:${x.toFixed(0)}px; top:${y.toFixed(0)}px; font-size:${(14 + rnd() * 8).toFixed(0)}px">${small[i % small.length]}</div>`);
  }
  world.innerHTML = parts.join('');
  lobbyStage.appendChild(world);
  lobbyWorld = world;

  // 화면 가장자리 화살표: 황금 상자가 화면 밖에 있을 때 방향을 알려줌
  const arrow = document.createElement('div');
  arrow.className = 'lobby-golden-arrow hidden';
  arrow.id = 'lobbyGoldenArrow';
  arrow.innerHTML = '<span class="lga-icon">🎁</span><span class="lga-arrow">➤</span>';
  lobbyStage.appendChild(arrow);

  // 레이드 공용 체력바 (화면 위쪽 고정) · 결과창
  const hud = document.createElement('div');
  hud.className = 'lobby-raid-hud hidden';
  hud.id = 'lobbyRaidHud';
  hud.innerHTML = `
    <div class="lrh-top"><strong>🐉 거대 황금 상자</strong><span class="lrh-party"></span><span class="lrh-mine"></span><span class="lrh-time"></span></div>
    <div class="lrh-bar"><div class="lrh-fill"></div><span class="lrh-hp"></span></div>
    <div class="lrh-guard hidden"></div>`;
  lobbyStage.appendChild(hud);
  const result = document.createElement('div');
  result.className = 'lobby-raid-result hidden';
  result.id = 'lobbyRaidResult';
  lobbyStage.appendChild(result);
  result.addEventListener('click', (e) => { e.stopPropagation(); result.classList.add('hidden'); });
}

// ── 카메라: 내 위치가 화면 가운데에 오도록 지형을 옮깁니다 ──
// 전체 화면 광장에서 위쪽 정보 층과 아래 채팅 층을 뺀 "보이는 가운데" 높이 (내 상자를 여기에 둠)
function lobbyFocusY(){
  const top = document.querySelector('#lobbyView .lobby-top');
  const chat = document.getElementById('lobbyChat');
  const h = lobbyStage.clientHeight;
  const visTop = top ? top.offsetTop + top.offsetHeight : 0;
  const visBottom = chat && chat.offsetParent && !chat.closest('.lobby-top') ? chat.offsetTop : h - 60; // 아래 조이스틱 줄을 조금 비움
  if (visBottom - visTop < 120) return h / 2;
  return (visTop + visBottom) / 2;
}
function lobbyCameraTo(x, y, durationMs){
  if (!lobbyWorld) return;
  const tx = lobbyStage.clientWidth / 2 - x * LOBBY_WORLD_W;
  const ty = lobbyFocusY() - y * LOBBY_WORLD_H;
  lobbyWorld.style.transitionDuration = `${durationMs}ms`;
  lobbyWorld.style.transform = `translate3d(${tx}px, ${ty}px, 0)`;
}
// 지금 화면에 보이는 카메라 중심 (비율)
function lobbyCameraCenter(){
  const me = lobbyPlayers.get(lobbyMe);
  return me ? lobbyPosAt(me.motion) : { x: 0.5, y: 0.5 };
}

function lobbyConnect(){
  lobbyWanted = true;
  if (lobbyWs || !authToken) return;
  clearTimeout(lobbyRetryTimer);
  lobbyStatusEl.textContent = lobbyRetry ? '다시 연결 중...' : '연결 중...';
  const ws = new WebSocket(`${API_BASE.replace(/^http/, 'ws')}/lobby?token=${encodeURIComponent(authToken)}`);
  lobbyWs = ws;
  ws.onmessage = (event) => {
    let msg;
    try { msg = JSON.parse(event.data); } catch (e) { return; }
    handleLobbyMessage(msg);
  };
  ws.onclose = (event) => {
    if (lobbyWs !== ws) return;
    lobbyWs = null;
    clearLobbyStage();
    huntOnDisconnect();
    showLobbyControls(false);
    if (!lobbyWanted) return;
    if (event.code === 4004) { lobbyStatusEl.textContent = '다른 창에서 광장에 들어갔습니다'; lobbyWanted = false; return; }
    if (event.code === 4003) { lobbyStatusEl.textContent = '광장이 가득 찼습니다 · 잠시 후 다시 시도합니다'; }
    else if (event.code === 4001) { lobbyStatusEl.textContent = '로그인이 필요합니다'; lobbyWanted = false; return; }
    else lobbyStatusEl.textContent = '연결이 끊겼습니다 · 다시 연결 중...';
    lobbyRetry++;
    lobbyRetryTimer = setTimeout(lobbyConnect, Math.min(15000, 1500 * 2 ** Math.min(lobbyRetry, 4)));
  };
}
function lobbyDisconnect(){
  showLobbyControls(false);
  lobbyWanted = false;
  lobbyRoomNo = null;
  lobbyRoomsBtn.classList.add('hidden');
  setLobbyRoomsOpen(false);
  lobbyStage.classList.remove('hidden');
  clearTimeout(lobbyRetryTimer);
  if (lobbyWs) { const ws = lobbyWs; lobbyWs = null; ws.close(1000); }
  clearLobbyStage();
  huntOnDisconnect();
}
function lobbySend(data){
  if (lobbyWs && lobbyWs.readyState === WebSocket.OPEN) lobbyWs.send(JSON.stringify(data));
}
// 앱을 내려두면 연결을 닫고, 다시 보면 이어 붙입니다.
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { if (lobbyWs) { const keep = lobbyWanted; lobbyDisconnect(); lobbyWanted = keep; } }
  else if (lobbyWanted && currentTab === 'lobby') lobbyConnect();
});

function clearLobbyStage(){
  lobbyPlayers.forEach(entry => { clearTimeout(entry.bubbleTimer); clearTimeout(entry.walkTimer); });
  lobbyPlayers.clear();
  removeLobbyGolden();
  removeLobbyRaid();
  clearInterval(lobbyNearTimer);
  lobbyNearTimer = null;
  lobbyMarker = null;
  lobbyStage.innerHTML = '';
  lobbyWorld = null;
}
function updateLobbyCount(){
  if (!lobbyRoomNo) return;
  const info = lobbyRoomList.find(r => r.no === lobbyRoomNo);
  lobbyStatusEl.textContent = `🟢 ${lobbyRoomNo}번방 · ${lobbyPlayers.size}/${info ? info.max : '?'}명`;
}

// ── 방 목록 (1~9번방) ──
const lobbyRoomsEl = document.getElementById('lobbyRooms');
const lobbyRoomsBtn = document.getElementById('lobbyRoomsBtn');
function renderLobbyRooms(){
  const grid = document.getElementById('lobbyRoomsGrid');
  grid.innerHTML = lobbyRoomList.map(r => {
    const full = r.count >= r.max;
    const current = r.no === lobbyRoomNo;
    const level = full ? 'full' : r.count >= r.max * 0.7 ? 'busy' : r.count > 0 ? 'some' : 'empty';
    return `<button class="lobby-room ${level}${current ? ' current' : ''}" data-room="${r.no}" ${full && !current ? 'disabled' : ''}>
      <strong>${r.no}번방</strong>
      <span class="lr-count">${r.count}/${r.max}</span>
      <span class="lr-state">${current ? '지금 여기' : full ? '가득 참' : '들어가기'}</span>
      <span class="lr-bar"><span style="width:${Math.round(r.count / r.max * 100)}%"></span></span>
    </button>`;
  }).join('');
  const msg = document.getElementById('lobbyRoomsMsg');
  msg.textContent = lobbyRoomNo
    ? '다른 방으로 옮기면 그 방의 광장 한가운데에서 시작합니다'
    : '모든 방이 가득 찼습니다 · 자리가 나면 눌러서 들어갈 수 있습니다';
}
function setLobbyRoomsOpen(open){
  lobbyRoomsEl.classList.toggle('hidden', !open);
  document.getElementById('lobbyView').classList.toggle('rooms-open', open);
  lobbyRoomsBtn.setAttribute('aria-expanded', String(open));
  lobbyRoomsBtn.classList.toggle('active', open);
  if (open) { renderLobbyRooms(); lobbySend({ t: 'hlist' }); }
}
lobbyRoomsBtn.addEventListener('click', () => setLobbyRoomsOpen(lobbyRoomsEl.classList.contains('hidden')));
document.getElementById('lobbyRoomsGrid').addEventListener('click', (e) => {
  const btn = e.target.closest('[data-room]');
  if (!btn || btn.disabled) return;
  const no = Number(btn.dataset.room);
  if (no === lobbyRoomNo) { setLobbyRoomsOpen(false); return; }
  lobbyStatusEl.textContent = `${no}번방으로 가는 중...`;
  lobbySend({ t: 'room', no });
});

function handleLobbyMessage(msg){
  if (typeof msg.t === 'string' && msg.t[0] === 'h' && typeof handleHuntMessage === 'function') { handleHuntMessage(msg); return; }
  if (msg.t === 'rooms') {
    lobbyRoomList = msg.rooms;
    if (!lobbyRoomsEl.classList.contains('hidden')) renderLobbyRooms();
    updateLobbyCount();
  } else if (msg.t === 'allfull') {
    // 모든 방이 가득: 지형 대신 목록만 보여주고 기다림
    lobbyRetry = 0;
    lobbyRoomNo = null;
    clearLobbyStage();
    lobbyStage.classList.add('hidden');
    document.getElementById('lobbyView').classList.add('waiting');
    lobbyRoomsBtn.classList.add('hidden');
    showLobbyControls(false);
    lobbyStatusEl.textContent = '⏳ 모든 방이 가득 찼습니다';
    setLobbyRoomsOpen(true);
  } else if (msg.t === 'init') {
    huntResetRoom(false); // 사냥방에서 광장으로 돌아옴
    lobbyRetry = 0;
    lobbyMe = msg.me;
    lobbyRoomNo = msg.room;
    lobbyStage.classList.remove('hidden');
    document.getElementById('lobbyView').classList.remove('waiting');
    lobbyRoomsBtn.classList.remove('hidden');
    setLobbyRoomsOpen(false);
    if (msg.world) { LOBBY_WORLD_W = msg.world.w; LOBBY_WORLD_H = msg.world.h; LOBBY_WALK_PX_PER_SEC = msg.world.speed; }
    clearLobbyStage();
    resetLobbySteering();
    buildLobbyWorld();
    relabelBoxRoomSign();
    loadQuests().then(showIntroOnce);
    msg.players.forEach(addLobbyPlayer);
    const me = lobbyPlayers.get(lobbyMe);
    if (me) lobbyCameraTo(me.p.x, me.p.y, 0);
    requestAnimationFrame(relayoutLobby);
    lobbyLogEl.innerHTML = '';
    msg.chats.forEach(c => appendLobbyChat(c, false));
    if (!msg.chats.length) huntLog('아직 대화가 없습니다. 먼저 인사해 보십시오.');
    // 화면을 껐다 켜거나 연결이 잠깐 끊겼으면 있던 자유 사냥터로 돌아감
    if (huntReturn && Date.now() - huntReturn.at < 3 * 60 * 1000) lobbySend({ t: 'hjoin', id: huntReturn.id, back: true });
    else if (huntOpenSoon) openHuntRooms(huntOpenSoon.mode, huntOpenSoon.level); // 퀘스트 "가기"로 나왔으면 던전 만들기로
    huntReturn = null;
    if (msg.golden) addLobbyGolden(msg.golden);
    if (msg.perks) { lobbyPerks = msg.perks; renderLobbyPerks(); }
    if (msg.raid) addLobbyRaid(msg.raid);
    lobbyNearTimer = setInterval(updateLobbyGoldenHint, 250);
    updateLobbyCount();
    showLobbySkill(true);
    showLobbyControls(true);
    showLobbyMoveHint(); // 처음 한 번만 "조이스틱으로 움직이기"
  } else if (msg.t === 'join') {
    addLobbyPlayer(msg.p);
    updateLobbyCount();
  } else if (msg.t === 'leave') {
    const entry = lobbyPlayers.get(msg.id);
    if (entry) { clearTimeout(entry.bubbleTimer); entry.el.remove(); lobbyPlayers.delete(msg.id); }
    updateLobbyCount();
  } else if (msg.t === 'update') {
    const entry = lobbyPlayers.get(msg.p.id);
    if (entry) { entry.el.remove(); lobbyPlayers.delete(msg.p.id); }
    addLobbyPlayer(msg.p);
    if (msg.p.id === lobbyMe && currentUser) { currentUser.transcend_count = msg.p.transcend; renderMyNickname(); }
  } else if (msg.t === 'move') {
    if (msg.id !== lobbyMe) walkLobbyPlayer(msg.id, msg.x, msg.y, msg.dur);
  } else if (msg.t === 'chat') {
    appendLobbyChat(msg.c, true);
  } else if (msg.t === 'questdirty') {
    loadQuests();
  } else if (msg.t === 'notice') {
    showToast(msg.text, !msg.ok);
  } else if (msg.t === 'gspawn') {
    addLobbyGolden(msg.g);
    showToast('✨ 광장 어딘가에 황금 상자가 나타났습니다! 🎁 를 따라가 공격 버튼으로 두드려 보십시오');
  } else if (msg.t === 'gmove') {
    if (lobbyGolden) {
      const cur = lobbyPosAt(lobbyGolden.motion);
      lobbyGolden.motion = { x0: cur.x, y0: cur.y, x1: msg.x, y1: msg.y, t0: performance.now(), dur: msg.dur };
      placeLobbyEl(lobbyGolden.el, msg.x, msg.y, msg.dur);
    }
  } else if (msg.t === 'ghit') {
    if (lobbyGolden) {
      lobbyGolden.hp = msg.hp;
      renderGoldenHp();
      if (msg.skill) showLobbyDamage(msg.dmg || 3, false, msg.by === lobbyMe, 'smash', lobbyPosAt(lobbyGolden.motion));
      const body = lobbyGolden.el.querySelector('.lg-body');
      body.classList.remove('hit'); void body.offsetWidth; body.classList.add('hit');
    }
  } else if (msg.t === 'gfar') {
    showToast('조금 더 가까이 가서 두드리십시오!', true);
  } else if (msg.t === 'gopen') {
    if (lobbyGolden) {
      const el = lobbyGolden.el;
      el.classList.add('opened');
      el.querySelector('.lg-hint').textContent = msg.by.includes(lobbyMe) ? '🎉 열렸다!' : '다른 사람이 열었습니다';
      lobbyGolden = null;
      setTimeout(() => el.remove(), 1400);
    }
    document.getElementById('lobbyGoldenArrow')?.classList.add('hidden');
  } else if (msg.t === 'ggone') {
    removeLobbyGolden();
    showToast('황금 상자가 사라졌습니다… 다음에 또 나타납니다');
  } else if (msg.t === 'perks') {
    lobbyPerks = msg.perks;
    renderLobbyPerks();
    if (lobbyRoomNo) showLobbySkill(true);
  } else if (msg.t === 'mmove') {
    const m = lobbyRaid && lobbyRaid.minions.get(msg.id);
    if (m) {
      const cur = lobbyPosAt(m.motion);
      m.motion = { x0: cur.x, y0: cur.y, x1: msg.x, y1: msg.y, t0: performance.now(), dur: msg.dur };
      placeLobbyEl(m.el, cur.x, cur.y, 0); void m.el.offsetWidth; placeLobbyEl(m.el, msg.x, msg.y, msg.dur);
    }
  } else if (msg.t === 'mhit') {
    onLobbyMinionHit(msg);
  } else if (msg.t === 'mdead') {
    onLobbyMinionDead(msg);
  } else if (msg.t === 'freeze') {
    onLobbyFreeze(msg);
  } else if (msg.t === 'skillfx') {
    showLobbyRing(msg.x, msg.y, msg.radius, 'whirl');
  } else if (msg.t === 'skillok') {
    lobbySkillReadyAt[msg.key] = Date.now() + msg.cooldownMs;
    renderLobbySkill();
  } else if (msg.t === 'rspawn') {
    addLobbyRaid(msg.r);
    showToast('🐉 거대 황금 상자 출현! 다 같이 두드려서 90초 안에 여십시오!');
    if (window.FX) FX.vibrate([80, 60, 80]);
  } else if (msg.t === 'rhit') {
    onLobbyRaidHit(msg);
  } else if (msg.t === 'rmove') {
    if (lobbyRaid) {
      const cur = lobbyPosAt(lobbyRaid.motion);
      lobbyRaid.motion = { x0: cur.x, y0: cur.y, x1: msg.x, y1: msg.y, t0: performance.now(), dur: msg.dur };
      lobbyRaid.el.classList.remove('jumping'); void lobbyRaid.el.offsetWidth; lobbyRaid.el.classList.add('jumping');
      placeLobbyEl(lobbyRaid.el, msg.x, msg.y, msg.dur);
      if (msg.jump) showToast('💨 거대 상자가 도망쳤습니다! 🐉 를 따라가십시오');
    }
  } else if (msg.t === 'rend') {
    onLobbyRaidEnd(msg);
  } else if (msg.t === 'rreward') {
    refreshQuestsSoon();
    onLobbyRaidReward(msg);
  } else if (msg.t === 'greward') {
    refreshQuestsSoon();
    showToast(`🎁 황금 상자 보상! ${lobbyRewardText(msg)}`);
    if (typeof msg.totalTreasure === 'number') setGold(msg.totalTreasure);
  }
}

// 광장 보상 문구: 수집모드는 골드(+조각), 기록모드는 골드 대신 자동 개봉 시간
function lobbyRewardText(msg){
  if (msg.mode === 'record') {
    return msg.autoOpenMs > 0 ? `⏳ 자동 개봉 +${Math.round(msg.autoOpenMs / 60000)}분` : '자동 개봉 보관 시간이 가득 차 있습니다';
  }
  return `+${formatGold(msg.gold)}G${msg.shards ? ` · 💎 +${msg.shards}` : ''}`;
}

function lobbyNameHtml(p){
  const title = p.title ? `<span class="rank-title" title="${escapeHtml(p.title.name)}">${p.title.emoji}</span>` : '';
  return `${title}<span class="lp-nick">${escapeHtml(p.nickname)}</span>${transcendBadgeHtml(p.transcend)}`;
}
// 이름 아래 이름표: 지난주 사냥 랭킹 1위 · 메인 이야기를 모두 끝낸 사람 (lib/lobby.js loadProfile)
const NAME_TAGS = { king: '사냥왕', guardian: '시간의 수호자' };
const nameTagsHtml = (p) => (p.tags || []).filter(t => NAME_TAGS[t]).map(t => `<span class="name-tag ${t}">${NAME_TAGS[t]}</span>`).join('');
// 지형 위 (x, y) 자리로 요소를 옮깁니다. 아래쪽에 있을수록 앞으로 보이게 z-index
function placeLobbyEl(el, x, y, durationMs){
  el.style.transitionDuration = `${durationMs}ms`;
  el.style.transform = `translate3d(${x * LOBBY_WORLD_W}px, ${y * LOBBY_WORLD_H}px, 0)`;
  el.style.zIndex = String(10 + Math.round(y * 1000));
}
function addLobbyPlayer(p){
  if (blockedIds.has(p.id)) return; // 차단한 사람은 보이지 않음
  const tier = transcendTier(p.transcend || 0);
  const el = document.createElement('div');
  el.className = `lobby-player tr-${tier}${p.id === lobbyMe ? ' me' : ''}`;
  el.dataset.uid = p.id;
  el.dataset.name = p.nickname;
  el.innerHTML = `
    <div class="lp-bubble" data-user-text></div>
    <div class="lp-body">
      <span class="lp-aura"></span>
      <img class="lp-chest" src="${CHEST_IMG}" alt="" draggable="false">
      ${tier >= 5 ? '<span class="lp-crown">👑</span>' : ''}
    </div>
    <div class="lp-name">${lobbyNameHtml(p)}</div>${nameTagsHtml(p)}`;
  lobbyWorld.appendChild(el);
  const entry = { p: { ...p }, el, bubbleTimer: null, motion: { x0: p.x, y0: p.y, x1: p.x, y1: p.y, t0: performance.now(), dur: 0 } };
  lobbyPlayers.set(p.id, entry);
  placeLobbyEl(el, p.x, p.y, 0);
  // 걷던 중에 들어왔으면 남은 길을 이어서 걷기
  if (p.dur > 0 && (p.tx !== p.x || p.ty !== p.y)) requestAnimationFrame(() => walkLobbyPlayer(p.id, p.tx, p.ty, p.dur));
}
// (x, y)로 걸어가기. 반환: 걸리는 시간(ms)
// durOverride: 서버가 알려준 걸리는 시간(다른 사람). 없으면 그 사람의 걷는 속도로 계산(나)
function walkLobbyPlayer(id, x, y, durOverride){
  const entry = lobbyPlayers.get(id);
  if (!entry) return 0;
  const now = performance.now();
  const cur = lobbyPosAt(entry.motion, now);
  const speed = entry.p.speed || LOBBY_WALK_PX_PER_SEC;
  const durationMs = typeof durOverride === 'number' ? durOverride : Math.round(lobbyDistPx(cur, { x, y }) / speed * 1000);
  // 걷는 도중에 방향을 바꾸면 지금 자리에서 바로 이어 걷도록, 먼저 지금 위치로 고정
  placeLobbyEl(entry.el, cur.x, cur.y, 0);
  void entry.el.offsetWidth;
  if (Math.abs(x - cur.x) * LOBBY_WORLD_W > 2) entry.el.classList.toggle('face-right', x > cur.x); // 상자 그림이 왼쪽을 보고 있어서 오른쪽으로 갈 때 뒤집음
  entry.motion = { x0: cur.x, y0: cur.y, x1: x, y1: y, t0: now, dur: durationMs };
  entry.p.x = x;
  entry.p.y = y;
  placeLobbyEl(entry.el, x, y, durationMs);
  // 걷는 동안만 통통 튀는 모션
  entry.el.classList.add('walking');
  clearTimeout(entry.walkTimer);
  entry.walkTimer = setTimeout(() => entry.el.classList.remove('walking'), durationMs);
  if (id === lobbyMe) {
    lobbyCameraTo(cur.x, cur.y, 0); // 카메라도 지금 자리에서 이어서
    void lobbyWorld.offsetWidth;
    lobbyCameraTo(x, y, durationMs);
  }
  return durationMs;
}

// ── 이동: 바닥을 누른 채 끌면(드래그) 그 방향으로 걷습니다 (가상 조이스틱). 손을 떼면 멈춤 ──
// 누른 자리에 조이스틱이 나타나고, 끄는 방향·거리에 따라 걷습니다. 짧게 누르기(탭)는 다른 사람 · 상자 누르기용으로 남겨 둡니다.
// PC: 방향키 · WASD 로도 걷습니다.
const LOBBY_STICK_RADIUS = 46;       // 손잡이가 움직이는 최대 반지름(px)
const LOBBY_STICK_DEAD = 0.18;       // 이보다 조금 끌면 멈춤
const LOBBY_STEER_MS = 150;          // 이 간격으로 방향을 서버에 보냄 (서버 이동 간격 0.12초보다 조금 길게)
const LOBBY_STEER_AHEAD_SEC = 0.45;  // 그 방향으로 이만큼 앞을 목표로 (계속 고쳐서 부드럽게)
let lobbyStick = null;               // { id, x0, y0, dx, dy, el, dragged }
let lobbySteerTimer = null;
let lobbyAutoTarget = null;          // 누른 곳으로 걸어갈 때 목표 (장애물을 돌아가야 할 때만)
const lobbyKeys = new Set();

function lobbySteerDir(){
  if (lobbyStick && lobbyStick.dragged) {
    const len = Math.hypot(lobbyStick.dx, lobbyStick.dy);
    const mag = Math.min(1, len / LOBBY_STICK_RADIUS);
    if (mag < LOBBY_STICK_DEAD) return null;
    return { x: lobbyStick.dx / len, y: lobbyStick.dy / len, mag };
  }
  let x = 0, y = 0;
  if (lobbyKeys.has('left')) x -= 1;
  if (lobbyKeys.has('right')) x += 1;
  if (lobbyKeys.has('up')) y -= 1;
  if (lobbyKeys.has('down')) y += 1;
  if (!x && !y) return null;
  const len = Math.hypot(x, y);
  return { x: x / len, y: y / len, mag: 1 };
}
function lobbySteerTick(){
  const me = lobbyPlayers.get(lobbyMe);
  const dir = lobbySteerDir();
  if (!me || !lobbyWorld) return;
  if (hunt.room && huntStunned()) return; // 기절 중 (사냥방 반격)
  if (dir) lobbyAutoTarget = null; // 조이스틱 · 방향키가 우선
  if (!dir && !lobbyAutoTarget) { lobbyStopWalking(); return; }
  const cur = lobbyPosAt(me.motion);
  const speed = me.p.speed || LOBBY_WALK_PX_PER_SEC;
  if (!dir) {
    // 누른 곳으로 걸어가는 중: 장애물을 돌아서 조금씩 다가감
    const goal = lobbyAutoTarget;
    const end = lobbyTraceWalk(cur, goal, speed * LOBBY_STEER_AHEAD_SEC, true);
    const arrived = lobbyDistPx(end, goal) < 1;
    if (lobbyDistPx(cur, end) < 1 && !arrived) { lobbyAutoTarget = null; lobbyStopWalking(); return; } // 막힘
    if (Math.abs(end.x - me.motion.x1) > 1e-6 || Math.abs(end.y - me.motion.y1) > 1e-6) {
      walkLobbyPlayer(lobbyMe, end.x, end.y);
      lobbySendMove(end.x, end.y);
    }
    if (arrived) { lobbyAutoTarget = null; clearInterval(lobbySteerTimer); lobbySteerTimer = null; }
    return;
  }
  const ahead = speed * LOBBY_STEER_AHEAD_SEC * Math.max(0.5, dir.mag);
  const want = { x: cur.x + dir.x * ahead / LOBBY_WORLD_W, y: cur.y + dir.y * ahead / LOBBY_WORLD_H };
  const { x, y } = lobbyTraceWalk(cur, want, ahead, false);
  walkLobbyPlayer(lobbyMe, x, y);
  lobbySendMove(x, y);
}
// 이동을 서버에 알림 (사냥방이면 사냥 서버로)
function lobbySendMove(x, y){
  lobbySend({ t: typeof hunt !== 'undefined' && hunt.room ? 'hwalk' : 'move', x, y });
}
function lobbyStartSteering(){
  if (lobbySteerTimer) return;
  lobbySteerTick();
  lobbySteerTimer = setInterval(lobbySteerTick, LOBBY_STEER_MS);
}
// 손을 떼면 지금 자리에 멈춥니다
function lobbyStopWalking(){
  clearInterval(lobbySteerTimer);
  lobbySteerTimer = null;
  const me = lobbyPlayers.get(lobbyMe);
  if (!me || !me.motion.dur) return;
  const cur = lobbyPosAt(me.motion);
  if (performance.now() >= me.motion.t0 + me.motion.dur) return; // 이미 멈춰 있음
  walkLobbyPlayer(lobbyMe, cur.x, cur.y, 0);
  lobbySendMove(cur.x, cur.y);
}

const lobbyJoyEl = document.getElementById('lobbyJoy');
lobbyStage.addEventListener('pointerdown', (e) => {
  if (!lobbyWorld || !lobbyMe || !lobbyPlayers.has(lobbyMe) || lobbyStick) return;
  if (e.button > 0) return;
  if (e.target.closest('.lobby-golden, .lobby-raid, .lobby-raid-result, .lobby-player:not(.me), .hunt-mon, .lw-go, .lw-npc')) return; // 상자·사람·몬스터 누르기는 따로
  // 늘 보이는 조이스틱이 있으면, 끌기 시작할 때 그 조이스틱이 누른 자리로 옮겨 옴 (손을 떼면 제자리로)
  if (!lobbyJoyEl.classList.contains('hidden')) {
    lobbyStick = { id: e.pointerId, x0: e.clientX, y0: e.clientY, dx: 0, dy: 0, el: lobbyJoyEl, dragged: false, fixed: true, floating: true };
    try { lobbyStage.setPointerCapture(e.pointerId); } catch (err) { /* 무시 */ }
    return;
  }
  const rect = lobbyStage.getBoundingClientRect();
  const el = document.createElement('div');
  el.className = 'lobby-stick';
  el.innerHTML = '<span class="ls-knob"></span>';
  el.style.left = `${e.clientX - rect.left}px`;
  el.style.top = `${e.clientY - rect.top}px`;
  lobbyStage.appendChild(el);
  lobbyStick = { id: e.pointerId, x0: e.clientX, y0: e.clientY, dx: 0, dy: 0, el, dragged: false };
  try { lobbyStage.setPointerCapture(e.pointerId); } catch (err) { /* 무시 */ }
});
lobbyStage.addEventListener('pointermove', (e) => {
  if (!lobbyStick || e.pointerId !== lobbyStick.id) return;
  let dx = e.clientX - lobbyStick.x0;
  let dy = e.clientY - lobbyStick.y0;
  const len = Math.hypot(dx, dy);
  if (!lobbyStick.dragged && len < 8) return; // 살짝 흔들린 건 탭으로
  if (!lobbyStick.dragged) {
    lobbyStick.dragged = true;
    lobbyStick.el.classList.add('active');
    if (lobbyStick.floating) moveLobbyJoyTo(lobbyStick.x0, lobbyStick.y0);
    hideLobbyMoveHint();
  }
  lobbyStick.dx = dx;
  lobbyStick.dy = dy;
  if (len > LOBBY_STICK_RADIUS) { dx = dx / len * LOBBY_STICK_RADIUS; dy = dy / len * LOBBY_STICK_RADIUS; }
  lobbyStick.el.firstChild.style.transform = `translate(${dx}px, ${dy}px)`;
  lobbyStartSteering();
});
function lobbyEndStick(e){
  if (!lobbyStick || (e && e.pointerId !== lobbyStick.id)) return;
  const wasDrag = lobbyStick.dragged;
  releaseLobbyStickEl();
  if (!wasDrag) return;
  if (!lobbySteerDir()) lobbyStopWalking(); // 방향키를 누르고 있으면 계속
  lobbySuppressClick = true; // 드래그 끝의 click 은 탭으로 치지 않음
  setTimeout(() => { lobbySuppressClick = false; }, 0);
}
// 광장을 떠나거나 방이 바뀌면 조이스틱·걷기 정리
function resetLobbySteering(){
  if (lobbyStick) releaseLobbyStickEl();
  clearInterval(lobbySteerTimer);
  lobbySteerTimer = null;
  lobbyAutoTarget = null;
  lobbyKeys.clear();
}
// 조이스틱 손잡이를 가운데로 (조이스틱 자리는 그대로)
function releaseLobbyStickEl(){
  const st = lobbyStick;
  lobbyStick = null;
  if (!st) return;
  if (!st.fixed) { st.el.remove(); return; }
  // 따라왔던 조이스틱은 손을 뗀 자리에 그대로 남음 (다음에 그 자리를 바로 누를 수 있게, 2026-12-04 사용자 요청)
  st.el.classList.remove('active', 'floating');
  st.el.firstChild.style.transform = '';
}
// 늘 보이는 조이스틱의 가운데를 화면 (x, y) 로 옮김 (제자리 기준으로 얼마나 옮길지 계산)
function moveLobbyJoyTo(x, y){
  lobbyJoyEl.classList.add('floating');
  lobbyJoyEl.style.transform = '';
  const r = lobbyJoyEl.getBoundingClientRect();
  lobbyJoyEl.style.transform = `translate(${x - (r.left + r.width / 2)}px, ${y - (r.top + r.height / 2)}px)`;
}
let lobbySuppressClick = false;
lobbyStage.addEventListener('pointerup', lobbyEndStick);
lobbyStage.addEventListener('pointercancel', lobbyEndStick);

// 늘 보이는 조이스틱 (처음엔 아래 가운데). 누르고 끄는 방향으로 걷습니다. 화면 아무 데나 끌면 이 조이스틱이 그 자리로 옮겨 와 거기 남음
lobbyJoyEl.addEventListener('pointerdown', (e) => {
  if (!lobbyWorld || !lobbyMe || !lobbyPlayers.has(lobbyMe) || lobbyStick) return;
  e.preventDefault();
  const r = lobbyJoyEl.getBoundingClientRect();
  lobbyStick = { id: e.pointerId, x0: r.left + r.width / 2, y0: r.top + r.height / 2, dx: 0, dy: 0, el: lobbyJoyEl, dragged: false, fixed: true };
  try { lobbyJoyEl.setPointerCapture(e.pointerId); } catch (err) { /* 무시 */ }
  lobbyJoyMove(e);
});
function lobbyJoyMove(e){
  if (!lobbyStick || !lobbyStick.fixed || e.pointerId !== lobbyStick.id) return;
  let dx = e.clientX - lobbyStick.x0, dy = e.clientY - lobbyStick.y0;
  const len = Math.hypot(dx, dy);
  if (!lobbyStick.dragged && len < 6) return;
  if (!lobbyStick.dragged) { lobbyStick.dragged = true; lobbyJoyEl.classList.add('active'); hideLobbyMoveHint(); }
  lobbyStick.dx = dx; lobbyStick.dy = dy;
  if (len > LOBBY_STICK_RADIUS) { dx = dx / len * LOBBY_STICK_RADIUS; dy = dy / len * LOBBY_STICK_RADIUS; }
  lobbyJoyEl.firstChild.style.transform = `translate(${dx}px, ${dy}px)`;
  lobbyStartSteering();
}
lobbyJoyEl.addEventListener('pointermove', lobbyJoyMove);
lobbyJoyEl.addEventListener('pointerup', lobbyEndStick);
lobbyJoyEl.addEventListener('pointercancel', lobbyEndStick);
// 조이스틱 · 스킬 버튼 칸 보이기 (방에 들어가 있을 때만)
// 광장 오른쪽 위 "상자방" · "가방" 단추, 왼쪽 아래 "사냥하기". 상자방에 쌓인 상자 수 · 황금 상자를 알려 줌
let boxRoomLabel = '';
// 광장 안의 상자방 표지판에도 같은 표시 (광장 지형은 들어갈 때마다 새로 그려서 다시 부름)
function relabelBoxRoomSign(){
  const el = document.getElementById('boxRoomSign');
  if (el) el.textContent = boxRoomLabel ? `내 상자방 ${boxRoomLabel}` : '내 상자방';
}
function renderBoxRoomBtn(stock){
  const now = Date.now();
  const golden = goldenBoxAppearAt && now >= goldenBoxAppearAt && now < goldenBoxExpireAt;
  const label = golden ? '황금 상자' : stock >= 1 ? `${formatGold(stock)}개` : '';
  if (label === boxRoomLabel) return; // 0.2초마다 불리므로 바뀔 때만
  boxRoomLabel = label;
  document.getElementById('boxRoomSub').textContent = label ? ` ${label}` : '';
  relabelBoxRoomSign();
  document.getElementById('boxRoomBtn').classList.toggle('has-box', Boolean(golden) || stock >= 1);
}
document.getElementById('goHuntBtn').addEventListener('click', () => {
  if (!lobbyRoomNo) { showToast('광장에 연결하는 중입니다'); return; }
  setLobbyRoomsOpen(lobbyRoomsEl.classList.contains('hidden'));
});
document.getElementById('lobbySettingsBtn').addEventListener('click', () => document.getElementById('settingsBtn').click());
function showLobbyControls(on){
  lobbyJoyEl.classList.toggle('hidden', !on);
  document.getElementById('lobbyActions').classList.toggle('hidden', !on);
  huntAttackBtn.classList.toggle('hidden', !on); // 공격 버튼: 광장(황금 상자 · 레이드)과 사냥방 모두
  if (!on) resetLobbySteering();
}

// 짧게 누르기(탭): 다른 사람을 누르면 신고·차단 창 (바닥 탭으로는 걷지 않음 — 이동은 드래그)
lobbyStage.addEventListener('click', (e) => {
  if (lobbySuppressClick) return;
  if (!lobbyWorld || !lobbyMe || !lobbyPlayers.has(lobbyMe)) return;
  if (e.target.closest('.lobby-golden, .lobby-raid, .lobby-raid-result')) return; // 황금 상자·레이드 누르기는 따로 처리
  const other = e.target.closest('.lobby-player:not(.me)');
  if (other) { openUserAction({ id: Number(other.dataset.uid), nickname: other.dataset.name, source: 'lobby' }); return; }
});

// PC: 방향키 · WASD
const LOBBY_KEY_DIRS = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down', a: 'left', d: 'right', w: 'up', s: 'down', A: 'left', D: 'right', W: 'up', S: 'down' };
document.addEventListener('keydown', (e) => {
  if (currentTab !== 'lobby' || !LOBBY_KEY_DIRS[e.key]) return;
  if (e.target.closest && e.target.closest('input, textarea')) return;
  e.preventDefault();
  lobbyKeys.add(LOBBY_KEY_DIRS[e.key]);
  hideLobbyMoveHint();
  lobbyStartSteering();
});
document.addEventListener('keyup', (e) => {
  if (!LOBBY_KEY_DIRS[e.key]) return;
  lobbyKeys.delete(LOBBY_KEY_DIRS[e.key]);
  if (!lobbySteerDir()) lobbyStopWalking();
});
window.addEventListener('blur', () => { lobbyKeys.clear(); if (!lobbyStick) lobbyStopWalking(); });

// 처음 한 번만 "조이스틱으로 움직이기" 안내 (한 번 움직이면 다시 안 띄움. 바닥을 눌러도 다시 띄우지 않음)
const LOBBY_MOVE_HINT_KEY = 'boxGameLobbyMoveHint';
function showLobbyMoveHint(force){
  let seen = false;
  try { seen = Boolean(localStorage.getItem(LOBBY_MOVE_HINT_KEY)); } catch (e) { /* 무시 */ }
  if (seen && !force) return;
  let hint = document.getElementById('lobbyMoveHint');
  if (!hint) {
    hint = document.createElement('div');
    hint.id = 'lobbyMoveHint';
    hint.className = 'lobby-move-hint';
    hint.innerHTML = '<span class="lmh-hand"></span>아래 조이스틱을 끌어서 움직이기';
    lobbyStage.appendChild(hint);
  }
  hint.classList.remove('hidden');
  clearTimeout(showLobbyMoveHint.timer);
  if (force) showLobbyMoveHint.timer = setTimeout(() => hint.classList.add('hidden'), 1800);
}
function hideLobbyMoveHint(){
  const hint = document.getElementById('lobbyMoveHint');
  if (hint) hint.classList.add('hidden');
  try { localStorage.setItem(LOBBY_MOVE_HINT_KEY, '1'); } catch (e) { /* 무시 */ }
}

function lobbyWalkMeTo(rawX, rawY){
  if (huntStunned()) return; // 사냥방에서 기절 중
  let x = Math.min(LOBBY_WALK.maxX, Math.max(LOBBY_WALK.minX, rawX));
  let y = Math.min(LOBBY_WALK.maxY, Math.max(LOBBY_WALK.minY, rawY));
  // 장애물 위를 눌렀으면 그 테두리 밖을 목표로
  const out = lobbyPushOut(x * LOBBY_WORLD_W, y * LOBBY_WORLD_H);
  x = out.x / LOBBY_WORLD_W; y = out.y / LOBBY_WORLD_H;
  const me = lobbyPlayers.get(lobbyMe);
  if (me && !lobbyStick) {
    const cur = lobbyPosAt(me.motion);
    const straight = lobbyTraceWalk(cur, { x, y }, Infinity, false);
    if (lobbyDistPx(straight, { x, y }) > 2) {
      // 곧장 못 가면 장애물을 돌아서 걸어감
      lobbyAutoTarget = { x, y };
      const speed = me.p.speed || LOBBY_WALK_PX_PER_SEC;
      showLobbyMarker(x, y, lobbyDistPx(cur, { x, y }) / speed * 1300);
      lobbyStartSteering();
      return;
    }
  }
  lobbyAutoTarget = null;
  if (lobbySteerTimer && !lobbySteerDir()) { clearInterval(lobbySteerTimer); lobbySteerTimer = null; }
  const durationMs = walkLobbyPlayer(lobbyMe, x, y);
  showLobbyMarker(x, y, durationMs);
  lobbySendMove(x, y);
}
function showLobbyMarker(x, y, durationMs){
  if (lobbyMarker) lobbyMarker.remove();
  const marker = document.createElement('div');
  marker.className = 'lobby-marker';
  marker.innerHTML = '<span class="lm-ring"></span><span class="lm-ring r2"></span><span class="lm-dot"></span>';
  marker.style.transform = `translate3d(${x * LOBBY_WORLD_W}px, ${y * LOBBY_WORLD_H}px, 0)`;
  lobbyWorld.appendChild(marker);
  lobbyMarker = marker;
  setTimeout(() => { if (lobbyMarker === marker) { marker.remove(); lobbyMarker = null; } }, Math.max(700, durationMs));
}
window.addEventListener('resize', () => {
  if (!lobbyWorld) return;
  const cam = lobbyCameraCenter();
  const me = lobbyPlayers.get(lobbyMe);
  lobbyCameraTo(cam.x, cam.y, 0);
  if (me && me.motion.dur) { void lobbyWorld.offsetWidth; lobbyCameraTo(me.motion.x1, me.motion.y1, Math.max(0, me.motion.t0 + me.motion.dur - performance.now())); }
});

// ── 황금 상자: 가까이 가면 "톡톡!" 손가락이 뜨고, 누를 때마다 흔들리며 금이 갑니다 ──
function addLobbyGolden(g){
  removeLobbyGolden();
  const el = document.createElement('div');
  el.className = 'lobby-golden';
  el.innerHTML = `
    <div class="lg-hint">가까이 가서 공격!</div>
    <div class="lg-body"><span class="lg-glow"></span><img src="${lobbyArt('lobby/golden_box', 'gold_chest')}" alt="황금 상자" draggable="false"></div>
    <div class="lg-hp"><div class="lg-hp-fill"></div></div>`;
  lobbyWorld.appendChild(el);
  lobbyGolden = { id: g.id, el, hp: g.hp, maxHp: g.maxHp,
    motion: { x0: g.x, y0: g.y, x1: g.x, y1: g.y, t0: performance.now(), dur: 0 } };
  placeLobbyEl(el, g.x, g.y, 0);
  renderGoldenHp();
  if (g.dur > 0) {
    requestAnimationFrame(() => {
      if (!lobbyGolden || lobbyGolden.el !== el) return;
      lobbyGolden.motion = { x0: g.x, y0: g.y, x1: g.tx, y1: g.ty, t0: performance.now(), dur: g.dur };
      placeLobbyEl(el, g.tx, g.ty, g.dur);
    });
  }
  el.addEventListener('click', (e) => {
    e.stopPropagation();
    if (!lobbyGolden || lobbyGolden.el !== el) return;
    const me = lobbyPlayers.get(lobbyMe);
    if (!me) return;
    const box = lobbyPosAt(lobbyGolden.motion);
    if (lobbyDistPx(lobbyPosAt(me.motion), box) <= lobbyTapRange(false)) {
      lobbySend({ t: 'gtap' });
      if (window.FX) FX.vibrate(20);
    } else {
      // 멀면 상자 쪽으로 걸어감 (바로 옆까지)
      lobbyWalkMeTo(box.x, box.y + 50 / LOBBY_WORLD_H);
    }
  });
  updateLobbyGoldenHint();
}
function removeLobbyGolden(){
  if (lobbyGolden) lobbyGolden.el.remove();
  lobbyGolden = null;
  document.getElementById('lobbyGoldenArrow')?.classList.add('hidden');
}
function renderGoldenHp(){
  if (!lobbyGolden) return;
  const ratio = Math.max(0, lobbyGolden.hp / lobbyGolden.maxHp);
  lobbyGolden.el.querySelector('.lg-hp-fill').style.transform = `scaleX(${ratio})`;
  lobbyGolden.el.classList.toggle('cracked', ratio <= 0.5);
}
// 0.25초마다: 가까운지(톡톡 표시) · 화면 밖이면 가장자리 화살표
// 화면 밖이면 가장자리에 방향 화살표 (황금 상자 · 레이드 · 사냥방의 가장 가까운 몬스터)
function pointLobbyArrow(arrow, mePos, box){
  const dx = (box.x - mePos.x) * LOBBY_WORLD_W;
  const dy = (box.y - mePos.y) * LOBBY_WORLD_H;
  // 보이는 영역: 위쪽 정보 층·레이드 체력바 아래부터 채팅 층 위까지
  const hud = document.getElementById('lobbyRaidHud');
  const topEl = document.querySelector('#lobbyView .lobby-top');
  const chatEl = document.getElementById('lobbyChat');
  const visTop = Math.max(topEl ? topEl.offsetTop + topEl.offsetHeight : 0,
    hud && !hud.classList.contains('hidden') ? hud.offsetTop + hud.offsetHeight : 0);
  const visBottom = chatEl && chatEl.offsetParent && !chatEl.closest('.lobby-top') ? chatEl.offsetTop : lobbyStage.clientHeight;
  const cx = lobbyStage.clientWidth / 2;
  const cy = lobbyFocusY();
  const screenX = cx + dx;
  const screenY = cy + dy;
  // 상자가 조금이라도 보이면 화살표를 띄우지 않음 (가장자리에서 상자를 가리지 않게)
  const off = screenX < -24 || screenX > lobbyStage.clientWidth + 24 || screenY < visTop + 30 || screenY > visBottom + 40;
  arrow.classList.toggle('hidden', !off);
  if (off) {
    const hw = cx - 28;
    const k = Math.min(hw / Math.abs(dx || 1), Math.max(1, (dy < 0 ? cy - visTop - 26 : visBottom - cy - 26)) / Math.abs(dy || 1), 1);
    const ay = Math.min(visBottom - 26, Math.max(visTop + 26, cy + dy * k));
    arrow.style.transform = `translate(${cx + dx * k}px, ${ay}px)`;
    arrow.querySelector('.lga-arrow').style.transform = `rotate(${Math.atan2(dy, dx)}rad)`;
  }
}
function updateLobbyGoldenHint(){
  updateLobbyRaidHud();
  if (!hunt.room) huntAttackBtn.classList.toggle('near', Boolean(lobbyAttackTarget()));
  const arrow = document.getElementById('lobbyGoldenArrow');
  // 화살표는 레이드 상자를 먼저 가리킴
  const target = lobbyRaid || lobbyGolden;
  if (!target || !arrow) { arrow?.classList.add('hidden'); return; }
  const me = lobbyPlayers.get(lobbyMe);
  if (!me) return;
  const mePos = lobbyPosAt(me.motion);
  const box = lobbyPosAt(target.motion);
  arrow.classList.toggle('raid', target === lobbyRaid);
  arrow.querySelector('.lga-icon').textContent = target === lobbyRaid ? '🐉' : '🎁';
  if (lobbyGolden) {
    const near = lobbyDistPx(mePos, lobbyPosAt(lobbyGolden.motion)) <= lobbyTapRange(false);
    lobbyGolden.el.classList.toggle('near', near);
    lobbyGolden.el.querySelector('.lg-hint').textContent = near ? '공격 버튼으로 두드리기' : '🎁 황금 상자';
  }
  if (lobbyRaid) {
    const near = lobbyDistPx(mePos, box) <= lobbyTapRange(true);
    lobbyRaid.el.classList.toggle('near', near);
    lobbyRaid.el.querySelector('.lr-hint').textContent = near ? '공격 버튼 연타! 다 같이' : '🐉 거대 황금 상자';
  }
  pointLobbyArrow(arrow, mePos, box);
}
// 화살표를 누르면 그쪽으로 걸어감
lobbyStage.addEventListener('click', (e) => {
  const target = lobbyRaid || lobbyGolden;
  if (!e.target.closest('#lobbyGoldenArrow') || !target) return;
  e.stopPropagation();
  const box = lobbyPosAt(target.motion);
  lobbyWalkMeTo(box.x, box.y + 50 / LOBBY_WORLD_H);
}, true);

function appendLobbyChat(c, showBubble){
  if (blockedIds.has(c.id)) return;
  if (showBubble && c.id !== lobbyMe && lobbyChatCollapsed) {
    lobbyUnread += 1;
    renderLobbyUnread();
  }
  const line = document.createElement('div');
  line.className = `lobby-line${c.id === lobbyMe ? ' mine' : ''}`;
  line.dataset.uid = c.id;
  if (c.cid) line.dataset.cid = c.cid;
  line.innerHTML = `<strong>${escapeHtml(c.nickname)}${transcendBadgeHtml(c.transcend)}</strong> <span class="lobby-text" data-user-text></span>`;
  line.querySelector('.lobby-text').textContent = filterChat(c.text);
  lobbyLogEl.appendChild(line);
  while (lobbyLogEl.children.length > 30) lobbyLogEl.firstChild.remove();
  lobbyLogEl.scrollTop = lobbyLogEl.scrollHeight;
  if (!showBubble) return;
  const entry = lobbyPlayers.get(c.id);
  if (!entry) return;
  const bubble = entry.el.querySelector('.lp-bubble');
  bubble.textContent = filterChat(c.text);
  entry.el.classList.add('talking');
  clearTimeout(entry.bubbleTimer);
  entry.bubbleTimer = setTimeout(() => entry.el.classList.remove('talking'), LOBBY_BUBBLE_MS);
}
document.getElementById('lobbyForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const input = document.getElementById('lobbyInput');
  const text = input.value.trim();
  if (!text) return;
  if (!lobbyWs || lobbyWs.readyState !== WebSocket.OPEN) { showToast('광장에 연결되지 않았습니다', true); return; }
  lobbySend({ t: hunt.room ? 'hchat' : 'chat', text });
  input.value = '';
});

// -------------------------------
// 상자 강화 · 초월 (수집모드 강화 탭)
// -------------------------------
function renderEnhancePanel(){
  const panel = document.getElementById('enhancePanel');
  const c = lastStatus && lastStatus.collection;
  if (!c || !c.enhance) { panel.innerHTML = ''; return; }
  const e = c.enhance;
  const tr = e.transcend;
  const isMax = e.level >= e.max;
  const action = isMax
    ? `<button class="transcend-btn" id="transcendBtn">🌌 초월하기 <small>(${tr.count + 1}번째)</small></button>`
    : `<div class="enhance-odds">성공 <strong>${e.chance}%</strong> · ${e.dropOnFail ? '⚠️ 실패하면 한 단계 하락' : '실패해도 단계 유지'}</div>
       <button class="enhance-btn" id="enhanceBtn" ${c.shards >= e.cost ? '' : 'disabled'}>💎 ${e.cost} 써서 강화 <small>(보유 ${formatGold(c.shards)})</small></button>`;
  panel.innerHTML = `
    <div class="enhance-card tr-${tr.tier}${isMax ? ' maxed' : ''}">
      <div class="enhance-top">
        <div class="enhance-box"><img src="${CHEST_IMG}" alt=""><span class="enhance-level">+${e.level}</span></div>
        <div class="enhance-info">
          <strong>📦 상자 강화 +${e.level} / ${e.max}</strong>
          <small>전체 수입 +${e.incomePercent}% · 희귀 이상 등장률 +${e.luckPercent}%</small>
          <small>✦ 초월 ${tr.count}회 · 영구 전체 수입 +${tr.bonusPercent}%</small>
        </div>
      </div>
      <div class="enhance-bar"><div style="width:${e.level / e.max * 100}%"></div></div>
      ${action}
      <p class="enhance-hint">강화마다 수입 +${e.perLevel.income}% · 등장률 +${e.perLevel.luck}%<br>
      +${e.dropFrom}부터 실패 시 한 단계 하락<br>
      +${e.max} 달성 시 초월: 골드·아이템·강화·연구·조각은 처음부터<br>
      신화 도감·각성은 유지<br>
      초월 1회마다 영구 수입 +${tr.perTranscend}%와 이름 옆 ✦ 표시</p>
    </div>`;
}

document.getElementById('enhancePanel').addEventListener('click', async (event) => {
  const enhanceBtn = event.target.closest('#enhanceBtn');
  const transcendBtn = event.target.closest('#transcendBtn');
  if (enhanceBtn) {
    enhanceBtn.disabled = true;
    const { ok, data } = await collectionPost('/api/box/enhance');
    if (!ok) { showToast(data.message, true); renderEnhancePanel(); return; }
    lastStatus.collection.enhance = data.enhance;
    lastStatus.collection.shards = data.shards;
    renderEnhancePanel();
    const card = document.querySelector('#enhancePanel .enhance-card');
    card.classList.add(data.success ? 'flash-success' : 'flash-fail');
    if (window.FX) {
      FX.sound(data.success ? 'success' : 'fail');
      const c = FX.centerOf(card);
      if (data.success && c) FX.burst(c.x, c.y, FX.RARITY_FX.epic, 16);
      if (data.success) FX.vibrate('rare');
    }
    showToast(data.message, !data.success);
    return;
  }
  if (transcendBtn) {
    const e = lastStatus.collection.enhance;
    const confirmed = await askConfirm({
      title: `🌌 ${e.transcend.count + 1}번째 초월`,
      text: `골드·아이템·업그레이드·연구·자동화·상자 강화·신화 조각이 사라지고 처음부터 다시 시작합니다.\n신화 도감·각성·업적은 그대로 남습니다.\n\n초월하면 영구 전체 수입 +${e.transcend.perTranscend}%가 더해지고, 이름 옆에 ✦${e.transcend.count + 1}이 표시됩니다.`,
      ok: '초월하기', danger: true,
    });
    if (!confirmed) return;
    transcendBtn.disabled = true;
    const { ok, data } = await collectionPost('/api/box/transcend');
    if (!ok) { showToast(data.message, true); renderEnhancePanel(); return; }
    currentUser.transcend_count = data.count;
    renderMyNickname();
    const flash = document.getElementById('legendaryFlash');
    if (flash) { flash.classList.remove('play'); void flash.offsetWidth; flash.classList.add('play'); }
    showToast(data.message);
    await refreshStatus();
    renderUpgradeScreen();
  }
});

// -------------------------------
// 신고 · 차단 (구글 플레이 사용자 제작 콘텐츠 정책)
// - 광장: 다른 사람 캐릭터나 채팅 줄을 누르면 신고·차단 창
// - 방명록: 글마다 신고·차단 버튼
// - 차단한 사람의 광장 캐릭터·채팅·방명록 글은 보이지 않습니다. 설정 → 차단 목록에서 해제
// -------------------------------
let blockedIds = new Set();
async function loadBlocks(){
  try {
    const res = await authFetch('/api/social/blocks');
    if (!res.ok) return;
    const data = await res.json();
    blockedIds = new Set(data.blocks.map(b => b.id));
    return data.blocks;
  } catch (e) { /* 다음 접속 때 다시 */ }
}

const userActionOverlay = document.getElementById('userActionOverlay');
let userActionTarget = null; // { id, nickname, cid, text, source }
function openUserAction(target){
  if (!target.id || target.id === (currentUser && currentUser.id)) return;
  userActionTarget = target;
  document.getElementById('userActionName').textContent = target.nickname || '';
  const quote = document.getElementById('userActionQuote');
  quote.textContent = target.text ? `“${target.text}”` : '';
  quote.classList.toggle('hidden', !target.text);
  document.getElementById('userActionReportBtn').innerHTML = target.cid
    ? '🚩 이 채팅 신고하기<small>부적절한 말을 운영자에게 알리기</small>'
    : '🚩 사용자 신고하기<small>부적절한 행동을 운영자에게 알리기</small>';
  // 광장 밖(방명록)에서는 글마다 신고 버튼이 따로 있어서 차단만 보여줍니다
  document.getElementById('userActionReportBtn').classList.toggle('hidden', target.source !== 'lobby');
  const historyEl = document.getElementById('userActionHistory');
  historyEl.classList.add('hidden');
  historyEl.innerHTML = '';
  userActionOverlay.classList.add('show');
  loadUserProfile(target.id);
}
// 다른 사람 프로필: 이전 닉네임 기록 (바꾼 적이 있을 때만 보임)
async function loadUserProfile(id){
  try {
    const res = await authFetch(`/api/social/profile/${id}`);
    if (!res.ok) return;
    const data = await res.json();
    if (!userActionTarget || userActionTarget.id !== id) return; // 그새 다른 사람을 눌렀으면 무시
    document.getElementById('userActionName').textContent = data.nickname; // 지금 이름으로
    const list = data.nicknameHistory || [];
    const el = document.getElementById('userActionHistory');
    if (!list.length) return;
    el.innerHTML = `<p class="uah-title">이전 닉네임</p>` + list.map(h => {
      const d = new Date(h.at);
      return `<div class="uah-row"><span>${escapeHtml(h.from)} → ${escapeHtml(h.to)}</span><small>${d.getFullYear()}.${d.getMonth() + 1}.${d.getDate()}</small></div>`;
    }).join('');
    el.classList.remove('hidden');
  } catch (e) { /* 못 불러오면 기록 없이 */ }
}
document.getElementById('userActionCloseBtn').addEventListener('click', () => userActionOverlay.classList.remove('show'));
document.getElementById('userActionReportBtn').addEventListener('click', () => {
  const t = userActionTarget;
  userActionOverlay.classList.remove('show');
  if (!t) return;
  if (!lobbyWs || lobbyWs.readyState !== WebSocket.OPEN) { showToast('광장에 연결되지 않았습니다', true); return; }
  lobbySend(t.cid ? { t: 'report', cid: t.cid } : { t: 'report', id: t.id });
});
document.getElementById('userActionBlockBtn').addEventListener('click', () => {
  const t = userActionTarget;
  userActionOverlay.classList.remove('show');
  if (t) blockUser(t.id, t.nickname);
});

async function blockUser(id, nickname){
  if (!id) return;
  const ok = await askConfirm({
    title: `🚫 ${nickname || ''} 차단`,
    text: '이 사람의 광장 캐릭터·채팅과 방명록 글이 더 이상 보이지 않습니다.\n설정 → 차단 목록에서 언제든 해제할 수 있습니다.',
    ok: '차단', danger: true,
  });
  if (!ok) return;
  try {
    const res = await authFetch('/api/social/block', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ userId: id }),
    });
    const data = await res.json();
    showToast(data.message, !res.ok);
    if (!res.ok) return;
    blockedIds.add(id);
    hideBlockedEverywhere(id);
  } catch (e) {
    showToast('서버에 연결할 수 없습니다.', true);
  }
}
// 방금 차단한 사람을 지금 보이는 화면에서 바로 지웁니다
function hideBlockedEverywhere(id){
  const entry = lobbyPlayers.get(id);
  if (entry) { clearTimeout(entry.bubbleTimer); entry.el.remove(); lobbyPlayers.delete(id); updateLobbyCount(); }
  lobbyLogEl.querySelectorAll(`.lobby-line[data-uid="${id}"]`).forEach(el => el.remove());
  document.querySelectorAll(`#guestbookList [data-gb-block="${id}"]`).forEach(btn => btn.closest('.guestbook-entry')?.remove());
}

// 광장 채팅 줄을 누르면 그 채팅 신고·차단
lobbyLogEl.addEventListener('click', (e) => {
  const line = e.target.closest('.lobby-line');
  if (!line || line.classList.contains('mine')) return;
  openUserAction({
    id: Number(line.dataset.uid),
    nickname: line.querySelector('strong')?.textContent || '',
    cid: line.dataset.cid ? Number(line.dataset.cid) : null,
    text: line.querySelector('.lobby-text')?.textContent || '',
    source: 'lobby',
  });
});

// 설정 → 차단 목록
const blockListOverlay = document.getElementById('blockListOverlay');
async function renderBlockList(){
  const listEl = document.getElementById('blockList');
  listEl.innerHTML = '<p class="block-empty">불러오는 중...</p>';
  const blocks = await loadBlocks();
  if (!blocks) { listEl.innerHTML = '<p class="block-empty">불러오지 못했습니다.</p>'; return; }
  listEl.innerHTML = blocks.length
    ? blocks.map(b => `<div class="block-row"><span>${escapeHtml(b.nickname)}</span><button class="link-btn" data-unblock="${b.id}">해제</button></div>`).join('')
    : '<p class="block-empty">차단한 사람이 없습니다.<br>광장에서 다른 사람이나 채팅을 누르면 신고·차단할 수 있습니다.</p>';
}
document.getElementById('openBlockListBtn').addEventListener('click', () => {
  blockListOverlay.classList.add('show');
  renderBlockList();
});
document.getElementById('blockListCloseBtn').addEventListener('click', () => blockListOverlay.classList.remove('show'));
document.getElementById('blockList').addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-unblock]');
  if (!btn) return;
  btn.disabled = true;
  const res = await authFetch(`/api/social/block/${btn.dataset.unblock}`, { method: 'DELETE' });
  const data = await res.json().catch(() => ({}));
  showToast(data.message || '차단을 해제하지 못했습니다.', !res.ok);
  if (res.ok) {
    blockedIds.delete(Number(btn.dataset.unblock));
    btn.closest('.block-row').remove();
    if (!document.querySelector('#blockList .block-row')) renderBlockList();
  } else btn.disabled = false;
});

// -------------------------------
// 광장 레이드: 거대 황금 상자 (서버 lib/lobby.js 의 레이드와 짝)
// - 90초 안에 방 사람들이 함께 두드려 체력을 깎음 · 60%·25% 아래로 내려가면 도망
// - 피해 숫자·치명타 표시, 위쪽 공용 체력바, 끝나면 순위·MVP·내 보상
// -------------------------------
const lobbyPerksEl = document.getElementById('lobbyPerks');
function renderLobbyPerks(){
  const t = (currentUser && currentUser.transcend_count) || 0;
  lobbyPerksEl.classList.remove('hidden');
  lobbyPerksEl.innerHTML = t > 0
    ? `${transcendBadgeHtml(t)} <strong>초월 사냥 혜택</strong> 이동 +${lobbyPerks.speedPct}% · 사거리 +${lobbyPerks.rangePx} · 한 번에 피해 ${lobbyPerks.damage}`
    : '✦ <strong>초월하면 사냥이 쉬워집니다</strong> · 이동 속도·사거리·피해가 초월 횟수만큼 오릅니다';
}

function addLobbyRaid(r){
  removeLobbyRaid();
  const el = document.createElement('div');
  el.className = 'lobby-raid';
  el.innerHTML = `
    <div class="lr-hint">🐉 거대 황금 상자</div>
    <div class="lr-body"><span class="lr-aura"></span><img src="${lobbyArt('lobby/raid_boss', 'gold_chest')}" alt="거대 황금 상자" draggable="false"></div>`;
  lobbyWorld.appendChild(el);
  lobbyRaid = {
    id: r.id, el, hp: r.hp, maxHp: r.maxHp, party: r.party || 0, myDmg: 0,
    endsAt: performance.now() + r.endsInMs,
    motion: { x0: r.x, y0: r.y, x1: r.x, y1: r.y, t0: performance.now(), dur: 0 },
  };
  placeLobbyEl(el, r.x, r.y, 0);
  if (r.dur > 0) {
    requestAnimationFrame(() => {
      if (!lobbyRaid || lobbyRaid.el !== el) return;
      lobbyRaid.motion = { x0: r.x, y0: r.y, x1: r.tx, y1: r.ty, t0: performance.now(), dur: r.dur };
      placeLobbyEl(el, r.tx, r.ty, r.dur);
    });
  }
  el.addEventListener('click', (e) => {
    e.stopPropagation();
    if (!lobbyRaid || lobbyRaid.el !== el) return;
    const me = lobbyPlayers.get(lobbyMe);
    if (!me) return;
    const box = lobbyPosAt(lobbyRaid.motion);
    if (lobbyDistPx(lobbyPosAt(me.motion), box) <= lobbyTapRange(true)) {
      lobbySend({ t: 'rtap' });
      if (window.FX) FX.vibrate(15);
    } else {
      lobbyWalkMeTo(box.x, box.y + 70 / LOBBY_WORLD_H);
    }
  });
  lobbyRaid.minions = new Map();
  lobbyRaid.guarded = (r.minions || []).length > 0;
  (r.minions || []).forEach(addLobbyMinion);
  if (r.frozenMs > 0) setLobbyFrozen(el, r.frozenMs);
  document.getElementById('lobbyRaidHud')?.classList.remove('hidden');
  document.getElementById('lobbyRaidResult')?.classList.add('hidden');
  updateLobbyRaidHud();
}
// ── 미믹: 거대 상자 둘레를 빠르게 도는 작은 상자. 누르면 두드림, 다 잡아야 거대 상자가 제 피해를 받음 ──
function addLobbyMinion(mm){
  const el = document.createElement('div');
  const mimicArt = window.GameIcons && GameIcons.artSrc('lobby/mimic');
  el.className = `lobby-minion${mimicArt ? '' : ' tinted'}`; // 미믹 그림이 아직 없으면 상자 그림을 보라색으로
  el.innerHTML = `<div class="lm-body"><img src="${mimicArt || CHEST_IMG}" alt="미믹" draggable="false"></div><div class="lm-hp"><div class="lm-hp-fill"></div></div>`;
  lobbyWorld.appendChild(el);
  const m = { id: mm.id, el, hp: mm.hp, maxHp: mm.maxHp, motion: { x0: mm.x, y0: mm.y, x1: mm.x, y1: mm.y, t0: performance.now(), dur: 0 } };
  lobbyRaid.minions.set(mm.id, m);
  placeLobbyEl(el, mm.x, mm.y, 0);
  if (mm.dur > 0) requestAnimationFrame(() => {
    m.motion = { x0: mm.x, y0: mm.y, x1: mm.tx, y1: mm.ty, t0: performance.now(), dur: mm.dur };
    placeLobbyEl(el, mm.tx, mm.ty, mm.dur);
  });
  if (mm.frozenMs > 0) setLobbyFrozen(el, mm.frozenMs);
  renderMinionHp(m);
  el.addEventListener('click', (e) => {
    e.stopPropagation();
    if (!lobbyRaid || !lobbyRaid.minions.has(m.id)) return;
    const me = lobbyPlayers.get(lobbyMe);
    if (!me) return;
    const pos = lobbyPosAt(m.motion);
    if (lobbyDistPx(lobbyPosAt(me.motion), pos) <= lobbyTapRange(false)) {
      lobbySend({ t: 'mtap', id: m.id });
      if (window.FX) FX.vibrate(12);
    } else {
      showToast('미믹에 더 가까이 가십시오. 얼음 결박으로 멈추면 잡기 쉽습니다.');
    }
  });
}
function renderMinionHp(m){
  m.el.querySelector('.lm-hp-fill').style.transform = `scaleX(${Math.max(0, m.hp / m.maxHp)})`;
}
function onLobbyMinionHit(msg){
  const m = lobbyRaid && lobbyRaid.minions.get(msg.id);
  if (!m) return;
  m.hp = msg.hp;
  renderMinionHp(m);
  const mine = msg.by === lobbyMe;
  if (mine) lobbyRaid.myDmg += msg.dmg;
  if (mine || msg.skill) showLobbyDamage(msg.dmg, msg.crit, mine, msg.skill, lobbyPosAt(m.motion));
  const body = m.el.querySelector('.lm-body');
  body.classList.remove('hit'); void body.offsetWidth; body.classList.add('hit');
}
function onLobbyMinionDead(msg){
  const m = lobbyRaid && lobbyRaid.minions.get(msg.id);
  if (!m) return;
  lobbyRaid.minions.delete(msg.id);
  m.el.classList.add('dead');
  setTimeout(() => m.el.remove(), 600);
  lobbyRaid.guarded = msg.left > 0;
  if (msg.left === 0) showToast('미믹을 모두 잡았습니다! 이제 거대 상자에 피해가 그대로 들어갑니다');
  updateLobbyRaidHud();
}
function setLobbyFrozen(el, ms){
  el.classList.add('frozen');
  clearTimeout(el._frozenTimer);
  el._frozenTimer = setTimeout(() => el.classList.remove('frozen'), ms);
}
function onLobbyFreeze(msg){
  if (!lobbyRaid) return;
  showLobbyRing(msg.x, msg.y, msg.radius, 'freeze');
  for (const t of msg.targets) {
    if (t === 'boss') {
      const cur = lobbyPosAt(lobbyRaid.motion);
      lobbyRaid.motion = { x0: cur.x, y0: cur.y, x1: cur.x, y1: cur.y, t0: performance.now(), dur: 0 };
      placeLobbyEl(lobbyRaid.el, cur.x, cur.y, 0);
      setLobbyFrozen(lobbyRaid.el, msg.ms);
    } else {
      const m = lobbyRaid.minions.get(t);
      if (!m) continue;
      const cur = lobbyPosAt(m.motion);
      m.motion = { x0: cur.x, y0: cur.y, x1: cur.x, y1: cur.y, t0: performance.now(), dur: 0 };
      placeLobbyEl(m.el, cur.x, cur.y, 0);
      setLobbyFrozen(m.el, msg.ms);
    }
  }
}
// 스킬 범위 고리 (회오리 · 얼음 결박)
function showLobbyRing(x, y, radius, kind){
  if (!lobbyWorld) return;
  const el = document.createElement('div');
  el.className = `lobby-ring ${kind}`;
  el.style.width = el.style.height = `${radius * 2}px`;
  // 자리는 translate 속성으로 (transform 에 넣으면 커지는 애니메이션의 scale 이 자리까지 줄여서, 원이 지도 구석에서 날아오는 것처럼 보였음)
  el.style.translate = `${x * LOBBY_WORLD_W - radius}px ${y * LOBBY_WORLD_H - radius}px`;
  lobbyWorld.appendChild(el);
  setTimeout(() => el.remove(), 700);
}

function removeLobbyRaid(){
  if (lobbyRaid) { lobbyRaid.el.remove(); if (lobbyRaid.minions) lobbyRaid.minions.forEach(m => m.el.remove()); }
  lobbyRaid = null;
  document.getElementById('lobbyRaidHud')?.classList.add('hidden');
}

// ── 광장 스킬 배우기 창 (routes/skills.js) ──
const skillTreeOverlay = document.getElementById('skillTreeOverlay');
function renderSkillTree(data){
  const p = data.points;
  document.getElementById('skillPoints').innerHTML = `남은 포인트 <strong>${p.free}</strong> / ${p.total}<br><small>초월 ${p.fromTranscend || 0} · 사냥 ${p.fromHunt || 0} · 조각 ${p.bought || 0}</small>`;
  document.getElementById('skillTree').innerHTML = data.skills.map(sk => `
    <div class="skill-node${sk.level > 0 ? ' learned' : ''}">
      <div class="sn-head"><strong>${escapeHtml(sk.name)}</strong><span class="sn-type">${sk.type === 'active' ? '스킬 버튼' : '항상 적용'}</span><span class="sn-lv">Lv.${sk.level}/${sk.max}</span></div>
      <p class="sn-desc">${escapeHtml(sk.desc)}</p>
      <p class="sn-now">${sk.now ? `지금: ${escapeHtml(sk.now)}` : '아직 배우지 않음'}</p>
      ${sk.next ? `<p class="sn-next">다음: ${escapeHtml(sk.next)}</p>` : ''}
      <button class="shop-btn sn-learn" data-learn="${sk.key}" ${sk.level >= sk.max || p.free < 1 ? 'disabled' : ''}>${sk.level >= sk.max ? '최고 레벨' : sk.level === 0 ? '배우기 (1포인트)' : '올리기 (1포인트)'}</button>
    </div>`).join('');
  const buy = document.getElementById('skillBuyBtn');
  buy.textContent = p.buyCost ? `신화 조각 ${p.buyCost}개로 포인트 +1 (보유 ${formatGold(data.shards)})`
    : p.bought >= p.buyMax ? '조각으로 살 수 있는 포인트를 모두 샀습니다'
    : `초월 ${p.bought + 1}회가 되면 조각으로 더 살 수 있습니다`;
  buy.disabled = !p.buyCost || data.shards < p.buyCost;
}
async function openSkillTree(){
  skillTreeOverlay.classList.add('show');
  document.getElementById('skillTree').innerHTML = '<p class="guestbook-empty">불러오는 중...</p>';
  try {
    const res = await authFetch('/api/skills');
    const data = await res.json();
    if (res.ok) renderSkillTree(data); else showToast(data.message, true);
  } catch (e) { showToast('서버에 연결할 수 없습니다.', true); }
}
async function skillAction(path, body){
  const res = await authFetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) });
  const data = await res.json();
  showToast(data.message, !res.ok);
  if (res.ok) { renderSkillTree(data); refreshQuestsSoon(); }
}
document.getElementById('lobbySkillTreeBtn').addEventListener('click', openSkillTree);
document.getElementById('skillTreeCloseBtn').addEventListener('click', () => skillTreeOverlay.classList.remove('show'));
document.getElementById('skillTree').addEventListener('click', (e) => {
  const btn = e.target.closest('[data-learn]');
  if (btn && !btn.disabled) { btn.disabled = true; skillAction('/api/skills/learn', { key: btn.dataset.learn }); }
});
document.getElementById('skillBuyBtn').addEventListener('click', function(){ this.disabled = true; skillAction('/api/skills/buy-point'); });
document.getElementById('skillResetBtn').addEventListener('click', async () => {
  const ok = await askConfirm({ title: '스킬 되돌리기', text: '배운 스킬을 모두 되돌리고 포인트를 돌려받습니다. (무료)', ok: '되돌리기' });
  if (ok) skillAction('/api/skills/reset');
});

// ── 광장 스킬 버튼 (레이드 중에만): 배운 액티브 스킬마다 하나 (강타 · 회오리 · 얼음 결박). 스킬마다 대기시간 ──
// 서버 lib/lobby.js useSkill 이 실제로 판정하고, 쓰이면 skillok 로 대기시간을 알려 줍니다.
const LOBBY_SKILL_UI = { smash: { name: '강타', cls: 'smash' }, whirl: { name: '회오리', cls: 'whirl' }, freeze: { name: '얼음', cls: 'freeze' } };
const lobbySkillReadyAt = {};
let lobbySkillTimer = null;
function learnedLobbySkills(){
  if (typeof hunt !== 'undefined' && hunt.room) return Object.keys(LOBBY_SKILL_UI).filter(k => hunt.skills[k] && hunt.skills[k].lv > 0).map(k => ({ key: k, ...hunt.skills[k] }));
  const sk = (lobbyPerks && lobbyPerks.skills) || { smash: { lv: 1, cooldownMs: 12000, mult: 6, rangeBonusPx: 40 } };
  return Object.keys(LOBBY_SKILL_UI).filter(k => sk[k] && sk[k].lv > 0).map(k => ({ key: k, ...sk[k] }));
}
function showLobbySkill(on){
  const box = document.getElementById('lobbySkills');
  box.classList.toggle('hidden', !on);
  clearInterval(lobbySkillTimer);
  lobbySkillTimer = null;
  if (!on) return;
  box.innerHTML = learnedLobbySkills().map(sk => `
    <button class="lobby-skill-btn ${LOBBY_SKILL_UI[sk.key].cls}" data-lobby-skill="${sk.key}" aria-label="${LOBBY_SKILL_UI[sk.key].name}">
      ${window.GameIcons && GameIcons.artSrc(`ui/skill_${sk.key}`) ? `<img class="lsb-ic" src="${GameIcons.artSrc(`ui/skill_${sk.key}`)}" alt="">` : ''}
      <span class="lsb-name">${LOBBY_SKILL_UI[sk.key].name}</span><span class="lsb-sub">${sk.mult ? `×${sk.mult}` : `${(sk.durMs / 1000).toFixed(1)}초`}</span><span class="lsb-cd"></span>
    </button>`).join('');
  lobbySkillTimer = setInterval(renderLobbySkill, 200);
  renderLobbySkill();
}
// 스킬마다 닿는 거리 (화면 판단용, 서버와 같은 값)
function lobbySkillReach(sk, target){
  if (sk.key === 'smash') return (target === 'boss' ? lobbyTapRange(true) : lobbyTapRange(false)) + (sk.rangeBonusPx || 0);
  return sk.radiusPx || 200;
}
function lobbySkillHasTarget(sk){
  if (hunt.room) {
    const mp = huntMyPos();
    if (!mp) return false;
    for (const m of hunt.monsters.values()) {
      const reach = sk.key === 'smash' ? huntReach(m) + (sk.rangeBonusPx || 0) : (sk.radiusPx || 200);
      if (lobbyDistPx(mp, lobbyPosAt(m.motion)) <= reach) return true;
    }
    return false;
  }
  const me = lobbyPlayers.get(lobbyMe);
  if (!me) return false;
  const mp = lobbyPosAt(me.motion);
  // 레이드가 없으면 강타만 황금 상자에 씀 (lib/lobby.js smashGolden)
  if (!lobbyRaid) return sk.key === 'smash' && Boolean(lobbyGolden) && lobbyDistPx(mp, lobbyPosAt(lobbyGolden.motion)) <= lobbyTapRange(false) + (sk.rangeBonusPx || 0);
  if (lobbyDistPx(mp, lobbyPosAt(lobbyRaid.motion)) <= lobbySkillReach(sk, 'boss')) return true;
  for (const m of (lobbyRaid.minions || new Map()).values()) {
    if (lobbyDistPx(mp, lobbyPosAt(m.motion)) <= lobbySkillReach(sk, 'minion')) return true;
  }
  return false;
}
function renderLobbySkill(){
  for (const sk of learnedLobbySkills()) {
    const btn = document.querySelector(`[data-lobby-skill="${sk.key}"]`);
    if (!btn) continue;
    const left = Math.max(0, (lobbySkillReadyAt[sk.key] || 0) - Date.now());
    btn.classList.toggle('cooling', left > 0);
    btn.style.setProperty('--cd', left > 0 ? String(left / sk.cooldownMs) : '0');
    btn.querySelector('.lsb-cd').textContent = left > 0 ? Math.ceil(left / 1000) : '';
    btn.classList.toggle('near', left === 0 && lobbySkillHasTarget(sk)); // 닿는 대상이 있으면 빛남
  }
}
// 누르는 순간 바로 씀 (pointerdown): 다른 손가락으로 공격 버튼을 누르고 있으면 휴대폰이 click 을 빼먹어서 강타가 안 써지던 것
document.getElementById('lobbySkills').addEventListener('pointerdown', (e) => {
  const btn = e.target.closest('[data-lobby-skill]');
  if (!btn) return;
  e.preventDefault();
  const key = btn.dataset.lobbySkill;
  if (Date.now() < (lobbySkillReadyAt[key] || 0) || huntStunned()) { // 대기 · 기절 중이면 흔들어서 알려 줌
    btn.classList.remove('denied'); void btn.offsetWidth; btn.classList.add('denied');
    return;
  }
  const sk = learnedLobbySkills().find(x => x.key === key);
  if (hunt.room) {
    if (!sk || !lobbySkillHasTarget(sk)) { huntTooFar('스킬이 닿는 몬스터가 없습니다. 더 가까이 가십시오'); return; }
    lobbySend({ t: 'hskill', key, mid: hunt.target });
    if (window.FX) FX.vibrate(30);
    return;
  }
  if (!lobbyRaid && key !== 'smash') { showToast(lobbyGolden ? '황금 상자에는 강타만 씁니다' : '회오리 · 얼음은 레이드(거대 황금 상자)나 사냥방에서 씁니다'); return; }
  if (!lobbyRaid && !lobbyGolden) { showToast('강타는 황금 상자 · 레이드 · 사냥방에서 씁니다'); return; }
  if (!sk || !lobbySkillHasTarget(sk)) { showToast(lobbyRaid ? '닿는 대상이 없습니다. 거대 상자나 미믹 가까이 가십시오' : '황금 상자에 더 가까이 가십시오'); return; }
  lobbySend({ t: 'skill', key });
  if (window.FX) FX.vibrate(30);
});
function updateLobbyRaidHud(){
  const hud = document.getElementById('lobbyRaidHud');
  if (!hud || !lobbyRaid) return;
  const ratio = Math.max(0, lobbyRaid.hp / lobbyRaid.maxHp);
  const left = Math.max(0, Math.ceil((lobbyRaid.endsAt - performance.now()) / 1000));
  hud.querySelector('.lrh-fill').style.transform = `scaleX(${ratio})`;
  hud.querySelector('.lrh-hp').textContent = `${lobbyRaid.hp} / ${lobbyRaid.maxHp}`;
  hud.querySelector('.lrh-time').textContent = `⏱ ${left}초`;
  hud.classList.toggle('hurry', left <= 15);
  hud.querySelector(".lrh-party").textContent = `${lobbyRaid.party}명`;
  hud.querySelector('.lrh-mine').textContent = lobbyRaid.myDmg ? `내 피해 ${lobbyRaid.myDmg}` : '가서 연타!';
  const n = lobbyRaid.minions ? lobbyRaid.minions.size : 0;
  const guard = hud.querySelector('.lrh-guard');
  guard.textContent = n > 0 ? `미믹 ${n}마리가 지키는 중 · 거대 상자 피해 절반` : '';
  guard.classList.toggle('hidden', n === 0);
}
// 피해 숫자를 상자 위에 띄움 (내 것은 크게, 치명타는 노랗게)
function showLobbyDamage(dmg, crit, mine, skill, at){
  if (!lobbyWorld || (!lobbyRaid && !at)) return;
  const pos = at || lobbyPosAt(lobbyRaid.motion);
  const el = document.createElement('div');
  el.className = `dmg-float${crit ? ' crit' : ''}${mine ? ' mine' : ''}${skill ? ' skill' : ''}`;
  const SKILL_WORD = { smash: '강타!', whirl: '회오리!' };
  el.textContent = skill ? `${SKILL_WORD[skill] || '스킬!'} -${dmg}` : crit ? `치명타! -${dmg}` : `-${dmg}`;
  const jitter = (Math.random() - 0.5) * 60;
  el.style.transform = `translate3d(${pos.x * LOBBY_WORLD_W + jitter}px, ${pos.y * LOBBY_WORLD_H - 70}px, 0)`;
  lobbyWorld.appendChild(el);
  setTimeout(() => el.remove(), 900);
}
function onLobbyRaidHit(msg){
  if (!lobbyRaid) return;
  lobbyRaid.hp = msg.hp;
  lobbyRaid.party = msg.party;
  const mine = msg.by === lobbyMe;
  if (mine) lobbyRaid.myDmg += msg.dmg;
  // 다른 사람 피해 숫자는 너무 많아지지 않게 일부만
  if (mine || msg.crit || msg.skill || Math.random() < 0.5) showLobbyDamage(msg.dmg, msg.crit, mine, msg.skill);
  lobbyRaid.guarded = msg.guarded;
  if (msg.skill && window.FX && mine) FX.vibrate(40);
  const body = lobbyRaid.el.querySelector('.lr-body');
  body.classList.remove('hit'); void body.offsetWidth; body.classList.add('hit');
  lobbyRaid.el.classList.toggle('cracked', lobbyRaid.hp <= lobbyRaid.maxHp * 0.5);
  updateLobbyRaidHud();
}
function onLobbyRaidEnd(msg){
  const myDmg = lobbyRaid ? lobbyRaid.myDmg : 0;
  if (lobbyRaid) {
    const el = lobbyRaid.el;
    if (lobbyRaid.minions) lobbyRaid.minions.forEach(m => m.el.remove());
    el.classList.add(msg.success ? 'opened' : 'escaped');
    lobbyRaid = null;
    setTimeout(() => el.remove(), 1400);
  }
  document.getElementById('lobbyRaidHud')?.classList.add('hidden');
  showLobbySkill(false);
  const medals = ['🥇', '🥈', '🥉'];
  const rows = msg.ranking.slice(0, 3).map((r, i) => `
    <div class="lrr-row${r.id === lobbyMe ? ' me' : ''}"><span>${medals[i]} ${escapeHtml(r.nickname)}${r.id === msg.mvp ? ' <b>MVP</b>' : ''}</span><span>${r.dmg}</span></div>`).join('');
  const result = document.getElementById('lobbyRaidResult');
  if (!result) return;
  result.innerHTML = msg.success
    ? `<p class="lrr-title">🎉 레이드 성공!</p>
       <p class="lrr-sub">참가 ${msg.party}명 · 파티 보너스 +${msg.bonusPct}%</p>
       ${rows}
       <p class="lrr-mine" id="lobbyRaidMine">${myDmg ? `내 피해 ${myDmg} · 보상 받는 중...` : '이번에는 참가하지 못했습니다'}</p>
       <p class="lrr-close">눌러서 닫기</p>`
    : `<p class="lrr-title">💨 거대 상자가 달아났습니다…</p>
       <p class="lrr-sub">90초 안에 체력을 다 깎아야 합니다. 다음에는 더 많이 모여 보십시오!</p>
       ${rows}
       <p class="lrr-close">눌러서 닫기</p>`;
  if (msg.success && myDmg && myDmg > 0) {
    // 최소 횟수를 못 채운 경우 안내 (보상 메시지가 오면 덮어씀)
    setTimeout(() => {
      const mineEl = document.getElementById('lobbyRaidMine');
      if (mineEl && mineEl.textContent.includes('받는 중')) mineEl.textContent = `내 피해 ${myDmg} · ${msg.minTaps}번 이상 두드려야 보상을 받습니다`;
    }, 4000);
  }
  result.classList.remove('hidden');
  clearTimeout(result.hideTimer);
  result.hideTimer = setTimeout(() => result.classList.add('hidden'), 9000);
}
function onLobbyRaidReward(msg){
  const text = lobbyRewardText(msg);
  const mineEl = document.getElementById('lobbyRaidMine');
  if (mineEl) mineEl.innerHTML = `${msg.mvp ? '👑 MVP! ' : ''}기여 ${msg.share}% · <strong>${text}</strong>`;
  showToast(`🐉 레이드 보상 ${text}${msg.mvp ? ' (MVP 보너스 포함)' : ''}`);
  if (typeof msg.totalTreasure === 'number') setGold(msg.totalTreasure);
}

// -------------------------------
// 광장 전체 화면: 채팅 층 접기·펼치기, 도움말, 화면 크기 맞추기
// -------------------------------
const lobbyChatEl = document.getElementById('lobbyChat');
let lobbyChatCollapsed = false;
let lobbyUnread = 0;
try { lobbyChatCollapsed = localStorage.getItem('lobbyChatCollapsed') === '1'; } catch (e) { /* 저장소를 못 쓰면 펼친 상태 */ }
function renderLobbyUnread(){
  const badge = document.getElementById('lobbyChatUnread');
  badge.textContent = lobbyUnread > 99 ? '99+' : String(lobbyUnread);
  badge.classList.toggle('hidden', !(lobbyChatCollapsed && lobbyUnread > 0));
}
function setLobbyChatCollapsed(collapsed){
  lobbyChatCollapsed = collapsed;
  lobbyChatEl.classList.toggle('collapsed', collapsed);
  document.getElementById('lobbyChatToggle').setAttribute('aria-expanded', String(!collapsed));
  if (!collapsed) { lobbyUnread = 0; lobbyLogEl.scrollTop = lobbyLogEl.scrollHeight; }
  renderLobbyUnread();
  try { localStorage.setItem('lobbyChatCollapsed', collapsed ? '1' : '0'); } catch (e) { /* 무시 */ }
  relayoutLobby();
}
document.getElementById('lobbyChatToggle').addEventListener('click', () => setLobbyChatCollapsed(!lobbyChatCollapsed));
setLobbyChatCollapsed(lobbyChatCollapsed);

// 보이는 영역이 바뀌면(채팅 접기·화면 회전·키보드) 내 상자가 다시 가운데 오도록 카메라를 맞춤
function relayoutLobby(){
  const top = document.querySelector('#lobbyView .lobby-top');
  if (top) document.documentElement.style.setProperty('--lobby-top-h', `${top.offsetTop + top.offsetHeight}px`);
  // 조이스틱 · 스킬 버튼은 화면 아래쪽에 (채팅이 아래에 있으면 그 바로 위)
  const chat = document.getElementById('lobbyChat');
  const chatBelow = chat && !chat.closest('.lobby-top');
  document.documentElement.style.setProperty('--lobby-chat-h', chatBelow && chat.offsetHeight ? `${chat.offsetHeight}px` : '0px');
  if (!lobbyWorld || !lobbyPlayers.has(lobbyMe)) return;
  const me = lobbyPlayers.get(lobbyMe);
  const cur = lobbyPosAt(me.motion);
  lobbyCameraTo(cur.x, cur.y, 0);
  if (me.motion.dur && performance.now() < me.motion.t0 + me.motion.dur) {
    void lobbyWorld.offsetWidth;
    lobbyCameraTo(me.motion.x1, me.motion.y1, Math.max(0, me.motion.t0 + me.motion.dur - performance.now()));
  }
}
window.addEventListener('resize', relayoutLobby);
if (window.ResizeObserver) {
  const ro = new ResizeObserver(relayoutLobby);
  ro.observe(document.querySelector('#lobbyView .lobby-top'));
  ro.observe(document.getElementById('lobbyChat'));
}

document.getElementById('lobbyHelpBtn').addEventListener('click', () => {
  askConfirm({
    title: '🎪 광장 도움말',
    text: '· 아래 조이스틱(또는 화면 아무 곳)을 누른 채 끌면 그 방향으로 걷습니다. 손을 떼면 멈춥니다. (PC는 방향키·WASD)\n'
      + '· 🎁 황금 상자: 가끔 나타나 돌아다닙니다. 가까이 가서 오른쪽 아래 공격 버튼으로 두드리면 보상을 받습니다.\n'
      + '· 🐉 거대 황금 상자: 레이드입니다. 방 사람들과 90초 안에 함께 두드려 여십시오.\n'
      + '· 레이드 때는 미믹(작은 상자)이 거대 상자를 지킵니다. 미믹이 남아 있으면 거대 상자 피해가 절반이니 먼저 잡으십시오.\n'
      + '· 위쪽 "스킬"에서 강타 · 회오리(범위) · 얼음 결박(멈춤) · 질주를 배우고, 레이드나 사냥방에서 오른쪽 아래 버튼으로 씁니다. 강타는 황금 상자에도 쓸 수 있습니다(3번 두드린 만큼). 포인트는 초월 · 사냥 레벨 · 신화 조각으로 얻습니다.\n'
      + '· 촌장 · 대장장이 · 의뢰인을 누르면 메인 · 서브 · 반복 퀘스트를 봅니다. 머리 위 ! 는 할 일, ? 는 받을 보상입니다.\n'
      + '· 메인 퀘스트는 이야기로 이어집니다. 장을 하나 끝낼 때마다 시간의 조각을 얻고, 모두 끝내면 큰 보상을 받습니다.\n'
      + '· 🏆 주간 사냥 랭킹: 던전과 사냥터에서 몬스터를 잡으면 점수가 오릅니다. 월요일 오전 9시에 순위가 정해지고 랭킹에서 보상을 받습니다.\n'
      + '· ⚔ 사냥방: "사냥하기"에서 만들거나 들어갑니다. 걸어 다니며 몬스터에게 다가가 공격 버튼을 누르십시오.\n'
      + '· 다른 사람이나 채팅을 누르면 🚩 신고 · 🚫 차단할 수 있습니다.\n'
      + '· 초월할수록 이동 속도·사거리·피해가 오르고 캐릭터 효과가 화려해집니다.\n'
      + '· 💬 채팅은 위쪽에 있고, ▾ 로 접고 ▴ 로 펼칩니다.',
    ok: '확인', cancel: null,
  });
});

// -------------------------------
// 이메일 인증 · 변경 (서버 routes/auth.js /email/*)
// - 가입은 인증 없이 그대로, 원하는 사람만 설정에서 인증 (첫 인증 💎20)
// - 변경은 현재 비밀번호 + 새 주소로 받은 코드 확인
// - 인증 안 한 계정은 홈에 작은 안내 (닫으면 7일 숨김)
// -------------------------------
const emailOverlay = document.getElementById('emailOverlay');
let emailMode = 'verify';  // 'verify' | 'change'
let emailStep = 1;         // 1: 코드 받기 · 2: 코드 입력
const EMAIL_NUDGE_KEY = 'boxGameEmailNudgeHiddenUntil';

// 설정의 빨간 점: 설정을 열어 본 시각을 기억해 두고 7일 동안은 다시 띄우지 않습니다
// 닉네임 바꾸기 (routes/auth.js POST /nickname)
const nicknameOverlay = document.getElementById('nicknameOverlay');
document.getElementById('openNicknameBtn').addEventListener('click', () => {
  settingsOverlay.classList.remove('show');
  document.getElementById('nicknameInput').value = currentUser ? currentUser.nickname : '';
  document.getElementById('nicknameError').style.display = 'none';
  nicknameOverlay.classList.add('show');
  setTimeout(() => document.getElementById('nicknameInput').select(), 50);
});
document.getElementById('nicknameCloseBtn').addEventListener('click', () => nicknameOverlay.classList.remove('show'));
document.getElementById('nicknameForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = document.getElementById('nicknameSubmitBtn');
  const errorEl = document.getElementById('nicknameError');
  btn.disabled = true;
  try {
    const res = await authFetch('/api/auth/nickname', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ nickname: document.getElementById('nicknameInput').value }),
    });
    const data = await res.json();
    if (!res.ok) { errorEl.textContent = data.message; errorEl.style.display = 'block'; return; }
    if (currentUser) currentUser.nickname = data.nickname;
    renderMyNickname();
    nicknameOverlay.classList.remove('show');
    showToast(data.message);
    if (lobbyWs) { const keep = lobbyWanted; lobbyDisconnect(); if (keep && currentTab === 'lobby') lobbyConnect(); } // 광장에도 새 이름으로
  } catch (err) {
    errorEl.textContent = '서버에 연결할 수 없습니다.'; errorEl.style.display = 'block';
  } finally {
    btn.disabled = false;
  }
});

const SETTINGS_DOT_KEY = 'boxGameSettingsDotSeenAt';
// 설정 단추의 빨간 점 = 손님 계정 저장 알림(열어 보면 7일 숨김) 또는 오늘 받을 출석 보상
let guestDotOn = false;
let attendDotOn = false;
function updateSettingsDot(){
  ['settingsBtn', 'lobbySettingsBtn'].forEach(id => document.getElementById(id).classList.toggle('has-dot', guestDotOn || attendDotOn));
  document.getElementById('openAttendBtn').classList.toggle('has-dot', attendDotOn);
}
function settingsDotSeenRecently(){
  try { return Date.now() - (Number(localStorage.getItem(SETTINGS_DOT_KEY)) || 0) < 7 * 86400000; } catch (e) { return true; }
}

function renderEmailState(){
  const guest = Boolean(currentUser && currentUser.is_guest);
  // 게스트: 이메일 관련 항목 대신 "계정 저장", 홈 안내도 계정 저장으로
  document.body.classList.toggle('is-guest', guest);
  document.getElementById('openGuestSaveBtn').classList.toggle('hidden', !guest);
  document.getElementById('openEmailChangeBtn').classList.toggle('hidden', guest);
  document.getElementById('settingsEmailState').classList.toggle('hidden', guest);
  document.getElementById('emailNudgeOpen').innerHTML = guest
    ? '💾 계정을 저장하면 기기를 바꾸거나 앱을 지워도 이어서 할 수 있습니다 <strong>· 저장하기</strong>'
    : '📧 이메일을 인증하면 비밀번호를 잊어도 찾을 수 있습니다 <strong>· 첫 인증 💎20</strong>';
  if (guest) {
    document.getElementById('openEmailVerifyBtn').classList.add('hidden');
    let hidden = 0;
    try { hidden = Number(localStorage.getItem(EMAIL_NUDGE_KEY)) || 0; } catch (e) { /* 무시 */ }
    document.getElementById('emailNudge').classList.toggle('hidden', Date.now() < hidden);
    // 손님: 계정 저장을 알리는 빨간 점 (설정 단추 + 설정 안의 "계정 저장"). 설정을 한 번 열어 보면 7일 동안 숨김
    guestDotOn = !settingsDotSeenRecently();
    document.getElementById('openGuestSaveBtn').classList.toggle('has-dot', guestDotOn);
    updateSettingsDot();
    return;
  }
  guestDotOn = false;
  document.getElementById('openGuestSaveBtn').classList.remove('has-dot');
  updateSettingsDot();
  const verified = Boolean(currentUser && currentUser.email_verified);
  const state = document.getElementById('settingsEmailState');
  state.textContent = verified ? '✅ 인증됨' : '⚠️ 인증 안 됨';
  state.classList.toggle('ok', verified);
  document.getElementById('openEmailVerifyBtn').classList.toggle('hidden', verified);
  let hiddenUntil = 0;
  try { hiddenUntil = Number(localStorage.getItem(EMAIL_NUDGE_KEY)) || 0; } catch (e) { /* 무시 */ }
  document.getElementById('emailNudge').classList.toggle('hidden', verified || !currentUser || Date.now() < hiddenUntil);
}
function showEmailError(message){
  const el = document.getElementById('emailError');
  el.textContent = message || '';
  el.style.display = message ? 'block' : 'none';
}
function setEmailStep(step){
  emailStep = step;
  const change = emailMode === 'change';
  document.getElementById('emailTitle').textContent = change ? '✏️ 이메일 변경' : '📧 이메일 인증';
  document.getElementById('emailChangeFields').classList.toggle('hidden', !change || step !== 1);
  document.getElementById('emailCodeFields').classList.toggle('hidden', step !== 2);
  document.getElementById('emailResendBtn').classList.toggle('hidden', step !== 2);
  document.getElementById('emailSubmitBtn').textContent = step === 2 ? (change ? '이메일 바꾸기' : '인증하기') : '인증 코드 받기';
  document.getElementById('emailDesc').textContent = step === 2
    ? `${change ? '새 이메일' : '이메일'}로 받은 6자리 코드를 입력해 주십시오. (메일이 안 보이면 스팸함도 확인해 주십시오)`
    : change
      ? '새 이메일로 인증 코드를 보냅니다. 본인 확인을 위해 현재 비밀번호가 필요합니다.'
      : `${currentUser ? currentUser.email : ''} 로 인증 코드를 보냅니다. 비밀번호를 잊었을 때 이 주소로 찾을 수 있습니다.`;
}
function openEmailOverlay(mode){
  emailMode = mode;
  ['emailNewInput', 'emailPasswordInput', 'emailCodeInput'].forEach(id => { document.getElementById(id).value = ''; });
  showEmailError('');
  setEmailStep(1);
  emailOverlay.classList.add('show');
}
document.getElementById('openEmailVerifyBtn').addEventListener('click', () => openEmailOverlay('verify'));
document.getElementById('openEmailChangeBtn').addEventListener('click', () => openEmailOverlay('change'));
document.getElementById('emailNudgeOpen').addEventListener('click', () => (currentUser && currentUser.is_guest ? openGuestSave() : openEmailOverlay('verify')));
document.getElementById('emailNudgeClose').addEventListener('click', () => {
  try { localStorage.setItem(EMAIL_NUDGE_KEY, String(Date.now() + 7 * 24 * 60 * 60 * 1000)); } catch (e) { /* 무시 */ }
  document.getElementById('emailNudge').classList.add('hidden');
});
document.getElementById('emailCloseBtn').addEventListener('click', () => emailOverlay.classList.remove('show'));

async function emailPost(path, body){
  const res = await authFetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) });
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, data };
}
async function requestEmailCode(){
  const body = emailMode === 'change'
    ? { newEmail: document.getElementById('emailNewInput').value.trim(), password: document.getElementById('emailPasswordInput').value }
    : {};
  if (emailMode === 'change' && (!body.newEmail || !body.password)) return showEmailError('새 이메일과 현재 비밀번호를 입력해 주십시오.');
  const { ok, data } = await emailPost(`/api/auth/email/${emailMode}/send`, body);
  if (!ok) return showEmailError(data.message || '인증 코드를 보내지 못했습니다.');
  showEmailError('');
  showToast(data.message);
  setEmailStep(2);
  document.getElementById('emailCodeInput').focus();
}
document.getElementById('emailSubmitBtn').addEventListener('click', async function(){
  if (this.disabled) return;
  this.disabled = true;
  showEmailError('');
  try {
    if (emailStep === 1) { await requestEmailCode(); return; }
    const { ok, data } = await emailPost(`/api/auth/email/${emailMode}/confirm`, { code: document.getElementById('emailCodeInput').value.trim() });
    if (!ok) return showEmailError(data.message || '확인하지 못했습니다.');
    if (data.token) { authToken = data.token; localStorage.setItem('boxGameToken', data.token); }
    if (data.user) currentUser = { ...currentUser, ...data.user };
    currentUser.email_verified = true;
    emailOverlay.classList.remove('show');
    showToast(data.message);
    renderEmailState();
    if (data.reward) refreshStatus();
  } catch (err) {
    showEmailError('서버에 연결할 수 없습니다.');
  } finally {
    this.disabled = false;
  }
});
document.getElementById('emailResendBtn').addEventListener('click', async function(){
  this.disabled = true;
  try { await requestEmailCode(); } catch (e) { showEmailError('서버에 연결할 수 없습니다.'); }
  finally { setTimeout(() => { this.disabled = false; }, 30000); }
});
// 코드 칸에서 엔터 = 확인
document.getElementById('emailCodeInput').addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); document.getElementById('emailSubmitBtn').click(); }
});

// -------------------------------
// 새 버전 안내: 앱(플레이스토어 TWA 포함)을 켜 둔 채로 배포되면 예전 화면이 계속 돌아갑니다.
// 앱으로 돌아올 때와 15분마다 version.json을 확인해서 버전이 바뀌었으면 위쪽에 "새로고침" 안내를 띄웁니다.
// (version.json은 scripts/bump-version.js가 만듭니다)
// -------------------------------
const VERSION_CHECK_MS = 5 * 60 * 1000;
let versionBannerShown = false;
let lastVersionCheck = 0;
async function checkAppVersion(){
  if (APP_VERSION === 'dev' || versionBannerShown) return;
  if (Date.now() - lastVersionCheck < 20 * 1000) return; // 너무 자주 확인하지 않기
  lastVersionCheck = Date.now();
  try {
    const res = await fetch(`version.json?t=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) return;
    const { version } = await res.json();
    if (version && version !== APP_VERSION) showUpdateBanner();
  } catch (e) { /* 오프라인 등: 다음에 다시 */ }
}
// 설정 맨 아래: 지금 화면 버전. 누르면 바로 새 버전 확인
const settingsVersionEl = document.getElementById('settingsVersion');
settingsVersionEl.textContent = `버전 ${APP_VERSION} · 새 버전 확인`;
settingsVersionEl.addEventListener('click', async () => {
  if (versionBannerShown) { location.reload(); return; }
  lastVersionCheck = 0;
  await checkAppVersion();
  if (!versionBannerShown) showToast('지금 최신 버전입니다');
});
function showUpdateBanner(){
  versionBannerShown = true;
  const bar = document.createElement('button');
  bar.className = 'update-banner';
  bar.innerHTML = '새 버전이 있습니다 <strong>눌러서 새로고침</strong>';
  bar.addEventListener('click', () => location.reload());
  document.body.appendChild(bar);
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') checkAppVersion(); });
window.addEventListener('focus', checkAppVersion);
window.addEventListener('pageshow', checkAppVersion);
window.addEventListener('online', checkAppVersion);
setInterval(checkAppVersion, VERSION_CHECK_MS);
setTimeout(checkAppVersion, 8 * 1000);

// -------------------------------
// 설정: 효과음 · 진동 켜고 끄기 (public/fx.js)
// -------------------------------
function renderFxSettings(){
  if (!window.FX) return;
  const sound = FX.soundOn;
  const vib = FX.vibrateOn;
  document.getElementById('fxSoundBtn').setAttribute('aria-pressed', String(sound));
  document.getElementById('fxSoundState').textContent = sound ? '켜짐 · 상자 열기·신화·골드 소리' : '꺼짐';
  document.getElementById('fxVibrateBtn').setAttribute('aria-pressed', String(vib));
  document.getElementById('fxVibrateState').textContent = vib ? '켜짐 · 높은 등급을 얻을 때 진동' : '꺼짐';
}
document.getElementById('fxSoundBtn').addEventListener('click', () => {
  FX.soundOn = !FX.soundOn;
  renderFxSettings();
  FX.sound('coin');
});
document.getElementById('fxVibrateBtn').addEventListener('click', () => {
  FX.vibrateOn = !FX.vibrateOn;
  renderFxSettings();
  FX.vibrate('rare');
});
renderFxSettings();

// -------------------------------
// 출석 보상 (routes/box.js /attendance)
// 오늘 받을 게 있으면 하루 한 번 출석판을 자동으로 띄웁니다. (다른 안내 창이 닫힌 뒤)
// -------------------------------
let cachedAttendance = null;
const ATTEND_AUTO_KEY = 'attendAutoShown';
let attendAutoPending = false;
function renderAttendance(a){
  const banner = document.getElementById('attendBanner');
  if (!a) { banner.classList.add('hidden'); return; }
  cachedAttendance = a;
  banner.classList.remove('hidden');
  banner.classList.toggle('ready', !a.claimedToday);
  // 출석은 설정 안에 있음: 받을 게 있으면 설정 단추와 "출석 보상"에 빨간 점
  attendDotOn = !a.claimedToday;
  document.getElementById('attendSettingsState').textContent = a.claimedToday ? `오늘 받음 · ${a.streak}일 연속` : `오늘 ${a.cycleDay}일차 받기 · ${a.rewards[a.cycleDay - 1].text}`;
  updateSettingsDot();
  const today = a.rewards[a.cycleDay - 1];
  if (a.claimedToday) {
    const next = a.rewards[a.cycleDay % a.rewards.length];
    document.getElementById('attendBannerTitle').textContent = `출석 ${a.streak}일 연속`;
    document.getElementById('attendBannerSub').textContent = `내일 ${next.day}일차 · ${next.text}`;
    document.getElementById('attendBannerCta').textContent = '완료';
  } else {
    document.getElementById('attendBannerTitle').textContent = `오늘의 출석 ${a.cycleDay}일차`;
    document.getElementById('attendBannerSub').textContent = today.text;
    document.getElementById('attendBannerCta').textContent = '받기';
  }
  if (document.getElementById('attendOverlay').classList.contains('show')) renderAttendanceGrid();
  if (!a.claimedToday) autoShowAttendance(a);
}

// 하루 한 번만 자동으로 (같은 출석일에 다시 들어와도 또 띄우지 않음)
function autoShowAttendance(a){
  if (!tapCoachDone()) return; // 처음 온 사람은 상자를 먼저 열어 본 뒤에 (바로가기의 점으로는 바로 보임)
  const key = `${currentUser ? currentUser.id : ''}:${currentMode}:${a.total}:${a.cycleDay}`; // 모드마다 따로
  try { if (localStorage.getItem(ATTEND_AUTO_KEY) === key) return; } catch (e) { return; }
  if (attendAutoPending) return; // 이미 기다리는 중 (상태 갱신이 여러 번 와도 한 번만)
  attendAutoPending = true;
  const tryShow = () => {
    // 기다리는 사이에 받았거나 이미 띄웠으면 그만
    let shown = false;
    try { shown = localStorage.getItem(ATTEND_AUTO_KEY) === key; } catch (e) { shown = true; }
    if (shown || (cachedAttendance && cachedAttendance.claimedToday)) { attendAutoPending = false; return; }
    if (currentTab !== 'home' && !(currentTab === 'lobby' && !hunt.room)) { attendAutoPending = false; return; } // 광장 · 상자방이 아니거나 사냥 중이면 다음 상태 갱신 때
    const busy = document.querySelector('.info-overlay.show, #awayOverlay.show, #seasonOverlay.show, #mythicPopup.show, #guideLayer:not(.hidden)');
    // 상자를 두드리는 중에는 띄우지 않음 (두드리던 손가락이 창을 누르게 됨). 4초 쉬면 그때
    const tapping = Date.now() - lastChestTapAt < 4000;
    if (busy || tapping) { setTimeout(tryShow, 800); return; }
    try { localStorage.setItem(ATTEND_AUTO_KEY, key); } catch (e) { /* 무시 */ }
    attendAutoPending = false;
    openAttendance();
  };
  setTimeout(tryShow, 600);
}

function renderAttendanceGrid(){
  const a = cachedAttendance;
  if (!a) return;
  document.getElementById('attendStreak').textContent = a.claimedToday
    ? `${a.streak}일 연속 출석 중 · 누적 ${a.total}일`
    : (a.broken ? '연속 출석이 끊겨 1일차부터 다시 시작합니다' : `연속 ${a.streak}일째 · 누적 ${a.total}일`);
  document.getElementById('attendGrid').innerHTML = a.rewards.map(r => {
    const state = r.day < a.cycleDay || (r.day === a.cycleDay && a.claimedToday) ? 'done'
      : r.day === a.cycleDay ? 'today' : 'later';
    return `<div class="attend-day ${state}${r.grand ? ' grand' : ''}">
      <span class="attend-day-no">${r.day}일차</span>
      <span class="attend-day-text">${escapeHtml(r.text)}</span>
      <span class="attend-day-state">${state === 'done' ? '받음' : state === 'today' ? '오늘' : ''}</span>
    </div>`;
  }).join('');
  const btn = document.getElementById('attendClaimBtn');
  btn.disabled = a.claimedToday;
  btn.textContent = a.claimedToday ? '오늘은 받았습니다' : `${a.cycleDay}일차 보상 받기`;
}
function openAttendance(){
  renderAttendanceGrid();
  document.getElementById('attendOverlay').classList.add('show');
}
document.getElementById('attendBanner').addEventListener('click', openAttendance);
document.getElementById('attendCloseBtn').addEventListener('click', () => document.getElementById('attendOverlay').classList.remove('show'));
document.getElementById('attendClaimBtn').addEventListener('click', async function(){
  if (this.disabled) return;
  this.disabled = true;
  try {
    const res = await authFetch('/api/box/attendance', { method: 'POST' });
    const data = await res.json();
    if (!res.ok) { showToast(data.message, true); return; }
    showToast(data.message);
    if (data.attendance) renderAttendance(data.attendance);
    if (typeof data.totalTreasure !== 'undefined') setGold(data.totalTreasure);
    if (window.FX) {
      const c = FX.centerOf(document.querySelectorAll('#attendGrid .attend-day')[data.cycleDay - 1] || this);
      if (c) FX.mythicAt(c.x, c.y, data.cycleDay === 7 ? 'galaxy' : 'gold', data.cycleDay === 7 ? 4 : 1);
      FX.sound(data.cycleDay === 7 ? 'mythic' : 'success');
      FX.vibrate(data.cycleDay === 7 ? 'legendary' : 'rare');
    }
    refreshStatus();
  } catch (err) {
    showToast('서버에 연결할 수 없습니다.', true);
  } finally {
    renderAttendanceGrid();
  }
});

// -------------------------------
// 홈 큰 상자: AI 그림(닫힘·살짝 열림·활짝 열림)이 있으면 CSS로 그린 상자 대신 사용
// -------------------------------
(function applyChestArt(){
  if (!window.GameIcons) return;
  const srcs = ['closed', 'ajar', 'open'].map(name => GameIcons.artSrc(`chest/${name}`));
  if (!srcs[0] || !srcs[2]) return; // 닫힘·열림 그림이 다 있어야 바꿈
  const chest = document.getElementById('chest');
  chest.querySelectorAll('.chest-art').forEach((img, i) => { img.src = srcs[i] || srcs[0]; });
  chest.classList.add('has-art');
})();

// -------------------------------
// 욕설 가리기 (public/profanity.js) — 보는 사람 설정, 기본 켜짐.
// 끄더라도 서버의 욕설 감지·운영자 알림은 그대로입니다 (lib/moderation.js)
// -------------------------------
function chatFilterOn(){
  try { return localStorage.getItem('chatFilter') !== '0'; } catch (e) { return true; }
}
function filterChat(text){
  return chatFilterOn() && window.Profanity ? Profanity.mask(text) : text;
}
function renderChatFilterSetting(){
  const on = chatFilterOn();
  document.getElementById('chatFilterBtn').setAttribute('aria-pressed', String(on));
  document.getElementById('chatFilterState').textContent = on ? '켜짐 · 광장 채팅·방명록의 욕설을 ●●로 가림' : '꺼짐 · 욕설도 그대로 보임';
}
document.getElementById('chatFilterBtn').addEventListener('click', () => {
  try { localStorage.setItem('chatFilter', chatFilterOn() ? '0' : '1'); } catch (e) { /* 무시 */ }
  renderChatFilterSetting();
  if (typeof loadGuestbook === 'function' && currentTab === 'guestbook') loadGuestbook();
});
renderChatFilterSetting();

// -------------------------------
// 푸시 알림 (routes/push.js · public/sw.js)
// 이 기기에서 켜면 서버가 "골드 창고 가득 · 상자 가득 · 레이드"를 알려 줍니다.
// -------------------------------
const PUSH_PREF_IDS = { storage: 'pushStorage', charges: 'pushCharges', raid: 'pushRaid', daily: 'pushDaily' };
// 새 앱(Capacitor)의 알림은 Firebase(FCM). 기기 토큰을 서버에 "fcm:토큰"으로 저장합니다 (lib/fcm.js)
const NativePush = nativePlugin('PushNotifications');
const nativePush = {
  token: (() => { try { return localStorage.getItem('boxGameFcmToken') || ''; } catch (e) { return ''; } })(),
  waiting: null, // register()의 답(registration 이벤트)을 기다리는 중
  async perm(){ return (await NativePush.checkPermissions()).receive; }, // granted | denied | prompt…
  async ask(){
    let p = await this.perm();
    if (p !== 'granted' && p !== 'denied') p = (await NativePush.requestPermissions()).receive;
    return p === 'granted';
  },
  fetchToken(){
    return new Promise((resolve, reject) => {
      this.waiting = { resolve, reject };
      setTimeout(() => { if (this.waiting) { this.waiting = null; reject(new Error('토큰 받기 시간 초과')); } }, 20000);
      NativePush.register().catch(err => { this.waiting = null; reject(err); });
    });
  },
  setToken(t){
    this.token = t || '';
    try { if (t) localStorage.setItem('boxGameFcmToken', t); else localStorage.removeItem('boxGameFcmToken'); } catch (e) { /* 무시 */ }
  },
  sub(){ return this.token ? { endpoint: `fcm:${this.token}` } : null; },
};
if (NATIVE_PUSH && NativePush) {
  NativePush.addListener('registration', (t) => { if (nativePush.waiting) { nativePush.waiting.resolve(t.value); nativePush.waiting = null; } });
  NativePush.addListener('registrationError', (e) => { if (nativePush.waiting) { nativePush.waiting.reject(new Error(e && e.error || '등록 실패')); nativePush.waiting = null; } });
  // 알림을 눌러 들어오면: 레이드 알림은 광장으로
  NativePush.addListener('pushNotificationActionPerformed', (a) => {
    const url = a && a.notification && a.notification.data && a.notification.data.url;
    if (url && url.includes('#lobby') && currentUser) goTab('lobby');
  });
}
function pushSupported(){
  if (NATIVE_APP) return Boolean(NATIVE_PUSH && NativePush);
  return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}
function urlBase64ToUint8Array(base64){
  const pad = '='.repeat((4 - base64.length % 4) % 4);
  const raw = atob((base64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from([...raw].map(c => c.charCodeAt(0)));
}
// 서비스 워커가 늦게 준비되면 화면이 멈춘 듯 보이지 않게 4초까지만 기다림
function swReady(ms = 4000){
  return Promise.race([navigator.serviceWorker.ready, new Promise((_, rej) => setTimeout(() => rej(new Error('sw timeout')), ms))]);
}
async function currentPushSub(){
  if (!pushSupported()) return null;
  if (NATIVE_APP) return nativePush.sub();
  const reg = await swReady();
  return reg.pushManager.getSubscription();
}
function pushPrefs(){
  return Object.fromEntries(Object.entries(PUSH_PREF_IDS).map(([k, id]) => [k, document.getElementById(id).checked]));
}
// 알림이 안 올 때 원인을 볼 수 있게 알림 창 아래에 작게 상태를 보여 줌 (권한 · 서비스 워커 · 이 기기 구독 · 마지막 오류)
let lastPushError = '';
async function renderPushState(waitMs = 4000){
  const state = document.getElementById('pushState');
  const diag = document.getElementById('pushDiag');
  if (!pushSupported()) {
    state.textContent = NATIVE_APP ? '이 앱 버전은 아직 알림을 지원하지 않습니다' : '이 기기·브라우저는 알림을 지원하지 않습니다';
    diag.textContent = `알림 미지원 · ${NATIVE_APP ? '앱' : '웹'} ${APP_VERSION}`; return;
  }
  if (NATIVE_APP) {
    const perm = await nativePush.perm().catch(() => 'error');
    const on = Boolean(nativePush.token) && perm === 'granted';
    state.textContent = on ? '켜짐 · 창고 가득 · 상자 가득 · 레이드'
      : perm === 'denied' ? '꺼짐 · 휴대폰 설정에서 이 앱의 알림이 꺼져 있음' : '꺼짐';
    const KO = { granted: '허용', denied: '차단', prompt: '묻기 전', 'prompt-with-rationale': '묻기 전' };
    diag.textContent = `권한 ${KO[perm] || perm} · 이 기기 등록 ${nativePush.token ? '있음' : '없음'}${lastPushError ? ` · 오류 ${lastPushError}` : ''} · 앱 ${APP_VERSION}`;
    document.getElementById('pushEnableBtn').textContent = on ? '알림 종류 저장' : '이 기기에서 알림 받기';
    pushIsOn = on;
    document.getElementById('pushDisableBtn').classList.toggle('hidden', !on);
    return;
  }
  let sub = null, swOk = true, pushPerm = null;
  try {
    const reg = await swReady(waitMs);
    sub = await reg.pushManager.getSubscription();
    // 앱(TWA)에서는 알림 권한을 앱이 대신 맡아서 Notification.permission이 "묻기 전"으로 남기도 함 → 푸시 권한을 따로 확인
    pushPerm = await reg.pushManager.permissionState({ userVisibleOnly: true }).catch(() => null);
  } catch (e) { swOk = false; }
  const perm = pushPerm === 'granted' ? 'granted' : Notification.permission;
  const on = Boolean(sub) && perm === 'granted';
  state.textContent = on ? '켜짐 · 창고 가득 · 상자 가득 · 레이드'
    : !swOk ? '확인 중 · 눌러서 다시 확인'
    : perm === 'denied' ? '꺼짐 · 기기 설정에서 알림이 차단됨'
    : perm === 'granted' ? '꺼짐 · 허용은 됐지만 등록이 안 됨 (다시 켜 주십시오)' : '꺼짐';
  const PERM_KO = { granted: '허용', denied: '차단', prompt: '묻기 전', default: '묻기 전' };
  // 앱(TWA)은 휴대폰 기본 브라우저 위에서 돌아감. 삼성 인터넷이면 알림 설정 위치가 Chrome과 다름
  const ua = navigator.userAgent;
  const browser = /SamsungBrowser/.test(ua) ? '삼성 인터넷' : /EdgA/.test(ua) ? 'Edge' : /Firefox/.test(ua) ? 'Firefox' : /Chrome/.test(ua) ? 'Chrome' : '기타';
  diag.textContent = `권한 ${PERM_KO[Notification.permission] || Notification.permission}${pushPerm ? ` (푸시 ${PERM_KO[pushPerm] || pushPerm})` : ''} · 준비 ${swOk ? '됨' : '안 됨'} · 이 기기 등록 ${sub ? '있음' : '없음'}${lastPushError ? ` · 오류 ${lastPushError}` : ''} · ${browser} ${APP_VERSION}`;
  document.getElementById('pushEnableBtn').textContent = on ? '알림 종류 저장' : '이 기기에서 알림 받기';
  pushIsOn = on;
  document.getElementById('pushDisableBtn').classList.toggle('hidden', !on);
}
let pushIsOn = false;
const IS_SAMSUNG = /SamsungBrowser/.test(navigator.userAgent);
// 알림 권한 얻기. 앱(TWA)·삼성 인터넷에서는 Notification.permission이 실제와 다르게 "묻기 전"으로 남을 수 있어
// 푸시 권한(permissionState)을 먼저 보고, 삼성 인터넷은 구독(subscribe)이 직접 한 번만 묻게 둡니다.
async function ensurePushPermission(){
  if (NATIVE_APP) return nativePush.ask();
  try {
    const reg = await swReady(8000);
    const state = await reg.pushManager.permissionState({ userVisibleOnly: true }).catch(() => null);
    if (state === 'granted') return true;
    if (state === 'denied') return false;
  } catch (e) { /* 아래로 */ }
  if (IS_SAMSUNG) return true; // 구독할 때 삼성 인터넷이 한 번 물음
  const permission = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
  return permission === 'granted';
}
// 이 기기의 구독을 서버에 다시 알림 (삼성 인터넷 등은 구독 주소가 바뀌기도 함). 앱을 켤 때 조용히
async function resyncPushSubscription(){
  try {
    if (!pushSupported() || !authToken) return;
    if (NATIVE_APP) {
      // 토큰은 바뀔 수 있어 켤 때마다 새로 받아 알림 (권한이 있고 전에 켠 기기만)
      if (!nativePush.token || (await nativePush.perm()) !== 'granted') return;
      nativePush.setToken(await nativePush.fetchToken());
      await authFetch('/api/push/subscribe', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fcmToken: nativePush.token, prefs: JSON.parse(localStorage.getItem('pushPrefs') || 'null') || pushPrefs() }) });
      return;
    }
    const reg = await swReady(20000);
    const sub = await reg.pushManager.getSubscription();
    if (!sub) return;
    await authFetch('/api/push/subscribe', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ subscription: sub.toJSON(), prefs: JSON.parse(localStorage.getItem('pushPrefs') || 'null') || pushPrefs(), silent: true }) });
  } catch (e) { /* 다음에 */ }
}
async function savePushSubscription(){
  if (NATIVE_APP) {
    const token = await nativePush.fetchToken();
    const res = await authFetch('/api/push/subscribe', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fcmToken: token, prefs: pushPrefs() }) });
    const data = await res.json();
    if (res.ok) nativePush.setToken(token);
    showToast(data.message, !res.ok);
    try { localStorage.setItem('pushPrefs', JSON.stringify(pushPrefs())); } catch (e) { /* 무시 */ }
    return;
  }
  const keyRes = await authFetch('/api/push/key');
  const { publicKey } = await keyRes.json();
  const reg = await swReady(8000);
  let sub = await reg.pushManager.getSubscription();
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(publicKey) });
  const res = await authFetch('/api/push/subscribe', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ subscription: sub.toJSON(), prefs: pushPrefs() }),
  });
  const data = await res.json();
  showToast(data.message, !res.ok);
  try { localStorage.setItem('pushPrefs', JSON.stringify(pushPrefs())); } catch (e) { /* 무시 */ }
}
document.getElementById('openPushBtn').addEventListener('click', () => {
  try {
    const saved = JSON.parse(localStorage.getItem('pushPrefs') || '{}');
    for (const [k, id] of Object.entries(PUSH_PREF_IDS)) document.getElementById(id).checked = saved[k] !== false;
  } catch (e) { /* 무시 */ }
  renderPushState(10000);
  settingsOverlay.classList.remove('show');
  document.getElementById('pushOverlay').classList.add('show');
});
document.getElementById('pushCloseBtn').addEventListener('click', () => document.getElementById('pushOverlay').classList.remove('show'));
document.getElementById('pushEnableBtn').addEventListener('click', async function(){
  if (!pushSupported()) { showToast('이 기기·브라우저는 알림을 지원하지 않습니다.', true); return; }
  this.disabled = true;
  try {
    if (!(await ensurePushPermission())) { showToast('알림 권한이 없습니다. 기기 설정에서 알림을 허용해 주십시오.', true); return; }
    lastPushError = '';
    await savePushSubscription();
    refreshStatus(); // 다음 "가득" 시각을 바로 계산
  } catch (err) {
    lastPushError = `${err && err.name || ''} ${err && err.message || ''}`.trim().slice(0, 80);
    showToast(`알림을 켜지 못했습니다. (${lastPushError || '알 수 없는 오류'})`, true);
  } finally {
    this.disabled = false;
    renderPushState();
  }
});
// 시험 알림: 아직 이 기기 알림이 꺼져 있으면 먼저 켜고 보냄
document.getElementById('pushTestBtn').addEventListener('click', async function(){
  if (!pushSupported()) { showToast('이 기기·브라우저는 알림을 지원하지 않습니다.', true); return; }
  this.disabled = true;
  try {
    if (!pushIsOn) {
      if (!(await ensurePushPermission())) { showToast('알림 권한이 없습니다. 기기 설정에서 이 앱의 알림을 허용해 주십시오.', true); return; }
      await savePushSubscription();
      await renderPushState();
    }
    const sub = await currentPushSub().catch(() => null);
    const res = await authFetch('/api/push/test', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ endpoint: sub ? sub.endpoint : 'none' }) });
    const data = await res.json();
    showToast(data.message, !res.ok);
    if (res.ok && IS_SAMSUNG) document.getElementById('pushSamsungHelp').classList.remove('hidden');
  } catch (err) {
    lastPushError = `${err && err.name || ''} ${err && err.message || ''}`.trim().slice(0, 80);
    showToast(`알림을 보내지 못했습니다. (${lastPushError || '알 수 없는 오류'})`, true);
  } finally { this.disabled = false; renderPushState(); }
});
document.getElementById('pushDisableBtn').addEventListener('click', async function(){
  const sub = await currentPushSub().catch(() => null);
  if (sub) {
    await authFetch('/api/push/unsubscribe', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ endpoint: sub.endpoint }) }).catch(() => {});
    if (NATIVE_APP) { nativePush.setToken(''); await NativePush.unregister().catch(() => {}); }
    else await sub.unsubscribe().catch(() => {});
  }
  showToast('이 기기 알림을 껐습니다.');
  renderPushState();
});
renderPushState(20000); // 앱을 막 켰을 때는 서비스 워커 준비가 늦을 수 있어 넉넉히 기다림
document.getElementById('pushSamsungHelp').classList.toggle('hidden', !IS_SAMSUNG);

// 안내 창 바깥(어두운 곳)을 누르면 닫기 — 창이 길어 닫기 버튼을 못 찾을 때도 나갈 수 있게
// 확인이 꼭 필요한 창(모드 선택·이메일·계정 삭제 등)은 제외
const OVERLAY_TAP_CLOSE = ['skillTreeOverlay', 'mythicInfoOverlay', 'buyBoxOverlay', 'missionOverlay', 'raceInfoOverlay', 'feedbackOverlay', 'settingsOverlay', 'pushOverlay', 'attendOverlay', 'goldenInfoOverlay', 'incomeOverlay', 'boxPriceOverlay', 'blockListOverlay'];
document.addEventListener('click', (e) => {
  const overlay = e.target;
  if (overlay.classList && overlay.classList.contains('info-overlay') && OVERLAY_TAP_CLOSE.includes(overlay.id)) {
    overlay.classList.remove('show');
  }
});

// -------------------------------
// 게스트 플레이 (routes/auth.js /guest*)
// 기기에 { id, secret }을 저장해 두고, 토큰이 없거나 만료되면 이것으로 다시 들어옵니다.
// -------------------------------
const GUEST_KEY = 'boxGameGuest';
function guestCreds(){
  try { const g = JSON.parse(localStorage.getItem(GUEST_KEY) || 'null'); return g && g.id && g.secret ? g : null; } catch (e) { return null; }
}
function clearGuestCreds(){
  try { localStorage.removeItem(GUEST_KEY); } catch (e) { /* 무시 */ }
  renderGuestStart();
}
function renderGuestStart(){
  const has = Boolean(guestCreds());
  document.getElementById('guestStartBtn').textContent = has ? '이어하기 (손님 계정)' : '가입 없이 바로 시작';
  document.getElementById('guestStartNote').textContent = has
    ? '이 기기에 저장된 손님 계정으로 이어서 합니다.'
    : '이 기기에 저장됩니다. 나중에 설정에서 계정을 저장하면 다른 기기에서도 이어서 할 수 있습니다.';
}
function applyLogin(data){
  authToken = data.token;
  localStorage.setItem('boxGameToken', data.token);
  currentUser = data.user;
}
// 저장된 게스트로 다시 들어오기. 성공하면 true
async function guestRelogin(){
  const g = guestCreds();
  if (!g) return false;
  const res = await fetch(`${API_BASE}/api/auth/guest/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(g),
  });
  if (res.status === 401) { clearGuestCreds(); return false; } // 이미 계정을 저장했거나 삭제됨
  if (!res.ok) return false;
  applyLogin(await res.json());
  return true;
}
document.getElementById('guestStartBtn').addEventListener('click', async function(){
  this.disabled = true;
  clearAuthError();
  try {
    if (guestCreds()) {
      if (await guestRelogin()) { enterGame(); return; }
      if (guestCreds()) { showAuthError('서버에 연결하지 못했습니다. 잠시 후 다시 시도해 주십시오.'); return; }
    }
    const res = await fetch(`${API_BASE}/api/auth/guest`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    const data = await res.json();
    if (!res.ok) { showAuthError(data.message || '시작하지 못했습니다.'); return; }
    try { localStorage.setItem(GUEST_KEY, JSON.stringify(data.guest)); } catch (e) { /* 무시 */ }
    applyLogin(data);
    enterGame();
  } catch (err) {
    showAuthError('서버에 연결하지 못했습니다. 잠시 후 다시 시도해 주십시오.');
  } finally {
    this.disabled = false;
    renderGuestStart();
  }
});
renderGuestStart();

// 계정 저장 (게스트 → 이메일 계정)
function openGuestSave(){
  document.getElementById('guestSaveNickname').value = currentUser ? currentUser.nickname : '';
  document.getElementById('guestSaveEmail').value = '';
  document.getElementById('guestSavePassword').value = '';
  document.getElementById('guestSaveError').style.display = 'none';
  settingsOverlay.classList.remove('show');
  document.getElementById('guestSaveOverlay').classList.add('show');
}
document.getElementById('openGuestSaveBtn').addEventListener('click', openGuestSave);
document.getElementById('appGateSaveBtn').addEventListener('click', openGuestSave);
document.getElementById('appGateAdminBtn').addEventListener('click', () => {
  hideAppGate();
  authScreen.classList.remove('auth-collapsed');
  appGateAdminLogin = true;
});
document.getElementById('guestSaveCloseBtn').addEventListener('click', () => document.getElementById('guestSaveOverlay').classList.remove('show'));
document.getElementById('guestSaveForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = document.getElementById('guestSaveSubmitBtn');
  const errorEl = document.getElementById('guestSaveError');
  btn.disabled = true;
  try {
    const res = await authFetch('/api/auth/guest/upgrade', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        nickname: document.getElementById('guestSaveNickname').value,
        email: document.getElementById('guestSaveEmail').value.trim(),
        password: document.getElementById('guestSavePassword').value,
      }),
    });
    const data = await res.json();
    if (!res.ok) { errorEl.textContent = data.message; errorEl.style.display = 'block'; return; }
    applyLogin(data);
    clearGuestCreds();
    document.getElementById('guestSaveOverlay').classList.remove('show');
    renderEmailState();
    showToast(data.message);
    if (authScreen.classList.contains('gated')) showAppGate('계정을 저장했습니다. 앱을 받아 이 이메일로 로그인하면 이어서 하실 수 있습니다.');
    if (window.FX) { FX.sound('success'); }
  } catch (err) {
    errorEl.textContent = '서버에 연결할 수 없습니다.';
    errorEl.style.display = 'block';
  } finally {
    btn.disabled = false;
  }
});

// -------------------------------
// 의견 보내기 (routes/feedback.js → 운영자 메일)
// -------------------------------
// ── 평가 부탁: 앱(Play 스토어에서 받은 앱) 안에서만, 신화를 얻은 직후. "나중에"는 7일 뒤 한 번 더, 최대 2번 ──
const RATE_KEY = 'boxGameRatePrompt'; // { done, asked, lastAt }
function maybeAskRating(){
  if (!IN_APP || !currentUser) return;
  let st = {};
  try { st = JSON.parse(localStorage.getItem(RATE_KEY) || '{}'); } catch (e) { return; }
  if (st.done || (st.asked || 0) >= 2) return;
  if (st.lastAt && Date.now() - st.lastAt < 7 * 86400000) return;
  if (document.querySelector('.info-overlay.show, #mythicPopup.show')) return;
  try { localStorage.setItem(RATE_KEY, JSON.stringify({ ...st, asked: (st.asked || 0) + 1, lastAt: Date.now() })); } catch (e) { return; }
  document.getElementById('rateOverlay').classList.add('show');
}
function markRated(){
  try { localStorage.setItem(RATE_KEY, JSON.stringify({ done: true })); } catch (e) { /* 무시 */ }
  document.getElementById('rateOverlay').classList.remove('show');
}
document.getElementById('rateYesBtn').addEventListener('click', () => {
  markRated();
  window.open(`https://play.google.com/store/apps/details?id=${APP_PACKAGE}`, '_blank');
});
document.getElementById('rateNoBtn').addEventListener('click', () => {
  markRated();
  document.getElementById('feedbackOverlay').classList.add('show');
  setTimeout(() => document.getElementById('feedbackText').focus(), 50);
});
document.getElementById('rateLaterBtn').addEventListener('click', () => document.getElementById('rateOverlay').classList.remove('show'));

// 친구 초대: 비공개 테스트 링크 두 개 (① 구글 그룹 boxgame-testers 가입 → ② 테스터 참여). docs/PLAY_STORE.md 5번
const INVITE_TEXT = `시간의 상자를 같이 해요! 상자를 두드려 신화 100종을 모으는 게임입니다.\n`
  + `① 테스터 그룹 가입: https://groups.google.com/g/boxgame-testers\n`
  + `② 테스터 참여 후 설치: https://play.google.com/apps/testing/${APP_PACKAGE}`;
document.getElementById('inviteBtn').addEventListener('click', async () => {
  settingsOverlay.classList.remove('show');
  try {
    if (navigator.share) { await navigator.share({ title: '시간의 상자', text: INVITE_TEXT }); return; }
  } catch (e) { if (e && e.name === 'AbortError') return; }
  try { await navigator.clipboard.writeText(INVITE_TEXT); showToast('초대 문구를 복사했습니다. 메신저에 붙여 넣어 보내십시오.'); }
  catch (e) { askConfirm({ title: '친구 초대', text: INVITE_TEXT, ok: '확인', cancel: null }); }
});

document.getElementById('openFeedbackBtn').addEventListener('click', () => {
  settingsOverlay.classList.remove('show');
  document.getElementById('feedbackOverlay').classList.add('show');
  setTimeout(() => document.getElementById('feedbackText').focus(), 50);
});
document.getElementById('feedbackCloseBtn').addEventListener('click', () => document.getElementById('feedbackOverlay').classList.remove('show'));
document.getElementById('feedbackText').addEventListener('input', function(){
  document.getElementById('feedbackCount').textContent = `${[...this.value].length} / 1000`;
});
document.getElementById('feedbackSendBtn').addEventListener('click', async function(){
  const box = document.getElementById('feedbackText');
  if (box.value.trim().length < 2) { showToast('내용을 입력해 주십시오.', true); return; }
  this.disabled = true;
  try {
    const res = await authFetch('/api/feedback', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: box.value, appVersion: APP_VERSION }),
    });
    const data = await res.json();
    showToast(data.message, !res.ok);
    if (res.ok) {
      box.value = '';
      document.getElementById('feedbackCount').textContent = '0 / 1000';
      document.getElementById('feedbackOverlay').classList.remove('show');
    }
  } catch (err) {
    showToast('서버에 연결할 수 없습니다.', true);
  } finally {
    this.disabled = false;
  }
});


// ─────────────────────────────────────────────
// 사냥방 (lib/hunt.js · game/hunt.js): 사람이 방을 만들고 고른 수준의 몬스터를 함께 잡음. 던전(웨이브) · 자유 사냥터(구역) 두 가지
//   광장과 같은 지형·캐릭터·조이스틱·채팅을 그대로 씁니다. 걸어가서 가까이 있는 몬스터를 공격(공격 버튼 · 몬스터 누르기).
//   방 목록·만들기는 광장의 "사냥하기" 목록 안에 있습니다. 판정(거리·피해·보상)은 모두 서버.
// ─────────────────────────────────────────────
const HUNT_MON_ART = { normal: 'lobby/hunt_bug', fast: 'lobby/hunt_fast', tank: 'lobby/hunt_tank', boss: 'lobby/raid_boss' };
const HUNT_SLOT_ART = { weapon: 'ui/gear_weapon', gloves: 'ui/gear_gloves', boots: 'ui/gear_boots', charm: 'ui/gear_charm' };
const huntHudEl = document.getElementById('huntHud');
const huntAttackBtn = document.getElementById('huntAttackBtn');
const hunt = { room: null, me: null, hunter: null, members: new Map(), monsters: new Map(), skills: {}, perks: { rangePx: 0 },
  range: { hitPx: 120, bossBonusPx: 60 }, target: null, endsAt: 0, timer: null, myLevel: 1, lastTapAt: 0, lastFarAt: 0,
  dirty: false, bannerTimer: null, rooms: [], best: {}, createMode: 'dungeon', stunUntil: 0 };

function huntMonArt(kind){
  return (window.GameIcons && (GameIcons.artSrc(HUNT_MON_ART[kind]) || GameIcons.artSrc('lobby/mimic'))) || lobbyArt('lobby/mimic', 'gold_chest');
}
// 몬스터를 때릴 수 있는 거리 (서버 판정은 조금 더 넉넉함)
function huntReach(m){ return hunt.range.hitPx + (hunt.perks.rangePx || 0) + (m && m.kind === 'boss' ? hunt.range.bossBonusPx : 0); }
function huntMyPos(){ const me = lobbyPlayers.get(lobbyMe); return me ? lobbyPosAt(me.motion) : null; }
// 닿는 몬스터 중 고른 것(target) 또는 가장 가까운 것. extraPx: 강타 사거리 보너스
function huntPickTarget(extraPx = 0){
  const me = huntMyPos();
  if (!me) return null;
  let best = null, bestD = Infinity;
  for (const m of hunt.monsters.values()) {
    const d = lobbyDistPx(me, lobbyPosAt(m.motion));
    if (d > huntReach(m) + extraPx) continue;
    if (m.id === hunt.target) return m;
    if (d < bestD) { best = m; bestD = d; }
  }
  return best;
}
function huntNearest(){
  const me = huntMyPos();
  if (!me) return null;
  let best = null, bestD = Infinity;
  for (const m of hunt.monsters.values()) { const d = lobbyDistPx(me, lobbyPosAt(m.motion)); if (d < bestD) { best = m; bestD = d; } }
  return best;
}

// ── 방 목록 (광장 "사냥하기" 목록 안) ──
function renderHuntRooms(){
  const list = document.getElementById('huntRoomList');
  const rooms = hunt.rooms;
  if (!rooms.length) { list.innerHTML = '<p class="hunt-empty">열린 사냥방이 없습니다.<br>방 수준을 고르고 방을 만들어 보십시오.</p>'; return; }
  list.innerHTML = rooms.map(r => {
    const here = hunt.room && hunt.room.id === r.id;
    const full = r.count >= r.max;
    const low = hunt.myLevel < r.level - 5;
    return `<div class="hunt-room${here ? ' current' : ''}">
      <span class="hunt-room-lv">Lv ${r.level}</span>
      <span class="hunt-room-info"><b>${escapeHtml(r.host)}</b><small>${r.mode === 'field' ? '자유 사냥터' : `던전 ${r.wave}웨이브`} · ${r.count}/${r.max}명</small></span>
      <button class="btn-secondary" data-hunt-join="${r.id}" ${here || full || low ? 'disabled' : ''}>${here ? '지금 여기' : full ? '가득 참' : low ? `Lv ${r.level - 5}부터` : '들어가기'}</button>
    </div>`;
  }).join('');
}
function updateHuntLevelPicker(){
  const input = document.getElementById('huntLevel');
  const max = Math.min(50, hunt.myLevel + 2);
  input.max = String(max);
  if (Number(input.value) > max) input.value = String(max);
  if (!input.dataset.touched) input.value = String(Math.max(1, hunt.myLevel));
  document.getElementById('huntLevelVal').textContent = `Lv ${input.value}`;
  document.getElementById('huntMe').textContent = `내 사냥 Lv ${hunt.myLevel}`;
  const field = hunt.createMode === 'field';
  document.querySelectorAll('[data-hunt-mode]').forEach(b => {
    const on = b.dataset.huntMode === hunt.createMode;
    b.classList.toggle('active', on);
    b.setAttribute('aria-pressed', String(on));
  });
  const best = Number(hunt.best[input.value]) || 0;
  const lv = Number(input.value);
  document.getElementById('huntBest').textContent = field
    ? `Lv ${lv} · ${Math.min(50, lv + 2)} · ${Math.min(50, lv + 4)} 몬스터가 구역마다 나옵니다.`
    : best ? `이 수준 최고 기록 ${best}웨이브` : '이 수준은 아직 기록이 없습니다.';
  const diff = lv - hunt.myLevel;
  document.getElementById('huntCreateHint').textContent = diff > 0 ? '내 레벨보다 높은 방입니다. 보상이 크지만 몬스터가 단단합니다.'
    : diff < -3 ? '쉬운 방입니다. 보상과 경험치가 적습니다.' : '내 레벨에 맞는 방입니다.';
}

// ── 사냥방 화면 (광장 지형 위) ──
function huntBanner(text, ms = 1600, onTap = null){
  const b = document.getElementById('huntBanner');
  b.textContent = text;
  b.classList.toggle('tappable', Boolean(onTap));
  b.onclick = onTap ? () => { b.classList.add('hidden'); onTap(); } : null;
  b.classList.remove('hidden');
  clearTimeout(hunt.bannerTimer);
  hunt.bannerTimer = setTimeout(() => b.classList.add('hidden'), ms);
}
// 알림 줄: 채팅 칸에 시스템 문구로
function huntLog(text, cls = 'sys'){
  const line = document.createElement('div');
  line.className = `lobby-line hunt-sys ${cls}`;
  line.textContent = text;
  lobbyLogEl.appendChild(line);
  while (lobbyLogEl.children.length > 30) lobbyLogEl.firstChild.remove();
  lobbyLogEl.scrollTop = lobbyLogEl.scrollHeight;
}
function renderHuntParty(){
  const room = hunt.room;
  if (!room) return;
  document.getElementById('huntParty').classList.toggle('hidden', hunt.members.size < 2); // 혼자면 파티 줄을 숨겨 화면을 넓게
  const field = room.mode === 'field'; // 자유 사냥터는 웨이브가 없어 피해 합계를 보여 주지 않음
  document.getElementById('huntParty').innerHTML = [...hunt.members.values()].map(m => `
    <span class="hunt-member ${m.id === hunt.me ? 'me' : ''}">
      <b>${room.hostId === m.id ? '<i class="hunt-host">방장</i> ' : ''}${escapeHtml(m.nickname)}</b>
      <small>Lv ${m.level}${field ? '' : ` · ${formatGold(Math.round(m.dmg || 0))}`}</small>
    </span>`).join('');
  lobbyStatusEl.textContent = `⚔ 사냥 ${hunt.members.size}/4명`;
}
function renderHuntXp(){
  const h = hunt.hunter;
  if (!h) return;
  const pct = h.next ? Math.min(100, (h.into / h.next) * 100) : 100;
  document.getElementById('huntXpFill').style.width = `${pct}%`;
  document.getElementById('huntXpText').textContent = h.next ? `사냥 Lv ${h.level} · ${formatGold(h.into)} / ${formatGold(h.next)}` : `사냥 Lv ${h.level} (최고)`;
}
function renderHuntHead(){
  const r = hunt.room;
  document.getElementById('huntRoomTitle').textContent = `Lv ${r.level}`;
  if (r.mode === 'field') { document.getElementById('huntWave').textContent = '자유 사냥터 · 시간 제한 없음'; return; }
  const best = Number(hunt.best[r.level]) || 0;
  document.getElementById('huntWave').textContent = `${Math.floor((r.wave - 1) / 5) + 1}층 · ${r.wave}웨이브${r.wave % 5 === 0 ? ' · 대장' : ''}${best ? ` (최고 ${best})` : ''}`;
}
function huntTick(){
  const left = Math.max(0, hunt.endsAt - Date.now());
  const el = document.getElementById('huntTimer');
  el.textContent = hunt.endsAt ? `${Math.ceil(left / 1000)}초` : '';
  el.classList.toggle('low', Boolean(hunt.endsAt) && left < 8000);
  // 닿는 몬스터가 있으면 공격 버튼이 빛남 · 대상 표시
  const t = huntPickTarget();
  huntAttackBtn.classList.toggle('near', Boolean(t));
  for (const m of hunt.monsters.values()) m.el.classList.toggle('in-reach', m === t);
  const arrow = document.getElementById('lobbyGoldenArrow');
  const near = huntNearest();
  const me = huntMyPos();
  if (!arrow) return;
  if (!near || !me) { arrow.classList.add('hidden'); return; }
  arrow.classList.add('raid');
  arrow.querySelector('.lga-icon').textContent = '⚔';
  pointLobbyArrow(arrow, me, lobbyPosAt(near.motion));
}

// 몬스터: 지형 위 (x, y). 움직임은 서버가 정한 목적지로 CSS 이동 (광장 미믹과 같은 방식)
function addHuntMonster(mm){
  const el = document.createElement('div');
  el.className = `hunt-mon ${mm.kind}${window.GameIcons && GameIcons.artSrc(HUNT_MON_ART[mm.kind]) ? '' : ' fallback'}`;
  el.innerHTML = `<div class="hm-hp"><span></span></div><div class="hm-body"><img src="${huntMonArt(mm.kind)}" alt="${escapeHtml(mm.name)}" draggable="false"></div><small>${hunt.room.mode === 'field' ? `Lv ${mm.level} ` : ''}${escapeHtml(mm.name)}</small>`;
  lobbyWorld.appendChild(el);
  const m = { id: mm.id, kind: mm.kind, level: mm.level || hunt.room.level, name: mm.name, el, hp: mm.hp, maxHp: mm.maxHp, motion: { x0: mm.x, y0: mm.y, x1: mm.x, y1: mm.y, t0: performance.now(), dur: 0 } };
  hunt.monsters.set(m.id, m);
  placeLobbyEl(el, mm.x, mm.y, 0);
  if (mm.dur > 0) requestAnimationFrame(() => huntMoveMonster(m.id, mm.tx, mm.ty, mm.dur));
  if (mm.frozenMs > 0) setLobbyFrozen(el, mm.frozenMs);
  huntSetHp(m.id, mm.hp);
  el.addEventListener('click', (e) => {
    e.stopPropagation();
    if (!hunt.monsters.has(m.id)) return;
    hunt.target = m.id;
    const me = huntMyPos();
    if (!me) return;
    const pos = lobbyPosAt(m.motion);
    if (lobbyDistPx(me, pos) <= huntReach(m)) huntAttack(m);
    else lobbyWalkMeTo(pos.x, pos.y + 40 / LOBBY_WORLD_H); // 멀면 그쪽으로 걸어감
  });
}
function huntMoveMonster(id, x, y, dur){
  const m = hunt.monsters.get(id);
  if (!m) return;
  const cur = lobbyPosAt(m.motion);
  m.motion = { x0: cur.x, y0: cur.y, x1: x, y1: y, t0: performance.now(), dur };
  placeLobbyEl(m.el, cur.x, cur.y, 0);
  void m.el.offsetWidth;
  placeLobbyEl(m.el, x, y, dur);
  if (Math.abs(x - cur.x) * LOBBY_WORLD_W > 2) m.el.classList.toggle('flip', x > cur.x); // 몬스터 그림은 왼쪽을 봄 → 오른쪽으로 갈 때 뒤집음
}
function huntSetHp(id, hp){
  const m = hunt.monsters.get(id);
  if (!m) return;
  m.hp = hp;
  m.el.querySelector('.hm-hp span').style.width = `${Math.max(0, (hp / m.maxHp) * 100)}%`;
}
function huntClearMonsters(){
  hunt.monsters.forEach(m => m.el.remove());
  hunt.monsters.clear();
  hunt.target = null;
}
function huntSetWave(monsters, endsInMs){
  huntClearMonsters();
  monsters.forEach(addHuntMonster);
  hunt.endsAt = endsInMs ? Date.now() + endsInMs : 0;
}
// 공격 한 번 (몬스터를 누르거나 공격 버튼). 서버가 거리를 다시 판정함
// ── 몬스터 반격 (lib/hunt.js slamTick): 빨간 범위가 차오르는 동안 피하면 됨, 남아 있으면 잠깐 기절 ──
function huntStunned(){ return Boolean(hunt.room) && Date.now() < hunt.stunUntil; }
function huntShowWarn(msg){
  const m = hunt.monsters.get(msg.id);
  if (m) {
    // 서버 자리로 짧게 미끄러지며 멈춤 (순간 이동 없이)
    const cur = lobbyPosAt(m.motion);
    m.motion = { x0: cur.x, y0: cur.y, x1: msg.x, y1: msg.y, t0: performance.now(), dur: 150 };
    placeLobbyEl(m.el, cur.x, cur.y, 0);
    void m.el.offsetWidth;
    placeLobbyEl(m.el, msg.x, msg.y, 150);
    m.el.classList.add('winding');
  }
  if (!lobbyWorld) return;
  const el = document.createElement('div');
  el.className = 'hunt-warn';
  el.dataset.mid = msg.id;
  el.style.width = el.style.height = `${msg.radius * 2}px`;
  el.style.transform = `translate3d(${msg.x * LOBBY_WORLD_W - msg.radius}px, ${msg.y * LOBBY_WORLD_H - msg.radius}px, 0)`;
  el.style.setProperty('--ms', `${msg.ms}ms`);
  el.innerHTML = '<span class="hw-fill"></span>';
  lobbyWorld.appendChild(el);
  setTimeout(() => el.remove(), msg.ms + 400);
    const me = huntMyPos();
  if (me && lobbyDistPx(me, msg) <= msg.radius && window.FX) FX.vibrate(25); // 안내 문구 없이 떨림만 (빨간 범위로 충분)
}
function huntDoSlam(msg){
  lobbyWorld?.querySelectorAll(`.hunt-warn[data-mid="${msg.id}"]`).forEach(el => el.remove());
  const m = hunt.monsters.get(msg.id);
  if (m) m.el.classList.remove('winding');
  if (msg.canceled) return; // 얼음 결박으로 취소
  showLobbyRing(msg.x, msg.y, msg.radius, 'slam');
  for (const st of msg.stunned || []) {
    const p = lobbyPlayers.get(st.id);
    if (!p) continue;
    // 내 캐릭터는 화면에 보이는 자리에서 멈춤 (서버 자리로 순간 이동하면 화면 전체가 튀어서 반격 원이 날아오는 것처럼 보였음)
    if (st.id === lobbyMe) { const cur = lobbyPosAt(p.motion); walkLobbyPlayer(st.id, cur.x, cur.y, 0); }
    else walkLobbyPlayer(st.id, st.x, st.y, 200);
    p.el.classList.add('stunned');
    clearTimeout(p.stunTimer);
    p.stunTimer = setTimeout(() => p.el.classList.remove('stunned'), msg.ms);
    if (st.id === lobbyMe) {
      hunt.stunUntil = Date.now() + msg.ms;
      lobbyAutoTarget = null;
      if (window.FX) FX.vibrate([60, 40, 60]);
    }
  }
}
function huntAttack(m){
  const now = Date.now();
  if (huntStunned()) return;
  if (now - hunt.lastTapAt < 110) return;
  hunt.lastTapAt = now;
  lobbySend({ t: 'htap', mid: m.id });
  if (window.FX) FX.vibrate(10);
}
function huntTooFar(text){
  if (Date.now() - hunt.lastFarAt < 1500) return;
  hunt.lastFarAt = Date.now();
  showToast(text || '몬스터에 더 가까이 가십시오');
}

// 사냥방에 들어옴: 광장 지형을 사냥터 모양으로 다시 그리고 사람 · 몬스터를 올림
function enterHuntRoom(msg){
  huntResetRoom(false);
  lobbyMe = msg.me;
  lobbyRoomNo = null;
  hunt.room = msg.room; hunt.me = msg.me; hunt.hunter = msg.hunter; hunt.skills = msg.skills || {};
  hunt.perks = msg.perks || { rangePx: 0 }; hunt.range = msg.range || hunt.range;
  hunt.myLevel = msg.hunter.level;
  hunt.best = msg.hunter.best || {};
  const field = msg.room.mode === 'field';
  msg.room.members.forEach(m => hunt.members.set(m.id, m));
  lobbyStage.classList.remove('hidden');
  document.getElementById('lobbyView').classList.remove('waiting');
  document.getElementById('lobbyView').classList.add('hunting');
  lobbyRoomsBtn.classList.remove('hidden');
  setLobbyRoomsOpen(false);
  if (msg.room.world) { LOBBY_WORLD_W = msg.room.world.w; LOBBY_WORLD_H = msg.room.world.h; }
  clearLobbyStage();
  resetLobbySteering();
  buildLobbyWorld('hunt');
  if (field) huntDrawZones(msg.room);
  msg.room.members.forEach(addLobbyPlayer);
  const me = lobbyPlayers.get(lobbyMe);
  if (me) lobbyCameraTo(me.p.x, me.p.y, 0);
  lobbyLogEl.innerHTML = '';
  (msg.room.chats || []).forEach(c => appendLobbyChat(c, false));
  huntLog(field ? '자유 사냥터에 들어왔습니다. 몬스터는 먼저 공격하지 않습니다. 원하는 구역에서 편하게 잡으십시오.'
    : '던전에 들어왔습니다. 조이스틱으로 몬스터에게 다가가 공격 버튼을 누르십시오.');
  huntHudEl.classList.remove('hidden');
  huntAttackBtn.classList.remove('hidden');
  document.getElementById('huntLeaveBtn').classList.remove('hidden');
  renderHuntHead(); renderHuntParty(); renderHuntXp();
  huntSetWave(msg.room.monsters, msg.room.monsters.length ? msg.room.endsInMs : 0);
  if (field) huntBanner('자유 사냥터');
  else if (!msg.room.monsters.length) huntBanner('곧 몬스터가 나옵니다');
  showLobbySkill(true);
  showLobbyControls(true);
  document.getElementById('lobbyInput').placeholder = '파티에 한마디 (60자)';
  hunt.timer = setInterval(huntTick, 200);
  requestAnimationFrame(relayoutLobby);
}
// 자유 사냥터: 구역(수준별)과 쉼터를 바닥에 표시
function huntDrawZones(room){
  const spot = (z, cls, r, label) => `<div class="hunt-zone ${cls}" style="left:${z.x * LOBBY_WORLD_W - r}px; top:${z.y * LOBBY_WORLD_H - r}px; width:${r * 2}px; height:${r * 2}px"><span>${escapeHtml(label)}</span></div>`;
  const html = room.zones.map((z, i) => spot(z, `z${i}`, z.radius, `${z.name} · Lv ${z.level}`)).join('') + spot(room.camp, 'camp', 90, '쉼터');
  lobbyWorld.querySelector('.lw-field').insertAdjacentHTML('afterend', html);
}
// 사냥방에서 나옴 (광장 방에 다시 들어가기 전 · 연결이 끊김 · 방이 닫힘). clearStage=false 면 지형은 그대로
function huntResetRoom(clearStage = true){
  const was = Boolean(hunt.room);
  hunt.room = null;
  hunt.members.clear();
  huntClearMonsters();
  clearInterval(hunt.timer);
  hunt.timer = null;
  hunt.endsAt = 0;
  hunt.stunUntil = 0;
  huntHudEl.classList.add('hidden');
  huntAttackBtn.classList.add('hidden');
  document.getElementById('huntBanner').classList.add('hidden');
  document.getElementById('huntLeaveBtn').classList.add('hidden');
  document.getElementById('lobbyView').classList.remove('hunting');
  document.getElementById('lobbyInput').placeholder = '광장에 한마디 (60자)';
  if (was && clearStage) clearLobbyStage();
  if (was && hunt.dirty) { hunt.dirty = false; refreshStatus().catch(() => {}); }
}
let huntReturn = null; // 연결이 끊길 때 있던 자유 사냥터 { id, at }
function huntOnDisconnect(){
  if (hunt.room && hunt.room.mode === 'field') huntReturn = { id: hunt.room.id, at: Date.now() };
  huntResetRoom(false);
}
// 방이 닫히면 광장으로 (자리가 있는 방)
function huntBackToPlaza(){
  const open = lobbyRoomList.find(r => r.count < r.max);
  lobbySend({ t: 'room', no: open ? open.no : 1 });
}

function huntRewardText(msg){
  return [[msg.boxes, '상자'], [msg.shards, '신화 조각'], [msg.stones, '강화석']].filter(([n]) => n).map(([n, name]) => `${name} ${n}개`).join(' · ');
}

function handleHuntMessage(msg){
  if (msg.t === 'hrooms') {
    hunt.myLevel = msg.myLevel || hunt.myLevel || 1;
    hunt.rooms = msg.rooms || [];
    hunt.best = msg.best || {};
    updateHuntLevelPicker();
    renderHuntRooms();
    return;
  }
  if (msg.t === 'hnotice') { showToast(msg.text, true); return; }
  if (msg.t === 'hinit') { enterHuntRoom(msg); return; }
  if (msg.t === 'hreward' && msg.quests) setQuests(msg.quests);
  if (msg.t === 'hreward' && !hunt.room) { // 나가면서 정산된 보상 (이미 광장)
    const got = huntRewardText(msg);
    if (got) huntLog(`사냥 보상 · ${got}`, 'reward');
    if ((msg.gear || []).length) huntLog(`장비 ${msg.gear.length}개를 얻었습니다. 위쪽 "장비"에서 확인하십시오.`, 'reward');
    refreshStatus().catch(() => {});
    return;
  }
  if (!hunt.room) return;
  if (msg.t === 'hspawn') {
    addHuntMonster(msg.monster);
  } else if (msg.t === 'hjoin') {
    hunt.members.set(msg.member.id, msg.member);
    if (!lobbyPlayers.has(msg.member.id)) addLobbyPlayer(msg.member);
    renderHuntParty();
    if (msg.member.id !== hunt.me) huntLog(`${msg.member.nickname}님이 들어왔습니다.`);
  } else if (msg.t === 'hleave') {
    const m = hunt.members.get(msg.id);
    hunt.members.delete(msg.id);
    const entry = lobbyPlayers.get(msg.id);
    if (entry) { clearTimeout(entry.bubbleTimer); entry.el.remove(); lobbyPlayers.delete(msg.id); }
    renderHuntParty();
    if (m) huntLog(`${m.nickname}님이 나갔습니다.`);
  } else if (msg.t === 'hpm') {
    if (msg.id !== lobbyMe) walkLobbyPlayer(msg.id, msg.x, msg.y, msg.dur);
  } else if (msg.t === 'hhost') {
    hunt.room.hostId = msg.id;
    renderHuntParty();
  } else if (msg.t === 'hwave') {
    hunt.room.wave = msg.wave;
    renderHuntHead();
    hunt.members.forEach(m => { m.dmg = 0; });
    renderHuntParty();
    huntSetWave(msg.monsters, msg.endsInMs);
    huntBanner(msg.boss ? `${msg.wave}웨이브 · 상자 대장 등장` : `${msg.wave}웨이브`);
  } else if (msg.t === 'hmove') {
    huntMoveMonster(msg.id, msg.x, msg.y, msg.dur);
  } else if (msg.t === 'hhit') {
    const m = hunt.monsters.get(msg.id);
    const who = hunt.members.get(msg.by);
    if (who) { who.dmg = (who.dmg || 0) + msg.dmg; }
    if (!m) return;
    huntSetHp(msg.id, msg.hp);
    const mine = msg.by === hunt.me;
    if (mine || msg.crit || msg.skill || Math.random() < 0.5) showLobbyDamage(msg.dmg, msg.crit, mine, msg.skill, lobbyPosAt(m.motion));
    const body = m.el.querySelector('.hm-body');
    body.classList.remove('hit'); void body.offsetWidth; body.classList.add('hit');
    renderHuntParty();
  } else if (msg.t === 'hdead') {
    const m = hunt.monsters.get(msg.id);
    hunt.monsters.delete(msg.id);
    if (hunt.target === msg.id) hunt.target = null;
    if (m) {
      const pos = lobbyPosAt(m.motion);
      if (msg.xp > 0) {
      const xp = document.createElement('div');
      xp.className = 'dmg-float xp';
      xp.textContent = `+${msg.xp} 경험치`;
      xp.style.transform = `translate3d(${pos.x * LOBBY_WORLD_W}px, ${pos.y * LOBBY_WORLD_H - 80}px, 0)`;
      lobbyWorld.appendChild(xp);
      setTimeout(() => xp.remove(), 900);
      }
      m.el.classList.add('dead');
      setTimeout(() => m.el.remove(), 500);
    }
    if (hunt.hunter && hunt.hunter.next) { hunt.hunter.into += msg.xp; renderHuntXp(); }
    if (m && msg.xp > 0) bumpQuestLocal({ kill: 1, [m.kind]: 1, fit: m.level >= hunt.myLevel - 5 ? 1 : 0 }); // 메인 퀘스트 숫자를 바로 올림
  } else if (msg.t === 'hfreeze') {
    msg.ids.forEach(id => {
      const m = hunt.monsters.get(id);
      if (!m) return;
      const cur = lobbyPosAt(m.motion);
      m.motion = { x0: cur.x, y0: cur.y, x1: cur.x, y1: cur.y, t0: performance.now(), dur: 0 };
      placeLobbyEl(m.el, cur.x, cur.y, 0);
      setLobbyFrozen(m.el, msg.ms);
    });
  } else if (msg.t === 'hwarn') {
    huntShowWarn(msg);
  } else if (msg.t === 'hslam') {
    huntDoSlam(msg);
  } else if (msg.t === 'hskillfx') {
    showLobbyRing(msg.x, msg.y, msg.radius, msg.key);
  } else if (msg.t === 'hskillok') {
    lobbySkillReadyAt[msg.key] = Date.now() + msg.cooldownMs;
    renderLobbySkill();
  } else if (msg.t === 'hfar') {
    huntTooFar(msg.skill ? '스킬이 닿는 몬스터가 없습니다. 더 가까이 가십시오' : null);
  } else if (msg.t === 'hclear') {
    hunt.endsAt = 0;
    huntBanner(`${msg.wave}웨이브 완료`);
  } else if (msg.t === 'hfail') {
    hunt.endsAt = 0;
    hunt.monsters.forEach(m => m.el.classList.add('dead'));
    setTimeout(huntClearMonsters, 500);
    huntBanner(`시간 초과 · ${msg.back}웨이브부터 다시 합니다`, 3000);
    huntLog(`시간 안에 잡지 못했습니다. ${msg.back}웨이브부터 다시 합니다.`);
  } else if (msg.t === 'hreward') {
    hunt.dirty = true;
    hunt.hunter = { ...hunt.hunter, ...msg.level };
    renderHuntXp();
    const got = [huntRewardText(msg), msg.week ? `랭킹 +${formatGold(msg.week.gain)}점` : ''].filter(Boolean).join(' · ');
    if (got) huntLog(`${msg.wave ? `${msg.wave}웨이브 보상` : '사냥 보상'} · ${got}`, 'reward');
    if (msg.week) {
      if (msg.week.rank < (hunt.weekRank || 0)) huntLog(`주간 사냥 랭킹 ${formatGold(msg.week.rank)}위로 올라섰습니다.`, 'reward');
      hunt.weekRank = msg.week.rank;
    }
    if (msg.wave) {
      hunt.best[hunt.room.level] = msg.best;
      if (msg.newBest) { huntBanner(`최고 기록 ${msg.best}웨이브`, 2200); huntLog(`이 수준 최고 기록을 ${msg.best}웨이브로 늘렸습니다.`, 'reward'); }
      renderHuntHead();
    }
    const best = (msg.obtained || []).filter(o => o.rarity === 'mythic' || o.rarity === 'legendary');
    best.forEach(o => huntLog(`${RARITY_LABEL[o.rarity]} ${o.name} 획득`, 'reward'));
    (msg.gear || []).forEach(g => huntLog(g.auto
      ? `장비 칸이 가득 차 ${RARITY_LABEL[g.rarity]} 장비를 분해했습니다 (강화석 ${g.stones || 0} · 조각 ${g.shards})`
      : `${RARITY_LABEL[g.rarity]} ${g.name} Lv ${g.level} 획득`, 'reward'));
    if ((msg.gear || []).some(g => !g.auto)) {
      // 어디서 끼는지 바로 보이게: 위쪽 "장비" 버튼에 빨간 점 · 배너를 누르면 장비 창
      document.getElementById('lobbyGearBtn').classList.add('has-new');
      huntBanner('새 장비 획득! 눌러서 착용 (위쪽 "장비")', 3200, openGear);
    }
    if (msg.capped) huntLog('오늘 받을 수 있는 사냥 상자 · 조각을 모두 받았습니다. 경험치와 장비는 계속 얻습니다.');
  } else if (msg.t === 'hlevel') {
    const m = hunt.members.get(msg.id);
    if (m) { m.level = msg.level; renderHuntParty(); }
    if (msg.id === hunt.me) { hunt.myLevel = msg.level; huntBanner(`사냥 레벨 ${msg.level} 달성`, 2200); }
    huntLog(`${m ? m.nickname : ''}님 사냥 레벨 ${msg.level}`);
  } else if (msg.t === 'hchat') {
    appendLobbyChat(msg.c, true);
  } else if (msg.t === 'hclosed') {
    huntResetRoom();
    showToast('사냥방이 닫혔습니다. 광장으로 돌아갑니다');
    huntBackToPlaza();
  }
}

// ── 입력 ──
document.getElementById('huntRefreshBtn').addEventListener('click', () => lobbySend({ t: 'hlist' }));
document.getElementById('huntLevel').addEventListener('input', function(){ this.dataset.touched = '1'; updateHuntLevelPicker(); });
document.getElementById('huntCreateBtn').addEventListener('click', () => lobbySend({ t: 'hcreate', mode: hunt.createMode, level: Number(document.getElementById('huntLevel').value) }));
document.querySelectorAll('[data-hunt-mode]').forEach(b => b.addEventListener('click', () => { hunt.createMode = b.dataset.huntMode; updateHuntLevelPicker(); }));
document.getElementById('huntRoomList').addEventListener('click', (e) => {
  const btn = e.target.closest('[data-hunt-join]');
  if (btn && !btn.disabled) lobbySend({ t: 'hjoin', id: Number(btn.dataset.huntJoin) });
});
document.getElementById('huntLeaveBtn').addEventListener('click', async () => {
  // 자유 사냥터는 잃는 것이 없어서 묻지 않고 바로 나감
  const ok = hunt.room && hunt.room.mode === 'field' ? true : await askConfirm({ title: '던전 나가기', text: '지금 웨이브의 상자 · 조각은 받지 못합니다.\n잡은 몬스터의 경험치는 받습니다.', ok: '나가기' });
  if (!ok || !hunt.room) return;
  lobbySend({ t: 'hleave' }); // 서버가 광장 방으로 돌려보냄 (init)
});
// 광장 공격 버튼: 닿는 것 중 미믹 → 거대 상자 → 황금 상자 순서 (미믹이 지키는 동안 거대 상자 피해가 절반이라 미믹 먼저)
function lobbyAttackTarget(){
  const me = lobbyPlayers.get(lobbyMe);
  if (!me) return null;
  const mp = lobbyPosAt(me.motion);
  if (lobbyRaid) {
    let best = null, bestD = Infinity;
    for (const m of (lobbyRaid.minions || new Map()).values()) {
      const d = lobbyDistPx(mp, lobbyPosAt(m.motion));
      if (d <= lobbyTapRange(false) && d < bestD) { best = m; bestD = d; }
    }
    if (best) return { kind: 'minion', m: best };
    if (lobbyDistPx(mp, lobbyPosAt(lobbyRaid.motion)) <= lobbyTapRange(true)) return { kind: 'raid' };
  }
  if (lobbyGolden && lobbyDistPx(mp, lobbyPosAt(lobbyGolden.motion)) <= lobbyTapRange(false)) return { kind: 'golden' };
  return null;
}
function lobbyAttack(){
  const t = lobbyAttackTarget();
  if (!t) {
    if (Date.now() - hunt.lastFarAt < 1500) return;
    hunt.lastFarAt = Date.now();
    showToast(lobbyRaid || lobbyGolden ? '상자에 더 가까이 가서 공격하십시오' : '지금은 공격할 상자가 없습니다');
    return;
  }
  if (t.kind === 'minion') lobbySend({ t: 'mtap', id: t.m.id });
  else if (t.kind === 'raid') lobbySend({ t: 'rtap' });
  else lobbySend({ t: 'gtap' });
  if (window.FX) FX.vibrate(15);
  huntAttackBtn.classList.remove('hit'); void huntAttackBtn.offsetWidth; huntAttackBtn.classList.add('hit');
}
// 공격 버튼: 닿는 몬스터(고른 것 → 가장 가까운 것)를 때림. 없으면 가장 가까운 몬스터 쪽으로 안내
huntAttackBtn.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  if (!hunt.room) { lobbyAttack(); return; }
  const t = huntPickTarget();
  if (t) { huntAttack(t); huntAttackBtn.classList.remove('hit'); void huntAttackBtn.offsetWidth; huntAttackBtn.classList.add('hit'); return; }
  huntTooFar(hunt.monsters.size ? '몬스터에 더 가까이 가십시오' : '몬스터가 나오기를 기다리는 중입니다');
});
document.getElementById('huntHelpBtn').addEventListener('click', () => document.getElementById('huntHelpOverlay').classList.add('show'));
document.getElementById('huntHelpCloseBtn').addEventListener('click', () => document.getElementById('huntHelpOverlay').classList.remove('show'));

// ─────────────────────────────────────────────
// 광장 NPC 퀘스트 (game/quests.js · routes/quests.js): 메인(촌장) · 서브(대장장이) · 반복(의뢰인)
//   진행은 서버가 셈. 광장에 들어올 때 · 사냥 보상을 받을 때 · 강화/스킬/합성/업그레이드 뒤에 새로 받음
// ─────────────────────────────────────────────
// 촌장 = 메인 · 대장장이 = 서브 · 의뢰인 = 반복. 메인 이야기는 단계마다 말하는 사람이 바뀝니다 (main.npc)
// dx · dy 는 분수에서 떨어진 자리: 위쪽 정보 칸(약 45%)과 아래 조이스틱에 안 가리게
const QUEST_NPCS = {
  main:   { who: 'chief', name: '촌장',     tab: '메인', icon: '👑', art: 'lobby/npc_chief', dx: 80, dy: -95, say: '부탁하신 일은 모두 끝났습니다. 광장을 지켜 주셔서 고맙습니다.' },
  sub:    { who: 'smith', name: '대장장이', tab: '서브', icon: '🔨', art: 'lobby/npc_smith', dx: -118, dy: -15, say: '실력을 보여 주십시오. 많이 해낼수록 보상도 커집니다.' },
  repeat: { who: 'clerk', name: '의뢰인',   tab: '반복', icon: '📅', art: 'lobby/npc_clerk', dx: 135, dy: -12, say: '매일 새 의뢰가 들어옵니다. 토벌 의뢰는 몇 번이든 받을 수 있습니다.' },
};
const npcOf = (who) => Object.keys(QUEST_NPCS).find(id => QUEST_NPCS[id].who === who) || 'main';
const questOverlay = document.getElementById('questOverlay');
let questData = null;
let questTab = 'main';
let questReady = null; // 받을 수 있던 퀘스트 열쇠 모음 (새로 완료된 것만 알리려고)
const questLists = (q) => ({ main: [q.main, q.final.main].filter(Boolean), sub: [q.final.sub, ...q.sub], repeat: q.repeat });
const questId = (c) => `${c.type}:${c.key}:${c.step || c.count || 0}`;
const questTutorial = () => Boolean(questData && questData.main && questData.main.chapter.tutorial);
// 위쪽 한 줄에 보여 줄 퀘스트: 메인 → 완주 보상 → 토벌 의뢰(메인을 다 끝낸 뒤)
function trackedQuest(){
  const q = questData;
  return q && (q.main || (q.final.main.claimable ? q.final.main : q.repeat.find(c => c.type === 'loop')));
}

function questNpcArt(n){ return (window.GameIcons && (GameIcons.artSrc(n.art) || GameIcons.artSrc('chest/closed'))) || lobbyArt('chest/closed', 'gold_chest'); }
function questNpcHtml(cx, cy){
  return Object.entries(QUEST_NPCS).map(([id, n]) => {
    const own = window.GameIcons && GameIcons.artSrc(n.art); // 전용 그림이 없으면 상자 그림 위에 직업 표시
    return `<button class="lw-npc ${id}" data-npc="${id}" style="left:${cx + n.dx}px; top:${cy + n.dy}px" aria-label="${n.name}">
      <i class="npc-mark hidden"></i><span class="npc-body">${own ? '' : `<span class="npc-hat">${n.icon}</span>`}<img class="${own ? 'own' : ''}" src="${questNpcArt(n)}" alt="" draggable="false"></span><b>${n.name}</b></button>`;
  });
}
async function loadQuests(){
  try {
    const res = await authFetch('/api/quests');
    if (!res.ok) return;
    const data = await res.json();
    setQuests(data.quests);
    setRankReward(data.rankReward);
  } catch (e) { /* 다음에 다시 */ }
}
let questTimer = null;
function refreshQuestsSoon(){ clearTimeout(questTimer); questTimer = setTimeout(loadQuests, 600); }
// 지난주 랭킹 보상이 남아 있으면 광장 "랭킹" 단추에 빨간 점 + 접속마다 한 번 알림
let rankRewardTold = false;
function setRankReward(last){
  document.getElementById('plazaRankBtn').classList.toggle('has-dot', Boolean(last));
  if (last && !rankRewardTold) { rankRewardTold = true; huntLog(`지난주 사냥 랭킹 ${formatGold(last.rank)}위 보상이 있습니다. 위쪽 "랭킹"에서 받으십시오.`, 'reward'); }
}
function setQuests(q){
  questData = q;
  const ready = Object.values(questLists(q)).flat().filter(c => c.claimable);
  const ids = new Set(ready.map(questId));
  if (questReady) {
    const fresh = ready.filter(c => !questReady.has(questId(c)));
    if (fresh.length && currentTab === 'lobby') huntLog(`퀘스트 완료 · ${[...new Set(fresh.map(c => c.text))].join(' · ')}`, 'reward'); // 메인과 매일 의뢰의 목표가 같을 수 있음
    if (fresh.some(c => c.type === 'main') && hunt.room) huntBanner('메인 퀘스트 완료! 눌러서 보상 받기', 3200, () => openQuests('main'));
  }
  questReady = ids;
  renderQuestTracker();
  if (questOverlay.classList.contains('show')) renderQuests();
  placeTutorialHint();
}
// 서버가 저장하기 전에 화면의 숫자를 먼저 올림 (상자 열기 · 몬스터 잡기). 받을 수 있는지는 서버가 알려 줌
function bumpQuestLocal(counts){
  const m = questData && questData.main;
  if (!m || m.claimable || !(counts[m.stat] > 0)) return;
  m.progress = Math.min(m.goal, m.progress + counts[m.stat]);
  if (m.progress >= m.goal && counts.boxes) loadQuests(); // 상자는 이미 저장됨 → 바로 확인
  renderQuestTracker();
}
// 들르기 단계(촌장과 이야기하기 · 랭킹 보기): 그 화면을 열었다고 서버에 알림
let questVisiting = false;
async function visitQuest(key){
  const m = questData && questData.main;
  if (!m || m.visit !== key || m.claimable || questVisiting) return;
  questVisiting = true;
  try {
    const res = await authFetch('/api/quests/visit', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key }) });
    if (res.ok) setQuests((await res.json()).quests);
  } catch (e) { /* 다시 열면 다시 */ } finally { questVisiting = false; }
}
// 퀘스트 한 줄(광장 위 · 상자방 · 다른 화면 아래) + NPC 머리 위 표시 (! 이야기할 사람 · ? 받을 보상)
function renderQuestTracker(){
  const c = trackedQuest();
  const lists = c && questLists(questData);
  const others = c ? Object.values(lists).flat().filter(x => x.claimable && x !== c).length : 0;
  document.querySelectorAll('[data-quest-bar]').forEach(bar => {
    // 광장에는 늘, 다른 화면에는 튜토리얼 중이거나 메인 보상을 받을 수 있을 때만
    const show = Boolean(c) && (bar.dataset.questBar === 'plaza' || questTutorial() || (c.claimable && c.type !== 'loop'));
    bar.classList.toggle('hidden', !show);
    if (!show) return;
    bar.classList.toggle('ready', c.claimable);
    bar.innerHTML = `<span class="qb-tag">${c.type === 'main' ? `${c.chapter.no}장 ${c.step}/${c.total}` : c.type === 'final' ? '완주' : '의뢰'}</span>
      <span class="qb-text">${escapeHtml(c.text)}</span>
      <span class="qb-count">${c.claimable ? '보상 받기' : c.stat === 'visit' ? '' : `${formatGold(c.progress)} / ${formatGold(c.goal)}`}</span>
      ${others ? `<i class="qb-more">${others}</i>` : ''}`;
  });
  document.body.classList.toggle('quest-float', Boolean(c) && (questTutorial() || (c.claimable && c.type !== 'loop')));
  document.body.classList.toggle('tutorial', questTutorial());
  if (!c) return;
  const teller = questData.main ? npcOf(questData.main.npc) : null;
  for (const id of Object.keys(QUEST_NPCS)) {
    const mark = lobbyWorld && lobbyWorld.querySelector(`[data-npc="${id}"] .npc-mark`);
    if (!mark) continue;
    const claim = (teller === id && questData.main.claimable) || lists[id].some(x => x.claimable && x.type !== 'main');
    mark.textContent = claim ? '?' : '!';
    mark.classList.toggle('claim', claim);
    mark.classList.toggle('hidden', !claim && teller !== id);
  }
}
function questRewardText(rw){
  const parts = [[rw.stones, '강화석'], [rw.boxes, '상자'], [rw.shards, '신화 조각']].filter(([n]) => n).map(([n, name]) => `${name} ${formatGold(n)}개`);
  if (rw.gear) parts.push(`${RARITY_LABEL[rw.gear.rarity]} ${{ weapon: '무기', gloves: '장갑', boots: '장화', charm: '부적' }[rw.gear.slot]}`);
  return parts.map(t => t.replace(/ /g, '\u00a0')).join('\u00a0· '); // 줄은 "·" 뒤에서만 바뀌게 ("신화 / 무기"처럼 나뉘지 않게)
}
// 보상을 받은 뒤: 받은 것 한 줄 (상자에서 나온 좋은 아이템 포함) · 장비가 왔으면 위쪽 "장비"에 점
function rewardGotText({ reward, obtained }){
  const best = (obtained || []).filter(o => o.rarity === 'mythic' || o.rarity === 'legendary').map(o => o.name);
  return `${questRewardText(reward)}${best.length ? ` · ${best.join(' · ')}` : ''} 획득`;
}
function gotRewardFx({ gear }){
  if (window.FX) { FX.vibrate('rare'); FX.sound('success'); }
  if (gear && !gear.auto) document.getElementById('lobbyGearBtn').classList.add('has-new');
}
const questLeft = (ms) => (ms >= 3600000 ? `${dayHourText(ms)} 뒤 새로 열림` : '곧 새로 열림');
function questCardHtml(c){
  const step = c.type === 'sub' ? `${c.step} / ${c.total}단계` : c.type === 'loop' ? (c.count ? `${formatGold(c.count)}번 완료` : '횟수 제한 없음') : c.how && !c.claimable ? c.how : '';
  const btn = c.done ? '<span class="quest-done">완료</span>'
    : c.claimable ? `<button class="quest-btn claim" data-quest-claim="${c.type}" data-key="${c.key}">받기</button>`
    : c.go ? `<button class="quest-btn" data-quest-go="${c.go}" data-room="${c.room || ''}">가기</button>` : '';
  return `<div class="quest-card ${c.type}${c.done ? ' done' : c.claimable ? ' ready' : ''}">
    <div class="quest-main"><b>${escapeHtml(c.text)}</b>${step ? `<small>${step}</small>` : ''}
      ${c.stat === 'visit' ? '' : `<div class="quest-prog"><span style="width:${Math.min(100, c.progress / c.goal * 100)}%"></span><em>${formatGold(c.progress)} / ${formatGold(c.goal)}</em></div>`}
      <small class="quest-reward">보상 ${questRewardText(c.reward)}${c.title ? `<br>이름표 "${c.title}"` : ''}</small></div>${btn}</div>`;
}
const shardPipsHtml = (n) => Array.from({ length: 5 }, (_, i) => `<i class="${i < n ? 'on' : ''}"></i>`).join('');
function renderQuests(){
  const q = questData;
  const isMain = questTab === 'main';
  const npcId = isMain && q && q.main ? npcOf(q.main.npc) : questTab;
  const n = QUEST_NPCS[npcId];
  const img = document.getElementById('questNpcImg');
  img.src = questNpcArt(n);
  img.className = window.GameIcons && GameIcons.artSrc(n.art) ? '' : npcId; // 전용 그림이 없으면 광장과 같은 색
  document.getElementById('questNpcName').textContent = n.name;
  const say = isMain && q && q.main ? q.main.say : n.say;
  const sayEl = document.getElementById('questSay');
  if (sayEl.dataset.say !== say) { sayEl.dataset.say = say; sayEl.textContent = say; } // 같은 말이면 다시 그리지 않음 (줄바꿈이 깜빡이지 않게)
  document.getElementById('questHead').classList.toggle('hidden', !isMain || !q);
  if (q) {
    document.getElementById('questChapter').textContent = q.main ? `${q.main.chapter.no}장 ${q.main.chapter.title} ${q.main.step} / ${q.main.total}` : '모든 이야기 완료';
    document.getElementById('questShards').innerHTML = shardPipsHtml(q.shards);
  }
  document.querySelectorAll('[data-quest-tab]').forEach(b => {
    b.classList.toggle('active', b.dataset.questTab === questTab);
    b.classList.toggle('has-dot', Boolean(q) && questLists(q)[b.dataset.questTab].some(c => c.claimable));
  });
  const list = document.getElementById('questList');
  if (!q) { list.innerHTML = '<p class="guestbook-empty">불러오는 중...</p>'; return; }
  const rank = (c) => (c.claimable ? 0 : c.done ? 2 : 1); // 받을 것 먼저, 끝난 것은 맨 아래
  if (isMain) {
    list.innerHTML = `${q.main ? questCardHtml(q.main) : ''}<p class="quest-sec">모두 끝내면 받는 보상</p>${questCardHtml(q.final.main)}
      ${q.main && !q.main.claimable && currentUser.web_ok && currentUser.email_verified ? '<button class="link-btn quest-pass" data-quest-pass>운영자: 이 단계 건너뛰기</button>' : ''}`;
    visitQuest('talk'); // 메인 퀘스트 "이야기하기"는 이 창을 연 것으로 통과
  } else if (questTab === 'sub') {
    list.innerHTML = `${[...q.sub].sort((a, b) => rank(a) - rank(b)).map(questCardHtml).join('')}<p class="quest-sec">모두 끝내면 받는 보상</p>${questCardHtml(q.final.sub)}`;
  } else {
    const of = (t) => q.repeat.filter(c => c.type === t).map(questCardHtml).join('');
    list.innerHTML = `<p class="quest-sec">토벌 의뢰</p>${of('loop')}<p class="quest-sec">매일 <small>${questLeft(q.resets.day)}</small></p>${of('day')}<p class="quest-sec">매주 <small>${questLeft(q.resets.week)}</small></p>${of('week')}
      <p class="skill-tree-note">내 수준 몬스터는 내 사냥 레벨보다 5 낮은 몬스터까지입니다.</p>`;
  }
}
function openQuests(tab){
  if (tab) questTab = tab;
  questOverlay.classList.add('show');
  document.getElementById('questList').scrollTop = 0;
  renderQuests();
  loadQuests();
}
// 퀘스트 한 줄을 누름: 메인이 받을 것이 없고 다른 의뢰가 끝났으면 그쪽을 먼저 보여 줌
document.querySelectorAll('[data-quest-bar]').forEach(bar => bar.addEventListener('click', () => {
  const q = questData;
  const main = !q || q.main || q.final.main.claimable;
  if (!q || (q.main && q.main.claimable) || questTutorial()) { openQuests('main'); return; }
  openQuests(q.repeat.some(c => c.claimable) ? 'repeat' : questLists(q).sub.some(c => c.claimable) ? 'sub' : main ? 'main' : 'repeat');
}));
lobbyStage.addEventListener('click', (e) => {
  const npc = e.target.closest('[data-npc]');
  if (!npc || lobbySuppressClick) return;
  // 지금 메인 이야기를 들려줄 사람이면 메인부터 (맡은 의뢰에 받을 것이 있고 메인은 아직이면 그쪽부터)
  const id = npc.dataset.npc;
  const m = questData && questData.main;
  const own = questData && questLists(questData)[id].some(c => c.claimable && c.type !== 'main');
  openQuests(m && npcOf(m.npc) === id && (m.claimable || !own) ? 'main' : id);
});
document.getElementById('questCloseBtn').addEventListener('click', () => questOverlay.classList.remove('show'));

// "가기": 그 일을 하는 화면을 바로 엶
let huntOpenSoon = null; // 광장에 다시 이어지면 사냥방 목록을 열기 { mode, level }
function openHuntRooms(mode, level){
  if (!lobbyRoomNo) { huntOpenSoon = { mode, level }; return; } // 아직 광장에 안 이어짐 → init 에서 다시
  huntOpenSoon = null;
  if (mode) hunt.createMode = mode;
  const input = document.getElementById('huntLevel');
  if (level && level > hunt.myLevel) { input.max = String(Math.max(Number(input.max), level)); input.value = String(level); input.dataset.touched = '1'; }
  setLobbyRoomsOpen(true);
}
function goQuest(to, level){
  questOverlay.classList.remove('show');
  if (to === 'npc') { openQuests('main'); return; }
  if (to === 'repeat') { openQuests('repeat'); return; }
  if (to === 'home' || to === 'bag' || to === 'upgrade') { goTab(to); return; }
  if (to === 'rank') { goTab('ranking'); setRankType('hunt'); return; }
  if (to === 'gear') { openGear(); return; }
  if (to === 'skill') { openSkillTree(); return; }
  if (currentTab !== 'lobby') goTab('lobby');
  if (to === 'chat') { setLobbyChatCollapsed(false); document.getElementById('lobbyInput').focus(); return; }
  const room = hunt.room;
  if (to === 'plaza') {
    showToast(room ? '광장에서 하는 일입니다. 위쪽 "광장으로"를 누르십시오' : '광장에 나타나면 알려 드립니다. 광장에서 기다리십시오');
  } else if (room && (to !== 'dungeon' || (room.mode === 'dungeon' && room.level >= level))) {
    showToast('지금 있는 방에서 바로 할 수 있습니다');
  } else if (room && room.mode === 'field') { // 자유 사냥터는 잃는 것이 없으니 바로 나가서 던전 만들기로
    huntOpenSoon = { mode: 'dungeon', level };
    lobbyRoomNo = null;
    lobbySend({ t: 'hleave' });
  } else if (room) {
    showToast(`지금 방은 Lv ${room.level}입니다. 광장으로 나가 Lv ${level} 이상으로 만드십시오`);
  } else openHuntRooms(to === 'hunt' ? null : to, level);
}
questOverlay.addEventListener('click', async (e) => {
  const tab = e.target.closest('[data-quest-tab]');
  if (tab) { questTab = tab.dataset.questTab; renderQuests(); document.getElementById('questList').scrollTop = 0; return; }
  if (e.target.closest('#questStoryBtn')) { openStoryList(); return; }
  const go = e.target.closest('[data-quest-go]');
  if (go) { goQuest(go.dataset.questGo, Number(go.dataset.room) || 0); return; }
  const btn = e.target.closest('[data-quest-claim], [data-quest-pass]');
  if (!btn || btn.disabled) return;
  btn.disabled = true;
  const pass = 'questPass' in btn.dataset;
  try {
    const res = await authFetch(`/api/quests/${pass ? 'pass' : 'claim'}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(pass ? {} : { type: btn.dataset.questClaim, key: btn.dataset.key }) });
    const data = await res.json();
    if (!res.ok) { showToast(data.message, true); loadQuests(); return; }
    if (!pass) {
      showToast(rewardGotText({ ...data, reward: data.claimed.reward }));
      gotRewardFx(data);
      refreshStatus().catch(() => {});
    }
    setQuests(data.quests);
    if (data.story) openStory(storyScenes(data.story));
    if (data.claimed && data.claimed.title) { huntLog(`이름표 "${data.claimed.title}"을 얻었습니다.`, 'reward'); if (window.FX) FX.mythicAt(window.innerWidth / 2, window.innerHeight / 2, 'gold', 4); }
  } catch (err) {
    showToast('서버에 연결할 수 없습니다.', true);
    btn.disabled = false;
  }
});

// ── 이야기 창 (글은 서버 game/story.js, 지금까지 본 장만 받음) ──
const storyOverlay = document.getElementById('storyOverlay');
const STORY_WHO = { chief: ['촌장', 'lobby/npc_chief'], smith: ['대장장이', 'lobby/npc_smith'], clerk: ['의뢰인', 'lobby/npc_clerk'], guard: ['파수꾼', 'lobby/raid_boss'], you: ['', 'chest/closed'] };
let storyPages = [];
let storyAt = 0;
// 장 목록 → 장면 목록. 끝난 장은 끝 이야기, 새 장은 첫 이야기. 장이 끝나는 자리에는 "시간의 조각" 장면
function storyScenes(chapters){
  return chapters.flatMap(c => {
    const head = `${c.no}장 ${c.title}`;
    const scene = (x) => (Array.isArray(x) ? { head, who: x[0], text: x[1] } : { head, art: c.art, text: x });
    if (!c.close) return [{ title: head, art: c.art }, ...c.open.map(scene)];
    return [...c.close.map(scene), { shards: c.no, text: c.no < 5 ? `시간의 조각을 얻었습니다. 남은 조각은 ${5 - c.no}개입니다.` : '시간의 조각 다섯 개를 모두 모았습니다.' }];
  });
}
function openStory(scenes){
  if (!scenes.length) return;
  storyPages = scenes;
  storyAt = 0;
  storyOverlay.classList.add('show');
  renderStory();
}
function renderStory(){
  const s = storyPages[storyAt];
  const end = storyAt === storyPages.length - 1;
  document.getElementById('storyList').classList.add('hidden');
  const scene = document.getElementById('storyScene');
  scene.classList.remove('hidden');
  document.getElementById('storyHead').textContent = s.head || '';
  const who = STORY_WHO[s.who];
  const art = (path) => (window.GameIcons && GameIcons.artSrc(path)) || '';
  const pic = s.art && art(s.art) ? `<img class="tell" src="${art(s.art)}" alt="">` : '';
  scene.innerHTML = s.title ? `${pic}<div class="story-title"><span>${s.title.split(' ')[0]}</span><b>${escapeHtml(s.title.slice(s.title.indexOf(' ') + 1))}</b></div>`
    : s.shards ? `<div class="shard-pips big">${shardPipsHtml(s.shards)}</div><p>${s.text}</p>`
    : who ? `<img class="${s.who}" src="${art(who[1])}" alt="">${who[0] ? `<b>${who[0]}</b>` : ''}<p>${escapeHtml(s.text)}</p>`
    : `${pic}<p>${escapeHtml(s.text)}</p>`;
  scene.classList.remove('in'); void scene.offsetWidth; scene.classList.add('in');
  document.getElementById('storyNextBtn').textContent = end ? '확인' : '다음';
  document.getElementById('storyNextBtn').classList.remove('hidden');
  document.getElementById('storyCloseBtn').textContent = '건너뛰기';
  document.getElementById('storyCloseBtn').classList.toggle('hidden', end);
  if (s.shards && window.FX) { FX.sound('success'); FX.vibrate('rare'); }
}
function nextStory(){
  if (storyAt >= storyPages.length - 1) { closeStory(); return; }
  storyAt += 1;
  renderStory();
}
function closeStory(){ storyOverlay.classList.remove('show'); storyPages = []; placeTutorialHint(); }
document.getElementById('storyNextBtn').addEventListener('click', nextStory);
document.getElementById('storyScene').addEventListener('click', nextStory);
document.getElementById('storyCloseBtn').addEventListener('click', closeStory);
async function fetchStory(){
  const res = await authFetch('/api/quests/story');
  const data = await res.json();
  if (!res.ok) throw new Error(data.message);
  return data.story;
}
// 지난 이야기: 지금까지 본 글을 장마다 모아서
async function openStoryList(){
  try {
    const chapters = await fetchStory();
    const line = (x) => (Array.isArray(x) ? `<p><b>${STORY_WHO[x[0]][0]}</b> ${escapeHtml(x[1])}</p>` : `<p>${escapeHtml(x)}</p>`);
    document.getElementById('storyHead').textContent = '지난 이야기';
    document.getElementById('storyScene').classList.add('hidden');
    const list = document.getElementById('storyList');
    list.innerHTML = chapters.map(c => `<h3>${c.no}장 ${escapeHtml(c.title)}</h3>${c.open.map(line).join('')}${c.close ? `<hr>${c.close.map(line).join('')}` : ''}`).join('');
    list.classList.remove('hidden');
    document.getElementById('storyNextBtn').classList.add('hidden');
    document.getElementById('storyCloseBtn').textContent = '닫기';
    document.getElementById('storyCloseBtn').classList.remove('hidden');
    storyOverlay.classList.add('show');
    list.scrollTop = 0;
  } catch (e) { showToast('이야기를 불러오지 못했습니다.', true); }
}
// 처음 온 사람에게 첫 이야기를 한 번 (기기에 표시해 둠). 다른 창이 떠 있으면 다음 접속 때
async function showIntroOnce(){
  const m = questData && questData.main;
  if (!m || m.key !== '0' || m.claimable || currentTab !== 'lobby') return;
  const key = `boxGameIntro:${currentUser.id}`;
  try {
    if (localStorage.getItem(key) || document.querySelector('.info-overlay.show, .overlay.show')) return;
    const story = await fetchStory();
    localStorage.setItem(key, '1');
    openStory(storyScenes(story));
  } catch (e) { /* 다음에 다시 */ }
}

// ── 튜토리얼 표시 (메인 1장): 지금 누를 곳에 테두리와 한 줄 안내 ──
// 단계마다 [선택자, 안내, 조건] 목록. 위에서부터 보고, 화면에 보이고 다른 창에 가려지지 않은 첫 번째에 표시합니다.
// 맞는 것이 없으면 퀘스트 창의 "가기" → 퀘스트 한 줄 순서로 (사냥방 안에서는 표시하지 않음)
const HINT_WALK = ['#lobbyJoy', '화살표 쪽으로 끌어서 다가갑니다', () => hunt.room];
const HINT_BAG = [['#homeBagBtn', '가방을 엽니다'], ['.lobby-nav [data-go="bag"]', '가방을 엽니다']];
const hintRooms = (mode) => [
  [`[data-hunt-mode="${mode}"]:not(.active)`, mode === 'field' ? '자유 사냥터를 고릅니다' : '던전을 고릅니다'],
  ['#huntCreateBtn', '방을 만들어 들어갑니다'],
  ['#goHuntBtn', '사냥하러 갑니다'],
  ['#huntLeaveBtn', '광장으로 나가 던전을 만듭니다', () => mode === 'dungeon' && hunt.room && hunt.room.mode === 'field'],
];
const TUTORIAL_HINTS = {
  kill: [['#huntAttackBtn.near', '눌러서 공격합니다'], HINT_WALK, ...hintRooms('field')],
  equipped: [['[data-gear="best"]', '좋은 장비를 한 번에 착용합니다'], ['#lobbyGearBtn', '장비 창을 엽니다']],
  cast: [['[data-lobby-skill="smash"].near', '강타를 씁니다'], HINT_WALK, ...hintRooms('field')],
  skill: [['[data-learn]:not([disabled])', '배울 스킬을 고릅니다'], ['#lobbySkillTreeBtn', '스킬 창을 엽니다']],
  boxes: [['#chest', '상자를 두드립니다'], ['#boxRoomBtn', '내 상자방으로 갑니다']],
  crafts: [['#craftAllBtn', '같은 아이템 3개를 합칩니다'], ...HINT_BAG],
  upgrades: [['#upgradeList button:not([disabled])', '골드로 올립니다'], ['#collectionScreen [data-go="upgrade"]', '강화를 엽니다'], ...HINT_BAG],
  enhMax: [['.gear-enh-btn:not([disabled])', '강화합니다'], ['.gear-item.on:not(.open) .gear-row', '강화할 장비를 누릅니다'], ['#lobbyGearBtn', '장비 창을 엽니다']],
  wave: hintRooms('dungeon'),
  boss: hintRooms('dungeon'),
  loop: [['[data-quest-claim="loop"]', '의뢰 보상을 받습니다'], ['[data-quest-tab="repeat"]:not(.active)', '의뢰를 봅니다']],
  visit: [['.lobby-nav [data-go="ranking"]', '랭킹을 엽니다', () => questData.main.visit === 'rank']],
  chat: [['#lobbyChat.collapsed #lobbyChatToggle', '채팅을 펼칩니다'], ['#lobbyInput', '인사를 쓰고 보냅니다']],
  level: [['#huntCreateBtn', '방을 만들어 들어갑니다'], ['#goHuntBtn', '사냥하러 갑니다']],
};
// 화면에 보이고 다른 창에 가려지지 않은 자리 (가운데를 짚어 봄)
function hintSpot(selector){
  for (const el of document.querySelectorAll(selector)) {
    const r = el.getBoundingClientRect();
    if (r.width < 8 || r.height < 8) continue;
    const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    if (top && el.contains(top)) return { r, el };
  }
  return null;
}
function tutorialHint(){
  const m = questData.main;
  const list = m.claimable
    ? [['[data-quest-claim="main"]', '보상을 받습니다'], ['[data-quest-tab="main"]:not(.active)', '메인으로 돌아갑니다'], ['[data-quest-bar]', '눌러서 보상을 받습니다']]
    : [...(TUTORIAL_HINTS[m.stat] || []), ['.quest-card.main [data-quest-go]', '눌러서 바로 갑니다'],
      ['[data-quest-bar]', m.visit === 'talk' ? '눌러서 촌장과 이야기합니다' : '다음 할 일을 봅니다', () => !hunt.room || currentTab !== 'lobby']];
  list.push(['#gearCloseBtn, #skillTreeCloseBtn', '창을 닫습니다', () => !document.querySelector('.gear-enh-btn.rolling')]); // 할 일이 다른 곳에 있는데 이 창이 가리고 있을 때
  for (const [selector, tip, when] of list) {
    if (when && !when()) continue;
    const spot = hintSpot(selector);
    if (spot) return { ...spot, tip };
  }
  return null;
}
const tutRing = document.getElementById('tutRing');
const tutTip = document.getElementById('tutTip');
const tutArrow = document.getElementById('tutArrow');
// 걸어가야 할 때: 내 상자 옆에 가장 쉬운(내 레벨 이하 · 가까운) 몬스터 쪽 화살표
function placeTutorialArrow(show){
  const me = show && hunt.room && lobbyWorld && lobbyWorld.querySelector('.lobby-player.me .lp-body');
  const mp = me && huntMyPos();
  let best = null;
  if (mp) for (const m of hunt.monsters.values()) {
    const pos = lobbyPosAt(m.motion);
    const far = lobbyDistPx(mp, pos) + Math.max(0, m.level - hunt.myLevel) * 1000; // 어려운 몬스터는 뒤로
    if (!best || far < best.far) best = { far, dx: (pos.x - mp.x) * LOBBY_WORLD_W, dy: (pos.y - mp.y) * LOBBY_WORLD_H };
  }
  tutArrow.classList.toggle('hidden', !best);
  if (!best) return;
  const r = me.getBoundingClientRect();
  const a = Math.atan2(best.dy, best.dx);
  tutArrow.style.transform = `translate(${r.left + r.width / 2 + Math.cos(a) * 62}px, ${r.top + r.height / 2 + Math.sin(a) * 62}px) rotate(${a}rad)`;
}
function placeTutorialHint(){
  const hint = questTutorial() && !document.hidden && document.body.classList.contains('in-game') ? tutorialHint() : null;
  tutRing.classList.toggle('hidden', !hint);
  tutTip.classList.toggle('hidden', !hint);
  placeTutorialArrow(Boolean(hint) && hint.el.id === 'lobbyJoy');
  if (!hint) return;
  const { r, el, tip } = hint;
  const pad = 5;
  const round = getComputedStyle(el).borderRadius; // 둥근 단추(조이스틱 · 공격)는 둥글게
  tutRing.style.cssText = `left:${r.left - pad}px; top:${r.top - pad}px; width:${r.width + pad * 2}px; height:${r.height + pad * 2}px; border-radius:${round === '50%' ? '50%' : `${(parseFloat(round) || 0) + pad}px`}`;
  if (tutTip.textContent !== tip) tutTip.textContent = tip;
  const w = tutTip.offsetWidth, h = tutTip.offsetHeight;
  const below = r.top < h + 24; // 보통은 위에, 위가 좁으면 아래에
  tutTip.classList.toggle('below', below);
  const left = Math.max(8, Math.min(window.innerWidth - w - 8, r.left + r.width / 2 - w / 2));
  tutTip.style.left = `${left}px`;
  tutTip.style.top = `${below ? r.bottom + pad + 9 : r.top - pad - h - 9}px`;
  tutTip.style.setProperty('--ax', `${Math.max(12, Math.min(w - 12, r.left + r.width / 2 - left))}px`); // 말풍선 꼬리 자리
}
setInterval(() => { if (questTutorial() || !tutRing.classList.contains('hidden')) placeTutorialHint(); }, 250);

// ── 사냥 장비 (routes/gear.js) ──
const gearOverlay = document.getElementById('gearOverlay');
function gearIconHtml(slot){
  const src = window.GameIcons && GameIcons.artSrc(HUNT_SLOT_ART[slot]);
  return src ? `<img class="gear-ic" src="${src}" alt="">` : `<span class="gear-ic gear-ic-${slot}"></span>`;
}
// 장비 창: 위쪽 부위 칸(누르면 그 부위만 보기) · 목록은 지금 착용한 것과 비교(+/-) · 줄을 누르면 강화·분해가 펼쳐짐
// (2026-12-09 사용자 요청: "장비창이 보기 쉬워져야 함 · 직관적으로")
const gearView = { data: null, slot: '', open: 0 };
const gearBase = (slot) => (slot === 'weapon' ? 10 : 0); // 아무것도 안 꼈을 때 (맨손 공격력 10)
const gearUnit = (slot) => (slot === 'weapon' ? '' : '%');
function gearNum(v){ return Math.abs(v) >= 10 || Number.isInteger(v) ? String(Math.round(v * 10) / 10) : v.toFixed(1); }
// 부위별로 지금 낀 것보다 좋은 장비 중 가장 좋은 것
function gearBetter(data){
  const eq = {}; data.gear.filter(g => g.equipped).forEach(g => { eq[g.slot] = g; });
  const best = {};
  data.gear.filter(g => !g.equipped).forEach(g => {
    const now = eq[g.slot] ? eq[g.slot].stat : gearBase(g.slot);
    if (g.stat > now && (!best[g.slot] || g.stat > best[g.slot].stat)) best[g.slot] = g;
  });
  return { eq, best };
}
function renderGear(data){
  if (data) gearView.data = data;
  data = gearView.data;
  const { eq, best } = gearBetter(data);
  const m = data.materials;
  document.getElementById('gearEquipped').innerHTML = Object.entries(data.slots).map(([slot, info]) => {
    const g = eq[slot];
    return `<button type="button" class="gear-slot ${g ? g.rarity : 'empty'} ${gearView.slot === slot ? 'sel' : ''}" data-slot="${slot}">
      ${best[slot] ? '<span class="gear-slot-up">교체</span>' : ''}${gearIconHtml(slot)}<small>${info.name}</small>
      <b>${g ? `${g.stat}${gearUnit(slot)}` : slot === 'weapon' ? '맨손' : '없음'}</b></button>`;
  }).join('');
  const nBetter = Object.keys(best).length;
  document.getElementById('gearMats').innerHTML = `<span class="gear-res"><b>${formatGold(data.stones || 0)}</b><small>강화석</small></span>`
    + `<span class="gear-res"><b>${formatGold(m.points || 0)}</b><small>재료 점수</small></span>`
    + `<span class="gear-res"><b>Lv ${data.hunter.level}</b><small>사냥</small></span>`
    + (nBetter ? `<button type="button" class="gear-best-btn" data-gear="best">더 좋은 장비 모두 착용 (${nBetter})</button>` : '');
  const list = document.getElementById('gearList');
  if (!data.gear.length) { list.innerHTML = '<p class="guestbook-empty">아직 장비가 없습니다.<br>사냥터에서 몬스터를 잡으면 떨어집니다.</p>'; return; }
  const shown = data.gear.filter(g => !gearView.slot || g.slot === gearView.slot);
  const head = gearView.slot
    ? `<p class="gear-filter">${data.slots[gearView.slot].name}만 보는 중 · <button type="button" class="link-btn" data-slot="">전체 보기</button></p>`
    : '<p class="gear-filter">줄을 누르면 강화·분해를 할 수 있습니다</p>';
  list.innerHTML = head + (shown.length ? '' : `<p class="guestbook-empty">${data.slots[gearView.slot].name} 장비가 없습니다.</p>`) + shown.map(g => {
    const unit = gearUnit(g.slot);
    const now = eq[g.slot] && !g.equipped ? eq[g.slot].stat : gearBase(g.slot);
    const diff = g.stat - now;
    const cmp = g.equipped ? '<span class="gear-tag on">착용 중</span>'
      : diff > 0 ? `<span class="gear-cmp up">+${gearNum(diff)}${unit}</span>` : diff < 0 ? `<span class="gear-cmp down">${gearNum(diff)}${unit}</span>` : '<span class="gear-cmp">같음</span>';
    const open = gearView.open === g.id;
    const cost = g.enhanceCost; // { rate, stones, mats }
    const okStones = cost && (data.stones || 0) >= cost.stones;
    const okMats = cost && (m.points || 0) >= cost.mats;
    const gauge = g.gauge || 0;
    const detail = !open ? '' : `<div class="gear-detail">
      ${cost ? `<div class="gear-enh">
        <div class="gear-enh-head"><b>+${g.enhance} → +${g.enhance + 1}</b><span>${g.statName} ${g.stat}${unit} → <em>${g.nextStat}${unit}</em></span></div>
        <div class="gear-enh-rate"><span>성공률</span><b class="${gauge >= 100 ? 'sure' : ''}">${gauge >= 100 ? '100% (확정)' : `${cost.rate}%`}</b></div>
        <div class="gear-gauge" title="장인의 기운"><i style="width:${Math.min(100, gauge)}%"></i><span>장인의 기운 ${gearNum(gauge)}%</span></div>
        <div class="gear-enh-cost"><span class="${okStones ? '' : 'lack'}">강화석 ${formatGold(cost.stones)}</span><span class="${okMats ? '' : 'lack'}">재료 ${formatGold(cost.mats)}점</span></div>
        <button type="button" class="gear-enh-btn" data-gear="enhance" data-id="${g.id}" ${okStones && okMats ? '' : 'disabled'}>${okStones && okMats ? '강화하기' : !okStones ? '강화석 부족 (사냥으로 얻음)' : '재료 부족 (상자를 열면 모임)'}</button>
      </div>` : '<div class="gear-act"><div><b>최고 강화 +15</b><small>더 강화할 수 없습니다</small></div></div>'}
      <div class="gear-act">
        ${g.equipped ? '<div><b>벗기</b><small>벗어야 분해할 수 있습니다</small></div><button type="button" class="gear-sub" data-gear="unequip" data-id="' + g.id + '">벗기</button>'
          : `<div><b>분해</b><small>강화석 ${formatGold(g.stones)}개 · 신화 조각 ${g.shards}개 (되돌릴 수 없음)</small></div><button type="button" class="gear-danger" data-gear="dismantle" data-id="${g.id}" data-shards="${g.shards}" data-stones="${g.stones}">분해</button>`}
      </div>
    </div>`;
    return `<div class="gear-item ${g.rarity} ${g.equipped ? 'on' : ''} ${open ? 'open' : ''}" data-item="${g.id}">
      <div class="gear-row">
        ${gearIconHtml(g.slot)}
        <div class="gear-info">
          <b><span class="rar-${g.rarity}">${RARITY_LABEL[g.rarity]}</span> ${g.slotName} Lv ${g.level}${g.enhance ? ` <i>+${g.enhance}</i>` : ''}</b>
          <small>${g.statName} ${g.stat}${unit} ${cmp}</small>
        </div>
        ${g.equipped ? '' : `<button type="button" class="gear-equip ${diff > 0 ? 'better' : ''}" data-gear="equip" data-id="${g.id}">착용</button>`}
        <span class="gear-chev">${open ? '접기' : '더보기'}</span>
      </div>
      ${detail}
    </div>`;
  }).join('');
}
async function openGear(){
  document.getElementById('lobbyGearBtn').classList.remove('has-new');
  gearOverlay.classList.add('show');
  gearView.open = 0;
  document.getElementById('gearList').innerHTML = '<p class="guestbook-empty">불러오는 중...</p>';
  try {
    const res = await authFetch('/api/gear');
    const data = await res.json();
    if (res.ok) renderGear(data); else showToast(data.message, true);
  } catch (e) { showToast('서버에 연결할 수 없습니다.', true); }
}
document.getElementById('huntGearBtn').addEventListener('click', openGear);
document.getElementById('lobbyGearBtn').addEventListener('click', openGear);
document.getElementById('gearCloseBtn').addEventListener('click', () => gearOverlay.classList.remove('show'));
// 강화 결과 연출: 버튼이 잠깐 두근거린 뒤 성공(빛) · 실패(흔들림)
function gearEnhanceFx(id, data){
  const item = document.querySelector(`.gear-item[data-item="${id}"]`);
  const btn = item && item.querySelector('.gear-enh-btn');
  if (btn) { btn.textContent = '강화 중...'; btn.classList.add('rolling'); }
  if (window.FX) FX.vibrate('tap');
  setTimeout(() => {
    renderGear(data);
    const el = document.querySelector(`.gear-item[data-item="${id}"]`);
    if (el) { el.classList.remove('enh-ok', 'enh-fail'); void el.offsetWidth; el.classList.add(data.success ? 'enh-ok' : 'enh-fail'); }
    if (window.FX) { FX.sound(data.success ? 'success' : 'fail'); FX.vibrate(data.success ? 'rare' : 'tap'); }
    showToast(data.message, !data.success);
    if (data.success) hunt.dirty = true;
  }, 650);
}
async function gearPost(action, id){
  const res = await authFetch(`/api/gear/${action}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id }) });
  refreshQuestsSoon(); // 착용 · 강화 · 분해 퀘스트
  return { res, data: await res.json() };
}
gearOverlay.addEventListener('click', async (e) => {
  const slotBtn = e.target.closest('[data-slot]');
  if (slotBtn) { // 부위 칸: 그 부위만 보기 (한 번 더 누르면 전체)
    gearView.slot = gearView.slot === slotBtn.dataset.slot ? '' : slotBtn.dataset.slot;
    gearView.open = 0;
    renderGear();
    return;
  }
  const btn = e.target.closest('[data-gear]');
  if (!btn) { // 장비 줄: 강화·분해 펼치기/접기
    const item = e.target.closest('[data-item]');
    if (item) { const id = Number(item.dataset.item); gearView.open = gearView.open === id ? 0 : id; renderGear(); }
    return;
  }
  if (btn.disabled) return;
  const action = btn.dataset.gear;
  if (action === 'dismantle') {
    const ok = await askConfirm({ title: '장비 분해', text: `이 장비를 분해해서 강화석 ${btn.dataset.stones}개와 신화 조각 ${btn.dataset.shards}개를 받습니다.`, ok: '분해' });
    if (!ok) return;
  }
  btn.disabled = true;
  try {
    if (action === 'best') { // 부위마다 지금보다 좋은 것 중 가장 좋은 장비를 낌
      const { best } = gearBetter(gearView.data);
      let last = null;
      for (const g of Object.values(best)) {
        const { res, data } = await gearPost('equip', g.id);
        if (!res.ok) { showToast(data.message, true); break; }
        last = data;
      }
      if (last) { showToast(`장비 ${Object.keys(best).length}개를 바꿔 꼈습니다.`); renderGear(last); }
      else btn.disabled = false;
      return;
    }
    const { res, data } = await gearPost(action, Number(btn.dataset.id));
    if (res.ok && action === 'enhance') { gearEnhanceFx(Number(btn.dataset.id), data); return; }
    showToast(data.message, !res.ok);
    if (res.ok) {
      if (action === 'dismantle' || action === 'equip') gearView.open = 0;
      renderGear(data);
    } else btn.disabled = false;
  } catch (err) { showToast('서버에 연결할 수 없습니다.', true); btn.disabled = false; }
});
