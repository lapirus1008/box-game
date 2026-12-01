// scripts/economy-report.js
// 경제 밸런스 점검: 세이브마다 서버와 같은 공식으로 분당 수입을 계산하고,
// 다음 업그레이드·연구 가격, 황금 상자·레이드·출석 보상이 "몇 분 수입"에 해당하는지 표로 보여 줍니다.
// 개인정보(이메일·닉네임)는 읽지도 출력하지도 않습니다. 사용자 번호만 씁니다.
// 실행: DATABASE_URL=… node scripts/economy-report.js   (DB_SSL=0 이면 SSL 끔)
//   주간 백업 워크플로가 매주 실행 기록에 이 표를 남깁니다.

const { Pool } = require('pg');
const { UPGRADES, INCOME_PER_MINUTE_BY_RARITY } = require('../game/config');
const { getUpgradeCost, getBoxPrice } = require('../game/logic');
const { computeIncome } = require('../game/store');
const { getDailyRule } = require('../game/logic');
const { getCollectionBonus } = require('../game/collection');
const { transcendEffects, enhanceLevel } = require('../game/transcend');
const { getDay } = require('../game/season');

const LOBBY = { goldenMinutes: 15, goldenMin: 3000, raidMinutes: 20, raidMin: 5000 }; // lib/lobby.js와 같게
const HOME_GOLDEN = { minutes: 30, min: 3000 };                                      // config GOLDEN_GOLD_*

function fmt(n) {
  if (!Number.isFinite(n)) return '-';
  const a = Math.abs(n);
  if (a >= 1e12) return `${(n / 1e12).toFixed(1)}조`;
  if (a >= 1e8) return `${(n / 1e8).toFixed(1)}억`;
  if (a >= 1e4) return `${(n / 1e4).toFixed(1)}만`;
  return String(Math.round(n));
}
function minutes(cost, perMin) {
  if (!perMin) return '-';
  const m = cost / perMin;
  if (m >= 60 * 24) return `${(m / 60 / 24).toFixed(1)}일`;
  if (m >= 60) return `${(m / 60).toFixed(1)}시간`;
  return `${m.toFixed(1)}분`;
}

async function main() {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: process.env.DB_SSL === '0' ? false : { rejectUnauthorized: false } });
  const claims = (await pool.query('SELECT * FROM box_claims ORDER BY user_id::text, mode')).rows;
  const items = (await pool.query('SELECT user_id::text AS uid, mode, item_key, count FROM user_items WHERE count > 0')).rows;
  const codexRows = (await pool.query("SELECT user_id::text AS uid, item_key FROM user_discoveries WHERE mode = 'collection'")).rows;
  const codexOf = new Map();
  for (const r of codexRows) { if (!codexOf.has(r.uid)) codexOf.set(r.uid, new Set()); codexOf.get(r.uid).add(r.item_key); }
  const transcends = new Map((await pool.query('SELECT id::text AS uid, transcend_count FROM users')).rows.map(r => [r.uid, Number(r.transcend_count) || 0]));
  const owned = new Map();
  for (const r of items) {
    const k = `${r.uid}:${r.mode}`;
    if (!owned.has(k)) owned.set(k, {});
    owned.get(k)[r.item_key] = Number(r.count);
  }

  const rows = [];
  for (const c of claims) {
    const uid = String(c.user_id);
    // game/store.js settle과 같은 순서로 능력치를 붙입니다 (오늘의 규칙 · 도감 세트·각성 · 강화·초월)
    c.transcend_count = c.mode === 'collection' ? (transcends.get(uid) || 0) : 0;
    c.season_rule = getDailyRule(getDay());
    const codex = codexOf.get(uid) || new Set();
    c.collection_bonus = c.mode === 'collection' ? getCollectionBonus(codex, c.mythic_awaken).effects : null;
    if (c.collection_bonus) {
      for (const [type, value] of Object.entries(transcendEffects(enhanceLevel(c), c.transcend_count))) {
        c.collection_bonus[type] = (c.collection_bonus[type] || 0) + value;
      }
    }
    let income;
    try { income = computeIncome(owned.get(`${uid}:${c.mode}`) || {}, c); } catch (e) { continue; }
    const perMin = income.perMinuteIncome;
    const next = {};
    for (const u of UPGRADES) {
      const level = Number(c[u.column]) || 0;
      next[u.key] = level >= u.maxLevel ? null : getUpgradeCost(u, level);
    }
    rows.push({ uid, mode: c.mode, perMin, gold: Number(c.total_treasure), next, research: Number(c.upgrade_research) || 0, enhance: Number(c.box_enhance) || 0, shards: Number(c.mythic_shards) || 0 });
  }
  rows.sort((a, b) => b.perMin - a.perMin);

  console.log(`세이브 ${rows.length}개 (분당 수입 높은 순)\n`);
  console.log('사용자 | 모드 | 분당 수입 | 보유 골드 | 상자 1개 | 다음 수입강화 | 다음 연구 | 연구Lv | 강화 | 조각');
  for (const r of rows.slice(0, 15)) {
    console.log([
      `#${r.uid}`, r.mode === 'collection' ? '수집' : '기록', fmt(r.perMin), fmt(r.gold),
      minutes(getBoxPrice(r.perMin, 0), r.perMin),
      r.next.income == null ? 'MAX' : minutes(r.next.income, r.perMin),
      r.mode !== 'collection' ? '-' : (r.next.research == null ? 'MAX' : minutes(r.next.research, r.perMin)),
      r.research, `+${r.enhance}`, r.shards,
    ].join(' | '));
  }

  console.log('\n보상이 "몇 분 수입"인지 (최소 보장 금액 때문에 수입이 낮으면 더 큼)');
  console.log('사용자 | 홈 황금 상자 | 광장 황금 상자 | 레이드(1인) | 출석 1일차');
  for (const r of rows.slice(0, 10)) {
    const g = Math.max(HOME_GOLDEN.min, r.perMin * HOME_GOLDEN.minutes);
    const lg = Math.max(LOBBY.goldenMin, r.perMin * LOBBY.goldenMinutes);
    const raid = Math.max(LOBBY.raidMin, r.perMin * LOBBY.raidMinutes);
    const att = Math.max(3000, r.perMin * 30);
    console.log([`#${r.uid}`, minutes(g, r.perMin), minutes(lg, r.perMin), minutes(raid, r.perMin), minutes(att, r.perMin)].join(' | '));
  }
  console.log(`\n참고: 아이템 분당 수입 ${JSON.stringify(INCOME_PER_MINUTE_BY_RARITY)}`);
  await pool.end();
}

main().catch(e => { console.error(e.message); process.exit(1); });
