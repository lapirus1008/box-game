// routes/auth.js
// 회원가입(signup)과 로그인(login) API를 담당하는 파일입니다.

const express = require('express');
const bcrypt = require('bcrypt');
const db = require('../db');
const verifyToken = require('../middleware/auth');
const { signToken, forgetTokenVersion } = require('../lib/token');
const { createLimiter } = require('../lib/rateLimit');
const { HttpError, withTransaction, withUserTransaction, handle } = require('../lib/http');
const { isAdminEmail } = require('../lib/admin');
const { INITIAL_GOLD } = require('../game/config');
const crypto = require('crypto');
const Profanity = require('../public/profanity.js');
const { sendMail, isMailConfigured, maskEmail } = require('../lib/mail');
const { addressQuotaReason, userSendsToday, recordMailSend } = require('../lib/mailGuard');

const router = express.Router();

// 로그인 타이밍 공격 방지용 더미 해시. (가입 시 만들어지는 실제 해시와 같은 형태의, 아무도 알 수 없는 값)
// 실제 값이 무엇인지는 중요하지 않고, "매번 bcrypt.compare를 한 번은 돌린다"는 점만 중요합니다.
const DUMMY_PASSWORD_HASH = '$2b$10$CwTycUXWue0Thq9StjUM0uJ8n0J8n0J8n0J8n0J8n0J8n0J8n0J8n';
const BCRYPT_ROUNDS = 10; // "얼마나 강하게 암호화할지"를 정하는 값입니다 (보통 10~12 사용).

// -------------------------------
// 무차별 대입/계정 대량 생성 방지 (rate limiting)
// -------------------------------
// 둘 다 "같은 IP 기준"으로 셉니다. (접속한 사람의 IP를 찾는 방법은 lib/rateLimit.js clientIp)
// 사무실/공용 와이파이처럼 IP를 공유하는 경우 여러 명이 겹치면 조금 빡빡할 수 있는데, 그럴 땐 max 값을 올리면 됩니다.
const signupLimiter = createLimiter({
  name: 'signup',
  windowMs: 60 * 60 * 1000, // 1시간
  max: 5,                   // 같은 IP에서 1시간에 5번까지만 회원가입 시도 가능
  message: '회원가입 시도가 너무 많습니다. 1시간 후 다시 시도해 주십시오.',
  // 자동 시험(test/api, NODE_ENV=test)은 계정을 여러 개 만들므로 이 한도만 건너뜁니다. 운영 Render에는 NODE_ENV=test를 넣지 않습니다
  skip: () => process.env.NODE_ENV === 'test',
});

const loginLimiter = createLimiter({
  name: 'login',
  windowMs: 15 * 60 * 1000, // 15분
  max: 10,                  // 같은 IP에서 15분에 10번까지만 로그인 시도 가능
  message: '로그인 시도가 너무 많습니다. 잠시 후 다시 시도해 주십시오.',
  skipSuccessfulRequests: true, // 성공한 로그인은 카운트에서 빼서, 정상 유저가 실수로 막히는 걸 줄임
});

// 이메일 형식이 올바른지 확인하는 정규식
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const EMAIL_MAX = 254; // 이메일 주소의 최대 길이 (국제 표준)
// 이메일은 대소문자를 가리지 않습니다: 소문자로 바꿔 저장하고, 찾을 때도 소문자로 비교합니다.
// (예전에는 휴대폰 자판이 첫 글자를 대문자로 바꾸면 로그인이 안 되고, 같은 이메일로 두 번 가입할 수도 있었음)
// 형식이 틀리면 null
function cleanEmail(raw) {
  if (typeof raw !== 'string' || raw.length > EMAIL_MAX + 10) return null;
  const email = raw.trim().toLowerCase();
  return email.length <= EMAIL_MAX && EMAIL_REGEX.test(email) ? email : null;
}
// 이메일로 계정 찾기. 예전에 대소문자만 다르게 가입한 계정이 둘이면 입력한 그대로인 계정을 먼저 고름
async function findByEmail(email, typed, columns) {
  const result = await db.query(
    `SELECT ${columns} FROM users WHERE LOWER(email) = $1 ORDER BY (email = $2) DESC, id LIMIT 1`,
    [email, String(typed).trim()]
  );
  return result.rows[0];
}
// 닉네임 허용 문자: 한글, 영문, 숫자, 공백, 밑줄, 하이픈, 점
const NICKNAME_REGEX = /^[가-힣ㄱ-ㅎㅏ-ㅣa-zA-Z0-9 _.\-]+$/;

// 닉네임 검사 (가입 · 게스트 계정 저장에서 같이 씀)
function validateNickname(nickname) {
  if (typeof nickname !== 'string') return '입력 형식이 올바르지 않습니다.';
  const name = nickname.trim();
  if (name.length < 2 || name.length > 20) return '닉네임은 2자 이상 20자 이하로 입력해 주십시오.';
  // 닉네임은 랭킹 등 다른 사람 화면에 노출되므로, HTML 특수문자(< > & 따옴표 등)는 아예 막습니다.
  if (!NICKNAME_REGEX.test(name)) return '닉네임은 한글, 영문, 숫자, 공백, _ - . 만 사용할 수 있습니다.';
  if (Profanity.maxLevel(name) >= 1) return '다른 사람이 불쾌할 수 있는 닉네임은 쓸 수 없습니다.';
  return null;
}

// 회원가입/로그인 입력값을 검증하는 함수
function validateSignupInput({ email, password, nickname }) {
  if (!email || !password || !nickname) {
    return '이메일, 비밀번호, 닉네임을 모두 입력해 주십시오.';
  }
  // 길이(.length)를 확인하기 전에 타입부터 검사합니다.
  // (숫자나 배열처럼 문자열이 아닌 값이 오면 .length가 엉뚱하게 동작하거나 에러가 날 수 있어서)
  if (typeof nickname !== 'string' || typeof email !== 'string' || typeof password !== 'string') {
    return '입력 형식이 올바르지 않습니다.';
  }
  if (!cleanEmail(email)) {
    return '올바른 이메일 형식이 아닙니다.';
  }
  if (password.length < 4) {
    return '비밀번호는 4자 이상이어야 합니다.';
  }
  const nicknameError = validateNickname(nickname);
  if (nicknameError) return nicknameError;
  // bcrypt는 72바이트까지만 사용하고, 지나치게 긴 입력은 서버 자원만 낭비합니다.
  if (Buffer.byteLength(password, 'utf8') > 72) {
    return '비밀번호는 72바이트(영문 기준 72자) 이하로 입력해 주십시오.';
  }
  return null; // 문제 없음
}

// 새 계정의 세이브 (가입 · 게스트 공통)
// 시작할 때 바로 체험해볼 수 있도록 초기 골드를 지급하고, last_opened_at을 아주 예전으로 넣어서 바로 상자를 열 수 있게 합니다.
async function createSaves(client, userId) {
  await client.query(
    `INSERT INTO box_claims (user_id, mode, last_opened_at, total_treasure)
     VALUES ($1, 'collection', $2, $3)`,
    [userId, new Date(0), INITIAL_GOLD]
  );
}

// -------------------------------
// 회원가입: POST /api/auth/signup
// -------------------------------
// 프론트엔드에서 이렇게 요청을 보낼 겁니다:
// { "email": "test@test.com", "password": "1234", "nickname": "홍길동" }
const DUPLICATE_EMAIL_MESSAGE = '이미 가입된 이메일입니다.';
const UNIQUE_VIOLATION = '23505'; // PostgreSQL UNIQUE 제약 위반 에러 코드

router.post('/signup', signupLimiter, handle('서버 오류로 회원가입에 실패했습니다.', async (req, res) => {
  const { password, nickname } = req.body;

  // 1. 입력값 검증 (형식, 길이까지 확인)
  const validationError = validateSignupInput({ email: req.body.email, password, nickname });
  if (validationError) throw new HttpError(400, validationError);
  const email = cleanEmail(req.body.email);

  // 2. 이미 가입된 이메일인지 확인
  if (await findByEmail(email, email, 'id')) throw new HttpError(409, DUPLICATE_EMAIL_MESSAGE);

  // 3. 비밀번호 암호화
  // 절대로 비밀번호를 그대로 DB에 저장하면 안 됩니다. bcrypt로 해시(암호화)합니다.
  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);

  // 4. DB에 새 사용자 저장
  // users와 box_claims는 함께 만들어져야 하므로 하나의 트랜잭션으로 묶습니다.
  // (중간에 실패해서 세이브 없는 계정이 남는 것을 방지)
  let newUser;
  try {
    newUser = await withTransaction(async (client) => {
      const result = await client.query(
        `INSERT INTO users (email, password_hash, nickname, created_at, active_mode)
         VALUES ($1, $2, $3, NOW(), 'collection')
         RETURNING id, email, nickname, active_mode, (email_verified_at IS NOT NULL) AS email_verified`,
        [email, passwordHash, nickname.trim()]
      );
      const user = result.rows[0];

      // 5. 시작할 때 바로 체험해볼 수 있도록 초기 골드를 지급하고,
      //    last_opened_at을 아주 예전으로 넣어서 가입 직후 바로 상자를 열 수 있게 합니다.
      await createSaves(client, user.id);
      return user;
    });
  } catch (err) {
    // 동시에 같은 이메일로 가입이 들어온 경우(UNIQUE 위반)도 중복 가입으로 안내
    if (err.code === UNIQUE_VIOLATION) throw new HttpError(409, DUPLICATE_EMAIL_MESSAGE);
    throw err;
  }

  // 6. 회원가입과 동시에 로그인 토큰도 바로 발급 (선택사항이지만 편리함)
  res.status(201);
  return {
    message: '회원가입 성공',
    user: newUser,
    token: signToken(newUser),
  };
}));

// -------------------------------
// 로그인: POST /api/auth/login
// -------------------------------
// 요청 형태: { "email": "test@test.com", "password": "1234" }
router.post('/login', loginLimiter, handle('서버 오류로 로그인에 실패했습니다.', async (req) => {
  const { password } = req.body;

  if (!req.body.email || !password) {
    throw new HttpError(400, '이메일과 비밀번호를 입력해 주십시오.');
  }
  if (typeof req.body.email !== 'string' || typeof password !== 'string') {
    throw new HttpError(400, '입력 형식이 올바르지 않습니다.');
  }
  const email = cleanEmail(req.body.email);
  if (!email) throw new HttpError(400, '올바른 이메일 형식이 아닙니다.');

  // 1. 이메일로 사용자 찾기
  const user = await findByEmail(email, req.body.email, 'id, email, nickname, password_hash, token_version, (email_verified_at IS NOT NULL) AS email_verified');

  // 2. 입력한 비밀번호와 저장된 해시를 비교
  // 존재하지 않는 이메일이면 즉시 401을 반환하지 않고, 가짜 해시로라도 bcrypt.compare를 실행합니다.
  // bcrypt는 일부러 느리게 동작하도록 설계돼 있어서, "가입 안 된 이메일 → 곧바로 실패"와
  // "가입은 됐지만 비번 틀림 → bcrypt 비교 후 실패"의 응답 시간 차이로 이메일 존재 여부를
  // 추측(타이밍 공격)할 수 있기 때문입니다.
  const isMatch = await bcrypt.compare(password, user ? user.password_hash : DUMMY_PASSWORD_HASH);

  if (!user || !isMatch) {
    // 보안을 위해 "이메일이 없다"와 "비밀번호가 틀렸다"를 구분해서 알려주지 않습니다.
    throw new HttpError(401, '이메일 또는 비밀번호가 올바르지 않습니다.');
  }

  // 3. 로그인 성공 → JWT 토큰 발급
  return {
    message: '로그인 성공',
    user: { id: user.id, email: user.email, nickname: user.nickname, email_verified: user.email_verified },
    token: signToken(user), // user.token_version 포함
  };
}));

// -------------------------------
// 게스트 플레이 (가입 없이 바로 시작)
//   POST /api/auth/guest           새 게스트 계정 → { token, guest: { id, secret } } (secret은 기기에만 저장)
//   POST /api/auth/guest/login     { id, secret } → 토큰 (토큰이 만료됐거나 지워졌을 때)
//   POST /api/auth/guest/upgrade   { email, password, nickname } 계정 저장 → 일반 계정 (기기를 바꿔도 이어서)
//   POST /api/auth/guest/delete    게스트 계정 삭제 (비밀번호가 없으므로 로그인 토큰으로 확인)
// 게스트 비밀값은 해시만 저장합니다. 기기 저장소를 지우면 계정 저장 전까지는 되찾을 수 없습니다(화면에서 안내).
// -------------------------------
const guestLimiter = createLimiter({
  name: 'guest',
  windowMs: 60 * 60 * 1000,
  max: 20,                  // 같은 IP에서 1시간에 게스트 20개까지 (공용 와이파이 고려)
  message: '잠시 후 다시 시도해 주십시오.',
  skip: () => process.env.NODE_ENV === 'test',
});
const guestLoginLimiter = createLimiter({ name: 'guest-login', windowMs: 15 * 60 * 1000, max: 30 });

function hashGuestSecret(secret) {
  return crypto.createHmac('sha256', process.env.JWT_SECRET).update(`guest:${secret}`).digest('hex');
}

router.post('/guest', guestLimiter, handle('서버 오류로 시작하지 못했습니다.', async (req, res) => {
  const secret = crypto.randomBytes(24).toString('base64url');
  const nickname = `손님${String(crypto.randomInt(0, 10000)).padStart(4, '0')}`;
  const user = await withTransaction(async (client) => {
    const result = await client.query(
      `INSERT INTO users (email, password_hash, nickname, created_at, is_guest, guest_secret_hash, active_mode)
       VALUES (NULL, NULL, $1, NOW(), TRUE, $2, 'collection')
       RETURNING id, email, nickname, is_guest, active_mode, FALSE AS email_verified`,
      [nickname, hashGuestSecret(secret)]
    );
    await createSaves(client, result.rows[0].id);
    return result.rows[0];
  });
  res.status(201);
  return { message: '게스트로 시작합니다.', user, token: signToken(user), guest: { id: user.id, secret } };
}));

router.post('/guest/login', guestLoginLimiter, handle('서버 오류로 이어하지 못했습니다.', async (req) => {
  const id = Number(req.body.id);
  const secret = typeof req.body.secret === 'string' ? req.body.secret : '';
  if (!Number.isInteger(id) || id < 1 || id > 2147483647 || !secret) throw new HttpError(400, '게스트 정보가 올바르지 않습니다.');
  const row = (await db.query('SELECT id, email, nickname, is_guest, guest_secret_hash, token_version FROM users WHERE id = $1', [id])).rows[0];
  const expected = row && row.guest_secret_hash ? Buffer.from(row.guest_secret_hash, 'hex') : Buffer.alloc(32);
  const given = Buffer.from(hashGuestSecret(secret), 'hex');
  if (!row || !row.is_guest || !crypto.timingSafeEqual(expected, given)) {
    throw new HttpError(401, '게스트 계정을 찾을 수 없습니다. 이미 계정을 저장했다면 이메일로 로그인해 주십시오.');
  }
  const user = { id: row.id, email: null, nickname: row.nickname, is_guest: true, email_verified: false, token_version: row.token_version };
  return { message: '이어서 합니다.', user, token: signToken(user) };
}));

router.post('/guest/upgrade', verifyToken, signupLimiter, handle('서버 오류로 계정을 저장하지 못했습니다.', async (req) => {
  const { password } = req.body;
  const me = (await db.query('SELECT id, nickname, is_guest FROM users WHERE id = $1', [req.user.userId])).rows[0];
  if (!me) throw new HttpError(404, '사용자를 찾을 수 없습니다.');
  if (!me.is_guest) throw new HttpError(400, '이미 저장된 계정입니다.');
  const nickname = typeof req.body.nickname === 'string' && req.body.nickname.trim() ? req.body.nickname : me.nickname;
  const validationError = validateSignupInput({ email: req.body.email, password, nickname });
  if (validationError) throw new HttpError(400, validationError);
  const email = cleanEmail(req.body.email);
  if (await findByEmail(email, email, 'id')) throw new HttpError(409, DUPLICATE_EMAIL_MESSAGE);
  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
  let user;
  try {
    const result = await db.query(
      `UPDATE users SET email = $2, password_hash = $3, nickname = $4, is_guest = FALSE, guest_secret_hash = NULL
       WHERE id = $1 AND is_guest
       RETURNING id, email, nickname, is_guest, token_version, (email_verified_at IS NOT NULL) AS email_verified`,
      [me.id, email, passwordHash, nickname.trim()]
    );
    user = result.rows[0];
  } catch (err) {
    if (err.code === UNIQUE_VIOLATION) throw new HttpError(409, DUPLICATE_EMAIL_MESSAGE);
    throw err;
  }
  if (!user) throw new HttpError(400, '이미 저장된 계정입니다.');
  return { message: '계정을 저장했습니다. 이제 다른 기기에서도 이 이메일로 이어서 할 수 있습니다.', user, token: signToken(user) };
}));

router.post('/guest/delete', verifyToken, handle('서버 오류로 계정을 삭제하지 못했습니다.', async (req) => {
  const me = (await db.query('SELECT id, is_guest FROM users WHERE id = $1', [req.user.userId])).rows[0];
  if (!me) throw new HttpError(404, '사용자를 찾을 수 없습니다.');
  if (!me.is_guest) throw new HttpError(400, '저장된 계정은 이메일과 비밀번호로 삭제해 주십시오.');
  await deleteUserData(me.id);
  return { message: '계정과 모든 게임 데이터를 삭제했습니다.' };
}));

// -------------------------------
// 내 정보 조회: GET /api/auth/me
// -------------------------------
// 새로고침 후에도 로그인 상태를 유지하기 위해, 저장해둔 토큰이 아직
// 유효한지 확인하고 사용자 정보를 다시 받아오는 용도로 씁니다.
// -------------------------------
// 닉네임 바꾸기: POST /api/auth/nickname { nickname } — 손님도 가능, 하루 한 번
// -------------------------------
const NICKNAME_CHANGE_GAP_MS = 24 * 60 * 60 * 1000;
router.post('/nickname', verifyToken, handle('서버 오류로 닉네임을 바꾸지 못했습니다.', async (req) => {
  const error = validateNickname(req.body.nickname);
  if (error) throw new HttpError(400, error);
  const nickname = req.body.nickname.trim();
  await withUserTransaction(req.user.userId, async (client) => {
    const cur = (await client.query('SELECT nickname, nickname_changed_at FROM users WHERE id = $1 FOR UPDATE', [req.user.userId])).rows[0];
    if (!cur) throw new HttpError(404, '사용자를 찾을 수 없습니다.');
    if (cur.nickname === nickname) throw new HttpError(400, '지금과 같은 닉네임입니다.');
    const last = cur.nickname_changed_at ? new Date(cur.nickname_changed_at).getTime() : 0;
    const waitMs = last + NICKNAME_CHANGE_GAP_MS - Date.now();
    if (waitMs > 0) {
      const hours = Math.ceil(waitMs / 3600000);
      throw new HttpError(400, `닉네임은 하루에 한 번 바꿀 수 있습니다. (${hours}시간 뒤 가능)`);
    }
    await client.query('UPDATE users SET nickname = $2, nickname_changed_at = NOW() WHERE id = $1', [req.user.userId, nickname]);
    await client.query('INSERT INTO nickname_history (user_id, old_nickname, new_nickname) VALUES ($1, $2, $3)',
      [req.user.userId, cur.nickname, nickname]);
  });
  return { message: `닉네임을 "${nickname}"(으)로 바꿨습니다.`, nickname };
}));

router.get('/me', verifyToken, handle('서버 오류가 발생했습니다.', async (req) => {
  const result = await db.query(
    'SELECT id, email, nickname, active_mode, transcend_count, is_guest, token_version, (email_verified_at IS NOT NULL) AS email_verified FROM users WHERE id = $1',
    [req.user.userId]
  );
  if (result.rows.length === 0) throw new HttpError(404, '사용자를 찾을 수 없습니다.');
  // 웹에서도 들어갈 수 있는 계정 (APP_ONLY일 때 운영자만 웹 허용)
  result.rows[0].web_ok = isAdminEmail(result.rows[0].email);

  // 들어올 때마다 유효기간을 새로 늘린 토큰을 함께 돌려줍니다(자주 하는 사람은 다시 로그인할 일이 없게).
  return { user: result.rows[0], token: signToken(result.rows[0]) };
}));

// -------------------------------
// 비밀번호 찾기
//   POST /api/auth/forgot { email }                      이메일로 6자리 인증 코드 보내기
//   POST /api/auth/reset  { email, code, newPassword }    코드 확인 후 새 비밀번호로 바꾸고 바로 로그인
// - 가입 여부를 알 수 없도록, 없는 이메일이어도 같은 안내를 돌려줍니다.
// - 코드는 비밀 키로 만든 해시만 저장, 15분 뒤 만료, 5번 틀리면 무효.
// - 같은 계정은 1분에 한 번, 1시간에 5번까지만 코드를 보냅니다.
// -------------------------------
const RESET_CODE_TTL_MIN = 15;
const RESET_MAX_ATTEMPTS = 5;
const RESET_RESEND_GAP_MS = 60 * 1000;
const RESET_MAX_PER_HOUR = 5;
const FORGOT_SENT_MESSAGE = '가입된 이메일이면 인증 코드를 보냈습니다. 메일함(스팸함 포함)을 확인해 주십시오. 코드는 15분 동안 쓸 수 있습니다.';
const RESET_INVALID_MESSAGE = '인증 코드가 만료되었거나 없습니다. 코드를 다시 받아 주십시오.';

const forgotLimiter = createLimiter({
  name: 'forgot',
  windowMs: 15 * 60 * 1000,
  max: 5,
  message: '비밀번호 찾기 요청이 너무 많습니다. 잠시 후 다시 시도해 주십시오.',
});
const resetLimiter = createLimiter({
  name: 'reset',
  windowMs: 15 * 60 * 1000,
  max: 15,
  message: '시도가 너무 많습니다. 잠시 후 다시 시도해 주십시오.',
});

function hashResetCode(userId, code) {
  return crypto.createHmac('sha256', process.env.JWT_SECRET).update(`${userId}:${code}`).digest('hex');
}

router.post('/forgot', forgotLimiter, handle('서버 오류로 인증 코드를 보내지 못했습니다.', async (req) => {
  const typed = cleanEmail(req.body.email);
  if (!typed) throw new HttpError(400, '올바른 이메일 형식이 아닙니다.');
  if (!isMailConfigured()) {
    console.error('[MAIL] 비밀번호 찾기 요청이 왔지만 메일 발송 설정(BREVO_API_KEY, MAIL_FROM)이 없습니다');
    throw new HttpError(503, '지금은 비밀번호 찾기를 쓸 수 없습니다. 개인정보처리방침의 문의처로 연락해 주십시오.');
  }

  const user = await findByEmail(typed, req.body.email, 'id, nickname, email');
  const email = user ? user.email : typed;
  // 메일이 안 왔다는 문의를 확인할 수 있도록, 보낸 경우·건너뛴 경우 모두 로그로 남깁니다 (주소는 가림)
  if (!user) {
    console.log(`[MAIL] 비밀번호 찾기: 가입되지 않은 이메일 ${maskEmail(email)} → 발송 안 함`);
    return { message: FORGOT_SENT_MESSAGE };
  }

  const recent = await db.query(
    `SELECT COUNT(*) AS n, MAX(created_at) AS last FROM password_resets
     WHERE user_id = $1 AND created_at > NOW() - INTERVAL '1 hour'`,
    [user.id]
  );
  const last = recent.rows[0].last ? new Date(recent.rows[0].last).getTime() : 0;
  if (Date.now() - last < RESET_RESEND_GAP_MS || Number(recent.rows[0].n) >= RESET_MAX_PER_HOUR) {
    // 너무 자주 요청하면 새 코드를 보내지 않음 (안내는 같게 해서 가입 여부를 숨김)
    console.log(`[MAIL] 비밀번호 찾기: 1분 안 재요청 또는 1시간 ${RESET_MAX_PER_HOUR}번 초과 → 발송 생략 user=${user.id}`);
    return { message: FORGOT_SENT_MESSAGE };
  }
  // 받는 주소 기준 한도 (인증·변경 메일과 합산, 하루 최대 10통)
  const quota = await addressQuotaReason(db, email);
  if (quota) {
    console.log(`[MAIL] 비밀번호 찾기: 받는 주소 발송 한도(${quota}) → 발송 생략 user=${user.id}`);
    return { message: FORGOT_SENT_MESSAGE };
  }
  await recordMailSend(db, email, user.id, 'reset');

  const code = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
  await db.query(
    `INSERT INTO password_resets (user_id, code_hash, expires_at)
     VALUES ($1, $2, NOW() + ($3 || ' minutes')::interval)`,
    [user.id, hashResetCode(user.id, code), String(RESET_CODE_TTL_MIN)]
  );
  try {
    const messageId = await sendMail({
      to: email,
      subject: `[시간의 상자] 비밀번호 재설정 인증 코드 ${code}`,
      text: `${user.nickname}님, 비밀번호 재설정 인증 코드는 ${code} 입니다.\n${RESET_CODE_TTL_MIN}분 안에 게임의 비밀번호 찾기 화면에 입력해 주십시오.\n직접 요청하지 않으셨다면 이 메일은 무시하셔도 됩니다.`,
      html: `<div style="font-family:sans-serif;line-height:1.6">
        <p>${escapeHtmlText(user.nickname)}님, 「시간의 상자」 비밀번호 재설정 인증 코드입니다.</p>
        <p style="font-size:28px;font-weight:bold;letter-spacing:6px">${code}</p>
        <p>${RESET_CODE_TTL_MIN}분 안에 게임의 비밀번호 찾기 화면에 입력해 주십시오.<br>직접 요청하지 않으셨다면 이 메일은 무시하셔도 됩니다.</p>
      </div>`,
    });
    console.log(`[MAIL] 인증 코드 메일을 메일 서비스에 넘김 user=${user.id} → ${maskEmail(email)} (id ${messageId})`);
  } catch (err) {
    console.error(`[MAIL] 인증 코드 메일 발송 실패 user=${user.id} · ${err.message}`);
  }
  return { message: FORGOT_SENT_MESSAGE };
}));

router.post('/reset', resetLimiter, handle('서버 오류로 비밀번호를 바꾸지 못했습니다.', async (req) => {
  const { code, newPassword } = req.body;
  if (typeof req.body.email !== 'string' || typeof code !== 'string' || typeof newPassword !== 'string') {
    throw new HttpError(400, '입력 형식이 올바르지 않습니다.');
  }
  if (!/^\d{6}$/.test(code.trim())) throw new HttpError(400, '인증 코드는 숫자 6자리입니다.');
  if (newPassword.length < 4) throw new HttpError(400, '비밀번호는 4자 이상이어야 합니다.');
  if (Buffer.byteLength(newPassword, 'utf8') > 72) throw new HttpError(400, '비밀번호는 72바이트(영문 기준 72자) 이하로 입력해 주십시오.');

  const user = await findByEmail(cleanEmail(req.body.email), req.body.email, 'id, email, nickname, (email_verified_at IS NOT NULL) AS email_verified');
  if (!user) throw new HttpError(400, RESET_INVALID_MESSAGE);

  const passwordHash = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);
  return withTransaction(async (client) => {
    const resetResult = await client.query(
      `SELECT id, code_hash, attempts FROM password_resets
       WHERE user_id = $1 AND expires_at > NOW()
       ORDER BY created_at DESC LIMIT 1 FOR UPDATE`,
      [user.id]
    );
    // 가장 최근에 보낸 코드만 씀 (여러 번 틀린 뒤 그 전에 받은 코드로 넘어가 시도 횟수가 늘지 않게)
    const reset = resetResult.rows[0];
    if (!reset || reset.attempts >= RESET_MAX_ATTEMPTS) throw new HttpError(400, RESET_INVALID_MESSAGE);

    const expected = Buffer.from(reset.code_hash, 'hex');
    const given = Buffer.from(hashResetCode(user.id, code.trim()), 'hex');
    if (expected.length !== given.length || !crypto.timingSafeEqual(expected, given)) {
      // 틀린 횟수는 트랜잭션 밖에서도 남아야 해서 바로 올리고 커밋합니다 (오류는 아래에서 응답)
      await client.query('UPDATE password_resets SET attempts = attempts + 1 WHERE id = $1', [reset.id]);
      const left = RESET_MAX_ATTEMPTS - reset.attempts - 1;
      return { wrongCode: true, left };
    }

    // 토큰 버전을 올려 예전에 나간 로그인 토큰(다른 기기 · 훔친 토큰)을 모두 무효로 만듭니다
    const tvRow = await client.query('UPDATE users SET password_hash = $1, token_version = token_version + 1 WHERE id = $2 RETURNING token_version', [passwordHash, user.id]);
    user.token_version = tvRow.rows[0].token_version;
    await client.query('DELETE FROM password_resets WHERE user_id = $1', [user.id]);
    console.log(`[AUTH] 비밀번호 재설정 완료 user=${user.id}`);
    return {
      message: '비밀번호를 바꿨습니다. 새 비밀번호로 로그인되었습니다.',
      user: { id: user.id, email: user.email, nickname: user.nickname, email_verified: user.email_verified },
      token: signToken(user),
    };
  }).then((result) => {
    if (!result.wrongCode) dropSessions(user.id);
    if (result.wrongCode) {
      throw new HttpError(400, result.left > 0
        ? `인증 코드가 맞지 않습니다. (남은 시도 ${result.left}번)`
        : '인증 코드를 여러 번 틀려 무효가 되었습니다. 코드를 다시 받아 주십시오.');
    }
    return result;
  });
}));

// -------------------------------
// 이메일 인증 · 변경 (로그인 필요)
//   POST /api/auth/email/verify/send               지금 이메일로 인증 코드 보내기
//   POST /api/auth/email/verify/confirm { code }   인증 완료 (첫 인증이면 신화 조각 보상, 계정당 1번)
//   POST /api/auth/email/change/send { newEmail, password }  새 이메일로 코드 보내기 (현재 비밀번호 확인)
//   POST /api/auth/email/change/confirm { code }   이메일 변경 (새 주소는 인증된 상태가 됨, 이전 주소가 인증돼 있었으면 알림 메일)
// 남의 메일함 괴롭히기 방지: 받는 주소마다 1분 1통·1시간 5통·하루 10통(모든 메일 합산),
// 이메일 변경 요청은 계정당 하루 5번, 변경에는 현재 비밀번호 필요.
// -------------------------------
const EMAIL_CODE_TTL_MIN = 15;
const EMAIL_CODE_MAX_ATTEMPTS = 5;
const EMAIL_CHANGE_PER_DAY = 5;
const EMAIL_VERIFY_REWARD_SHARDS = 20;
const emailLimiter = createLimiter({
  name: 'email',
  windowMs: 15 * 60 * 1000,
  max: 20,
  message: '요청이 너무 많습니다. 잠시 후 다시 시도해 주십시오.',
});

function hashEmailCode(purpose, userId, code) {
  return crypto.createHmac('sha256', process.env.JWT_SECRET).update(`${purpose}:${userId}:${code}`).digest('hex');
}
const QUOTA_MESSAGE = {
  gap: '방금 코드를 보냈습니다. 1분 뒤에 다시 시도해 주십시오.',
  hour: '이 주소로 보낸 메일이 많습니다. 1시간 뒤에 다시 시도해 주십시오.',
  day: '이 주소로 오늘 보낼 수 있는 메일을 모두 보냈습니다. 내일 다시 시도해 주십시오.',
};
function codeMailHtml(nickname, lead, code, tail) {
  return `<div style="font-family:sans-serif;line-height:1.6">
    <p>${escapeHtmlText(nickname)}님, ${lead}</p>
    <p style="font-size:28px;font-weight:bold;letter-spacing:6px">${code}</p>
    <p>${tail}<br>직접 요청하지 않으셨다면 이 메일은 무시하셔도 됩니다.</p>
  </div>`;
}

// 코드 만들어 저장하고 메일 보내기 (보내기 전 받는 주소 한도 확인). 실패하면 HttpError
async function issueEmailCode(user, purpose, toEmail, { subject, lead, tail }) {
  if (!isMailConfigured()) {
    console.error('[MAIL] 이메일 인증 요청이 왔지만 메일 발송 설정이 없습니다');
    throw new HttpError(503, '지금은 메일을 보낼 수 없습니다. 잠시 후 다시 시도해 주십시오.');
  }
  const quota = await addressQuotaReason(db, toEmail);
  if (quota) {
    console.log(`[MAIL] 이메일 ${purpose}: 받는 주소 발송 한도(${quota}) → 발송 생략 user=${user.id}`);
    throw new HttpError(429, QUOTA_MESSAGE[quota]);
  }
  const code = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
  await db.query(
    `INSERT INTO email_codes (user_id, purpose, email, code_hash, expires_at)
     VALUES ($1, $2, $3, $4, NOW() + ($5 || ' minutes')::interval)`,
    [user.id, purpose, toEmail, hashEmailCode(purpose, user.id, code), String(EMAIL_CODE_TTL_MIN)]
  );
  await recordMailSend(db, toEmail, user.id, purpose);
  try {
    const messageId = await sendMail({
      to: toEmail,
      subject: `[시간의 상자] ${subject} ${code}`,
      text: `${user.nickname}님, ${lead}\n인증 코드: ${code}\n${tail}\n직접 요청하지 않으셨다면 이 메일은 무시하셔도 됩니다.`,
      html: codeMailHtml(user.nickname, lead, code, tail),
    });
    console.log(`[MAIL] 이메일 ${purpose} 코드 메일을 메일 서비스에 넘김 user=${user.id} → ${maskEmail(toEmail)} (id ${messageId})`);
  } catch (err) {
    console.error(`[MAIL] 이메일 ${purpose} 코드 메일 발송 실패 user=${user.id} · ${err.message}`);
    throw new HttpError(502, '메일을 보내지 못했습니다. 잠시 후 다시 시도해 주십시오.');
  }
}

// 코드 확인 (시도 횟수를 먼저 올리고 비교 → 한꺼번에 여러 번 보내도 5번까지만). 반환: 맞은 코드 행 { id, email }. 틀리거나 없으면 HttpError
async function checkEmailCode(userId, purpose, rawCode) {
  const code = typeof rawCode === 'string' ? rawCode.trim() : '';
  if (!/^\d{6}$/.test(code)) throw new HttpError(400, '인증 코드는 숫자 6자리입니다.');
  const result = await db.query(
    `UPDATE email_codes SET attempts = attempts + 1
     WHERE attempts < $3 AND id = (
       SELECT id FROM email_codes WHERE user_id = $1 AND purpose = $2 AND expires_at > NOW() ORDER BY created_at DESC LIMIT 1)
     RETURNING id, email, code_hash, attempts`,
    [userId, purpose, EMAIL_CODE_MAX_ATTEMPTS]
  );
  const row = result.rows[0];
  if (!row) throw new HttpError(400, RESET_INVALID_MESSAGE);
  const expected = Buffer.from(row.code_hash, 'hex');
  const given = Buffer.from(hashEmailCode(purpose, userId, code), 'hex');
  if (expected.length !== given.length || !crypto.timingSafeEqual(expected, given)) {
    const left = EMAIL_CODE_MAX_ATTEMPTS - row.attempts;
    throw new HttpError(400, left > 0
      ? `인증 코드가 맞지 않습니다. (남은 시도 ${left}번)`
      : '인증 코드를 여러 번 틀려 무효가 되었습니다. 코드를 다시 받아 주십시오.');
  }
  return row;
}

async function loadMe(userId) {
  const result = await db.query(
    'SELECT id, email, nickname, password_hash, email_verified_at FROM users WHERE id = $1',
    [userId]
  );
  if (!result.rows[0]) throw new HttpError(404, '사용자를 찾을 수 없습니다.');
  // 게스트는 이메일이 없으므로 먼저 계정을 저장해야 합니다
  if (!result.rows[0].email) throw new HttpError(400, '먼저 설정 → 계정 저장에서 이메일을 연결해 주십시오.');
  return result.rows[0];
}

router.post('/email/verify/send', verifyToken, emailLimiter, handle('서버 오류로 인증 코드를 보내지 못했습니다.', async (req) => {
  const me = await loadMe(req.user.userId);
  if (me.email_verified_at) throw new HttpError(400, '이미 인증된 이메일입니다.');
  await issueEmailCode(me, 'verify', me.email, {
    subject: '이메일 인증 코드',
    lead: '「시간의 상자」 이메일 인증 코드입니다.',
    tail: `${EMAIL_CODE_TTL_MIN}분 안에 게임의 설정 → 이메일 인증 화면에 입력해 주십시오.`,
  });
  return { message: '인증 코드를 보냈습니다. 메일함(스팸함 포함)을 확인해 주십시오.' };
}));

router.post('/email/verify/confirm', verifyToken, emailLimiter, handle('서버 오류로 인증하지 못했습니다.', async (req) => {
  const me = await loadMe(req.user.userId);
  if (me.email_verified_at) return { message: '이미 인증된 이메일입니다.', verified: true };
  const row = await checkEmailCode(me.id, 'verify', req.body.code);
  if (row.email !== me.email) throw new HttpError(400, RESET_INVALID_MESSAGE); // 그 사이 이메일이 바뀐 경우
  return withTransaction(async (client) => {
    await client.query('UPDATE users SET email_verified_at = NOW() WHERE id = $1', [me.id]);
    await client.query("DELETE FROM email_codes WHERE user_id = $1 AND purpose = 'verify'", [me.id]);
    let reward = 0;
    // 첫 인증 보상: 신화 조각 (계정당 1번, 이메일을 바꿔 다시 인증해도 다시 주지 않음)
    const first = await client.query('UPDATE users SET email_verify_rewarded = TRUE WHERE id = $1 AND NOT email_verify_rewarded', [me.id]);
    if (first.rowCount > 0) {
      const updated = await client.query(
        "UPDATE box_claims SET mythic_shards = mythic_shards + $2 WHERE user_id = $1 AND mode = 'collection'",
        [me.id, EMAIL_VERIFY_REWARD_SHARDS]
      );
      if (updated.rowCount > 0) reward = EMAIL_VERIFY_REWARD_SHARDS;
    }
    console.log(`[AUTH] 이메일 인증 완료 user=${me.id}${reward ? ` (보상 조각 ${reward})` : ''}`);
    return {
      message: reward ? `✅ 이메일 인증 완료! 💎 신화 조각 +${reward}` : '✅ 이메일 인증 완료!',
      verified: true,
      reward,
    };
  });
}));

router.post('/email/change/send', verifyToken, emailLimiter, handle('서버 오류로 인증 코드를 보내지 못했습니다.', async (req) => {
  const { newEmail, password } = req.body;
  if (typeof newEmail !== 'string' || typeof password !== 'string') throw new HttpError(400, '입력 형식이 올바르지 않습니다.');
  const email = cleanEmail(newEmail);
  if (!email) throw new HttpError(400, '올바른 이메일 형식이 아닙니다.');
  const me = await loadMe(req.user.userId);
  // 남의 기기에서 몰래 바꾸지 못하도록 현재 비밀번호 확인
  if (!(await bcrypt.compare(password, me.password_hash))) throw new HttpError(401, '현재 비밀번호가 올바르지 않습니다.');
  if (email === me.email.toLowerCase()) throw new HttpError(400, '지금 쓰는 이메일과 같습니다.');
  const taken = await db.query('SELECT 1 FROM users WHERE LOWER(email) = LOWER($1) AND id <> $2', [email, me.id]);
  if (taken.rows[0]) throw new HttpError(409, DUPLICATE_EMAIL_MESSAGE);
  // 한 계정이 이메일 변경으로 여러 주소에 메일을 보내지 못하게
  if ((await userSendsToday(db, me.id, 'change')) >= EMAIL_CHANGE_PER_DAY) {
    throw new HttpError(429, `이메일 변경은 하루 ${EMAIL_CHANGE_PER_DAY}번까지 요청할 수 있습니다. 내일 다시 시도해 주십시오.`);
  }
  await issueEmailCode(me, 'change', email, {
    subject: '이메일 변경 인증 코드',
    lead: '「시간의 상자」 계정 이메일을 이 주소로 바꾸기 위한 인증 코드입니다.',
    tail: `${EMAIL_CODE_TTL_MIN}분 안에 게임의 설정 → 이메일 변경 화면에 입력해 주십시오.`,
  });
  return { message: '새 이메일로 인증 코드를 보냈습니다. 메일함(스팸함 포함)을 확인해 주십시오.' };
}));

router.post('/email/change/confirm', verifyToken, emailLimiter, handle('서버 오류로 이메일을 바꾸지 못했습니다.', async (req) => {
  const me = await loadMe(req.user.userId);
  const row = await checkEmailCode(me.id, 'change', req.body.code);
  const oldEmail = me.email;
  const wasVerified = Boolean(me.email_verified_at);
  try {
    await withTransaction(async (client) => {
      const taken = await client.query('SELECT 1 FROM users WHERE LOWER(email) = LOWER($1) AND id <> $2', [row.email, me.id]);
      if (taken.rows[0]) throw new HttpError(409, DUPLICATE_EMAIL_MESSAGE);
      // 새 주소는 코드로 확인했으니 인증된 상태로
      await client.query('UPDATE users SET email = $1, email_verified_at = NOW() WHERE id = $2', [row.email, me.id]);
      await client.query('DELETE FROM email_codes WHERE user_id = $1', [me.id]);
    });
  } catch (err) {
    if (err.code === UNIQUE_VIOLATION) throw new HttpError(409, DUPLICATE_EMAIL_MESSAGE);
    throw err;
  }
  console.log(`[AUTH] 이메일 변경 완료 user=${me.id} ${maskEmail(oldEmail)} → ${maskEmail(row.email)}`);
  // 이전 주소가 인증돼 있었다면 알림 (몰래 바뀐 경우 알아챌 수 있게). 실패해도 변경은 유지
  // 보안 알림이라 발송 한도와 상관없이 보냅니다. (비밀번호 + 새 주소 코드로 변경에 성공했을 때만 나가서 남용할 수 없음)
  if (wasVerified && isMailConfigured()) {
    await recordMailSend(db, oldEmail, me.id, 'changed-notice');
    sendMail({
      to: oldEmail,
      subject: '[시간의 상자] 계정 이메일이 변경되었습니다',
      text: `${me.nickname}님, 「시간의 상자」 계정 이메일이 다른 주소로 변경되었습니다.\n직접 바꾸지 않으셨다면 개인정보처리방침의 문의처로 바로 연락해 주십시오.`,
      html: `<div style="font-family:sans-serif;line-height:1.6"><p>${escapeHtmlText(me.nickname)}님, 「시간의 상자」 계정 이메일이 다른 주소로 변경되었습니다.</p><p>직접 바꾸지 않으셨다면 개인정보처리방침의 문의처로 바로 연락해 주십시오.</p></div>`,
    }).catch(err => console.error(`[MAIL] 이메일 변경 알림 발송 실패 user=${me.id} · ${err.message}`));
  }
  const user = { id: me.id, email: row.email, nickname: me.nickname, token_version: req.user.tv };
  // 토큰에 이메일이 들어 있어 새 토큰으로 바꿔 줍니다
  return { message: '✅ 이메일을 바꿨습니다.', user, token: signToken(user), verified: true };
}));

// 메일 본문(HTML)에 닉네임을 넣을 때 이스케이프
function escapeHtmlText(str) {
  return String(str).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// -------------------------------
// 예전에 나간 로그인 토큰을 바로 거절하고, 열려 있던 실시간 연결도 끊음 (비밀번호를 바꿨을 때 · 계정을 지웠을 때)
function dropSessions(userId) {
  forgetTokenVersion(userId);
  require('../lib/lobby').disconnectUser(userId);
}

// 계정과 모든 게임 데이터 삭제 (일반 · 게스트 공통)
async function deleteUserData(userId) {
  await withTransaction(async (client) => {
    // users를 참조하는 테이블부터 지웁니다. (나중에 생긴 표는 ON DELETE CASCADE로 함께 지워짐)
    for (const table of ['guestbook_reports', 'guestbook_entries', 'user_items', 'user_discoveries', 'rebirth_history', 'box_claims']) {
      await client.query(`DELETE FROM ${table} WHERE user_id = $1`, [userId]);
    }
    await client.query('DELETE FROM users WHERE id = $1', [userId]);
  });
  dropSessions(userId);
}

// 계정 삭제: POST /api/auth/delete-account
// -------------------------------
// 요청 형태: { "email": "...", "password": "..." }
// 앱 스토어 정책상 계정을 만들 수 있는 앱은 앱 안(과 웹)에서 계정을 지울 수 있어야 합니다.
// 로그인 없이도(웹 페이지에서) 쓸 수 있도록 이메일+비밀번호로 본인 확인을 합니다.
// 랭킹 기록·세이브·신화 도감 등 이 계정의 모든 데이터를 즉시 지우며, 되돌릴 수 없습니다.
const deleteLimiter = createLimiter({
  name: 'delete-account',
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: '시도가 너무 많습니다. 잠시 후 다시 시도해 주십시오.',
});

router.post('/delete-account', deleteLimiter, handle('서버 오류로 계정을 삭제하지 못했습니다.', async (req) => {
  const { password } = req.body;
  if (typeof req.body.email !== 'string' || typeof password !== 'string' || !req.body.email || !password) {
    throw new HttpError(400, '이메일과 비밀번호를 입력해 주십시오.');
  }

  const user = await findByEmail(cleanEmail(req.body.email), req.body.email, 'id, password_hash');
  const isMatch = await bcrypt.compare(password, user ? user.password_hash : DUMMY_PASSWORD_HASH);
  if (!user || !isMatch) throw new HttpError(401, '이메일 또는 비밀번호가 올바르지 않습니다.');

  await deleteUserData(user.id);

  return { message: '계정과 모든 게임 데이터를 삭제했습니다.' };
}));

module.exports = router;
