// 한 달 플레이 봇: 진짜 서버 코드를 가상 시계로 돌려 봇이 30일을 실제로 플레이합니다. (2026-12-23 전체 검토 때 만듦)
//   PROFILE=casual|hard|extreme DAYS=30 TAG=이름 DBN=boxgame_sim_이름 PORT=3951 node scripts/month-sim/play.js
//   결과: OUT 폴더(기본: 임시 폴더의 box-month)에 이름.txt(하루하루 기록) · 이름.json → node scripts/month-sim/report.js 이름 …
//   밸런스를 바꾸기 전에 코드를 다른 폴더에 복사해 SRC=폴더 로 돌리면 지금과 비교할 수 있습니다. 걸리는 시간: 가볍게 1~2분, 열심히 3분, 매우 많이 5~8분
//   casual = 하루 40분(주말 70분) · hard = 하루 2시간 반(주말 4시간) · extreme = 하루 6시간(주말 9시간)
const { vt, api, boot, say, REPO } = require('./server');
const { Player, H, Q, sleep, rnd, MIN } = require('./player');
const T = require(`${REPO}/game/transcend`);
const fs = require('fs');
const path = require('path');
const OUT = process.env.OUT || path.join(require('os').tmpdir(), 'box-month');
fs.mkdirSync(OUT, { recursive: true });
const PROFILE = process.env.PROFILE || 'hard';
const DAYS = Number(process.env.DAYS || 30);
const TAG = process.env.TAG || PROFILE;
// 하루 접속: [한국 시각, 분]. 주말은 따로
const PROFILES = {
  casual:  { tapMs: 230, dodge: 0.7,  reactMs: [350, 700], failLimit: 2, day: [[12.4, 15], [21.5, 25]], end: [[11, 20], [15, 20], [21, 30]], home: 3 },
  hard:    { tapMs: 185, dodge: 0.85, reactMs: [300, 550], failLimit: 3, day: [[7.8, 20], [12.4, 25], [20.5, 100]], end: [[10, 60], [14.5, 80], [20.5, 110]], home: 5 },
  extreme: { tapMs: 135, dodge: 0.95, reactMs: [250, 450], failLimit: 4, day: [[7.5, 40], [12.3, 50], [18.5, 270]], end: [[9.5, 150], [14, 180], [19.5, 210]], home: 5 },
};
const p = PROFILES[PROFILE];
const START = process.env.START || '2026-12-24T07:00:00+09:00'; // 목요일
const lines = [];
const log = (s) => { lines.push(s); if (process.env.VERBOSE) say(s); };

async function home(me, minutes, last) {
  // 상자방: 받을 것 받고, 상자 열고, 골드 · 조각 쓰고, 두드리기
  const t0 = Date.now();
  if (me.room) await me.leaveRoom();
  let s = (await me.call('GET', '/box/status')).data;
  if (!s.attendance) return;
  if (s.awaySummary) { me.c.boxes += s.awaySummary.autoOpenedCount || 0; me.day.away = (me.day.away || 0) + 1; }
  if (s.comeback) me.event('돌아온 선물');
  if (!s.attendance.claimedToday) { await me.call('POST', '/box/attendance'); await sleep(1500); }
  for (const a of s.achievements.filter(x => x.claimable)) { await me.call('POST', '/box/achievement', { key: a.key }); await sleep(900); }
  const missions = async () => { for (const m of (s.collection.missions.list || []).filter(x => x.claimable)) { const r = await me.call('POST', '/box/mission', { key: m.key }); if (r.status === 200) me.c.shards += m.shards; await sleep(900); } if (s.collection.missions.allClear.claimable) { await me.call('POST', '/box/mission', { key: 'allClear' }); me.c.shards += 20; } };
  await missions();
  if (s.sealed && s.sealed.count) { await me.call('POST', '/box/open-sealed'); await sleep(1500); }
  if (s.charges > 0) { const r = await me.call('POST', '/box/tap', { taps: s.charges, iv: { n: 0 } }); me.c.boxes += (r.data.quantity || 0); await sleep(Math.min(60000, s.charges * 180)); }
  if (s.collection && me.wantCraft) { await me.call('POST', '/box/craft-all'); me.wantCraft = false; await sleep(1200); }
  if (!s.autoCraft.unlocked && s.totalTreasure > 12000) { await me.call('POST', '/box/auto-craft', { enabled: true }); await sleep(800); }
  // 골드: 수입 → 나머지 강화(싼 것부터), 남으면 상자
  for (let i = 0; i < 40; i++) {
    const ups = s.upgrades.filter(u => u.cost && u.cost <= s.totalTreasure * 0.7).sort((a, b) => a.cost - b.cost);
    if (!ups.length) break;
    const r = await me.call('POST', '/box/upgrade', { key: ups[0].key }); if (r.status !== 200) break; s.upgrades = r.data.upgrades; s.totalTreasure = r.data.totalTreasure; await sleep(600);
  }
  const day = s.collection.missions.list;
  const buyMission = day.find(m => m.key === 'buy' && !m.claimed);
  for (let i = 0; i < (last ? 1 : buyMission ? 3 : 1); i++) { const r = await me.call('POST', '/box/buy-boxes', { quantity: 2000, upTo: true }, true); if (r.status === 200) { me.c.boxes += r.data.quantity; me.day.bought = (me.day.bought || 0) + r.data.quantity; } else break; await sleep(2500); }
  if (day.find(m => m.key === 'guestbook' && !m.claimed)) { await me.call('POST', '/guestbook', { message: `오늘도 사냥 ${me.dayNo}일째` }); await sleep(3000); }
  if (day.find(m => m.key === 'craft' && !m.claimed)) { await me.call('POST', '/box/craft-all'); await sleep(1500); }
  // 신화 스킬
  if (s.skills) for (const k of s.skills.list.filter(x => x.ready)) { await me.call('POST', '/box/skill', { type: k.type }, true); await sleep(700); }
  // 신화 선택 상자
  let codex = null;
  const choose = async () => { codex = codex || (await me.call('GET', '/box/codex')).data; const miss = codex.groups.flatMap(g => g.items).filter(x => !x.obtained).sort((a, b) => b.tier - a.tier); if (!miss.length) return false; const r = await me.call('POST', '/box/choose-mythic', { key: miss[0].key }); if (r.status !== 200) return false; codex.groups.forEach(g => g.items.forEach(x => { if (x.key === miss[0].key) x.obtained = true; })); await sleep(1500); return true; };
  for (let i = 0; i < (s.choiceBox ? s.choiceBox.count : 0); i++) if (!await choose()) break;
  // 신화 조각: 스킬 포인트 → 상자 강화 · 초월 → 선택 상자(도감) → 각성
  let shards = s.collection.shards;
  const sk = me.skillState;
  if (sk && sk.points.buyCost && shards >= sk.points.buyCost) { const r = await me.call('POST', '/skills/buy-point'); if (r.status === 200) { shards = r.data.shards; await me.learnSkills(); } }
  let en = s.collection.enhance;
  const src = me.c.src = me.c.src || {}; const spent = (k, n) => { src[k] = (src[k] || 0) + n; };
  const awakenAll = async (keep) => { // 도감을 다 모은 뒤: 싼 것부터 각성
    codex = codex || (await me.call('GET', '/box/codex')).data; const items = codex.groups.flatMap(g => g.items).filter(x => x.obtained);
    for (;;) { const it = items.filter(x => x.awaken < 10).sort((x, y) => x.awaken - y.awaken || y.tier - x.tier)[0]; if (!it) { if (!me.awakenDone) { me.awakenDone = true; me.event('신화 100종 모두 ★10 (각성 끝)'); } return; }
      const cost = codex.awakenCosts[it.awaken]; if (shards - cost < keep) return;
      const r = await me.call('POST', '/box/awaken', { key: it.key }, true); if (r.status !== 200) return; shards -= cost; spent('각성', cost); it.awaken++; await sleep(400); }
  };
  const buyChoice = async (keep) => { let left = s.choiceBox ? s.choiceBox.remainingMythics : 0; while (left > 0 && shards - 200 >= keep) { const r = await me.call('POST', '/box/shard-shop', { item: 'choiceBox' }, true); if (r.status !== 200) return left; shards = r.data.shards; spent('선택 상자', 200); left--; if (!await choose()) return left; } return left; };
  const tryTranscend = async () => {
    for (let i = 0; i < 300 && en.cost && shards >= en.cost; i++) { const c = en.cost; const r = await me.call('POST', '/box/enhance'); if (r.status !== 200) break; shards = r.data.shards; en = r.data.enhance; spent('상자 강화', c); await sleep(700); }
    if (!en.canTranscend) return false;
    const left = await buyChoice(0); if (!left) await awakenAll(0); // 초월하면 조각이 사라지므로 먼저 다 씀
    const r = await me.call('POST', '/box/transcend'); if (r.status !== 200) return false;
    me.event(`초월 ${r.data.count}회 (상자 +20)`); me.wantCraft = false; shards = 0; en = { cost: 5, canTranscend: false }; await sleep(3000); return true;
  };
  const left0 = s.choiceBox ? s.choiceBox.remainingMythics : 0;
  if (left0 === 0 && !me.codexDone) { me.codexDone = true; me.event('신화 도감 100종 완성'); }
  if (en.transcend.count < 5 || shards > 900) await tryTranscend(); else { const l = await buyChoice(0); if (!l) await awakenAll(0); }
  // 두드리기 (황금 상자를 기다리며)
  const until = Date.now() + minutes * MIN; let lastPoll = 0, got = 0;
  while (Date.now() < until) {
    const r = await me.call('POST', '/box/tap', { taps: 11, iv: { n: 11, mean: 180, sd: 25 } });
    if (r.data.tapWarning) me.event(`매크로 경고를 받음 (${r.data.tapWarning.reason})`);
    me.c.boxes += r.data.quantity || 0; await sleep(2000);
    if (Date.now() - lastPoll > 15000) { lastPoll = Date.now(); s = (await me.call('GET', '/box/status')).data; if (s.goldenBox && s.goldenBox.available) { const g = await me.call('POST', '/box/golden-box', undefined, true); if (g.status === 200) got++; await sleep(1500); } }
  }
  s = (await me.call('GET', '/box/status')).data; await missions();
  if (last && s.autoOpen) { // 나가기 전에 자동 개봉 가득
    const need = s.autoOpen.costPerHour * (s.autoOpen.maxMs - s.autoOpen.remainingMs) / 3600e3; if (need > 0 && s.totalTreasure >= need) await me.call('POST', '/box/auto-open', { hours: 'max' }, true);
  }
  me.income = s.income ? s.income.perMinuteIncome : 0;
  me.transcend = en.transcend ? en.transcend.count : (me.transcend || 0) + 1; me.act('상자방', Date.now() - t0);
}

// 지금 메인 퀘스트에 맞는 일을 minutes 분까지
async function doMain(me, m, minutes) {
  const lv = me.level, done = () => !me.quests.main || me.quests.main.claimable || me.quests.main.key !== m.key;
  const base = Math.max(1, Math.min(50, lv + Math.min(0, me.lvOff)));
  switch (m.stat) {
    case 'visit': await me.call('POST', '/quests/visit', { key: m.visit }); if (m.visit === 'rank') await me.call('GET', '/hunt-rank'); await sleep(4000); return;
    case 'equipped': await me.gearUp(); if (!done()) { await me.refreshQuests(); if (!done()) await me.dungeon(minutes, Math.max(1, base), done); } return;
    case 'cast': case 'kill': return me.field(minutes, base, done);
    case 'tank': case 'fast': return me.field(minutes, base, done, m.stat);
    case 'skill': await me.learnSkills(); await me.refreshQuests(); return;
    case 'boxes': await home(me, 0.7); await me.refreshQuests(); return;
    case 'crafts': me.wantCraft = true; await home(me, 0.2); await me.refreshQuests(); return;
    case 'upgrades': await home(me, 0.3); await me.refreshQuests(); return;
    case 'chat': if (me.room) await me.leaveRoom(); me.send({ t: 'chat', text: '안녕하십니까' }); await sleep(3000); await me.refreshQuests(); return;
    case 'enhMax': case 'enh': await me.gearUp(); await me.refreshQuests(); if (!done()) await me.dungeon(minutes, base, done); return;
    case 'golden': return me.plazaWait(Math.min(minutes, 12), done);
    case 'raid': return me.plazaWait(Math.min(minutes, 15), done);
    case 'best': return me.dungeon(minutes, Math.max(m.room, base), done);
    case 'wave': case 'boss': return me.dungeon(minutes, base, done);
    case 'loop': case 'fit': case 'level': return me.n % 2 ? me.field(minutes, base, done) : me.dungeon(minutes, base, done);
    default: return me.dungeon(minutes, base, done);
  }
}
async function session(me, minutes, last) {
  const t0 = Date.now(), end = t0 + minutes * MIN;
  const login = await me.call('GET', '/auth/me'); if (login.data && login.data.token) me.token = login.data.token; // 앱처럼 들어올 때마다 로그인 기간(30일)을 늘림
  await me.connect();
  await me.refreshQuests(); await me.claimQuests();
  if (me.dayNo > 0) await me.learnSkills(); // 초월로 얻은 포인트
  if (me.dayNo > 0 || me.mainAt) await home(me, last ? 1 : p.home);
  let stuckKey = null, stuckMin = 0;
  while (Date.now() < end - 1 * MIN) {
    me.n = (me.n || 0) + 1;
    if (me.closed && (!me.ws || me.ws.readyState !== 1)) { me.event(`연결 끊김 ${me.closed}`); me.closed = null; await me.connect(); }
    await me.claimQuests();
    if (me.newGear || me.n % 3 === 0) await me.gearUp();
    if (me.level % 5 === 0 && me.spLevel !== me.level) { me.spLevel = me.level; await me.learnSkills(); }
    if ((me.mastery || 0) !== (me.spMastery || 0)) { me.spMastery = me.mastery; await me.learnSkills(); }
    const left = (end - Date.now()) / MIN, chunk = Math.min(8, left);
    const m = me.quests && me.quests.main;
    if (m && !m.claimable) {
      const b = Date.now(); await doMain(me, m, chunk);
      const spent = (Date.now() - b) / MIN; if (stuckKey === m.key) stuckMin += spent; else { stuckKey = m.key; stuckMin = spent; }
      // 메인이 오래 걸리면(20분) 다른 것도 함께
      if (stuckMin > 20 && left > 10) { stuckMin = 0; await side(me, Math.min(8, (end - Date.now()) / MIN)); }
      continue;
    }
    await side(me, left);
  }
  await me.claimQuests(); await me.gearUp();
  if (last) await home(me, 0.5, true);
  await me.disconnect();
}
// 메인이 없거나 쉬어 갈 때: 주간 황금 상자 · 매일 · 토벌
async function side(me, minutes) {
  const wk = me.quests.repeat.find(x => x.key === 'w_golden');
  const inRun = me.room && me.room.mode === 'dungeon' && me.run && (Date.now() - me.run.t0) < 37 * MIN;
  if (inRun) return me.dungeon(Math.min(minutes, 38 - (Date.now() - me.run.t0) / MIN), me.room.level); // 깊이 내려가는 중이면 막힐 때까지
  if (wk && !wk.done && wk.progress < wk.goal && me.n % 5 === 0) return me.plazaWait(Math.min(minutes, 8));
  const lv = Math.max(1, Math.min(50, me.level + me.lvOff));
  me.pick = (me.pick || 0) + 1;
  return me.pick % 3 === 0 ? me.field(Math.min(8, minutes), lv) : me.dungeon(minutes, lv);
}

(async () => {
  const wall = process.hrtime.bigint();
  const { db } = await boot(START, path.join(OUT, `${TAG}.server.log`));
  const me = new Player(p, db, log);
  const rows = [];
  const snap = async (dayNo, c0) => {
    const u = (await db.query('SELECT * FROM users WHERE id = $1', [me.id])).rows[0];
    const b = (await db.query("SELECT * FROM box_claims WHERE user_id::text = $1::text AND mode = 'collection'", [me.id])).rows[0];
    const stars = Object.values(b.mythic_awaken || {}).reduce((a, x) => a + Number(x), 0);
    const codex = Number((await db.query("SELECT COUNT(*) n FROM user_discoveries d WHERE user_id = $1 AND mode = 'collection' AND item_key LIKE '%'", [me.id])).rows[0].n);
    const items = (await db.query("SELECT item_key, count FROM user_items WHERE user_id = $1 AND mode='collection' ORDER BY count DESC LIMIT 3", [me.id])).rows;
    const lv = H.levelOf(u.hunt_xp), q = Q.normalize(u.quests, Date.now());
    const gear = (await db.query('SELECT slot, rarity, level, enhance FROM hunt_gear WHERE user_id = $1 AND equipped', [me.id])).rows;
    const w = gear.find(x => x.slot === 'weapon');
    const lines = Object.values(u.hunt_extra || {}).flat(); // 추가 능력 (등급 5 = 신화)
    const c = me.c, d = {};
    for (const k of Object.keys(c)) if (typeof c[k] === 'number') d[k] = c[k] - (c0[k] || 0);
    const acts = {}; for (const [k, v] of Object.entries(c.act)) acts[k] = Math.round((v - ((c0.act || {})[k] || 0)) / MIN);
    const row = { day: dayNo, min: Math.round(me.minutes()), level: lv.level, into: lv.next ? Math.round(lv.into / lv.next * 100) : 100, main: q.main, sub: Object.values(q.sub).reduce((a, x) => a + x, 0), loop: q.loop.count,
      weapon: w ? `Lv${w.level}${w.rarity[0]}+${w.enhance}` : '-', atk: w ? H.gearStat('weapon', w.level, w.rarity, w.enhance) : 10, gear: gear.map(g => `${g.slot[0]}${g.level}${g.rarity[0]}+${g.enhance}`).join(' '),
      best: Math.max(0, ...Object.values(u.hunt_best || {}).map(Number)), bestAt: Object.entries(u.hunt_best || {}).map(([a, x]) => `${a}:${x}`).slice(-4).join(' '), stones: Number(u.hunt_stones), shards: b.mythic_shards, transcend: u.transcend_count, boxEn: b.box_enhance,
      mastery: me.mastery || 0, masteryUsed: u.hunt_mastery || {}, extra: u.hunt_extra || {}, lines: [3, 4, 5].map(g => lines.filter(l => l.g >= g).length), skills: u.lobby_skills || {},
      codex: codex - 11 < 0 ? 0 : codex - 11, stars, src: JSON.parse(JSON.stringify(c.src || {})), gold: Number(b.total_treasure), income: me.income || 0, boxesTotal: Number((b.lifetime_stats || {}).boxes || 0), topItem: items[0] ? `${items[0].item_key}:${items[0].count}` : '-', d, acts };
    rows.push(row);
    log(`── ${dayNo}일째 (누적 ${row.min}분) 사냥 Lv${row.level}(${row.into}%)${row.mastery ? ` 숙련 ${row.mastery}` : ''} · 능력 영웅+${row.lines[0]} 전설+${row.lines[1]} 신화 ${row.lines[2]} · 스킬 ${Object.values(row.skills).join('/')} · 메인 ${row.main}/${Q.MAIN.length} · 서브 ${row.sub} · 의뢰 ${row.loop} · 무기 ${row.weapon} 공 ${row.atk} · 최고 ${row.bestAt} · 강화석 ${row.stones} · 조각 ${row.shards} · 초월 ${row.transcend} · 상자+${row.boxEn} · 도감 ${row.codex} · 수입 ${row.income}/분`);
    log(`   오늘: 웨이브 ${d.waves} 실패 ${d.fails} 처치 ${d.kills} 기절 ${d.stuns}/${d.warns} 두드림 ${d.taps} · 상자 ${d.boxes} 조각 ${d.shards} 강화석 ${d.stones} 장비 ${d.gear}(자동분해 ${d.autoGear}) 강화 ${d.enhOk}/${d.enhTry} · 시간 ${JSON.stringify(acts)}`);
  };
  await vt.run((async () => {
    const g = await api('POST', '/auth/guest', null, {});
    me.token = g.data.token; me.id = g.data.user.id;
    const day0 = vt.now;
    for (let d = 0; d < DAYS; d++) {
      const kst0 = Math.floor((day0 + 9 * 3600e3) / 86400e3) * 86400e3 - 9 * 3600e3 + d * 86400e3; // 그날 0시(한국)
      const wd = new Date(kst0 + 9 * 3600e3).getUTCDay();
      const list = (wd === 0 || wd === 6) ? p.end : p.day;
      me.dayNo = d; me.day = {}; const c0 = JSON.parse(JSON.stringify(me.c));
      for (let i = 0; i < list.length; i++) {
        const at = kst0 + (list[i][0] * 3600 + rnd(-300, 300)) * 1000;
        if (at > vt.now) vt.jump(at - vt.now);
        await session(me, list[i][1], i === list.length - 1);
      }
      await snap(d + 1, c0);
    }
  })());
  const secs = Number(process.hrtime.bigint() - wall) / 1e9;
  log(`오류: ${JSON.stringify(me.errors, null, 1)}`); log(`알림: ${JSON.stringify(me.notices, null, 1)}`);
  log(`레벨별 도달 시간(분): ${JSON.stringify(me.lvAt)}`);
  fs.writeFileSync(path.join(OUT, `${TAG}.txt`), lines.join('\n') + '\n');
  fs.writeFileSync(path.join(OUT, `${TAG}.json`), JSON.stringify({ rows, events: me.events, mainAt: me.mainAt, runs: me.c.runs, lvAt: me.lvAt, errors: me.errors, notices: me.notices, shardFrom: me.c.shardFrom }));
  say(`${TAG}: ${DAYS}일 · 실제 ${Math.round(secs)}초 · 결과 ${OUT}`);
  process.exit(0);
})().catch(e => { say('ERR', e.stack); fs.writeFileSync(path.join(OUT, `${TAG}.txt`), lines.join('\n') + '\n'); process.exit(1); });
