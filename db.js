// db.js
// PostgreSQL과의 연결을 담당하는 파일입니다.
// 다른 파일들(routes/auth.js, routes/box.js 등)에서는 이 파일을 불러와서
// db.query(...) 형태로 SQL을 실행하게 됩니다.

const { Pool } = require('pg');
require('dotenv').config({ quiet: true }); // quiet: dotenv 홍보 문구가 Render 로그에 찍히지 않게

// Pool은 DB 연결을 여러 개 미리 만들어두고 재사용하는 방식입니다.
// 매번 새로 연결하는 것보다 훨씬 효율적입니다.
// 진단용 로그: DATABASE_URL이 아예 비어있는지부터 확인
// (주소 안의 아이디·비밀번호는 남기지 않고, 어느 서버에 붙는지만 남깁니다)
if (!process.env.DATABASE_URL) {
  console.error('[DB] DATABASE_URL 환경변수가 설정되어 있지 않습니다. Render의 Environment 탭을 확인하세요.');
} else {
  let host = '알 수 없음';
  try { host = new URL(process.env.DATABASE_URL).host; } catch (err) { /* 형식이 이상해도 연결 시도에서 오류가 납니다 */ }
  console.log(`[DB] DATABASE_URL이 등록되어 있습니다 (서버: ${host})`);
}

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  // Neon 같은 클라우드 DB는 SSL 연결이 필수입니다.
  // 자동 시험(GitHub Actions)·로컬 DB처럼 SSL이 없는 DB는 DB_SSL=0 으로 끕니다. (운영 Render에는 넣지 않음)
  ssl: process.env.DB_SSL === '0' ? false : { rejectUnauthorized: false },
  // 연결이나 쿼리가 응답 없이 멈추면 그 요청이 끝나지 않고, 잠근 세이브 줄도 풀리지 않아
  // 그 계정의 게임 전체가 멈춘 것처럼 됩니다. 일정 시간이 지나면 오류로 끝냅니다.
  connectionTimeoutMillis: 10000, // 빈 연결을 10초 안에 못 얻으면 실패
  query_timeout: 20000,           // 쿼리 하나가 20초를 넘기면 실패
});

// 쉬고 있던 연결이 DB 쪽에서 끊겨도(Neon 절전 등) 서버가 죽지 않게 로그만 남깁니다.
pool.on('error', (err) => {
  console.error('[DB] 쉬고 있던 연결에서 오류:', err.message);
});

// 연결이 잘 되는지 서버 시작 시 한 번 확인합니다.
pool.connect((err, client, release) => {
  if (err) {
    console.error('[DB] 데이터베이스 연결 실패:', err.stack);
    return;
  }
  console.log('[DB] 데이터베이스 연결 성공');
  release(); // 확인용으로 잠깐 빌린 연결을 다시 반납
});

// 다른 파일에서 db.query('SELECT ...') 형태로 쓸 수 있도록 내보냅니다.
module.exports = {
  query: (text, params) => pool.query(text, params),
  // 여러 쿼리를 하나의 트랜잭션(전부 성공 or 전부 취소)으로 묶어야 할 때 사용합니다.
  // 예: 아이템 합성처럼 "차감 + 지급"을 동시에 안전하게 처리해야 하는 경우.
  getClient: () => pool.connect(),
  // 연결 풀 상태 (오류 로그용): 전체 / 놀고 있는 연결 / 연결을 기다리는 요청 수
  poolStats: () => ({ total: pool.totalCount, idle: pool.idleCount, waiting: pool.waitingCount }),
};
