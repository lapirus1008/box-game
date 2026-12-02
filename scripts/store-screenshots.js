// scripts/store-screenshots.js
// 플레이스토어 스크린샷(1080×1920): 위에 한 줄 문구 + 실제 게임 화면. 결과 → store/screenshots/
//
// 준비 (로컬, 운영 DB 금지)
//  1) 로컬 PostgreSQL에 서버 실행:  LOBBY_RAID_GAP_MS=4000 LOBBY_GOLDEN_GAP_MS=2500 LOBBY_RAID_LIFE_MS=600000 node server.js  (PORT=3911)
//  2) public/ 정적 서버:  (cd public && python3 -m http.server 8765)
//  3) 꾸민 데모 계정 토큰 파일, 광장에 세울 다른 계정 토큰 파일(한 줄에 "id 토큰")
// 실행: node scripts/store-screenshots.js <데모토큰파일> <광장토큰파일>
// (Playwright · ws는 게임 서버에 필요 없어 package.json에 넣지 않았습니다. Playwright가 있는 환경에서 실행)

const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const WebSocket = require('ws');

const API = 'https://box-game-6y1g.onrender.com';
const LOCAL_API = 'http://localhost:3911';
const PAGE = 'http://localhost:8765/index.html';
const OUT = path.join(__dirname, '..', 'store', 'screenshots');
const FONT = path.join(__dirname, '..', 'public', 'fonts', 'pretendard', 'pretendard.css');

const SHOTS = [
  { file: '1-main.png', title: '상자를 두드려 보물을 모으십시오', sub: '자리를 비워도 상자가 열리고 골드가 쌓입니다' },
  { file: '2-mythic.png', title: '신화 100종, 종류마다 다른 연출', sub: '매일 오전 9시 오늘의 신화 10종이 바뀝니다' },
  { file: '3-codex.png', title: '신화 도감을 영원히 채우십시오', sub: '모은 만큼 칭호가 오르고 세트 효과가 붙습니다' },
  { file: '4-lobby.png', title: '광장에서 함께 레이드', sub: '거대 황금 상자를 90초 안에 함께 여십시오' },
  { file: '5-enhance.png', title: '상자 강화와 초월', sub: '+20까지 강화하고 초월해 영구 보너스' },
  { file: '6-attendance.png', title: '매일 출석 보상', sub: '7일 연속이면 신화 선택 상자' },
  { file: '7-bag.png', title: '같은 아이템 3개로 합성', sub: '게임 인벤토리처럼 보기 좋은 가방' },
];

async function main() {
  const [demoFile, lobbyFile] = process.argv.slice(2);
  const token = fs.readFileSync(demoFile, 'utf8').trim();
  const others = fs.readFileSync(lobbyFile, 'utf8').trim().split('\n').map(l => l.split(' ')[1]);
  fs.mkdirSync(OUT, { recursive: true });

  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 693 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true });
  await ctx.addInitScript(([t]) => {
    localStorage.setItem('boxGameToken', t);
    localStorage.setItem('attendAutoShown', 'x');
    localStorage.setItem('boxGameEmailNudgeHiddenUntil', String(Date.now() + 1e10));
    localStorage.setItem('boxGameLobbyMoveHint', '1');
    const W = window.WebSocket;
    window.WebSocket = function (u, p) { return new W(u.replace('wss://box-game-6y1g.onrender.com', 'ws://localhost:3911'), p); };
    window.WebSocket.prototype = W.prototype; Object.assign(window.WebSocket, { OPEN: 1, CLOSED: 3, CONNECTING: 0, CLOSING: 2 });
  }, [token]);
  await ctx.route(`${API}/**`, async r => {
    const req = r.request();
    const h = { ...req.headers() }; delete h.host; delete h.origin; delete h.referer;
    const res = await r.fetch({ url: req.url().replace(API, LOCAL_API), method: req.method(), headers: h, postData: req.postData() || undefined });
    await r.fulfill({ response: res });
  });
  const p = await ctx.newPage();
  await p.goto(PAGE);
  await p.waitForTimeout(2500);
  const clean = async () => {
    await p.evaluate(() => document.querySelectorAll('.info-overlay.show, #awayOverlay.show').forEach(e => e.classList.remove('show')));
    const skip = p.getByRole('button', { name: '건너뛰기' });
    if (await skip.count() && await skip.first().isVisible()) await skip.first().click();
    await p.evaluate(() => { const t = document.querySelector('.toast'); if (t) t.classList.remove('show'); const c = document.getElementById('tapCoach'); if (c) c.classList.add('hidden'); });
  };
  // 처음 온 사람 안내(말풍선·첫 상자 안내)는 찍지 않음
  await p.evaluate(() => localStorage.setItem(`boxGameTapCoach:${currentUser.id}`, '1'));
  await clean();
  const raw = {};
  const tab = async (name) => { await p.evaluate(n => document.querySelector(`.tab-item[data-tab="${n}"]`).click(), name); await p.waitForTimeout(1200); await clean(); };

  // 1 홈: 상자 열기 연출 (전설)
  await tab('home');
  // 두드리기 몇 번 → 열린 상자 위로 아이템이 튀어나오는 순간
  const box = await p.locator('#chest').boundingBox();
  for (let i = 0; i < 4; i++) { await p.mouse.click(box.x + box.width / 2, box.y + box.height / 2); await p.waitForTimeout(110); }
  await p.waitForTimeout(520);
  raw['1-main.png'] = await p.screenshot();
  await p.waitForTimeout(1500);

  // 2 신화 획득 (테마별 연출)
  await p.evaluate(() => {
    const list = [['frost_crown', '서리 여왕의 왕관', 'frost', 2], ['storm_orb', '뇌운의 구슬', 'storm', 3], ['flame_sun', '태양신의 원반', 'flame', 1],
      ['galaxy_orb', '은하의 구슬', 'galaxy', 4], ['blossom_lantern', '소원 연등', 'blossom', 2], ['abyss_eye', '심연의 눈', 'abyss', 2]];
    playChestOpen([{ rarity: 'mythic', theme: 'galaxy', tier: 4 }]);
    showMythicPopup(list.map(([key, name, theme, tier]) => ({ key, name, rarity: 'mythic', theme, tier, count: 1 })), false);
  });
  await p.waitForTimeout(1100);
  raw['2-mythic.png'] = await p.screenshot();
  await p.evaluate(() => hideMythicPopup());

  // 3 도감
  await tab('dex');
  await p.waitForTimeout(800);
  raw['3-codex.png'] = await p.screenshot();

  // 5 강화
  await tab('upgrade');
  raw['5-enhance.png'] = await p.screenshot();

  // 7 가방
  await tab('bag');
  raw['7-bag.png'] = await p.screenshot();

  // 6 출석판
  await tab('home');
  await p.evaluate(() => openAttendance());
  await p.waitForTimeout(500);
  raw['6-attendance.png'] = await p.screenshot();
  await p.evaluate(() => document.getElementById('attendOverlay').classList.remove('show'));

  // 4 광장: 다른 손님들이 걸어 다니며 채팅 + 레이드
  const sockets = others.map(t => new WebSocket(`ws://localhost:3911/lobby?token=${encodeURIComponent(t)}`));
  await Promise.all(sockets.map(ws => new Promise(res => ws.on('open', res))));
  await tab('lobby');
  await p.waitForTimeout(2000);
  const spots = [[0.44, 0.36], [0.57, 0.43], [0.5, 0.52], [0.38, 0.47]];
  sockets.forEach((ws, i) => ws.send(JSON.stringify({ t: 'move', x: spots[i][0], y: spots[i][1] })));
  await p.waitForTimeout(1600);
  const chats = ['레이드 떴다! 다 같이 두드려요', '같이 열어요!!', '오늘 신화 뭐 나와요?', '초월 5번째 성공'];
  for (let i = 0; i < sockets.length; i++) { sockets[i].send(JSON.stringify({ t: 'chat', text: chats[i] })); await p.waitForTimeout(1600); }
  await p.waitForTimeout(5000); // 레이드 등장 (LOBBY_RAID_GAP_MS)
  await p.evaluate(() => { if (typeof lobbyMoveTo === 'function') lobbyMoveTo(0.5, 0.45); });
  for (let i = 0; i < 6; i++) { sockets.forEach(ws => ws.send(JSON.stringify({ t: 'rtap' }))); await p.waitForTimeout(200); }
  await clean();
  raw['4-lobby.png'] = await p.screenshot();
  sockets.forEach(ws => ws.close());

  // 문구 + 화면 합치기
  const fontCss = `@import url('file://${FONT}');`;
  for (const s of SHOTS) {
    const img = `data:image/png;base64,${raw[s.file].toString('base64')}`;
    const page = await browser.newPage({ viewport: { width: 1080, height: 1920 } });
    await page.setContent(`<!DOCTYPE html><html><head><style>${fontCss}
      body{margin:0;width:1080px;height:1920px;overflow:hidden;font-family:'Pretendard Variable',sans-serif;
        background:radial-gradient(120% 60% at 50% 0%, #3a2a86 0%, #1a1c45 45%, #0b1220 100%);color:#fff;}
      .cap{height:330px;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:0 60px;}
      h1{margin:0;font-size:72px;word-break:keep-all;text-wrap:balance;font-weight:800;letter-spacing:-1px;line-height:1.15;text-shadow:0 4px 18px rgba(0,0,0,.45);}
      p{margin:18px 0 0;font-size:38px;word-break:keep-all;font-weight:600;color:#ffd98a;}
      .phone{position:absolute;left:50%;top:330px;transform:translateX(-50%);width:880px;height:1564px;border-radius:56px;overflow:hidden;
        box-shadow:0 30px 80px rgba(0,0,0,.6), 0 0 0 10px #1b2440, 0 0 0 13px #3a4870;}
      .phone img{width:100%;height:100%;object-fit:cover;object-position:top;display:block;}
    </style></head><body><div class="cap"><h1>${s.title}</h1><p>${s.sub}</p></div><div class="phone"><img src="${img}"></div></body></html>`);
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(OUT, s.file) });
    await page.close();
    console.log('저장', s.file);
  }
  await browser.close();
}

main().catch(e => { console.error(e); process.exit(1); });
