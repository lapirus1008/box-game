// 진짜 서버 코드(server.js)를 같은 프로세스에서 띄우고 가상 시계로 돌림. 환경변수: DBN(DB 이름) · PORT · SRC(다른 코드 폴더)
// DB를 지우고 새로 만들기 때문에, 이 컴퓨터의 DB이면서 이름이 boxgame_sim 으로 시작할 때만 동작합니다. (운영 DB 보호)
const vt = require('./clock');
const http = require('http');
const { execFileSync } = require('child_process');
const fs = require('fs');
const REPO = vt.REPO;
const DBN = process.env.DBN || 'boxgame_sim';
const PORT = Number(process.env.PORT || 3950);
const PG = new URL(process.env.SIM_PG || 'postgresql://postgres:pg@localhost:5432');
if (!['localhost', '127.0.0.1'].includes(PG.hostname) || !/^boxgame_sim\w*$/.test(DBN)) throw new Error('이 컴퓨터의 boxgame_sim… DB에서만 돌릴 수 있습니다.');
const dbUrl = (name) => { const u = new URL(PG); u.pathname = `/${name}`; return String(u); };
Object.assign(process.env, { DATABASE_URL: dbUrl(DBN), DB_SSL: '0', JWT_SECRET: 'sim-secret', PORT: String(PORT), NODE_ENV: 'test' });
const agent = new http.Agent({ keepAlive: true, maxSockets: 4 });
function request(method, path, token, body) {
  return new Promise((resolve, reject) => {
    const data = body === undefined ? null : JSON.stringify(body);
    const req = http.request({ host: '127.0.0.1', port: PORT, method, path, agent, headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(data ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) } : {}) } }, res => {
      const chunks = []; res.on('data', c => chunks.push(c)); res.on('end', () => { const t = Buffer.concat(chunks).toString(); let j = null; try { j = JSON.parse(t); } catch (e) { j = { raw: t.slice(0, 200) }; } resolve({ status: res.statusCode, data: j, bytes: t.length }); });
    });
    req.on('error', reject); if (data) req.write(data); req.end();
  });
}
const api = (method, path, token, body) => vt.track(request(method, `/api${path}`, token, body));
async function boot(start, log) {
  const psql = (db, ...args) => execFileSync('psql', [dbUrl(db), '-q', ...args], { stdio: 'pipe' });
  psql('postgres', '-c', `drop database if exists ${DBN}`); psql('postgres', '-c', `create database ${DBN}`); psql('postgres', '-c', `alter database ${DBN} set synchronous_commit = off`);
  psql(DBN, '-f', `${REPO}/test/fixtures/base_schema.sql`);
  if (start) vt.now = new Date(start).getTime();
  const out = fs.createWriteStream(log);
  for (const k of ['log', 'warn', 'error']) console[k] = (...a) => out.write(`${new Date().toISOString()} ${k === 'log' ? '' : k.toUpperCase() + ' '}${a.map(x => (typeof x === 'string' ? x : require('util').inspect(x))).join(' ')}\n`);
  process.chdir(REPO);
  require(`${REPO}/server.js`);
  await vt.run((async () => { for (;;) { try { const r = await vt.track(request('GET', '/ping')); if (r.status === 200) return; } catch (e) { /* 아직 */ } await vt.sleep(50); } })());
  return { db: require(`${REPO}/db`) };
}
const say = (...a) => process.stdout.write(a.join(' ') + '\n');
module.exports = { vt, api, boot, say, REPO, PORT };
