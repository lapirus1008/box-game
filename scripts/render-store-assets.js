// scripts/render-store-assets.js
// 앱 아이콘(PNG)과 플레이스토어 등록용 그래픽을 만듭니다.
//
// 실행: npx playwright 가 설치된 환경에서  node scripts/render-store-assets.js
//  (Playwright는 게임 서버에 필요 없어서 package.json 에 넣지 않았습니다.
//   없으면: npm i -D playwright && npx playwright install chromium)
//
// 그림은 AI 그림(public/art/chest · items)을 씁니다.
// 결과
//  - public/icons/app/icon-192.png, icon-512.png, icon-maskable-512.png (게임·설치용)
//  - store/icon-512.png        : 플레이스토어 앱 아이콘 (512×512)
//  - store/feature-graphic.png : 플레이스토어 그래픽 이미지 (1024×500)

const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const { defs, DRAW, PALETTES } = require('./generate-icons');
const { MYTHICS } = require('../game/mythics');

const ROOT = path.join(__dirname, '..');
const APP_DIR = path.join(ROOT, 'public', 'icons', 'app');
const STORE_DIR = path.join(ROOT, 'store');
const ART = path.join(ROOT, 'public', 'art');
const FONT = path.join(ROOT, 'public', 'fonts', 'pretendard', 'pretendard.css');
const art = rel => 'file://' + path.join(ART, `${rel}.webp`);

const BG = 'radial-gradient(circle at 50% 44%, #4a2f9a 0%, #23205a 48%, #0b1220 100%)';

// 앱 아이콘: 남색 배경 + 금빛 후광 + 살짝 열린 AI 상자(빛이 새어 나옴). scale = 상자 크기 비율
// (maskable 아이콘은 가장자리가 동그랗게 잘리므로 상자를 더 작게)
function appIconHtml(scale) {
  const s = Math.round(512 * scale);
  return `<!DOCTYPE html><html><head><style>
  body{ margin:0; }
  .ic{ position:relative; width:512px; height:512px; overflow:hidden; background:${BG}; }
  .halo{ position:absolute; left:50%; top:52%; width:${s * 1.25}px; height:${s * 1.25}px; transform:translate(-50%,-50%); border-radius:50%;
         background:radial-gradient(circle, rgba(255,214,110,.75) 0%, rgba(255,170,60,.28) 42%, rgba(255,170,60,0) 70%); }
  .rays{ position:absolute; left:50%; top:52%; width:${s * 1.5}px; height:${s * 1.5}px; transform:translate(-50%,-50%); border-radius:50%; opacity:.35;
         background:repeating-conic-gradient(from 0deg, rgba(255,230,160,.55) 0deg 6deg, rgba(255,230,160,0) 6deg 22deg);
         -webkit-mask:radial-gradient(circle, #000 20%, transparent 68%); }
  .chest{ position:absolute; left:50%; top:54%; width:${s}px; height:${s}px; transform:translate(-50%,-50%);
          filter:drop-shadow(0 ${s * 0.04}px ${s * 0.05}px rgba(0,0,0,.55)); }
  .sp{ position:absolute; width:${s * 0.09}px; height:${s * 0.09}px; background:#fff6d8;
       clip-path:polygon(50% 0,60% 40%,100% 50%,60% 60%,50% 100%,40% 60%,0 50%,40% 40%); filter:drop-shadow(0 0 6px #ffd76e); }
</style></head><body><div class="ic">
  <div class="rays"></div><div class="halo"></div>
  <img class="chest" src="${art('chest/ajar')}">
  <i class="sp" style="left:${256 - s * 0.42}px; top:${256 - s * 0.40}px"></i>
  <i class="sp" style="left:${256 + s * 0.34}px; top:${256 - s * 0.30}px; transform:scale(.7)"></i>
</div></body></html>`;
}

// 그래픽 이미지(1024×500): 열린 상자 + 둘레의 신화 그림 + 제목
function featureGraphicHtml() {
  const picks = ['ancient_crown', 'galaxy_orb', 'dragon_pearl', 'frost_wing', 'flame_sun', 'storm_sword', 'blossom_lantern', 'abyss_eye'];
  const pos = [[70, 50, 128, -8], [160, 330, 96, 6], [40, 300, 100, -4], [250, 70, 96, 10], [820, 46, 124, 8], [775, 320, 100, -6], [890, 292, 100, 4], [690, 74, 96, -10]];
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
  @import url('file://${FONT}');
  body{ margin:0; }
  .fg{ position:relative; width:1024px; height:500px; overflow:hidden; background:${BG}; font-family:'Pretendard Variable',sans-serif; color:#fff; }
  .rays{ position:absolute; left:512px; top:190px; width:900px; height:900px; transform:translate(-50%,-50%); opacity:.28;
         background:repeating-conic-gradient(from 0deg, rgba(255,226,150,.6) 0deg 5deg, rgba(255,226,150,0) 5deg 18deg);
         -webkit-mask:radial-gradient(circle, #000 8%, transparent 55%); }
  .halo{ position:absolute; left:512px; top:190px; width:420px; height:420px; transform:translate(-50%,-50%); border-radius:50%;
         background:radial-gradient(circle, rgba(255,214,110,.7) 0%, rgba(255,170,60,.2) 45%, rgba(255,170,60,0) 70%); }
  .chest{ position:absolute; left:392px; top:56px; width:240px; height:240px; filter:drop-shadow(0 10px 16px rgba(0,0,0,.55)); }
  .title{ position:absolute; left:0; right:0; top:300px; text-align:center; font-size:76px; font-weight:900; letter-spacing:6px;
          color:#ffe9a8; text-shadow:0 5px 0 #8a5c0b, 0 0 34px rgba(255,190,80,.65); }
  .sub{ position:absolute; left:0; right:0; top:410px; text-align:center; font-size:28px; font-weight:600; color:#f6e2ff; letter-spacing:1px; }
  .ic{ position:absolute; filter:drop-shadow(0 0 14px rgba(190,140,255,.6)) drop-shadow(0 6px 8px rgba(0,0,0,.5)); }
</style></head><body><div class="fg">
  <div class="rays"></div><div class="halo"></div>
  ${picks.map((k, i) => `<img class="ic" src="${art(`items/${k}`)}" style="left:${pos[i][0]}px; top:${pos[i][1]}px; width:${pos[i][2]}px; transform:rotate(${pos[i][3]}deg)">`).join('')}
  <img class="chest" src="${art('chest/open')}">
  <div class="title">시간의 상자</div>
  <div class="sub">신화 ${MYTHICS.length}종 수집 · 함께 여는 황금 상자</div>
</div></body></html>`;
}

// 예전 SVG 상자 (AI 그림이 없을 때 게임이 대신 씀)
function chestOnlySvg() {
  const p = PALETTES.gold;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">${defs(p, 'mythic')}<circle cx="64" cy="64" r="62" fill="url(#glow)"/>${DRAW.chest(p)}</svg>`;
}

async function main() {
  fs.mkdirSync(APP_DIR, { recursive: true });
  fs.mkdirSync(STORE_DIR, { recursive: true });
  fs.writeFileSync(path.join(APP_DIR, 'chest-only.svg'), chestOnlySvg());

  const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  const page = await browser.newPage();
  const shoot = async (html, w, h, out, scaleTo) => {
    // file:// 그림·글꼴을 읽으려면 파일로 열어야 합니다 (setContent는 about:blank라 막힘)
    await page.setViewportSize({ width: w, height: h });
    const tmp = path.join(STORE_DIR, '_render.html');
    fs.writeFileSync(tmp, html);
    await page.goto('file://' + tmp);
    fs.unlinkSync(tmp);
    await page.waitForTimeout(500);
    const buf = await page.screenshot();
    if (!scaleTo) { fs.writeFileSync(out, buf); return; }
    // 작은 크기(192)는 512로 그린 것을 브라우저에서 줄여서 저장
    await page.setViewportSize({ width: scaleTo, height: scaleTo });
    await page.setContent(`<body style="margin:0"><img src="data:image/png;base64,${buf.toString('base64')}" style="width:${scaleTo}px;height:${scaleTo}px;display:block">`);
    await page.waitForTimeout(200);
    await page.screenshot({ path: out });
  };
  const icon = appIconHtml(0.86);
  await shoot(icon, 512, 512, path.join(APP_DIR, 'icon-512.png'));
  await shoot(icon, 512, 512, path.join(APP_DIR, 'icon-192.png'), 192);
  await shoot(appIconHtml(0.62), 512, 512, path.join(APP_DIR, 'icon-maskable-512.png'));
  fs.copyFileSync(path.join(APP_DIR, 'icon-512.png'), path.join(STORE_DIR, 'icon-512.png'));
  await shoot(featureGraphicHtml(), 1024, 500, path.join(STORE_DIR, 'feature-graphic.png'));
  await browser.close();
  console.log('[STORE] 앱 아이콘과 그래픽 이미지를 만들었습니다.');
}

main().catch(err => { console.error(err); process.exit(1); });
