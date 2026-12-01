// routes/admin.js
// 운영자 처리 화면: 운영 검토 메일(lib/moderation.js)의 버튼이 여는 곳.
//   GET  /api/admin/moderate?t=서명   → 확인 화면 (메일 앱이 링크를 미리 열어도 아무 일도 일어나지 않음)
//   POST /api/admin/moderate          → 적용 (화면의 "적용" 버튼)
// 로그인 대신 7일짜리 서명(JWT_SECRET)으로 확인합니다. 서명에는 사용자 번호와 단계가 고정되어 있어 바꿀 수 없습니다.

const express = require('express');
const db = require('../db');
const moderation = require('../lib/moderation');
const { createLimiter } = require('../lib/rateLimit');

const router = express.Router();
router.use(createLimiter({ name: 'admin', windowMs: 15 * 60 * 1000, max: 30 }));
router.use(express.urlencoded({ extended: false, limit: '4kb' }));

function page(title, body) {
  return `<!DOCTYPE html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>${title}</title>
<style>body{font-family:sans-serif;max-width:480px;margin:40px auto;padding:0 16px;line-height:1.6;color:#222}
button{padding:12px 18px;border:0;border-radius:10px;background:#c1543c;color:#fff;font-size:16px;font-weight:bold}
.muted{color:#666;font-size:13px}</style></head><body>${body}</body></html>`;
}
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function readToken(req, res) {
  const token = (req.method === 'POST' ? req.body.t : req.query.t) || '';
  try { return { token, p: moderation.verifyActionToken(token) }; } catch (e) {
    res.status(400).type('html').send(page('링크 오류', '<h3>링크가 만료되었거나 올바르지 않습니다.</h3><p class="muted">최신 운영 검토 메일의 버튼을 다시 눌러 주십시오.</p>'));
    return null;
  }
}

router.get('/moderate', async (req, res) => {
  const r = readToken(req, res);
  if (!r) return;
  const user = (await db.query('SELECT nickname FROM users WHERE id = $1', [r.p.uid])).rows[0];
  if (!user) { res.type('html').send(page('없음', '<h3>이미 삭제된 계정입니다.</h3>')); return; }
  const rec = moderation.recommend(await moderation.stats(r.p.uid));
  const def = moderation.LEVELS[r.p.level];
  res.type('html').send(page('운영 처리 확인', `
    <h3>${esc(user.nickname)} (#${r.p.uid})</h3>
    <p>적용할 조치: <b>${esc(def.name)}</b><br>지금 추천: ${esc(moderation.LEVELS[rec.level].name)} (점수 ${rec.score})</p>
    <p class="muted">${rec.reasons.map(esc).join('<br>') || '최근 기록 없음'}</p>
    <form method="POST" action="moderate"><input type="hidden" name="t" value="${esc(r.token)}">
      <button type="submit">${r.p.level === 0 ? '제재 해제하기' : '이 조치 적용하기'}</button></form>`));
});

router.post('/moderate', async (req, res) => {
  const r = readToken(req, res);
  if (!r) return;
  const result = await moderation.applySanction(r.p.uid, r.p.level, '운영 검토 메일에서 처리');
  const until = result.until ? new Date(result.until).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' }) : null;
  res.type('html').send(page('처리 완료', `<h3>처리했습니다: ${esc(result.name)}</h3>
    <p>${r.p.level >= 2 ? (until ? `${esc(until)}까지 채팅·방명록 제한` : '채팅·방명록 영구 제한') : ''}</p>
    <p class="muted">해제하려면 메일의 "제재 해제" 링크를 누르십시오.</p>`));
});

module.exports = router;
