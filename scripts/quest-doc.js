// scripts/quest-doc.js
// 퀘스트 표와 이야기 글을 읽기 쉬운 문서로 만듭니다:  node scripts/quest-doc.js  → docs/QUESTS.md
// 글과 숫자는 game/story.js(메인) · game/quests.js(서브 · 반복) · game/huntrank.js(주간 랭킹)를 그대로 옮긴 것입니다. 고칠 때는 그 파일을 고치고 다시 만듭니다.
// (문서가 표와 다르면 npm test 가 알려 줍니다)

const fs = require('fs');
const path = require('path');
const Q = require('../game/quests');
const { FINAL } = require('../game/story');
const R = require('../game/huntrank');

const WHO = { chief: '촌장', smith: '대장장이', clerk: '의뢰인', guard: '파수꾼', you: '설명' };
const RARITY = { common: '일반', rare: '희귀', epic: '영웅', legendary: '전설', mythic: '신화' };
const SLOT = { weapon: '무기', gloves: '장갑', boots: '장화', charm: '부적' };
const n = (v) => Number(v).toLocaleString('ko-KR');
const reward = (r) => [r.stones && `강화석 ${n(r.stones)}`, r.boxes && `상자 ${n(r.boxes)}`, r.shards && `신화 조각 ${n(r.shards)}`, r.gear && `${RARITY[r.gear.rarity]} ${SLOT[r.gear.slot]}`].filter(Boolean).join(' · ');
const tale = (list) => list.map(x => (Array.isArray(x) && x[0] !== 'you' ? `> **${WHO[x[0]]}** ${x[1]}` : `> ${Array.isArray(x) ? x[1] : x}`)).join('\n>\n');

function build() {
  const out = [`# 퀘스트와 이야기

이 문서는 \`node scripts/quest-doc.js\`가 자동으로 만듭니다. 직접 고치지 말고 \`game/story.js\`(메인 이야기) · \`game/quests.js\`(서브 · 반복)를 고친 뒤 다시 만드십시오.

- 메인: ${Q.CHAPTERS.length}장 ${Q.MAIN.length}단계. 1장은 튜토리얼(누를 곳에 테두리 표시), 2~5장은 이야기. 장이 끝날 때마다 시간의 조각 하나
- 메인을 모두 끝내면: ${reward(FINAL.main.reward)} + 이름표 "${FINAL.main.title}"
- 서브를 모두 끝내면: ${reward(FINAL.sub.reward)}
- "지금부터"가 붙은 목표는 그 단계가 시작된 뒤부터 셉니다. 나머지는 전에 한 것도 셉니다.
- 장비 보상은 받을 때의 내 사냥 레벨로 나옵니다.`];
  Q.CHAPTERS.forEach((c, i) => {
    out.push(`## ${i + 1}장 ${c.title}${c.tutorial ? ' (튜토리얼)' : ''}`, tale(c.open),
      ['| 단계 | 말하는 사람 | 목표 | 보상 | 대사 |', '|---|---|---|---|---|', ...c.steps.map((s, k) =>
        `| ${k + 1} | ${WHO[s.npc]} | ${s.text}${s.from === 'now' ? ' (지금부터)' : ''} | ${reward(s.reward)} | ${s.say} |`)].join('\n'),
      `**${i + 1}장 끝**`, tale(c.close));
  });
  const v = Q.view(Q.normalize({}), { level: 10, best: {} });
  out.push('## 서브 (대장장이)', '단계마다 보상이 커집니다. 횟수는 처음부터 모두 셉니다.',
    ['| 목표 | 단계별 횟수 |', '|---|---|', ...Q.SUB.filter(d => !d.apart).map(d => `| ${d.text} | ${d.goals.map(n).join(' → ')} |`)].join('\n'),
    ...Q.SUB.filter(d => d.apart).flatMap(d => [`**${d.text}**: 사냥 레벨 ${d.from}부터 보입니다. 층마다 한 번 받고, 서브를 모두 끝내는 조건에는 들어가지 않습니다.`,
      [`| 목표 | 보상 | 이름표 |`, '|---|---|---|', ...d.goals.map((g, i) => `| ${g}${d.unit} (${g * 5}웨이브) | ${reward(d.rewards[i])} | ${d.titles[i] || ''} |`)].join('\n')]),
    '## 반복 (의뢰인)', '보상은 내 사냥 레벨에 맞춰 커집니다. 아래는 레벨 10일 때입니다. 매일 · 매주 의뢰는 오전 9시(주간은 월요일)에 새로 열립니다.',
    ['| 종류 | 목표 | 보상 (레벨 10) |', '|---|---|---|', ...v.repeat.map(c => `| ${{ day: '매일', week: '매주', loop: '계속' }[c.type]} | ${c.text} | ${reward(c.reward)} |`)].join('\n'),
    '## 주간 사냥 랭킹', `몬스터를 잡으면 점수가 쌓이고, 월요일 오전 9시에 순위가 정해집니다. ${n(R.MIN_SCORE)}점부터 보상을 받습니다. 점수 계산은 \`game/huntrank.js\`에 있습니다.`,
    ['| 순위 | 보상 (레벨 10) |', '|---|---|', ...R.rewardTable(10).map(t => `| ${t.label} | ${reward(t.reward)} |`)].join('\n'));
  return `${out.join('\n\n')}\n`;
}

const FILE = path.join(__dirname, '..', 'docs', 'QUESTS.md');
if (require.main === module) { fs.writeFileSync(FILE, build()); console.log(`만들었습니다: ${FILE}`); }
module.exports = { build, FILE };
