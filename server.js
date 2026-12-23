// server.js
// 이 프로젝트의 진입점(entry point)입니다.
// "node server.js"로 실행하면 이 파일부터 시작해서 서버가 켜집니다.

// 1. 필요한 모듈 불러오기
require('dotenv').config({ quiet: true }); // .env 파일의 값을 process.env로 읽어올 수 있게 함 (quiet: 홍보 문구를 로그에 안 찍음)
const express = require('express');
const cors = require('cors');
const db = require('./db'); // 방금 만든 db.js를 불러옴
const { createLimiter, userOrIpKey } = require('./lib/rateLimit');
const { logRequestError } = require('./lib/http');

// 2. express 앱 생성
const app = express();

// 요청이 Render의 프록시를 거쳐 들어오므로 바로 앞 프록시 하나를 믿습니다. (https 여부 등을 바르게 읽음)
// 접속한 사람의 IP는 이 값만으로는 알 수 없어서 lib/rateLimit.js clientIp 를 씁니다.
app.set('trust proxy', 1);
app.disable('x-powered-by'); // 서버 종류(Express)를 알리지 않음

// 기본 보안 머리글: API 응답이 다른 사이트 화면에 끼워지거나(클릭재킹) 다른 형식으로 해석되지 않게
app.use((req, res, next) => {
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer',
    'Strict-Transport-Security': 'max-age=15552000',
  });
  next();
});

// 3. 미들웨어 설정
// 미들웨어란 요청(request)이 실제 처리되기 전에 거치는 중간 단계입니다.
app.use(cors()); // 다른 주소(프론트엔드)에서 오는 요청을 허용
// 요청 body를 JSON으로 자동 해석. 크기를 제한해서 일부러 거대한 body를 보내 서버 메모리/CPU를 소모시키는 공격을 막습니다.
// 글자 사이의 NUL(\u0000)은 DB가 저장을 거부해 500 오류가 나므로 읽을 때 지웁니다.
app.use(express.json({ limit: '10kb', reviver: (key, value) => (typeof value === 'string' && value.includes('\u0000') ? value.replaceAll('\u0000', '') : value) }));

// 모든 API에 적용되는 기본 방어선. IP 하나가 짧은 시간에 너무 많은 요청을 보내는 걸 막습니다.
// 모바일 통신망·같은 와이파이는 여러 사람이 IP 하나를 같이 쓰므로 넉넉하게 둡니다.
// (계정별 제한은 아래 boxLimiter, 로그인/가입은 routes/auth.js에 더 엄격한 제한이 따로 있습니다.)
// 로그인한 요청은 계정마다, 아니면 IP마다 셉니다. (같은 와이파이·통신사 망은 여러 사람이 IP 하나를 같이 써서,
// IP로만 세면 남의 요청 때문에 내 게임이 막힐 수 있음) 아래 계정별 한도보다 넉넉하게 둡니다.
const globalLimiter = createLimiter({
  name: 'global',
  windowMs: 60 * 1000, // 1분
  max: 1500,           // 계정(또는 IP)마다 분당 1500회까지
  keyGenerator: userOrIpKey,
});
app.use(globalLimiter);

// 서버 깨우기용 가벼운 라우트 (GitHub Actions가 10분마다 호출)
// DB는 건드리지 않습니다. DB까지 24시간 깨워 두면 Neon 무료 사용 시간 한도를 넘을 수 있어서,
// 서버(Render)만 깨어 있게 하고 DB는 필요할 때 깨어나게(1초 이내) 둡니다.
app.get('/ping', (req, res) => {
  res.json({ status: 'ok', serverTime: new Date() });
});

// 화면 설정 (로그인 전에 읽음)
// - APP_ONLY=1 (Render 환경변수): 웹 브라우저에서는 게임 대신 "앱으로 받기" 안내만 보입니다.
//   앱(TWA) 안이거나 운영자(ADMIN_EMAIL) 계정이면 그대로 들어갑니다. 화면에서만 막는 가벼운 장치입니다.
// - PLAY_URL: 안내 화면의 Google Play 주소 (없으면 기본 패키지 주소)
app.get('/api/config', (req, res) => {
  res.json({
    appOnly: process.env.APP_ONLY === '1',
    playUrl: process.env.PLAY_URL || 'https://play.google.com/store/apps/details?id=com.lapirus.boxgame',
  });
});

// 4. 기본 상태 확인용 라우트
// 브라우저에서 http://localhost:3000/health 로 접속하면 이 코드가 실행됩니다.
app.get('/health', async (req, res) => {
  try {
    // DB에도 실제로 잘 연결되는지 간단한 쿼리로 확인
    const result = await db.query('SELECT NOW()');
    res.json({
      status: 'ok',
      serverTime: new Date(),
      dbTime: result.rows[0].now,
    });
  } catch (err) {
    logRequestError(req, err, '[HEALTH]');
    res.status(500).json({ status: 'error', message: 'DB 연결에 실패했습니다.' });
  }
});

// 5. 라우트 연결
const authRoutes = require('./routes/auth');
app.use('/api/auth', authRoutes);

// 골드/아이템 계산은 전부 서버가 하고 있어서 값 자체를 조작당할 위험은 없지만,
// 초당 수십~수백 번씩 스크립트로 두드리는 건 서버 부하와 DB 커넥션을 불필요하게 소모시키므로 별도로 더 제한합니다.
const boxLimiter = createLimiter({
  name: 'box',
  windowMs: 60 * 1000, // 1분
  // 계정마다 분당 1200회까지 = 초당 20번을 1분 내내.
  // 사람이 손가락으로 가장 빠르게 연타해도(두 손가락 번갈아 초당 15~20번) 막히지 않고, 스크립트 폭주만 걸리는 수치
  max: 1200,
  keyGenerator: userOrIpKey,
});

const boxRoutes = require('./routes/box');
app.use('/api/box', boxLimiter, boxRoutes);

// 방명록: 글쓰기 간격은 라우트에서 따로 제한합니다.
const guestbookRoutes = require('./routes/guestbook');
app.use('/api/guestbook', boxLimiter, guestbookRoutes);

// 차단 목록 (신고는 광장 실시간 연결에서 받음)
const socialRoutes = require('./routes/social');
app.use('/api/social', boxLimiter, socialRoutes);

// 푸시 알림 구독 (창고 가득 · 상자 가득 · 레이드)
app.use('/api/push', boxLimiter, require('./routes/push'));

// 게임 안 의견 보내기 (운영자 메일로)
app.use('/api/feedback', boxLimiter, require('./routes/feedback'));

// 광장 스킬 (스킬 포인트 · 배우기 · 조각으로 포인트 사기)
app.use('/api/skills', boxLimiter, require('./routes/skills'));
// 사냥 장비 (착용 · 분해 · 가방 아이템으로 강화)
app.use('/api/gear', boxLimiter, require('./routes/gear'));
// 광장 NPC 퀘스트 · 주간 사냥 랭킹
app.use('/api/quests', boxLimiter, require('./routes/quests'));
app.use('/api/hunt-rank', boxLimiter, require('./routes/huntRank'));

// 운영자 처리 화면 (운영 검토 메일의 버튼 · 서명 링크로만 동작)
app.use('/api/admin', require('./routes/admin'));

// 화면(브라우저)에서 난 오류를 Render 로그로 받아 둡니다.
// 사용자가 캡처해 주지 않아도 "화면을 그리지 못했습니다" 같은 오류를 서버에서 확인할 수 있습니다.
// 로그만 남기고 DB는 쓰지 않습니다. 너무 자주 보내지 않도록 별도로 제한합니다.
const clientErrorLimiter = createLimiter({
  name: 'client-error',
  windowMs: 60 * 1000,
  max: 10,
  keyGenerator: userOrIpKey,
});
const clip = (value, max) => String(value == null ? '' : value).replace(/\s+/g, ' ').slice(0, max);
app.post('/api/client-error', clientErrorLimiter, (req, res) => {
  const body = req.body || {};
  const key = userOrIpKey(req);
  console.warn(
    `[CLIENT] ${key} · ${clip(body.where, 40)} · ${clip(body.message, 300)}` +
    (body.stack ? `\n  ${clip(body.stack, 600)}` : '') +
    ` · ${clip(req.headers['user-agent'], 120)}`
  );
  res.status(204).end();
});

// 위의 라우트에서 처리하지 못한 오류가 마지막으로 오는 곳입니다.
// - 잘못된 JSON 본문(예: 깨진 요청): 서버 오류가 아니라 400으로 짧게 답합니다.
// - 그 밖의 오류: 어느 요청에서 났는지와 함께 로그를 남기고 500 JSON으로 답합니다.
//   (기본 처리기는 HTML 오류 페이지를 돌려줘서 화면이 응답을 읽지 못했습니다)
app.use((err, req, res, next) => {
  if (err && (err.type === 'entity.parse.failed' || err.type === 'entity.too.large')) {
    return res.status(err.status || 400).json({ message: '요청 형식이 올바르지 않습니다.' });
  }
  logRequestError(req, err, '[SERVER 500]');
  if (res.headersSent) return next(err);
  res.status(500).json({ message: '서버 오류가 발생했습니다.' });
});

// 어디서도 잡지 못한 오류도 로그에 머리말을 붙여 남깁니다. (서버가 갑자기 재시작될 때 원인 확인용)
process.on('unhandledRejection', (reason) => {
  console.error('[PROCESS] 처리되지 않은 Promise 오류:', reason && reason.stack ? reason.stack : reason);
});
process.on('uncaughtException', (err) => {
  console.error('[PROCESS] 처리되지 않은 오류로 서버를 재시작합니다:', err && err.stack ? err.stack : err);
  process.exit(1);
});

// Render 무료 서버는 15분 동안 외부 요청이 없으면 잠듭니다(다음 접속 때 깨어나는 데 30초~1분).
// 서버가 10분마다 자기 공개 주소의 /ping 을 호출해서 스스로 깨어 있게 합니다. (DB는 건드리지 않음)
// RENDER_EXTERNAL_URL 은 Render가 자동으로 넣어 주는 값이라, 로컬에서는 실행되지 않습니다.
// Render 유료 플랜으로 바꾸면 필요 없습니다(그대로 둬도 무해).
const SELF_PING_INTERVAL_MS = 10 * 60 * 1000;
function startSelfPing() {
  const baseUrl = process.env.RENDER_EXTERNAL_URL;
  if (!baseUrl || typeof fetch !== 'function') return;
  setInterval(() => {
    fetch(`${baseUrl}/ping`).catch(err => console.error('[SELF-PING] 실패:', err.message));
  }, SELF_PING_INTERVAL_MS);
  console.log(`[SELF-PING] ${SELF_PING_INTERVAL_MS / 60000}분마다 ${baseUrl}/ping 호출`);
}

// 6. DB 구조를 최신으로 맞춘 뒤 서버 실행
// 마이그레이션이 실패하면 새 기능이 동작하지 않으므로 로그를 크게 남깁니다.
// (그래도 서버는 켜서, 기존 기능과 /health 확인은 가능하게 둡니다)
const { runMigrations, logSchemaChecks } = require('./lib/migrate');
const { describeError } = require('./lib/http');
const PORT = process.env.PORT || 3000;
runMigrations()
  .catch(err => console.error(
    `[MIGRATE] 마이그레이션 실패! ${err.migrationFile || ''} 부터 Neon 콘솔에서 직접 실행해 주십시오. · ${describeError(err)}`
  ))
  .then(() => logSchemaChecks())
  .catch(err => console.error(`[DB] CHECK 제약 확인 실패 · ${describeError(err)}`))
  .finally(() => {
    const server = app.listen(PORT, () => {
      console.log(`[SERVER] 서버가 포트 ${PORT} 에서 실행 중입니다`);
      startSelfPing();
    });
    // 광장(대기실) 실시간 연결은 같은 서버·포트의 /lobby 주소로 받습니다. (lib/lobby.js)
    require('./lib/lobby').attachLobby(server);
    require('./lib/push').start(); // 푸시 알림: 때가 된 "가득" 알림을 1분마다 보냄
  });