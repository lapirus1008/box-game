// scripts/hunt-balance-chart.js
// 사냥터 밸런스 그래프를 그려 docs/hunt_balance.svg 로 저장 (game/hunt.js 식 그대로). 식을 바꾸면 다시 실행: node scripts/hunt-balance-chart.js
const fs = require('fs');
const path = require('path');
const H = require('../game/hunt');

const W = 760, Hh = 300, PAD = { l: 56, r: 20, t: 34, b: 40 };
function panel(title, series, yMax, yLabel, xMax = 50) {
  const pw = W - PAD.l - PAD.r, ph = Hh - PAD.t - PAD.b;
  const X = x => PAD.l + (x - 1) / (xMax - 1) * pw;
  const Y = y => PAD.t + ph - Math.min(y, yMax) / yMax * ph;
  let g = `<text x="${PAD.l}" y="20" font-size="15" font-weight="700" fill="#e8ecf5">${title}</text>`;
  for (let i = 0; i <= 4; i++) {
    const v = yMax * i / 4, y = Y(v);
    g += `<line x1="${PAD.l}" x2="${W - PAD.r}" y1="${y}" y2="${y}" stroke="#2a3558"/><text x="${PAD.l - 6}" y="${y + 4}" font-size="11" fill="#9aa6c4" text-anchor="end">${Math.round(v)}</text>`;
  }
  for (const L of [1, 10, 20, 30, 40, 50]) g += `<text x="${X(L)}" y="${Hh - 18}" font-size="11" fill="#9aa6c4" text-anchor="middle">${L}</text>`;
  g += `<text x="${W / 2}" y="${Hh - 3}" font-size="11" fill="#9aa6c4" text-anchor="middle">사냥 레벨 = 방 수준</text>`;
  g += `<text x="12" y="${PAD.t + ph / 2}" font-size="11" fill="#9aa6c4" transform="rotate(-90 12 ${PAD.t + ph / 2})" text-anchor="middle">${yLabel}</text>`;
  series.forEach((s, i) => {
    const pts = s.data.map(([x, y]) => `${X(x).toFixed(1)},${Y(y).toFixed(1)}`).join(' ');
    g += `<polyline points="${pts}" fill="none" stroke="${s.color}" stroke-width="2.5"/>`;
    g += `<rect x="${W - PAD.r - 230}" y="${PAD.t + 4 + i * 16}" width="10" height="10" fill="${s.color}"/><text x="${W - PAD.r - 215}" y="${PAD.t + 13 + i * 16}" font-size="11" fill="#e8ecf5">${s.name}</text>`;
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${Hh}" viewBox="0 0 ${W} ${Hh}"><rect width="${W}" height="${Hh}" fill="#121a33"/>${g}</svg>`;
}
const Ls = Array.from({ length: 50 }, (_, i) => i + 1);
const ttk = (L, atk) => H.monsterHp(L, 'normal', 1) / (5 * H.tapDamage(L, atk));
const chart1 = panel('보통 몬스터 처치 시간 (혼자 · 초당 5번 두드림)', [
  { name: '맨손', color: '#ff6b6b', data: Ls.map(L => [L, ttk(L, 10)]) },
  { name: '같은 레벨 일반 무기 (기준 4초)', color: '#e3b23c', data: Ls.map(L => [L, ttk(L, H.gearStat('weapon', L, 'common'))]) },
  { name: '같은 레벨 전설 무기 +10', color: '#2ec4aa', data: Ls.map(L => [L, ttk(L, H.gearStat('weapon', L, 'legendary', 10))]) },
], 20, '초');
let acc = 0;
const cum = Ls.map(L => { const v = acc; acc += H.xpToNext(L) / H.killXp(L, 'normal') * 4.5 / 3600; return [L, v]; });
const chart2 = panel('레벨까지 걸리는 시간 (혼자, 누적)', [
  { name: '누적 시간', color: '#9b7bff', data: cum },
], 60, '시간');
const chart3 = panel('1층 웨이브 1번 깰 때 보상 (사람마다, 대장 웨이브는 상자 3배)', [
  { name: '상자 (4명이 함께)', color: '#2ec4aa', data: Ls.map(L => [L, H.waveReward(L, 1, 0, 4).boxes]) },
  { name: '상자 (혼자)', color: '#e3b23c', data: Ls.map(L => [L, H.waveReward(L, 1).boxes]) },
  { name: '신화 조각 (대장 웨이브에서만, 혼자)', color: '#ff8fd6', data: Ls.map(L => [L, H.waveReward(L, 5).shards]) },
], 50, '개');
const out = path.join(__dirname, '..', 'docs');
fs.writeFileSync(path.join(out, 'hunt_balance_ttk.svg'), chart1);
fs.writeFileSync(path.join(out, 'hunt_balance_level.svg'), chart2);
fs.writeFileSync(path.join(out, 'hunt_balance_reward.svg'), chart3);
console.log('docs/hunt_balance_*.svg 3개 저장');
