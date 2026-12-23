// 같은 사람이 던전과 자유 사냥터를 돌 때 1분에 버는 양 비교 (레벨 · 장비를 정해 놓고 봇이 실제로 사냥)
//   SET="20,epic,7 35,epic,10" TIMES=10,20 DBN=boxgame_sim_cmp node scripts/month-sim/compare.js   (SET: 레벨,등급,강화,방수준)
const { vt, api, boot, say } = require('./server');
const { Player, H, sleep, MIN } = require('./player');
const SETS = (process.env.SET || '20,epic,7,20').split(' ').map(s => s.split(','));
const TIMES = (process.env.TIMES || '10,20,30').split(',').map(Number);
const prof = { tapMs: Number(process.env.TAP || 185), dodge: 0.85, reactMs: [300, 550], failLimit: 99, home: 0 };
(async () => {
  const { db } = await boot('2026-12-23T20:00:00+09:00', require('path').join(require('os').tmpdir(), `box-compare-${process.env.PORT || 3950}.log`));
  await vt.run((async () => {
    for (const [lv, rar, en, room] of SETS) {
      const LV = Number(lv), EN = Number(en), ROOM = Number(room || lv);
      let xp = 0; for (let l = 1; l < LV; l++) xp += H.xpToNext(l);
      for (const mode of ['dungeon', 'field']) for (const minutes of TIMES) {
        const me = new Player(prof, db, () => {}); const g = await api('POST', '/auth/guest', null, {}); me.token = g.data.token; me.id = g.data.user.id;
        await db.query('UPDATE users SET hunt_xp = $2, lobby_skills = $3 WHERE id = $1', [me.id, xp, JSON.stringify({ smash: 3, whirl: 2, freeze: 1 })]);
        for (const slot of H.SLOT_KEYS) await db.query('INSERT INTO hunt_gear (user_id, slot, rarity, level, enhance, equipped) VALUES ($1,$2,$3,$4,$5,TRUE)', [me.id, slot, rar, LV, EN]);
        await me.connect(); await me.refreshQuests(); await me.openRoom(mode, ROOM);
        if (mode === 'field') me.zoneLevel = me.bestZone(ROOM);
        const t0 = Date.now(); await me.fight(t0 + minutes * MIN); await sleep(12000); const c = me.c, r = me.run || c.runs[0] || {};
        const per = k => (c[k] / minutes).toFixed(k === 'gear' ? 2 : 1).padStart(6);
        say(`Lv${LV} ${rar}+${EN} 방${ROOM} ${mode === 'field' ? `자유(${me.zoneLevel})` : '던전    '} ${minutes}분 | 분당 경험치 ${per('xp')} 상자 ${per('boxes')} 조각 ${per('shards')} 강화석 ${per('stones')} 장비 ${per('gear')} 두드림 ${per('taps')} | ${mode === 'dungeon' ? `최고 ${r.top}웨이브 실패 ${r.fails}` : ''}`);
        await me.disconnect(); vt.jump(5 * MIN);
      }
    }
  })());
  process.exit(0);
})().catch(e => { say('ERR', e.stack); process.exit(1); });
