// lib/admin.js
// 운영자 계정인지 확인: Render 환경변수 ADMIN_EMAIL 과 같은 이메일 (저장소에는 이메일을 적지 않음)

const db = require('../db');

const adminEmail = () => (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
const isAdminEmail = (email) => Boolean(adminEmail() && email && email.toLowerCase() === adminEmail());
// 운영자 전용 기능용: 남이 그 이메일로 가입만 한 경우를 막으려고 이메일 인증까지 마친 계정만
async function isAdminUser(userId) {
  if (!adminEmail()) return false;
  const row = (await db.query('SELECT email FROM users WHERE id = $1 AND email_verified_at IS NOT NULL', [userId])).rows[0];
  return Boolean(row && isAdminEmail(row.email));
}

module.exports = { isAdminEmail, isAdminUser };
