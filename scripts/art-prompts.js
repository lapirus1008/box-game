// scripts/art-prompts.js
// AI 그림(드리미나 등) 요청서 docs/ART_PROMPTS.md 를 만듭니다. 게임 데이터(아이템 이름·신화 테마·모양)에서
// 프롬프트를 조립하므로 아이템이 바뀌면 다시 실행하면 됩니다:  node scripts/art-prompts.js
// 그림 경로(ui/… · items/… · lobby/…)는 public/icons.js ICON_MAP · scripts/process_art.py 와 같아야 합니다.

const fs = require('fs');
const path = require('path');
const { TREASURES } = require('../game/config');
const { MYTHICS } = require('../game/mythics');

const GREEN_BG = 'flat solid pure green (#00FF00) background';
const MAGENTA_BG = 'flat solid pure magenta (#FF00FF) background';
const NO_EXTRAS = 'no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow';

const STYLE = {
  item: 'single game item icon for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle, the object fills about 80% of the frame',
  ui: 'simple game UI icon for a mobile fantasy treasure-collecting game, hand-painted digital art, chunky readable shape with a thin dark outline, minimal detail so it reads clearly at very small size, soft lighting, rich colors',
  chest: 'hero treasure chest illustration for the main screen of a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, chunky cute proportions, soft lighting, rich colors, all three chests must be the identical chest design, same size and same camera angle',
  lobby: 'map decoration sprite for a cozy top-down park in a mobile game, 3/4 top-down view, hand-painted digital art, soft lighting, rich colors, the object only',
};

// ---------- UI 아이콘 (2x2 한 장에 4종) ----------
// green: 초록 물체가 있으면 배경을 마젠타로 (초록 배경과 섞이지 않게)
const UI_SHEETS = [
  { id: 'U01', note: '아래 탭 (홈 · 가방 · 도감 · 강화)', cells: [
    ['ui/home', '홈 탭', 'a cozy small cottage house with a red roof'],
    ['ui/bag', '가방 탭', 'a brown leather adventurer backpack'],
    ['ui/book', '도감 탭 · 수집모드', 'an ornate closed codex book with a gem on the cover'],
    ['ui/anvil', '강화 탭', 'a blacksmith anvil with a small hammer resting on it'],
  ] },
  { id: 'U02', note: '아래 탭 (랭킹 · 광장 · 방명록) · 설정', cells: [
    ['ui/trophy', '랭킹 탭', 'a golden trophy cup'],
    ['ui/plaza', '광장 탭', 'a striped red and white festival tent with a small flag'],
    ['ui/chat', '방명록 탭 · 채팅', 'a rounded cream speech bubble with a gold rim'],
    ['ui/gear', '설정', 'a bronze cogwheel'],
  ] },
  { id: 'U03', note: '재화 · 상자 (가장 자주 보임)', cells: [
    ['ui/gold', '골드', 'a small stack of shiny gold coins'],
    ['ui/shard', '신화 조각', 'a glowing pink and violet crystal shard'],
    ['ui/box', '상자', 'a closed wooden treasure box with iron bands'],
    ['ui/golden', '황금 상자', 'a shining golden treasure chest with silver bands and a red jewel lock'],
  ] },
  { id: 'U04', note: '스킬 · 시간', cells: [
    ['ui/sparkle', '신화 스킬 · 반짝임', 'a four-pointed magic sparkle star, gold and white'],
    ['ui/bolt', '충전 · 수입 2배', 'a lightning bolt, electric yellow'],
    ['ui/hourglass', '자동 개봉 시간 · 보관', 'a brass hourglass with blue sand'],
    ['ui/clock', '타이머 · 남은 시간', 'a brass pocket stopwatch'],
  ] },
  { id: 'U05', note: '미션 · 잠금 · 합성', cells: [
    ['ui/calendar', '미션 · 시즌', 'a paper page calendar with a red ring binding'],
    ['ui/lock', '잠금', 'a closed golden padlock'],
    ['ui/unlock', '잠금 해제', 'an open golden padlock'],
    ['ui/hammer', '합성 · 분해 · 강화 할인', 'a crafting hammer with a wooden handle'],
  ] },
  { id: 'U06', note: '효과 (할인 · 행운 · 천장 · 불꽃)', green: true, cells: [
    ['ui/tag', '할인', 'a paper price tag with a string'],
    ['ui/clover', '행운', 'a green four-leaf clover'],
    ['ui/blossom', '신화 천장', 'a pink cherry blossom flower'],
    ['ui/flame', '불꽃 · 확정', 'a stylized orange flame'],
  ] },
  { id: 'U07', note: '초월 · 레이드 · 업적 · 기록모드', cells: [
    ['ui/galaxy', '초월 · 은하', 'a swirling purple and blue galaxy spiral inside a small round orb'],
    ['ui/dragon', '레이드 (거대 황금 상자)', 'a cute red dragon head emblem'],
    ['ui/medal', '업적', 'a gold achievement medal with a blue ribbon'],
    ['ui/flag', '기록모드', 'a checkered race flag on a short pole'],
  ] },
  { id: 'U08', note: '왕관 · 자동화 · 연구 · 신화 상자', cells: [
    ['ui/crown', '신화 마스터 · MVP', 'a golden royal crown with red gems'],
    ['ui/automaton', '자동화', 'a small brass clockwork robot'],
    ['ui/research', '수집가의 연구', 'a magnifying glass over an old scroll'],
    ['ui/orb', '신화 상자 (봉인)', 'a crystal ball on a small stand with violet mist inside'],
  ] },
  { id: 'U09', note: '칭호 메달', green: true, cells: [
    ['ui/sprout', '초보 수집가', 'a small green sprout with two leaves'],
    ['ui/bronze', '브론즈 수집가', 'a bronze medal with a red ribbon, plain face'],
    ['ui/silver', '실버 수집가', 'a silver medal with a blue ribbon, plain face'],
    ['ui/goldmedal', '골드 수집가', 'a gold medal with a purple ribbon, plain face'],
  ] },
  { id: 'U10', note: '테마 세트 (서리 · 조수 · 신록 · 그림자)', green: true, cells: [
    ['ui/frost', '서리', 'a glittering ice snowflake crystal'],
    ['ui/tide', '조수', 'a curling teal ocean wave'],
    ['ui/leaf', '신록', 'a fresh green leaf'],
    ['ui/shadow', '그림자', 'a dark crescent moon with a purple edge'],
  ] },
  { id: 'U11', note: '테마 세트 (심연) · 나머지 칸은 비움', cells: [
    ['ui/abyss', '심연', 'a swirling dark navy void portal with cyan light at its edge'],
    ['-', '(비움)', 'leave this quadrant empty'],
    ['-', '(비움)', 'leave this quadrant empty'],
    ['-', '(비움)', 'leave this quadrant empty'],
  ] },
  { id: 'U12', note: '광장 스킬 버튼 (강타 · 회오리 · 얼음 결박 · 질주)', cells: [
    ['ui/skill_smash', '강타', 'a heavy golden war hammer striking down with a bright orange impact burst'],
    ['ui/skill_whirl', '회오리', 'a swirling cyan tornado whirlwind'],
    ['ui/skill_freeze', '얼음 결박', 'a pale blue ice crystal snowflake with frosty shards'],
    ['ui/skill_haste', '질주', 'a winged golden boot'],
  ] },
  { id: 'U13', note: '사냥 장비 부위 (무기 · 장갑 · 장화 · 부적)', cells: [
    ['ui/gear_weapon', '무기', 'a short steel sword with a golden hilt'],
    ['ui/gear_gloves', '장갑', 'a pair of brown leather adventurer gloves with metal knuckle plates'],
    ['ui/gear_boots', '장화', 'a pair of sturdy brown leather adventurer boots'],
    ['ui/gear_charm', '부적', 'a round lucky charm amulet with a green gem on a red string'],
  ] },
  { id: 'U14', note: '사냥터 버튼 · 나머지 칸은 비움', cells: [
    ['ui/hunt', '사냥터', 'two crossed swords over a small wooden shield'],
    ['-', '(비움)', 'leave this quadrant empty'],
    ['-', '(비움)', 'leave this quadrant empty'],
    ['-', '(비움)', 'leave this quadrant empty'],
  ] },
];

// ---------- 홈 화면 큰 상자 (한 장에 같은 상자의 상태 3가지) ----------
// 같은 상자여야 하므로 반드시 한 장에 함께 만듭니다. 쓰이는 곳: public/app.js applyChestArt
const CHEST_SHEETS = [
  { id: 'C01', note: '홈 화면 큰 상자 (닫힘 · 살짝 열림 · 활짝 열림)', cells: [
    ['chest/closed', '닫힌 상자 (평소)', 'a closed ornate treasure chest made of warm brown wood with polished gold metal bands and corners, the front lock is a round golden clock-face emblem with a small blue gem at the center, front 3/4 view'],
    ['chest/ajar', '살짝 열린 상자 (열 상자가 있을 때 들썩임)', 'the exact same treasure chest with the lid lifted just slightly, warm golden light leaking out of the gap, same angle'],
    ['chest/open', '활짝 열린 상자 (열 때)', 'the exact same treasure chest with the lid fully open, bright golden light and sparkles bursting upward from inside, same angle'],
    ['-', '(비움)', 'leave this quadrant empty'],
  ] },
];

// ---------- 광장 소품 ----------
const LOBBY_SHEETS = [
  { id: 'L01', note: '광장 가운데 · 연못', green: true, cells: [
    ['lobby/fountain', '분수', 'a round stone fountain with blue water'],
    ['lobby/duck', '오리', 'a cute white duck swimming'],
    ['lobby/lotus', '연꽃', 'a pink lotus flower on a green lily pad'],
    ['lobby/ferris_wheel', '관람차', 'a small colorful ferris wheel'],
  ] },
  { id: 'L02', note: '천막 · 나무', green: true, cells: [
    ['lobby/tent', '천막', 'an orange camping tent'],
    ['lobby/camp', '야영지', 'a small campsite with a campfire and logs'],
    ['lobby/tree', '나무', 'a round leafy deciduous tree'],
    ['lobby/pine', '소나무', 'a tall pine tree'],
  ] },
  { id: 'L03', note: '나무 · 꽃', green: true, cells: [
    ['lobby/palm', '야자나무', 'a palm tree'],
    ['lobby/flower', '노란 꽃', 'a small cluster of yellow daisies'],
    ['lobby/tulip', '튤립', 'a small cluster of red tulips'],
    ['lobby/mushroom', '버섯', 'a red mushroom with white spots'],
  ] },
  { id: 'L04', note: '바위 · 해바라기 · 나머지 칸은 비움', green: true, cells: [
    ['lobby/rock', '바위', 'a grey boulder with a little moss'],
    ['lobby/sunflower', '해바라기', 'a tall sunflower'],
    ['-', '(비움)', 'leave this quadrant empty'],
    ['-', '(비움)', 'leave this quadrant empty'],
  ] },
  { id: 'L05', note: '광장 황금 상자 · 레이드 (거대 황금 상자 · 미믹)', cells: [
    ['lobby/golden_box', '황금 상자 (돌아다님)', 'a small cute shining golden treasure chest with silver bands and a red jewel lock, little sparkles on it'],
    ['lobby/raid_boss', '거대 황금 상자 (레이드)', 'a huge ornate golden treasure chest boss with a small crown on the lid, glowing red jewel eyes on the front, big and imposing but cute'],
    ['lobby/mimic', '미믹 (거대 상자를 지키는 작은 상자)', 'a small purple wooden mimic treasure chest monster with the lid slightly open showing cartoon teeth and a playful tongue, two round eyes, mischievous and cute'],
    ['-', '(비움)', 'leave this quadrant empty'],
  ] },
  { id: 'L06', note: '사냥터 몬스터 (상자벌레 · 날쌘 미믹 · 돌상자)', cells: [
    ['lobby/hunt_bug', '상자벌레 (보통)', 'a cute small beetle-like monster whose shell is a tiny wooden treasure chest, six little legs, round eyes'],
    ['lobby/hunt_fast', '날쌘 미믹 (빠름)', 'a small slim teal mimic treasure chest monster with little wings and speed lines, cheeky grin'],
    ['lobby/hunt_tank', '돌상자 (단단함)', 'a big chunky treasure chest monster made of grey stone blocks with moss, sleepy heavy eyes'],
    ['-', '(비움)', 'leave this quadrant empty'],
  ] },
  // 2x2 문구가 드리미나에서 거절되어 짧게 다시 쓴 것 (가로 한 줄, 16:9)
  { id: 'L07', note: '광장 NPC (촌장 · 대장장이 · 의뢰인) — 가로 한 줄 16:9, 왼쪽부터 차례로', cells: [
    ['lobby/npc_chief', '촌장 (메인 퀘스트)'],
    ['lobby/npc_smith', '대장장이 (서브 퀘스트)'],
    ['lobby/npc_clerk', '의뢰인 (반복 퀘스트)'],
  ], prompt: 'Three cute treasure chest mascots for a cozy mobile game, side by side in one row with wide space between them, same art style. Left: brown wooden chest with friendly eyes, fluffy white beard and a small gold crown. Middle: dark gray metal chest with friendly eyes, brown apron and a small toy hammer. Right: blue chest with friendly eyes, round glasses, a small cap and a paper scroll. Hand-painted digital art, soft lighting, full body, plain solid bright green background, no text, no shadow.' },
];

// ---------- 아이템 ----------
const RARITY_STYLE = {
  common: 'plain and modest design, slightly worn, muted colors',
  rare: 'polished design with cool blue accents',
  epic: 'precious design with deep purple accents',
  legendary: 'magnificent design with rich gold accents',
};
const BASIC_SUBJECT = {
  rusty_coin: ['an old rusty bronze coin with a worn engraving'],
  stone_carving: ['a small rough stone idol statue carving'],
  torn_map: ['a torn piece of old parchment treasure map with a red X mark'],
  small_gem: ['a small faceted blue gemstone'],
  silver_pouch: ['a small leather pouch full of silver coins, tied with string'],
  lucky_charm: ['a lucky charm amulet with a four-leaf clover inside', true],
  fairy_wing: ['a delicate translucent iridescent blue fairy wing'],
  dragon_scale: ['a single large glossy red dragon scale'],
  star_fragment: ['a jagged golden-white star fragment crystal'],
  phoenix_feather: ['a phoenix feather in fiery orange and gold'],
  hourglass_sand: ['a small glass vial of glowing golden sand'],
};
const THEME_STYLE = {
  frost: ['made of glittering ice crystal, pale blue and white palette, frost patterns', false],
  storm: ['charged with lightning, deep blue and electric yellow palette, small sparks on its surface', false],
  tide: ['ocean themed, teal and aquamarine palette, pearl and seashell details', false],
  gold: ['crafted from polished gold, warm gold palette with small ruby accents', false],
  galaxy: ['cosmic, deep indigo and violet palette with tiny stars and nebula swirls inside', false],
  flame: ['fiery, crimson and orange palette, ember and flame-shaped details', false],
  blossom: ['spring cherry blossom themed, soft pink and white palette with sakura petal details', false],
  verdant: ['nature themed, fresh green and wood brown palette, vines and leaves', true],
  shadow: ['dark shadow themed, black and deep purple palette, smoky wisps hugging its surface', false],
  abyss: ['abyssal deep-sea themed, dark navy palette with bioluminescent cyan accents', false],
};
const THEME_KO = { frost: '서리', storm: '폭풍', tide: '조수', gold: '황금', galaxy: '은하', flame: '불꽃', blossom: '꽃', verdant: '신록', shadow: '그림자', abyss: '심연' };
const MOTIF_SUBJECT = {
  compass: 'an ornate compass', crown: 'a royal crown', orb: 'a magic orb on a small stand', pearl: 'a large dragon pearl in a claw-shaped setting',
  star: 'a five-pointed star emblem', hourglass: 'an hourglass', hammer: 'a war hammer', feather: 'a long feather', key: 'an ornate key',
  chalice: 'a chalice', dice: 'a single magic die', bell: 'a bell', ring: 'a signet ring', eye: 'a mystical eye amulet',
  chest: 'a small treasure chest', book: 'a spellbook', wing: 'a single wing', lantern: 'a paper lantern', coin: 'an ancient coin',
  clover: 'a four-leaf clover charm', sun: 'a sun disc', mirror: 'a hand mirror', moon: 'a crescent moon pendant', shield: 'a shield', sword: 'a sword',
};
const TIER_STYLE = ['elegant simple design', 'ornate design', 'highly ornate design with inlaid gems', 'legendary masterpiece with intricate details and inlaid gems'];

function bg(green) { return green ? MAGENTA_BG : GREEN_BG; }

function sheetPrompt(style, sheet) {
  if (sheet.prompt) return sheet.prompt;
  const pos = ['Top-left', 'Top-right', 'Bottom-left', 'Bottom-right'];
  const cells = sheet.cells.map((c, i) => `${pos[i]}: ${c[2]}.`).join(' ');
  return `A 2x2 grid of four separate objects. Style: ${style}. Each object is centered in its own quarter with generous empty space around it, all four in the exact same art style and lighting, no grid lines, ${NO_EXTRAS}, ${bg(sheet.green)}. ${cells}`;
}

function itemPrompt(subject, extra, green) {
  return `${STYLE.item}. Subject: ${subject}, ${extra}. ${NO_EXTRAS}, isolated on a ${bg(green)}.`;
}

function sheetSection(title, style, sheets) {
  return sheets.map(s => [
    `### ${s.id} · ${s.note}`,
    '',
    '| 칸 | 파일 | 쓰이는 곳 |',
    '|---|---|---|',
    ...s.cells.map((c, i) => `| ${(s.prompt ? ['왼쪽', '가운데', '오른쪽'] : ['왼쪽 위', '오른쪽 위', '왼쪽 아래', '오른쪽 아래'])[i]} | \`${c[0]}\` | ${c[1]} |`),
    '',
    '```',
    sheetPrompt(style, s),
    '```',
    '',
  ].join('\n')).join('\n');
}

const basics = TREASURES.filter(t => t.rarity !== 'mythic');
const RARITY_KO = { common: '일반', rare: '희귀', epic: '영웅', legendary: '전설' };
const basicSection = basics.map(t => {
  const [subject, green] = BASIC_SUBJECT[t.key] || [t.name];
  return [
    `#### \`items/${t.key}\` · ${t.name} (${RARITY_KO[t.rarity]})`,
    `> ${t.flavor}`,
    '```',
    itemPrompt(subject, RARITY_STYLE[t.rarity], green),
    '```',
    '',
  ].join('\n');
}).join('\n');

const themes = Object.keys(THEME_STYLE);
// 신화 2x2 묶음: 같은 테마 4종씩 한 장 (M01~). 드리미나 한 번에 4종을 받아 생성 횟수를 줄입니다.
const ITEM_SHEET_STYLE = STYLE.item.replace('single game item icon', 'game item icons').replace(', the object fills about 80% of the frame', '');
const MYTHIC_SHEETS = [];
for (const theme of Object.keys(THEME_STYLE)) {
  const list = MYTHICS.filter(m => m.theme === theme);
  const [themeText, green] = THEME_STYLE[theme];
  for (let i = 0; i < list.length; i += 4) {
    const part = list.slice(i, i + 4);
    const cells = [0, 1, 2, 3].map(k => part[k]
      ? [`items/${part[k].key}`, `${part[k].name} (${'ⅠⅡⅢⅣ'[part[k].tier - 1]})`, `${MOTIF_SUBJECT[part[k].motif] || part[k].motif}, ${TIER_STYLE[part[k].tier - 1]}`]
      : ['-', '(비움)', 'leave this quadrant empty']);
    MYTHIC_SHEETS.push({ id: `M${String(MYTHIC_SHEETS.length + 1).padStart(2, '0')}`, note: `${THEME_KO[theme]} 테마`, green, cells,
      style: `${ITEM_SHEET_STYLE}. All four objects share one theme: ${themeText}` });
  }
}
const mythicSheetSection = MYTHIC_SHEETS.map(s => [
  `### ${s.id} · ${s.note}`,
  '',
  '| 칸 | 파일 | 이름 |',
  '|---|---|---|',
  ...s.cells.map((c, i) => `| ${(s.prompt ? ['왼쪽', '가운데', '오른쪽'] : ['왼쪽 위', '오른쪽 위', '왼쪽 아래', '오른쪽 아래'])[i]} | \`${c[0]}\` | ${c[1]} |`),
  '',
  '```',
  sheetPrompt(s.style, s),
  '```',
  '',
].join('\n')).join('\n');

const mythicSection = themes.map(theme => {
  const list = MYTHICS.filter(m => m.theme === theme);
  const [themeText, green] = THEME_STYLE[theme];
  return [
    `### 신화 · ${THEME_KO[theme]} 테마 (${list.length}종)`,
    '',
    ...list.map(m => [
      `#### \`items/${m.key}\` · ${m.name} (${'ⅠⅡⅢⅣ'[m.tier - 1]})`,
      `> ${m.flavor}`,
      '```',
      itemPrompt(MOTIF_SUBJECT[m.motif] || m.motif, `${themeText}, ${TIER_STYLE[m.tier - 1]}`, green),
      '```',
      '',
    ].join('\n')),
  ].join('\n');
}).join('\n');

// ---------- 진행 상황 · 지금 할 일 ----------
// 받았지만 파일로 저장되지 않아 다시 첨부가 필요한 것 (새로 만들 필요 없음)
const RESEND = [];
// 받았지만 다시 만드는 것이 좋은 것: [경로, 이유]
const REDO = [];
const done = (() => {
  try {
    const text = fs.readFileSync(path.join(__dirname, '..', 'public', 'art', 'manifest.js'), 'utf8');
    return new Set(Object.keys(JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1))));
  } catch (e) { return new Set(); }
})();
const allSheets = [...UI_SHEETS.map(s => ({ ...s, style: STYLE.ui })), ...LOBBY_SHEETS.map(s => ({ ...s, style: STYLE.lobby })), ...CHEST_SHEETS.map(s => ({ ...s, style: STYLE.chest }))];
const sheetPaths = s => s.cells.map(c => c[0]).filter(p => p !== '-');
const itemPromptByKey = {};
for (const t of basics) {
  const [subject, green] = BASIC_SUBJECT[t.key] || [t.name];
  itemPromptByKey[t.key] = { name: t.name, prompt: itemPrompt(subject, RARITY_STYLE[t.rarity], green) };
}
for (const m of MYTHICS) {
  const [themeText, green] = THEME_STYLE[m.theme];
  itemPromptByKey[m.key] = { name: m.name, prompt: itemPrompt(MOTIF_SUBJECT[m.motif] || m.motif, `${themeText}, ${TIER_STYLE[m.tier - 1]}`, green) };
}
const resendSet = new Set(RESEND);
const redoSet = new Set(REDO.map(r => r[0]));
const remainingSheets = allSheets.filter(s => !resendSet.has(s.id) && sheetPaths(s).some(p => !done.has(p)));
const remainingBasics = basics.filter(t => !done.has(`items/${t.key}`) && !resendSet.has(`items/${t.key}`));
const remainingMythics = MYTHICS.filter(m => !done.has(`items/${m.key}`) && !resendSet.has(`items/${m.key}`));
const doneCount = [...done].length;
const totalCount = allSheets.flatMap(sheetPaths).length + basics.length + MYTHICS.length;

const todoSection = [
  `## 지금 할 일 (완료 ${doneCount} / 전체 ${totalCount})`,
  '',
  ...(RESEND.length ? ['### 1. 다시 첨부만 해 주십시오 (새로 만들 필요 없음)',
  '이미 보내 주셨지만 파일로 저장되지 않은 그림입니다. **작업 중에 보낸 그림은 저장되지 않으니, 제 답이 끝난 뒤 새 메시지로** 보내 주십시오.',
  ''] : ['### 1. 다시 첨부할 것: 없음', '']),
  ...RESEND.map(id => {
    const sheet = allSheets.find(s => s.id === id);
    return sheet ? `- \`${id}\` · ${sheet.note}` : `- \`${id}\` · ${(itemPromptByKey[id.replace('items/', '')] || {}).name || ''}`;
  }),
  '',
  ...(REDO.length ? [] : ['### 2. 다시 만들 것: 없음', '']),
  ...(REDO.length ? ['### 2. 다시 만들어 주십시오'] : []),
  ...(REDO.length ? ['아이템은 **U01 그림을 참조 이미지로 넣고** 만들면 그림체가 맞습니다.', ''] : []),
  ...REDO.flatMap(([p, why]) => {
    const it = itemPromptByKey[p.replace('items/', '')];
    return [`#### \`${p}\` · ${it.name} — ${why}`, '```', it.prompt, '```', ''];
  }),
  '### 3. 남은 것',
  '',
  remainingSheets.length ? `- UI·광장 묶음: ${remainingSheets.map(s => `\`${s.id}\``).join(' · ')} (아래 1·2장의 프롬프트)` : (RESEND.length ? '- UI·광장 묶음: 다시 첨부할 것 외에는 모두 완료' : '- UI·광장 묶음: 모두 완료'),
  remainingBasics.length ? `- 일반~전설 아이템 ${remainingBasics.length}종 (프롬프트 바로 아래)` : '- 일반~전설 아이템: 모두 완료',
  `- 신화 아이템 ${remainingMythics.length}종: 한 장에 4종 묶음 ${MYTHIC_SHEETS.filter(sh => sh.cells.some(c => c[0] !== '-' && !done.has(c[0]))).map(sh => sh.id).join(' · ')} (아래 4장)`,
  '',
  ...remainingBasics.flatMap(t => {
    const it = itemPromptByKey[t.key];
    return [`#### \`items/${t.key}\` · ${it.name}`, '```', it.prompt, '```', ''];
  }),
].join('\n');

const uiCount = UI_SHEETS.flatMap(s => s.cells).filter(c => c[0] !== '-').length;
const lobbyCount = LOBBY_SHEETS.flatMap(s => s.cells).filter(c => c[0] !== '-').length;
const chestCount = CHEST_SHEETS.flatMap(s => s.cells).filter(c => c[0] !== '-').length;

const doc = `# AI 그림 요청서 (드리미나 등)

> 이 파일은 \`node scripts/art-prompts.js\`로 만듭니다. 직접 고치지 말고 스크립트를 고친 뒤 다시 실행하십시오.

게임 화면에는 이모지를 쓰지 않고, 모든 그림을 AI로 만든 같은 그림체의 그림으로 바꿉니다.
그림이 아직 없는 자리는 글자만 보입니다. 그림이 도착하는 대로 하나씩 채워집니다.

${todoSection}

## 한눈에

| 순서 | 묶음 | 개수 | 방식 |
|---|---|---|---|
| 1 | UI 아이콘 \`U01\`~\`U11\` | ${uiCount}종 | 한 장에 4종 (2×2) |
| 2 | 광장 소품 \`L01\`~\`L04\` | ${lobbyCount}종 | 한 장에 4종 (2×2) |
| 2-1 | 홈 화면 큰 상자 \`C01\` | ${chestCount}종 | 같은 상자 3가지 상태를 한 장에 |
| 3 | 일반~전설 아이템 | ${basics.length}종 | 1종씩, 4가지 버전 중 고르기 |
| 4 | 신화 아이템 (테마별) | ${MYTHICS.length}종 | 한 장에 4종 \`M01\`~\`M${String(MYTHIC_SHEETS.length).padStart(2, '0')}\` (또는 1종씩) |

**먼저 U01~U03을 만드십시오.** 아래 탭·재화·상자처럼 가장 자주 보이는 그림이고, 여기서 그림체를 정합니다.

## 드리미나 쓰는 법 (한 번에 4장 나오는 점 활용)

- **비율 1:1**, 해상도는 가장 높게. 프롬프트는 아래 코드 칸의 영어 문장을 그대로 복사해 붙여 넣습니다.
- 드리미나는 한 번 만들 때 4장이 나옵니다. 묶음마다 이렇게 씁니다.
  - **한 장에 4종 (UI · 광장)**: 한 장에 그림 4개가 2×2로 들어갑니다. 나온 4장 중 가장 좋은 한 장을 고르십시오.
    칸마다 좋은 장이 다르면 섞어도 됩니다. 보낼 때 "U03: 1번 장 전체, 단 왼쪽 위는 3번 장"처럼 알려 주십시오.
  - **1종씩 4가지 버전 (아이템)**: 같은 프롬프트로 4가지 버전이 나옵니다. 가장 잘 나온 1장을 고르십시오.
    마음에 드는 게 없으면 다시 만들기를 누르면 됩니다.
- **그림체 통일**: U01에서 마음에 드는 그림이 나오면 그 그림을 드리미나의 **참조 이미지(스타일 참고)**로 넣고 다음 묶음을 만드십시오.
  아이템도 처음 잘 나온 아이템을 참조 이미지로 쓰면 111종이 한 게임처럼 보입니다.
- **배경은 단색**(초록 #00FF00, 초록 물체가 있는 묶음은 마젠타 #FF00FF)으로 요청합니다. 제가 배경을 지워 투명하게 만듭니다.
  배경에 무늬·그림자·빛 번짐이 생긴 장은 피해 주십시오. 테두리를 깔끔하게 지우기 어렵습니다.
- 빛나는 효과·등급 테두리는 게임이 따로 그립니다. 그림에는 물체만 있으면 됩니다.
- 무료 요금제 그림을 씁니다(워터마크는 그림과 떨어져 있으면 자동으로 지워짐). **워터마크가 물체에 겹친 장은 고르지 마십시오.**
  문제가 생기면 그때 유료 요금제로 바꾸고 워터마크 없는 원본으로 교체합니다. (사용자 결정, \`docs/DEVLOG.md\`)

## 지켜야 할 것

- 드리미나 일반 약관(2026-01-22판)은 비상업 이용이 기본이고, 상업 이용은 별도 약관이 허락할 때만 가능합니다. 유료로 바꿀 때 상업 이용 허락 문구를 확인하십시오. 확인 상황은 \`docs/DEVLOG.md\`에 있습니다.
- 프롬프트에 개인정보를 넣지 마십시오. 드리미나는 프롬프트와 생성 그림을 수집해 모델 학습에 쓸 수 있습니다.
- 프롬프트에 다른 게임·캐릭터·브랜드 이름을 넣지 마십시오. 비슷하게 따라 그린 그림은 스토어에서 문제가 됩니다.
- 그림 안에 글자·숫자가 들어간 장은 쓰지 않습니다.

## 보내는 방법

1. 고른 그림을 **원본 파일 그대로** 보내 주십시오. 채팅에 첨부하거나, 구글 드라이브 폴더에 올리고 폴더 이름을 알려 주시면 됩니다.
2. 파일 이름이나 메시지에 **묶음 이름**(예: \`U03\`) 또는 **파일 이름**(예: \`items/rusty_coin\`)을 붙여 주십시오.
3. 제가 배경을 지우고 크기를 맞춰 게임에 넣은 뒤 화면을 확인해서 배포합니다. (\`scripts/process_art.py\`)

## 1. UI 아이콘

${sheetSection('UI', STYLE.ui, UI_SHEETS)}
## 2. 광장 소품

${sheetSection('광장', STYLE.lobby, LOBBY_SHEETS)}
## 2-1. 홈 화면 큰 상자

세 칸이 **같은 상자**여야 뚜껑이 열리는 것처럼 보입니다. 꼭 한 장으로 만들고, 세 칸의 상자 모양·크기·각도가 같은 장을 골라 주십시오.

${sheetSection('상자', STYLE.chest, CHEST_SHEETS)}
## 3. 일반 ~ 전설 아이템

${basicSection}
## 4. 신화 아이템

같은 테마는 같은 색·재질로 맞춥니다. Ⅰ~Ⅳ는 신화 안의 단계이고, 높을수록 화려하게 요청합니다.

**한 장에 4종(추천)**: 같은 테마 4종을 2×2 한 장으로 만듭니다(M01~). 4장 중 가장 좋은 장을 고르고, 칸마다 섞어도 됩니다.
마음에 안 드는 칸만 아래 "1종씩" 프롬프트로 따로 다시 만들면 됩니다.

${mythicSheetSection}

### 1종씩 만들 때 (다시 만들기용)


${mythicSection}`;

const out = path.join(__dirname, '..', 'docs', 'ART_PROMPTS.md');
fs.writeFileSync(out, doc);
console.log(`docs/ART_PROMPTS.md 작성: UI ${uiCount} · 광장 ${lobbyCount} · 아이템 ${basics.length + MYTHICS.length}`);
