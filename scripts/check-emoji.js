// scripts/check-emoji.js
// 화면에 나갈 수 있는 코드(public · game · routes · lib)에 쓰인 이모지가 모두 public/icons.js의 ICON_MAP에
// 등록돼 있는지 검사합니다. 등록되지 않은 이모지는 그림으로 바뀌지도, 지워지지도 않고 화면에 그대로 나옵니다.
// 실행: node scripts/check-emoji.js   (GitHub Actions "Check"에서도 자동 실행)

const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const iconsSource = fs.readFileSync(path.join(root, 'public/icons.js'), 'utf8');
const mapBlock = iconsSource.slice(iconsSource.indexOf('const ICON_MAP'), iconsSource.indexOf('};', iconsSource.indexOf('const ICON_MAP')));
const known = new Set([...mapBlock.matchAll(/'([^']+)':/g)].map(m => m[1].replace('️', '')));

const EMOJI_RE = /(?![★☆✦✧✔✓✕➤])[⌀-⏿☀-➿⬀-⯿\u{1F000}-\u{1FAFF}]️?/gu;
const dirs = ['public', 'game', 'routes', 'lib'];
const skipFiles = new Set(['public/icons.js', 'public/privacy.html', 'public/delete-account.html']);

const problems = [];
for (const dir of dirs) {
  for (const name of fs.readdirSync(path.join(root, dir))) {
    const rel = `${dir}/${name}`;
    if (!/\.(js|html)$/.test(name) || skipFiles.has(rel)) continue;
    fs.readFileSync(path.join(root, rel), 'utf8').split('\n').forEach((line, i) => {
      const trimmed = line.trim();
      if (trimmed.startsWith('//') || trimmed.startsWith('*') || trimmed.startsWith('<!--')) return;
      for (const m of line.matchAll(EMOJI_RE)) {
        const base = m[0].replace('️', '');
        if (!known.has(base)) problems.push(`${rel}:${i + 1}  ${base}  (U+${base.codePointAt(0).toString(16).toUpperCase()})`);
      }
    });
  }
}

if (problems.length) {
  console.error('public/icons.js ICON_MAP에 없는 이모지:');
  problems.forEach(p => console.error(`  ${p}`));
  process.exit(1);
}
console.log(`이모지 검사 통과 (등록 ${known.size}종)`);
