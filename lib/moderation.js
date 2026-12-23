// lib/moderation.js
// 채팅·방명록 운영: 욕설 감지 기록 → 기준을 넘으면 운영자에게 메일(추천 제재 + 처리 버튼) → 운영자가 누르면 채팅 제한.
// - 유저가 화면에서 "욕설 가리기"를 꺼도 감지·기록은 그대로 합니다(보는 사람 설정일 뿐).
// - 운영자 메일 주소는 Render 환경변수 ADMIN_EMAIL (저장소에 적지 않음). 없으면 로그([MODERATION])로만 남김.
// - 처리 버튼은 JWT_SECRET으로 서명한 7일짜리 주소. 누르면 확인 화면이 뜨고, 한 번 더 눌러야 적용됩니다
//   (메일 앱이 링크를 미리 열어 보는 것만으로 제재가 걸리지 않게).

const jwt = require('jsonwebtoken');
// DB는 처음 쓸 때 불러옵니다 (계산 시험에서 recommend만 쓸 때 DB에 접속하지 않게)
const db = { query: (...args) => require('../db').query(...args) };
const Profanity = require('../public/profanity.js');
const mail = require('./mail');

// 제재 단계 (추천과 처리 버튼에 같이 씀)
const LEVELS = [
  { level: 0, name: '해제 · 조치 없음', days: 0 },
  { level: 1, name: '주의 (지켜봄)', days: 0 },
  { level: 2, name: '채팅 1일 제한', days: 1 },
  { level: 3, name: '채팅 7일 제한', days: 7 },
  { level: 4, name: '채팅 영구 제한', days: null },
];
const ALERT_FROM_LEVEL = 2;          // 추천이 이 단계 이상이면 운영자에게 알림
const ALERT_GAP_HOURS = 24;          // 같은 사람은 하루 한 번 (추천 단계가 오르면 바로 다시)
const ALERTS_PER_DAY = 30;           // 메일 서비스 무료 한도(하루 300통) 보호
const KEEP_DAYS = 30;
const APP_ORIGIN = process.env.PUBLIC_API_ORIGIN || 'https://box-game-6y1g.onrender.com';

// -------------------------------
// 감지 기록
// -------------------------------
async function recordMessage(userId, source, message) {
  const level = Profanity.maxLevel(message);
  if (level === 0) return 0;
  await db.query('INSERT INTO moderation_events (user_id, source, message, level) VALUES ($1, $2, $3, $4)', [userId, source, String(message).slice(0, 300), level]);
  if (Math.random() < 0.05) {
    db.query(`DELETE FROM moderation_events WHERE created_at < NOW() - ($1 || ' days')::interval`, [String(KEEP_DAYS)]).catch(() => {});
  }
  console.warn(`[MODERATION] 욕설 감지 user=${userId} ${source} 단계=${level}`);
  review(userId).catch(err => console.error('[MODERATION] 검토 실패', err.message));
  return level;
}

// -------------------------------
// 판단 · 추천
// -------------------------------
// 믿을 만한 신고자: 계정을 만든 지 하루가 지난 사람.
// 손님 계정을 새로 여러 개 만들어 신고하면 아무나 채팅을 막거나 글을 숨길 수 있었습니다. (2026-12-23)
// 자동 제한(광장 채팅 막기 · 방명록 숨기기)은 이 신고만 셉니다. 새 계정의 신고도 저장하고 운영자 판단에는 낮게 넣습니다.
const trustedReporter = (alias) => `${alias}.created_at::timestamptz < NOW() - INTERVAL '1 day'`;

async function stats(userId) {
  // 신고 = 광장 · 사냥방 신고(user_reports) + 방명록 글 신고(guestbook_reports)
  const r = await db.query(
    `WITH raw_reports AS (
       SELECT reporter_id AS reporter, created_at AS at FROM user_reports WHERE target_id = $1
       UNION ALL
       SELECT gr.user_id, gr.created_at FROM guestbook_reports gr JOIN guestbook_entries g ON g.id = gr.entry_id WHERE g.user_id = $1
     ), all_reports AS (
       SELECT r.reporter, r.at FROM raw_reports r JOIN users u ON u.id = r.reporter WHERE ${trustedReporter('u')}
     )
     SELECT
       (SELECT COALESCE(SUM(level), 0) FROM moderation_events WHERE user_id = $1 AND created_at > NOW() - INTERVAL '24 hours') AS score_day,
       (SELECT COUNT(*) FROM moderation_events WHERE user_id = $1 AND created_at > NOW() - INTERVAL '7 days') AS hits_week,
       (SELECT COUNT(*) FROM moderation_events WHERE user_id = $1 AND level >= 3 AND created_at > NOW() - INTERVAL '7 days') AS severe_week,
       (SELECT COUNT(DISTINCT reporter) FROM all_reports WHERE at > NOW() - INTERVAL '24 hours') AS reporters_day,
       (SELECT COUNT(DISTINCT reporter) FROM all_reports WHERE at > NOW() - INTERVAL '7 days') AS reporters_week,
       (SELECT COUNT(DISTINCT reporter) FROM raw_reports WHERE at > NOW() - INTERVAL '7 days' AND reporter NOT IN (SELECT reporter FROM all_reports)) AS new_reporters_week,
       (SELECT COUNT(*) FROM user_sanctions WHERE user_id = $1 AND level >= 2) AS past_sanctions`,
    [userId]
  );
  const s = r.rows[0];
  return Object.fromEntries(Object.entries(s).map(([k, v]) => [k, Number(v)]));
}

// 점수: 하루 욕설 단계 합 + 일주일 신고자 ×2 + 새 계정 신고자 ×1(최대 3) + 심한 표현 ×2 + 지난 제재 ×3
function recommend(s) {
  const fresh = Math.min(3, s.new_reporters_week || 0);
  const score = s.score_day + s.reporters_week * 2 + fresh + s.severe_week * 2 + s.past_sanctions * 3;
  let level = 0;
  if (score >= 3) level = 1;
  if (score >= 6) level = 2;
  if (score >= 12 || (s.severe_week >= 3)) level = 3;
  if (score >= 24 || (s.past_sanctions >= 2 && score >= 10)) level = 4;
  const reasons = [];
  if (s.score_day) reasons.push(`최근 24시간 욕설 점수 ${s.score_day}`);
  if (s.severe_week) reasons.push(`최근 7일 심한 표현 ${s.severe_week}번`);
  if (s.reporters_week) reasons.push(`최근 7일 신고한 사람 ${s.reporters_week}명`);
  if (fresh) reasons.push(`만든 지 하루가 안 된 계정의 신고 ${s.new_reporters_week}명 (낮게 계산)`);
  if (s.past_sanctions) reasons.push(`지난 제재 ${s.past_sanctions}번`);
  return { level, score, reasons };
}

// 감지·신고가 생길 때마다 부릅니다. 기준을 넘으면 운영자 알림
async function review(userId) {
  const s = await stats(userId);
  const rec = recommend(s);
  if (rec.level < ALERT_FROM_LEVEL) return rec;
  const active = await activeSanction(userId);
  if (active && (active.level >= rec.level || active.level === 4)) return rec; // 이미 그 이상 제재 중

  const last = await db.query('SELECT level, sent_at FROM moderation_alerts WHERE user_id = $1', [userId]);
  const prev = last.rows[0];
  const recent = prev && Date.now() - new Date(prev.sent_at).getTime() < ALERT_GAP_HOURS * 3600 * 1000;
  if (recent && rec.level <= prev.level) return rec;
  const today = await db.query("SELECT COUNT(*) AS n FROM moderation_alerts WHERE sent_at > NOW() - INTERVAL '24 hours'");
  if (Number(today.rows[0].n) >= ALERTS_PER_DAY) { console.warn(`[MODERATION] 오늘 알림 한도 초과 user=${userId}`); return rec; }

  await db.query(
    `INSERT INTO moderation_alerts (user_id, level, sent_at) VALUES ($1, $2, NOW())
     ON CONFLICT (user_id) DO UPDATE SET level = EXCLUDED.level, sent_at = NOW()`,
    [userId, rec.level]
  );
  await notifyAdmin(userId, s, rec);
  return rec;
}

// -------------------------------
// 운영자 알림
// -------------------------------
function actionToken(userId, level) {
  return jwt.sign({ purpose: 'moderate', uid: userId, level }, process.env.JWT_SECRET, { algorithm: 'HS256', expiresIn: '7d' });
}
function actionUrl(userId, level) {
  return `${APP_ORIGIN}/api/admin/moderate?t=${encodeURIComponent(actionToken(userId, level))}`;
}
function esc(s) {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

async function notifyAdmin(userId, s, rec) {
  const user = (await db.query('SELECT nickname FROM users WHERE id = $1', [userId])).rows[0] || {};
  const events = (await db.query(
    `SELECT source, message, level, created_at FROM moderation_events WHERE user_id = $1 ORDER BY created_at DESC LIMIT 6`, [userId])).rows;
  const reports = (await db.query(
    `SELECT context, message, created_at FROM user_reports WHERE target_id = $1
     UNION ALL
     SELECT 'guestbook', g.message, gr.created_at FROM guestbook_reports gr JOIN guestbook_entries g ON g.id = gr.entry_id WHERE g.user_id = $1
     ORDER BY created_at DESC LIMIT 5`, [userId])).rows;
  const recName = LEVELS[rec.level].name;
  const summary = `[MODERATION] 운영자 검토 필요 user=${userId} 추천=${recName} 점수=${rec.score} (${rec.reasons.join(', ')})`;
  console.warn(summary);
  const to = process.env.ADMIN_EMAIL;
  if (!to || !mail.isMailConfigured()) { console.warn('[MODERATION] ADMIN_EMAIL 또는 메일 설정이 없어 로그로만 남깁니다'); return; }

  const when = d => new Date(d).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' });
  const buttons = LEVELS.filter(l => l.level >= 1).map(l =>
    `<a href="${actionUrl(userId, l.level)}" style="display:inline-block;margin:4px 6px 4px 0;padding:8px 12px;border-radius:8px;text-decoration:none;${l.level === rec.level ? 'background:#c1543c;color:#fff;font-weight:bold' : 'background:#eee;color:#222'}">${esc(l.name)}${l.level === rec.level ? ' (추천)' : ''}</a>`).join('');
  const html = `<div style="font-family:sans-serif;line-height:1.6">
    <h3 style="margin:0 0 8px">채팅 운영 검토: ${esc(user.nickname || '?')} (#${userId})</h3>
    <p><b>추천 조치: ${esc(recName)}</b> · 점수 ${rec.score}<br>${rec.reasons.map(esc).join('<br>')}</p>
    <p>${buttons}<br><a href="${actionUrl(userId, 0)}" style="color:#666">제재 해제</a></p>
    <p style="color:#666;font-size:12px">버튼을 누르면 확인 화면이 열리고, 한 번 더 눌러야 적용됩니다. 링크는 7일 동안 쓸 수 있습니다. 다른 사람에게 전달하지 마십시오.</p>
    <h4>최근 걸린 글</h4><ul>${events.map(e => `<li>[${when(e.created_at)} · ${e.source === 'guestbook' ? '방명록' : '광장'} · ${e.level}단계] ${esc(e.message)}</li>`).join('') || '<li>없음</li>'}</ul>
    <h4>최근 신고</h4><ul>${reports.map(r => `<li>[${when(r.created_at)} · ${esc(r.context)}] ${esc(r.message || '(사용자 신고)')}</li>`).join('') || '<li>없음</li>'}</ul>
  </div>`;
  const text = `${summary}\n처리는 메일의 버튼(HTML 메일)에서 할 수 있습니다.`;
  try {
    await mail.sendMail({ to, subject: `[시간의 상자] 채팅 운영 검토: #${userId} (추천: ${recName})`, text, html });
  } catch (err) {
    console.error('[MODERATION] 운영자 메일 발송 실패', err.message);
  }
}

// -------------------------------
// 제재
// -------------------------------
const sanctionCache = new Map();
const SANCTION_CACHE_MS = 60 * 1000;

async function activeSanction(userId) {
  const r = await db.query(
    `SELECT level, until FROM user_sanctions
     WHERE user_id = $1 AND lifted_at IS NULL AND level >= 2 AND (until IS NULL OR until > NOW())
     ORDER BY level DESC LIMIT 1`, [userId]);
  return r.rows[0] || null;
}

// 채팅·방명록을 막아야 하면 안내 문구, 아니면 null (1분 동안 기억)
async function chatBlockMessage(userId) {
  const cached = sanctionCache.get(userId);
  let s;
  if (cached && Date.now() - cached.at < SANCTION_CACHE_MS) s = cached.s;
  else { s = await activeSanction(userId); sanctionCache.set(userId, { s, at: Date.now() }); }
  if (!s) return null;
  if (!s.until) return '운영 정책 위반으로 채팅과 방명록을 쓸 수 없습니다.';
  const until = new Date(s.until).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', month: 'long', day: 'numeric', hour: 'numeric' });
  return `운영 정책 위반으로 ${until}까지 채팅과 방명록을 쓸 수 없습니다.`;
}

async function applySanction(userId, level, reason) {
  sanctionCache.delete(userId);
  if (level === 0) {
    await db.query('UPDATE user_sanctions SET lifted_at = NOW() WHERE user_id = $1 AND lifted_at IS NULL', [userId]);
    console.warn(`[MODERATION] 제재 해제 user=${userId}`);
    return { level: 0, name: LEVELS[0].name };
  }
  const def = LEVELS[level];
  const until = def.days === null ? null : (def.days > 0 ? new Date(Date.now() + def.days * 86400000) : new Date());
  await db.query('INSERT INTO user_sanctions (user_id, level, until, reason) VALUES ($1, $2, $3, $4)', [userId, level, until, reason || null]);
  console.warn(`[MODERATION] 제재 적용 user=${userId} ${def.name}`);
  return { level, name: def.name, until };
}

function verifyActionToken(token) {
  const p = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] });
  if (p.purpose !== 'moderate' || !Number.isInteger(p.uid) || !LEVELS[p.level]) throw new Error('bad token');
  return p;
}

module.exports = { LEVELS, trustedReporter, recordMessage, review, recommend, stats, chatBlockMessage, applySanction, verifyActionToken, actionToken };
