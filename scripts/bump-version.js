// scripts/bump-version.js
// 화면 파일(public/)을 바꾼 뒤 커밋 전에 실행합니다:  node scripts/bump-version.js
// - index.html의 style.css · app.js · icons.js · art/manifest.js ?v= 값을 새 버전으로
// - public/version.json 갱신 → 이미 켜 둔 앱(플레이스토어 앱 포함)이 "새 버전" 안내를 띄움
// - sw.js의 CACHE_VERSION 갱신 → 오프라인용 저장본도 새로
// 버전 형식: 날짜 + 그날 순번 (예: 20261130b)
// 확인만:  node scripts/bump-version.js --check   (GitHub Actions "Check"가 실행: 세 곳의 버전이 같은지)

const fs = require('fs');
const path = require('path');

const pub = path.join(__dirname, '..', 'public');
const files = {
  index: path.join(pub, 'index.html'),
  version: path.join(pub, 'version.json'),
  sw: path.join(pub, 'sw.js'),
};

function current() {
  const index = fs.readFileSync(files.index, 'utf8');
  const fromIndex = [...index.matchAll(/\?v=([0-9a-z]+)"/g)].map(m => m[1]);
  const fromJson = fs.existsSync(files.version) ? JSON.parse(fs.readFileSync(files.version, 'utf8')).version : null;
  const swMatch = fs.readFileSync(files.sw, 'utf8').match(/const CACHE_VERSION = '([^']+)'/);
  return { fromIndex, fromJson, fromSw: swMatch ? swMatch[1] : null };
}

if (process.argv.includes('--check')) {
  const { fromIndex, fromJson, fromSw } = current();
  const all = new Set([...fromIndex, fromJson, fromSw]);
  if (all.size !== 1) {
    console.error(`버전이 서로 다릅니다: index.html ${[...new Set(fromIndex)].join(',')} · version.json ${fromJson} · sw.js ${fromSw}`);
    console.error('node scripts/bump-version.js 를 실행해 맞춰 주십시오.');
    process.exit(1);
  }
  console.log(`버전 일치: ${fromJson}`);
  process.exit(0);
}

// 한국 시간 기준 날짜
const today = new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10).replace(/-/g, '');
const { fromIndex } = current();
const usedToday = fromIndex.filter(v => v.startsWith(today)).map(v => v.slice(8)).sort((a, b) => a.length - b.length || a.localeCompare(b));
const lastLetter = usedToday.length ? usedToday[usedToday.length - 1] : '';
// a → b … → z → za → zb … (하루 26번이 넘어도 알파벳만, 글자 순서대로 커지게)
const nextLetter = !lastLetter ? 'a'
  : lastLetter.endsWith('z') ? `${lastLetter}a`
  : lastLetter.slice(0, -1) + String.fromCharCode(lastLetter.charCodeAt(lastLetter.length - 1) + 1);
const version = `${today}${nextLetter}`;

let index = fs.readFileSync(files.index, 'utf8');
index = index.replace(/\?v=[0-9a-z]+"/g, `?v=${version}"`);
fs.writeFileSync(files.index, index);
fs.writeFileSync(files.version, `${JSON.stringify({ version }, null, 2)}\n`);
let sw = fs.readFileSync(files.sw, 'utf8');
sw = sw.replace(/const CACHE_VERSION = '[^']+'/, `const CACHE_VERSION = '${version}'`);
fs.writeFileSync(files.sw, sw);
console.log(`새 버전: ${version}`);
