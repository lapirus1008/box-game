// 사람처럼 플레이하는 봇 (진짜 서버 코드에 진짜 메시지 · API 를 보냄)
const { vt, api, REPO } = require('./server');
const H = require(`${REPO}/game/hunt`);
const Q = require(`${REPO}/game/quests`);
const W = 1500, HH = 1100;
const rnd = (a, b) => a + Math.random() * (b - a);
const sleep = vt.sleep;
const posAt = (m, now = Date.now()) => { if (!m.dur) return { x: m.x1, y: m.y1 }; const k = Math.min(1, Math.max(0, (now - m.t0) / m.dur)); return { x: m.x0 + (m.x1 - m.x0) * k, y: m.y0 + (m.y1 - m.y0) * k }; };
const distPx = (a, b) => Math.hypot((a.x - b.x) * W, (a.y - b.y) * HH);
const MIN = 60000;

class Player {
  constructor(profile, db, log) {
    Object.assign(this, { p: profile, db, log, token: null, ws: null, room: null, monsters: new Map(), target: null, stunUntil: 0, dangers: [], playMs: 0, connectedAt: 0,
      quests: null, level: 1, errors: {}, notices: {}, events: [], c: { waves: 0, fails: 0, kills: 0, stuns: 0, warns: 0, taps: 0, far: 0, crit: 0, runs: [], golden: 0, raid: 0, raidFail: 0, boxes: 0, shards: 0, stones: 0, xp: 0, gear: 0, autoGear: 0, enhTry: 0, enhOk: 0, act: {} },
      lvOff: 0, skillReady: {}, plaza: null, me: { motion: { x0: .5, y0: .55, x1: .5, y1: .55, t0: 0, dur: 0 }, speed: 160 } });
  }
  minutes() { return (this.playMs + (this.ws ? Date.now() - this.connectedAt : 0)) / MIN; }
  event(text) { const e = { at: Date.now(), min: Math.round(this.minutes()), text }; this.events.push(e); this.log(`${new Date(e.at + 9 * 3600e3).toISOString().slice(5, 16).replace('T', ' ')} · 누적 ${String(e.min).padStart(5)}분 · ${text}`); }
  async call(method, path, body, quiet) {
    const r = await api(method, path, this.token, body);
    if (r.status >= 400) { const k = `${r.status} ${path.split('?')[0]} ${String((r.data || {}).message || '').replace(/[\d,]+/g, 'N').slice(0, 70)}`; if (!quiet) this.errors[k] = (this.errors[k] || 0) + 1; }
    if (r.data && r.data.quests && r.data.quests.repeat) this.setQuests(r.data.quests);
    return r;
  }
  setQuests(q) { this.quests = q; }

  // ── 연결 ──
  async connect() {
    this.connectedAt = Date.now();
    this.ws = vt.connect(this.token, m => this.onMsg(m), c => { this.closed = c; });
    for (let i = 0; i < 100 && !this.plaza; i++) await sleep(20);
  }
  async disconnect() {
    if (!this.ws) return;
    if (this.room) await this.leaveRoom();
    this.playMs += Date.now() - this.connectedAt;
    this.ws.close(1000); this.ws = null; this.plaza = null; this.room = null;
    await sleep(500);
  }
  send(d) { if (this.ws && this.ws.readyState === 1) this.ws.emit('message', JSON.stringify(d)); }
  onMsg(m) {
    const now = Date.now();
    switch (m.t) {
      case 'init': this.plaza = { golden: m.golden, raid: m.raid }; this.id = m.me; this.room = null;
        { const me = m.players.find(p => p.id === m.me); if (me) { this.me.motion = { x0: me.x, y0: me.y, x1: me.x, y1: me.y, t0: now, dur: 0 }; this.me.speed = me.speed || 160; } } this.perks = m.perks; this.setGolden(m.golden); this.setRaid(m.raid); break;
      case 'perks': this.perks = m.perks; break;
      case 'gspawn': this.setGolden(m.g); break;
      case 'gmove': if (this.golden) this.moveObj(this.golden, m); break;
      case 'ghit': if (this.golden) this.golden.hp = m.hp; break;
      case 'gopen': case 'ggone': this.golden = null; break;
      case 'greward': this.c.golden++; this.c.shards += m.shards || 0; break;
      case 'rspawn': this.setRaid(m.r); break;
      case 'rmove': if (this.raid) this.moveObj(this.raid, m); break;
      case 'mmove': if (this.raid) { const x = this.raid.minions.find(v => v.id === m.id); if (x) this.moveObj(x, m); } break;
      case 'mdead': if (this.raid) this.raid.minions = this.raid.minions.filter(v => v.id !== m.id); break;
      case 'rhit': if (this.raid) this.raid.hp = m.hp; break;
      case 'rend': if (!m.success) this.c.raidFail++; this.raid = null; break;
      case 'rreward': this.c.raid++; break;
      case 'skillok': this.skillReady[m.key] = now + m.cooldownMs; break;
      case 'hinit':
        this.room = m.room; this.plaza = null; this.hunter = m.hunter; this.level = m.hunter.level; this.skills = m.skills; this.hperks = m.perks; this.range = m.range; this.skillReady = {}; this.dangers = []; this.stunUntil = 0;
        { const me = m.room.members.find(x => x.id === m.me); this.id = m.me; this.me.motion = { x0: me.x, y0: me.y, x1: me.tx, y1: me.ty, t0: now, dur: me.dur }; this.me.speed = me.speed; }
        this.monsters = new Map(m.room.monsters.map(x => [x.id, this.mon(x, now)])); this.target = null; break;
      case 'hstat': this.hunter = m.hunter; this.skills = m.skills; this.hperks = m.perks; this.me.speed = m.speed; break; // 방 안에서 장비 · 능력 · 스킬이 바뀜
      case 'hwave': this.monsters = new Map(m.monsters.map(x => [x.id, this.mon(x, now)])); this.target = null; this.dangers = []; this.room.wave = m.wave; this.waveBoss = m.boss; this.waveEnds = now + m.endsInMs; this.waveStart = now; break;
      case 'hspawn': this.monsters.set(m.monster.id, this.mon(m.monster, now)); break;
      case 'hmove': { const x = this.monsters.get(m.id); if (x) this.moveObj(x, m); break; }
      case 'hhit': { const x = this.monsters.get(m.id); if (x) x.hp = m.hp; if (m.crit) this.c.crit++; break; }
      case 'hdead': this.monsters.delete(m.id); if (this.target === m.id) this.target = null; this.c.kills++; this.c.xp += m.xp || 0; break;
      case 'hclear': this.c.waves++; this.run && (this.run.top = Math.max(this.run.top, m.wave), this.run.clears++, this.run.clearMs += now - this.waveStart); break;
      case 'hfail': this.c.fails++; if (this.run) { this.run.fails++; this.run.failAt = m.wave; } this.monsters = new Map(); break;
      case 'hreward': if (m.quests) this.setQuests(m.quests);
        this.c.boxes += m.boxes; this.c.shards += m.shards; this.c.stones += m.stones; { const f = this.c.shardFrom = this.c.shardFrom || {}, k = m.wave > 0 ? '던전' : '자유 사냥터'; f[k] = (f[k] || 0) + m.shards; f['장비 분해'] = (f['장비 분해'] || 0) + m.gear.filter(g => g.auto).reduce((a, g) => a + (g.shards || 0), 0); } this.c.gear += m.gear.length; this.c.autoGear += m.gear.filter(g => g.auto).length; this.newGear = (this.newGear || 0) + m.gear.length;
        if (m.newBest && this.run) this.run.newBest = m.best;
        if (m.level && m.level.mastery) this.mastery = m.level.mastery.level;
        if (m.level && m.level.level > this.level) { this.level = m.level.level; if (this.level % 5 === 0 || this.level <= 5) this.event(`사냥 레벨 ${this.level}`); this.lvAt = this.lvAt || {}; this.lvAt[this.level] = Math.round(this.minutes()); } break;
      case 'hwarn': { this.c.warns++; const x = this.monsters.get(m.id); if (x) Object.assign(x.motion, { x0: m.x, y0: m.y, x1: m.x, y1: m.y, t0: now, dur: 0 }); this.dangers.push({ id: m.id, x: m.x, y: m.y, r: m.radius, until: now + m.ms, seenAt: now + rnd(...this.p.reactMs), dodge: Math.random() < this.p.dodge }); break; }
      case 'hslam': { this.dangers = this.dangers.filter(d => d.id !== m.id); const s = (m.stunned || []).find(v => v.id === this.id); if (s) { this.stunUntil = now + m.ms; this.c.stuns++; this.me.motion = { x0: s.x, y0: s.y, x1: s.x, y1: s.y, t0: now, dur: 0 }; } break; }
      case 'hfreeze': for (const id of m.ids) { const x = this.monsters.get(id); if (x) { const c = posAt(x.motion, now); x.motion = { x0: c.x, y0: c.y, x1: c.x, y1: c.y, t0: now, dur: 0 }; } } break;
      case 'hskillok': this.skillReady[m.key] = now + m.cooldownMs; break;
      case 'hfar': case 'gfar': this.c.far++; break;
      case 'hclosed': this.room = null; this.roomClosed = true; break;
      case 'hnotice': case 'notice': { const k = m.text.replace(/\d+/g, 'N'); this.notices[k] = (this.notices[k] || 0) + 1; this.lastNotice = m.text; break; }
      default:
    }
  }
  mon(x, now) { return { ...x, motion: { x0: x.x, y0: x.y, x1: x.tx ?? x.x, y1: x.ty ?? x.y, t0: now, dur: x.dur || 0 } }; }
  moveObj(o, m) { const now = Date.now(); const c = posAt(o.motion, now); o.motion = { x0: c.x, y0: c.y, x1: m.x, y1: m.y, t0: now, dur: m.dur }; }
  setGolden(g) { this.golden = g ? this.mon(g, Date.now()) : null; }
  setRaid(r) { this.raid = r ? { ...this.mon(r, Date.now()), minions: r.minions.map(x => this.mon(x, Date.now())) } : null; }
  walk(x, y, type) {
    const now = Date.now(); if (now - (this.lastWalk || 0) < 125) return; this.lastWalk = now;
    x = Math.min(.95, Math.max(.05, x)); y = Math.min(.95, Math.max(.07, y));
    const c = posAt(this.me.motion, now); const dur = Math.round(distPx(c, { x, y }) / this.me.speed * 1000);
    this.me.motion = { x0: c.x, y0: c.y, x1: x, y1: y, t0: now, dur }; this.send({ t: type, x, y });
  }
  tapGap() { return Math.max(112, this.p.tapMs + rnd(-30, 30)); }

  // ── 사냥 ──
  async leaveRoom() { this.send({ t: 'hleave' }); for (let i = 0; i < 100 && !this.plaza; i++) await sleep(20); this.room = null; this.endRun(); await sleep(400); }
  endRun() { if (this.run) { this.run.min = Math.round((Date.now() - this.run.t0) / MIN * 10) / 10; this.c.runs.push(this.run); this.run = null; } }
  async openRoom(mode, level) {
    if (this.room && this.room.mode === mode && this.room.level === level) return true;
    if (this.room) await this.leaveRoom();
    level = Math.max(1, Math.min(level, this.level + 2, 50));
    this.roomClosed = false;
    for (let k = 0; k < 4 && !this.room; k++) { this.send({ t: 'hcreate', level, mode, floor: 999 }); for (let i = 0; i < 25 && !this.room; i++) await sleep(20); if (!this.room) await sleep(4000); }
    if (!this.room) return false;
    this.run = { mode, level, t0: Date.now(), top: 0, clears: 0, clearMs: 0, fails: 0, myLevel: this.level };
    return true;
  }
  useSkill(key, mid) { this.send({ t: 'hskill', key, mid }); }
  // 방 안에서 싸우기. stop() 이 참이면 멈춤
  async fight(until, stop = () => false) {
    while (Date.now() < until && this.room && !stop()) {
      const now = Date.now();
      if (now < this.stunUntil) { await sleep(this.stunUntil - now + rnd(60, 200)); continue; }
      const me = posAt(this.me.motion, now);
      this.dangers = this.dangers.filter(d => d.until > now);
      const danger = this.dangers.find(d => d.dodge && now >= d.seenAt && distPx(me, d) <= d.r + 15);
      if (danger) {
        const sk = this.skills.freeze;
        if (sk.lv > 0 && now >= (this.skillReady.freeze || 0) && distPx(me, danger) < sk.radiusPx) this.useSkill('freeze');
        else { const dx = (me.x - danger.x) * W || 1, dy = (me.y - danger.y) * HH, L = Math.hypot(dx, dy) || 1; this.walk(danger.x + dx / L * (danger.r + 45) / W, danger.y + dy / L * (danger.r + 45) / HH, 'hwalk'); }
      }
      let m = this.target && this.monsters.get(this.target);
      if (!m) {
        let list = [...this.monsters.values()];
        if (this.room.mode === 'field' && this.zoneLevel) { const z = list.filter(x => x.level === this.zoneLevel); if (z.length) list = z; }
        if (this.prefer) { const z = list.filter(x => x.kind === this.prefer); if (z.length) list = z; }
        if (!list.length) { await sleep(150); continue; }
        m = list.reduce((a, b) => (distPx(me, posAt(a.motion, now)) <= distPx(me, posAt(b.motion, now)) ? a : b));
        this.target = m.id; await sleep(rnd(120, 320)); continue; // 다음 대상을 고르는 시간
      }
      const mp = posAt(m.motion, now), d = distPx(me, mp);
      const reach = this.range.hitPx + (this.hperks.rangePx || 0) + (m.kind === 'boss' ? this.range.bossBonusPx : 0);
      if (d > reach - 25 && !danger) { const k = Math.max(0, d - (reach - 60)) / d; this.walk(me.x + (mp.x - me.x) * k, me.y + (mp.y - me.y) * k, 'hwalk'); }
      if (d > reach + 8) { await sleep(130); continue; }
      const dmg = this.hunter.tapDmg || H.tapDamage(this.level, this.hunter.weaponAtk);
      const near = [...this.monsters.values()].filter(x => distPx(me, posAt(x.motion, now)) <= this.skills.whirl.radiusPx).length;
      if (this.skills.whirl.lv > 0 && now >= (this.skillReady.whirl || 0) && (near >= 2 || m.kind === 'boss')) { this.useSkill('whirl'); await sleep(rnd(120, 200)); continue; }
      if (now >= (this.skillReady.smash || 0) && m.hp > dmg * 2.5) { this.useSkill('smash', m.id); await sleep(rnd(120, 200)); continue; }
      this.send({ t: 'htap', mid: m.id }); this.c.taps++;
      await sleep(this.tapGap());
    }
  }
  act(name, ms) { this.c.act[name] = (this.c.act[name] || 0) + ms; }
  async dungeon(minutes, level, stop) {
    const t0 = Date.now(), until = t0 + minutes * MIN;
    if (!await this.openRoom('dungeon', level)) { this.event(`던전을 열지 못함: ${this.lastNotice}`); await sleep(5000); return; }
    let fails0 = this.c.fails, lastGear = Date.now();
    await this.fight(until, () => {
      if (stop && stop()) return true;
      if (this.c.fails - fails0 >= this.p.failLimit) return true;
      if (Date.now() - lastGear > 4 * MIN) return true;
      return false;
    });
    const gave = this.c.fails - fails0 >= this.p.failLimit;
    if (gave && this.room) { // 같은 층에서 여러 번 막힘 → 나와서 정비. 다음에는 방 수준을 조절
      const top = this.run ? this.run.top : 0;
      if (top < 10) this.lvOff = Math.max(-6, this.lvOff - 1); else if (top >= 25) this.lvOff = Math.min(2, this.lvOff + 1);
      await this.leaveRoom();
    }
    this.act('던전', Date.now() - t0);
  }
  bestZone(level) { // 보통 몬스터를 5초 안에 잡을 수 있는 가장 높은 구역
    const dps = Math.max((this.hunter && this.hunter.tapDmg) || 0, H.tapDamage(this.level, this.gearAtk || 10)) * 1000 / this.p.tapMs;
    let z = level; for (const a of [2, 4]) if (H.monsterHp(Math.min(50, level + a), 'normal', 1) / dps < 5) z = Math.min(50, level + a); return z;
  }
  async field(minutes, level, stop, prefer) {
    const t0 = Date.now();
    if (!await this.openRoom('field', level)) { await sleep(5000); return; }
    this.zoneLevel = this.bestZone(this.room.level); this.prefer = prefer || null;
    const until = t0 + minutes * MIN, lastGear = Date.now();
    await this.fight(until, () => (stop && stop()) || Date.now() - lastGear > 4 * MIN);
    this.prefer = null; this.act('자유 사냥터', Date.now() - t0);
  }
  // 광장에서 황금 상자 · 레이드 기다리기
  async plazaWait(minutes, stop) {
    if (this.room) await this.leaveRoom();
    const t0 = Date.now(), until = t0 + minutes * MIN;
    while (Date.now() < until && !(stop && stop())) {
      const now = Date.now(), me = posAt(this.me.motion, now);
      const hit = (o, reach, tap) => { const p = posAt(o.motion, now), d = distPx(me, p); if (d > reach - 30) this.walk(p.x, p.y, 'move'); if (d < reach) { this.send(tap); return true; } return false; };
      if (this.raid) {
        const mn = this.raid.minions.length ? this.raid.minions.reduce((a, b) => (distPx(me, posAt(a.motion, now)) < distPx(me, posAt(b.motion, now)) ? a : b)) : null;
        const rp = 140 + (this.perks.rangePx || 0);
        if (now >= (this.skillReady.whirl || 0) && this.perks.skills.whirl.lv > 0) this.send({ t: 'skill', key: 'whirl' });
        if (now >= (this.skillReady.smash || 0)) this.send({ t: 'skill', key: 'smash' });
        if (!this.raid) continue;
        if (mn && this.raid.minions.includes(mn) && distPx(me, posAt(mn.motion, now)) < rp) hit(mn, rp, { t: 'mtap', id: mn.id }); else hit(this.raid, rp + 50, { t: 'rtap' });
        await sleep(Math.max(155, this.p.tapMs)); continue;
      }
      if (this.golden) { hit(this.golden, 140 + (this.perks.rangePx || 0), { t: 'gtap' }); await sleep(this.tapGap()); continue; }
      await sleep(500);
    }
    this.act('광장', Date.now() - t0);
  }

  // ── 장비 ──
  async gearUp(limit = 80) {
    const t0 = Date.now(); this.newGear = 0;
    let g = (await this.call('GET', '/gear')).data; if (!g.gear) return;
    this.mats = g.materials.points; this.stones = g.stones;
    let changed = false;
    // 사람처럼: 지금 더 센 것은 바로 끼고, 지금은 약해도 끝까지 키우면 더 센 것(전설 · 신화 · 높은 레벨)은 남겨서 따로 키움
    const pot = x => H.gearStat(x.slot, x.level, x.rarity, H.GEAR_ENHANCE_MAX);
    const project = {};
    for (const slot of H.SLOT_KEYS) {
      const list = g.gear.filter(x => x.slot === slot);
      let cur = list.find(x => x.equipped);
      const up = list.filter(x => !x.equipped && (!cur || (x.stat > cur.stat && pot(x) >= pot(cur) * 0.9))).sort((x, y) => pot(y) - pot(x))[0];
      if (up) {
        g = (await this.call('POST', '/gear/equip', { id: up.id })).data; changed = true; await sleep(700);
        if (slot === 'weapon') this.event(`무기 교체 → Lv${up.level} ${up.rarity} 공격력 ${up.stat}${cur ? ` (전 Lv${cur.level} ${cur.rarity} +${cur.enhance} ${cur.stat})` : ''}`);
        cur = up;
      }
      const cand = cur && cur.enhance >= 8 && list.filter(x => x.id !== cur.id && pot(x) > pot(cur) * 1.08).sort((x, y) => pot(y) - pot(x) || y.enhance - x.enhance)[0];
      if (cand) project[slot] = cand.id;
    }
    for (const x of g.gear.filter(v => !v.equipped && !Object.values(project).includes(v.id))) { const r = await this.call('POST', '/gear/dismantle', { id: x.id }); if (r.status === 200) { g = r.data; const f = this.c.shardFrom = this.c.shardFrom || {}; const n = H.dismantleShards(x.level, x.rarity); f.dis = (f.dis || 0) + n; this.c.shards += n; } await sleep(this.p.bulk ? 5 : 350); }
    // 키우는 중인 장비: 지금 낀 것을 넘을 때까지 강화하고 갈아탐
    let m0 = 0;
    for (const slot of ['weapon', 'charm', 'boots', 'gloves']) {
      if (!project[slot]) continue;
      for (;;) {
        const it = g.gear.find(x => x.id === project[slot]), cur = g.gear.find(x => x.slot === slot && x.equipped);
        if (!it) break;
        if (!cur || it.stat > cur.stat) { g = (await this.call('POST', '/gear/equip', { id: it.id })).data; changed = true; this.event(`키운 장비로 갈아탐 → ${slot} Lv${it.level} ${it.rarity} +${it.enhance} ${it.stat} (전 Lv${cur ? cur.level : 0} ${cur ? cur.rarity : ''} +${cur ? cur.enhance : 0} ${cur ? cur.stat : 0})`); await sleep(700); break; }
        if (!it.enhanceCost || g.stones < it.enhanceCost.stones || g.materials.points < it.enhanceCost.mats || m0++ > limit) break;
        const r = await this.call('POST', '/gear/enhance', { id: it.id }); if (r.status !== 200) break;
        g = r.data; this.c.enhTry++; if (g.success) this.c.enhOk++; await sleep(900);
      }
    }
    // 강화: 무기 +7 → 나머지 +5 → 무기 +10 → 나머지 +8 → 무기 +15 → 나머지 +10
    const plan = [['weapon', 7], ['charm', 5], ['boots', 5], ['gloves', 5], ['weapon', 10], ['charm', 8], ['boots', 8], ['gloves', 8], ['weapon', 12], ['charm', 10], ['boots', 10], ['gloves', 10], ['weapon', 15], ['charm', 15], ['boots', 15], ['gloves', 15]];
    let n = 0; this.enhBlocked = null;
    outer: for (const [slot, to] of plan) {
      for (;;) {
        const it = g.gear.find(x => x.equipped && x.slot === slot);
        if (!it || it.enhance >= to || !it.enhanceCost) break;
        if (g.stones < it.enhanceCost.stones) { this.enhBlocked = 'stones'; break outer; }
        if (g.materials.points < it.enhanceCost.mats) { this.enhBlocked = 'mats'; break outer; }
        if (n++ >= limit) break outer;
        const r = await this.call('POST', '/gear/enhance', { id: it.id }); if (r.status !== 200) break outer;
        g = r.data; this.c.enhTry++; if (g.success) { this.c.enhOk++; changed = true; if (slot === 'weapon' && [5, 7, 10, 12, 15].includes(g.enhance)) this.event(`무기 +${g.enhance} (Lv${it.level} ${it.rarity})`); }
        await sleep(900);
      }
    }
    if (g.extra) g = await this.rollExtra(g);
    const w = g.gear.find(x => x.equipped && x.slot === 'weapon'); this.gearAtk = w ? w.stat : 10; this.weapon = w; this.gear = g.gear.filter(x => x.equipped); this.stones = g.stones; this.mats = g.materials.points;
    this.act('장비', Date.now() - t0);
  }
  // 추가 능력 (레벨 40부터): 빈 줄은 뽑기만 하면 오르므로 바로, 다시 뽑기는 강화할 것이 없거나 재료에 막혔을 때 남는 강화석으로 (낮은 등급 줄부터, 같으면 싼 줄부터)
  async rollExtra(g, limit = 60) {
    for (let n = 0; n < limit; n++) {
      const lines = Object.entries(g.extra.slots).flatMap(([slot, list]) => list.map((l, line) => ({ ...l, slot, line }))).filter(l => l.open && !l.done && l.cost <= g.stones)
        .filter(l => !l.step || this.enhBlocked !== 'stones').sort((a, b) => a.step - b.step || a.cost - b.cost);
      if (!lines.length) break;
      const l = lines[0], r = await this.call('POST', '/gear/extra', { slot: l.slot, line: l.line, times: l.step ? 10 : 1 }); if (r.status !== 200) break;
      g = r.data; this.c.rolls = (this.c.rolls || 0) + g.rolls.length; this.c.rollStones = (this.c.rollStones || 0) + g.used;
      if (g.up && g.extra.slots[l.slot][l.line].done) this.event(`추가 능력 신화: ${l.name} ${l.best}`);
      await sleep(1200);
    }
    return g;
  }
  async learnSkills() {
    let s = (await this.call('GET', '/skills')).data; if (!s.points) return;
    const order = ['whirl', 'smash', 'smash', 'freeze', 'smash', 'smash', 'whirl', 'whirl', 'haste', 'whirl', 'whirl', 'freeze', 'freeze', 'haste', 'haste', 'haste', 'freeze', 'haste', 'freeze'];
    while (s.points.free > 0) {
      const of = k => s.skills.find(x => x.key === k); const want = { smash: 1, whirl: 0, freeze: 0, haste: 0 }; let pick = null;
      for (const k of order) { want[k]++; if (of(k).level < want[k]) { pick = k; break; } }
      pick = pick || ['whirl', 'smash', 'freeze', 'haste'].find(k => of(k).level < of(k).max); // 6단계부터는 하나씩 10단계까지
      if (!pick || (of(pick).cost || 1) > s.points.free) break;
      const r = await this.call('POST', '/skills/learn', { key: pick }); if (r.status !== 200) break; s = r.data; if (of(pick).level === 10) this.event(`${of(pick).name} 10단계`); await sleep(500);
    }
    // 숙련 포인트: 공격력 두 번에 사냥 보상 한 번
    while (s.mastery && s.mastery.free > 0) {
      const used = Object.fromEntries(s.mastery.perks.map(x => [x.key, x.used]));
      const r = await this.call('POST', '/skills/mastery', { key: used.reward * 2 < used.atk && used.reward < 50 ? 'reward' : 'atk' }); if (r.status !== 200) break; s = r.data; await sleep(500);
    }
    this.skillState = s;
  }

  // ── 퀘스트 ──
  async claimQuests() {
    for (let i = 0; i < 40; i++) {
      const q = this.quests; if (!q) return;
      const c = [q.main, q.final.main, ...q.repeat, ...q.sub, q.final.sub].find(x => x && x.claimable);
      if (!c) return;
      const r = await this.call('POST', '/quests/claim', { type: c.type, key: c.key });
      if (r.status !== 200) { await this.call('GET', '/quests'); return; }
      this.c.boxes += c.reward.boxes || 0; this.c.shards += c.reward.shards || 0; { const f = this.c.shardFrom = this.c.shardFrom || {}; f['퀘스트'] = (f['퀘스트'] || 0) + (c.reward.shards || 0); } this.c.stones += c.reward.stones || 0;
      if (c.type === 'main') { this.mainAt = this.mainAt || []; this.mainAt.push({ ch: c.chapter.no, step: c.step, text: c.text, min: Math.round(this.minutes()), at: Date.now() }); if (c.step === c.total) this.event(`${c.chapter.no}장 "${c.chapter.title}" 끝`); }
      if (c.type === 'final') this.event(`완주 보상: ${c.text}`);
      if (c.type === 'sub' && r.data.quests && r.data.quests.sub.every(x => x.done)) this.event('서브 퀘스트 모두 끝');
      if (r.data.gear) this.newGear = (this.newGear || 0) + 1;
      this.c.act['퀘스트 받기'] = (this.c.act['퀘스트 받기'] || 0) + 1500; await sleep(1500);
    }
  }
  async refreshQuests() { const r = await this.call('GET', '/quests'); if (r.data.rankReward) { const c = await this.call('POST', '/hunt-rank/claim'); this.event(`지난주 랭킹 ${r.data.rankReward.rank}위 · ${r.data.rankReward.score}점 보상`); } }
}
module.exports = { Player, H, Q, sleep, rnd, MIN, posAt, distPx };
