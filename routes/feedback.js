// routes/feedback.js — 게임 안 "의견 보내기"
//   POST /api/feedback { message, appVersion }  → DB 저장 + 운영자 메일(ADMIN_EMAIL) + 로그 [FEEDBACK]
// 한 계정 하루 5번까지. 기기 정보는 브라우저 종류 정도만(문제 재현용).
const express = require('express');
const db = require('../db');
const verifyToken = require('../middleware/auth');
const { HttpError, handle } = require('../lib/http');
const mail = require('../lib/mail');

const router = express.Router();
router.use(verifyToken);

const MAX_LENGTH = 1000;
const PER_DAY = 5;
// 운영자 메일함 보호: 손님 계정을 여러 개 만들어 의견을 쏟아내도 메일은 하루 이만큼만 (나머지는 DB · 로그에는 남음)
const ADMIN_MAIL_PER_DAY = 40;
let adminMail = { day: '', count: 0 };
function adminMailAllowed() {
  const day = new Date().toISOString().slice(0, 10);
  if (adminMail.day !== day) adminMail = { day, count: 0 };
  return ++adminMail.count <= ADMIN_MAIL_PER_DAY;
}
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function deviceOf(ua) {
  const s = String(ua || '');
  const os = /Android [\d.]+/.exec(s)?.[0] || (/iPhone|iPad/.test(s) ? 'iOS' : /Windows/.test(s) ? 'Windows' : /Mac OS/.test(s) ? 'Mac' : '기타');
  const app = /wv\)|; wv/.test(s) ? '앱' : '브라우저';
  return `${os} · ${app}`;
}

router.post('/', handle('의견을 보내지 못했습니다.', async (req) => {
  const userId = req.user.userId;
  const message = typeof req.body.message === 'string' ? req.body.message.replace(/\r\n?/g, '\n').trim() : '';
  if (message.length < 2) throw new HttpError(400, '내용을 입력해 주십시오.');
  if ([...message].length > MAX_LENGTH) throw new HttpError(400, `${MAX_LENGTH}자까지 보낼 수 있습니다.`);
  const today = await db.query("SELECT COUNT(*) AS n FROM feedback WHERE user_id = $1 AND created_at > NOW() - INTERVAL '1 day'", [userId]);
  if (Number(today.rows[0].n) >= PER_DAY) throw new HttpError(429, `의견은 하루 ${PER_DAY}번까지 보낼 수 있습니다. 내일 다시 보내 주십시오.`);

  const user = (await db.query('SELECT nickname, active_mode, is_guest FROM users WHERE id = $1', [userId])).rows[0] || {};
  const appVersion = typeof req.body.appVersion === 'string' ? req.body.appVersion.slice(0, 30) : null;
  const device = deviceOf(req.headers['user-agent']);
  await db.query('INSERT INTO feedback (user_id, message, mode, app_version, device) VALUES ($1, $2, $3, $4, $5)',
    [userId, message, user.active_mode || null, appVersion, device]);
  console.warn(`[FEEDBACK] user=${userId} ${device} v${appVersion || '?'} · ${message.slice(0, 200).replace(/\n/g, ' ')}`);

  const to = process.env.ADMIN_EMAIL;
  if (to && mail.isMailConfigured() && adminMailAllowed()) {
    const who = `${user.nickname || '?'} (#${userId}${user.is_guest ? ' · 손님' : ''})`;
    mail.sendMail({
      to,
      subject: `[시간의 상자] 의견: ${message.slice(0, 30).replace(/\n/g, ' ')}`,
      text: `${who} · ${user.active_mode === 'collection' ? '수집모드' : '기록모드'} · ${device} · v${appVersion || '?'}\n\n${message}`,
      html: `<div style="font-family:sans-serif;line-height:1.6"><p style="color:#666">${esc(who)} · ${user.active_mode === 'collection' ? '수집모드' : '기록모드'} · ${esc(device)} · v${esc(appVersion || '?')}</p><p style="white-space:pre-wrap">${esc(message)}</p></div>`,
    }).catch(err => console.error('[FEEDBACK] 메일 실패', err.message));
  }
  return { message: '의견을 보냈습니다. 고맙습니다!' };
}));

module.exports = router;
