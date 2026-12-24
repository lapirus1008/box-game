// 한 달 플레이 결과 보기: node scripts/month-sim/report.js 이름 …  (DAYS=1 이면 하루하루 표까지)
const fs = require('fs');
const path = require('path');
const OUT = process.env.OUT || path.join(require('os').tmpdir(), 'box-month');
const names = process.argv.slice(2);
if (!names.length) { console.log('볼 이름을 적으십시오. 예: node scripts/month-sim/report.js casual hard'); process.exit(1); }
for (const name of names) {
  const j = JSON.parse(fs.readFileSync(path.join(OUT, `${name}.json`), 'utf8'));
  const rows = j.rows, last = rows[rows.length - 1];
  const when = (ok) => { const r = rows.find(ok); return r ? `${r.day}일째(${(r.min / 60).toFixed(0)}시간)` : '못 함'; };
  const avg = (k) => Math.round(rows.reduce((a, r) => a + (r.d[k] || 0), 0) / rows.length).toLocaleString('ko-KR');
  console.log(`== ${name} (${rows.length}일, ${(last.min / 60).toFixed(0)}시간)`);
  console.log(`  이야기 끝 ${when(r => r.main >= 41)} · 도감 100종 ${when(r => r.codex >= 100)} · 사냥 Lv 50 ${when(r => r.level >= 50)} · 신화 무기 +15 ${when(r => r.weapon.endsWith('m+15'))} · 각성 모두 ${when(r => r.stars >= 1000)}`);
  console.log(`  마지막 날: Lv ${last.level} · 도감 ${last.codex} · 각성 ★${last.stars} · 초월 ${last.transcend}회 · 무기 ${last.weapon} · 최고 ${last.best}웨이브 · 강화석 ${last.stones.toLocaleString('ko-KR')} · 서브 ${last.sub}단계`);
  if (last.lines) console.log(`  레벨 50 뒤: 숙련 ${last.mastery} · 추가 능력 신화 ${last.lines[2]}줄 · 전설 이상 ${last.lines[1]}줄 (첫 신화 ${when(r => r.lines[2] > 0)} · 모두 전설 이상 ${when(r => r.lines[1] >= 12)} · 모두 신화 ${when(r => r.lines[2] >= 12)}) · 스킬 ${Object.entries(last.skills).map(([k, v]) => `${k} ${v}`).join(' · ')}`);
  console.log(`  하루 평균: 조각 ${avg('shards')} · 상자 ${avg('boxes')} · 강화석 ${avg('stones')} · 장비 ${avg('gear')} · 두드림 ${avg('taps')} · 강화 시도 ${avg('enhTry')}`);
  if (Object.keys(j.errors).length) console.log('  요청 오류', j.errors);
  if (process.env.DAYS) {
    console.log('  일  누적분 레벨 이야기 서브 무기          최고  강화석   초월 도감 각성 | 웨이브 실패 처치   상자    조각  강화석 장비 강화');
    for (const r of rows) {
      const d = r.d, n = (v, w) => String(v ?? 0).padStart(w);
      console.log(`  ${n(r.day, 2)} ${n(r.min, 6)} ${n(r.level, 4)} ${n(r.main, 5)} ${n(r.sub, 4)} ${r.weapon.padEnd(12)} ${n(r.best, 4)} ${n(r.stones, 7)} ${n(r.transcend, 5)} ${n(r.codex, 4)} ${n(r.stars, 4)} | ${n(d.waves, 6)} ${n(d.fails, 4)} ${n(d.kills, 5)} ${n(d.boxes, 7)} ${n(d.shards, 6)} ${n(d.stones, 6)} ${n(d.gear, 4)} ${d.enhOk || 0}/${d.enhTry || 0}`);
    }
  }
}
