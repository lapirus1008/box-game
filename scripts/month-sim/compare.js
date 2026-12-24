// 정해 놓은 레벨 · 장비로 봇이 실제로 사냥할 때 한 사람이 1분에 버는 양 비교 (던전 · 자유 사냥터, 혼자 · 여럿)
//   SET="20,epic,7 35,epic,10" TIMES=10,20 DBN=boxgame_sim_cmp node scripts/month-sim/compare.js   (SET: 레벨,등급,강화,방수준)
//   GROW='{"skills":{"whirl":10},"mastery":{"atk":20},"extra":{"weapon":[5,3,2]}}' 이면 레벨 50 뒤의 성장을 더함 (extra 는 줄마다 등급 0~5)
//   SIZES=1,2,4 이면 그 인원이 함께, MODES=dungeon 이면 던전만, BEST=100 이면 최고 기록이 100웨이브인 사람(시작 층이 깊어짐)
const { vt, api, boot, say } = require('./server');
const { Player, H, sleep, MIN } = require('./player');
const SETS = (process.env.SET || '20,epic,7,20').split(' ').map(s => s.split(','));
const TIMES = (process.env.TIMES || '10,20,30').split(',').map(Number);
const SIZES = (process.env.SIZES || '1').split(',').map(Number);
const MODES = (process.env.MODES || 'dungeon,field').split(',');
const BEST = Number(process.env.BEST) || 0;
const GROW = JSON.parse(process.env.GROW || '{}');
const prof = { tapMs: Number(process.env.TAP || 185), dodge: 0.85, reactMs: [300, 550], failLimit: 99, home: 0 };
async function person(db, [lv, rar, en, room]) {
  const LV = Number(lv);
  let xp = 0; for (let l = 1; l < LV; l++) xp += H.xpToNext(l);
  const me = new Player(prof, db, () => {}); const g = await api('POST', '/auth/guest', null, {}); me.token = g.data.token; me.id = g.data.user.id;
  await db.query('UPDATE users SET hunt_xp = $2, lobby_skills = $3, hunt_best = $4 WHERE id = $1', [me.id, xp, JSON.stringify(GROW.skills || { smash: 3, whirl: 2, freeze: 1 }), JSON.stringify(BEST ? { [room || lv]: BEST } : {})]);
  if (GROW.mastery || GROW.extra) await db.query('UPDATE users SET hunt_mastery = $2, hunt_extra = $3 WHERE id = $1', [me.id, JSON.stringify(GROW.mastery || {}), JSON.stringify(Object.fromEntries(Object.entries(GROW.extra || {}).map(([k, v]) => [k, v.map(g => ({ g, n: g }))])))]);
  for (const slot of H.SLOT_KEYS) await db.query('INSERT INTO hunt_gear (user_id, slot, rarity, level, enhance, equipped) VALUES ($1,$2,$3,$4,$5,TRUE)', [me.id, slot, rar, LV, Number(en)]);
  await me.connect(); await me.refreshQuests();
  me.gearAtk = H.gearStat('weapon', LV, rar, Number(en)); // 자유 사냥터에서 장비에 맞는 구역을 고름
  me.level = LV; // 봇은 처음에 자기를 레벨 1로 알고 있어서, 안 적으면 방 수준이 3으로 낮춰짐 (2026-12-24에 찾은 버그)
  return me;
}
(async () => {
  const { db } = await boot('2026-12-23T20:00:00+09:00', require('path').join(require('os').tmpdir(), `box-compare-${process.env.PORT || 3950}.log`));
  await vt.run((async () => {
    for (const set of SETS) for (const mode of MODES) for (const size of SIZES) for (const minutes of TIMES) {
      const [lv, rar, en, room] = set, ROOM = Number(room || lv);
      const party = []; for (let i = 0; i < size; i++) party.push(await person(db, set));
      const me = party[0]; await me.openRoom(mode, ROOM); const from = me.room.wave;
      if (me.room.level !== ROOM) throw new Error(`방 수준이 다름: ${ROOM} → ${me.room.level}`);
      for (const x of party.slice(1)) { x.send({ t: 'hjoin', id: me.room.id }); for (let i = 0; i < 100 && !x.room; i++) await sleep(20); }
      if (mode === 'field') for (const x of party) x.zoneLevel = x.bestZone(ROOM);
      const t0 = Date.now(); await Promise.all(party.map(x => x.fight(t0 + minutes * MIN))); await sleep(12000);
      const r = me.run || me.c.runs[0] || {};
      const per = k => (party.reduce((a, x) => a + x.c[k], 0) / size / minutes).toFixed(k === 'gear' || k === 'shards' ? 2 : 1).padStart(6);
      say(`Lv${lv} ${rar}+${en} 방${ROOM} ${size}명 ${mode === 'field' ? `자유(${me.zoneLevel})` : '던전    '} ${minutes}분 | 분당 경험치 ${per('xp')} 상자 ${per('boxes')} 조각 ${per('shards')} 강화석 ${per('stones')} 장비 ${per('gear')} 두드림 ${per('taps')} | ${mode === 'dungeon' ? `${from}웨이브부터 최고 ${r.top}웨이브 실패 ${r.fails}` : ''}`);
      for (const x of party) await x.disconnect();
      vt.jump(5 * MIN);
    }
  })());
  process.exit(0);
})().catch(e => { say('ERR', e.stack); process.exit(1); });
