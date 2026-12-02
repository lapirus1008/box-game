// scripts/retention-report.js
// 재미 지표(잔존율): 가입한 사람이 며칠 뒤에도 들어오는지, 어디까지 해 봤는지.
// 개인정보(이메일·닉네임)는 읽지도 출력하지도 않습니다. 숫자만 냅니다.
// 실행: DATABASE_URL=… node scripts/retention-report.js   (DB_SSL=0 이면 SSL 끔)
//   주간 백업 워크플로가 매주 실행 기록에 이 표를 남깁니다.
//
// 기준: "N일 잔존" = 가입하고 N일 이상 지난 사람 중, 마지막 접속이 가입 후 N일 이후인 비율
//   (마지막 접속 시각만 있으므로 "그날 접속"이 아니라 "N일 뒤에도 돌아온 적 있음"에 가까운 값입니다)
// 연 상자 수는 누적 기록(lifetime_stats.boxes)이 생기기 전 계정도 있어서, 지금 가진 아이템 수와 큰 쪽을 씁니다(합성·환생으로 줄어 덜 셀 수 있음)

const { Pool } = require('pg');

const pct = (a, b) => (b ? `${Math.round(a / b * 100)}%` : '-');

async function main() {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: process.env.DB_SSL === '0' ? false : { rejectUnauthorized: false } });
  // users.created_at 은 운영 DB에서 text라 변환 (못 읽으면 제외)
  const rows = (await pool.query(`
    WITH u AS (
      SELECT id, COALESCE(is_guest, FALSE) AS guest,
             CASE WHEN created_at::text ~ '^\\d{4}-\\d{2}-\\d{2}' THEN created_at::text::timestamptz END AS joined
      FROM users
    ), c AS (
      SELECT user_id::text AS uid,
             MAX(last_active_at) AS last_active,
             SUM(COALESCE((lifetime_stats->>'boxes')::bigint, 0)) AS boxes,
             SUM(COALESCE((lifetime_stats->>'legendary')::bigint, 0)) AS legendary,
             SUM(COALESCE((lifetime_stats->>'mythic')::bigint, 0)) AS mythic,
             MAX(rebirth_count) AS rebirths
      FROM box_claims GROUP BY user_id::text
    ), it AS (
      SELECT user_id::text AS uid, SUM(count) AS items FROM user_items GROUP BY user_id::text
    ), d AS (
      SELECT user_id::text AS uid, COUNT(*) AS codex FROM user_discoveries WHERE mode = 'collection' GROUP BY user_id::text
    )
    SELECT u.id, u.guest, u.joined, c.last_active, GREATEST(COALESCE(c.boxes, 0), COALESCE(it.items, 0)) AS boxes, c.legendary, c.mythic, c.rebirths, COALESCE(d.codex, 0) AS codex
    FROM u LEFT JOIN c ON c.uid = u.id::text LEFT JOIN it ON it.uid = u.id::text LEFT JOIN d ON d.uid = u.id::text
    WHERE u.joined IS NOT NULL`)).rows;
  await pool.end();

  const now = Date.now();
  const DAY = 86400000;
  const n = rows.length;
  console.log(`가입 ${n}명 (손님 ${rows.filter(r => r.guest).length} · 계정 ${rows.filter(r => !r.guest).length})`);
  console.log(`최근 접속: 24시간 ${rows.filter(r => r.last_active && now - r.last_active < DAY).length}명 · 7일 ${rows.filter(r => r.last_active && now - r.last_active < 7 * DAY).length}명`);

  console.log('\n잔존율 (가입 N일 뒤에도 돌아온 비율)');
  for (const d of [1, 3, 7, 14]) {
    const eligible = rows.filter(r => now - r.joined >= d * DAY);
    const back = eligible.filter(r => r.last_active && r.last_active - r.joined >= d * DAY);
    console.log(`  ${String(d).padStart(2)}일: ${pct(back.length, eligible.length)} (${back.length}/${eligible.length})`);
  }

  console.log('\n주별 가입 · 7일 잔존');
  const weeks = new Map();
  for (const r of rows) {
    const k = new Date(r.joined.getTime() + 9 * 3600000 - ((new Date(r.joined.getTime() + 9 * 3600000).getUTCDay() + 6) % 7) * DAY).toISOString().slice(0, 10);
    if (!weeks.has(k)) weeks.set(k, []);
    weeks.get(k).push(r);
  }
  for (const [k, list] of [...weeks].sort().slice(-6)) {
    const eligible = list.filter(r => now - r.joined >= 7 * DAY);
    const back = eligible.filter(r => r.last_active && r.last_active - r.joined >= 7 * DAY);
    console.log(`  ${k} 주: 가입 ${list.length}명 · 7일 잔존 ${eligible.length ? pct(back.length, eligible.length) : '아직'}`);
  }

  console.log('\n어디까지 해 봤나 (가입한 사람 중)');
  const reach = (label, f) => console.log(`  ${label}: ${pct(rows.filter(f).length, n)}`);
  reach('상자 10개 이상 열기', r => Number(r.boxes) >= 10);
  reach('상자 100개 이상', r => Number(r.boxes) >= 100);
  reach('첫 전설', r => Number(r.legendary) >= 1);
  reach('첫 신화', r => Number(r.mythic) >= 1);
  reach('첫 환생(기록모드)', r => Number(r.rebirths) >= 1);
  reach('신화 도감 10종+', r => Number(r.codex) >= 10);
  const quit = rows.filter(r => Number(r.boxes) < 10 && now - (r.last_active || r.joined) > DAY).length;
  console.log(`  상자 10개도 안 열고 하루 넘게 안 들어온 사람: ${pct(quit, n)} (${quit}명) ← 첫 화면·튜토리얼 이탈`);
}

main().catch(e => { console.error(e.message); process.exit(1); });
