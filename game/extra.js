// game/extra.js
// 장비 추가 능력: 레벨 40부터 남는 강화석을 쓰는 곳 (설계 docs/ENDGAME_DESIGN.md 3번 · 저장 users.hunt_extra · 뽑기 routes/gear.js · 적용 lib/hunt.js loadHunter)
// - 장비가 아니라 부위에 붙습니다. 더 좋은 장비로 바꿔도 그대로 남습니다.
// - 부위마다 3줄이고 줄마다 능력은 정해져 있습니다. 뽑는 것은 등급(크기)뿐이라, 필요 없는 능력이 나와 버리는 일이 없습니다.
// - 더 좋은 등급이 나올 때만 바뀝니다. 한 줄에 PITY번 안에는 반드시 신화가 나옵니다.

const GRADES = ['common', 'rare', 'epic', 'legendary', 'mythic']; // 저장값 g = 1~5 (0 = 아직 없음), 크기 = 신화의 g/5
const GRADE_RATE = [45, 33, 16, 5, 1];                            // 나올 확률 %
const TOP = GRADES.length;
const PITY = 150;
const LINE_LEVELS = [40, 45, 50];        // 줄이 열리는 사냥 레벨
const LINE_COSTS = [2000, 4000, 6000];   // 한 번 뽑는 강화석
const TIMES_MAX = 10;                    // 한 번에 뽑기 (더 좋은 등급이 나오면 멈춤)

// max = 신화일 때 크기. minus = 줄어드는 능력
const LINES = {
  weapon: [
    { key: 'atk',     name: '공격력',            max: 20, unit: '%' },
    { key: 'critDmg', name: '치명타 피해',       max: 50, unit: '%p' },
    { key: 'bossDmg', name: '대장에게 주는 피해', max: 30, unit: '%' },
  ],
  gloves: [
    { key: 'skill',   name: '스킬 피해',         max: 40, unit: '%p' },
    { key: 'cool',    name: '스킬 대기시간',     max: 20, unit: '%', minus: true },
    { key: 'area',    name: '스킬 범위',         max: 30, unit: 'px' },
  ],
  boots: [
    { key: 'speed',   name: '이동 속도',         max: 15, unit: '%' },
    { key: 'range',   name: '공격 사거리',       max: 30, unit: 'px' },
    { key: 'stun',    name: '기절 시간',         max: 50, unit: '%', minus: true },
  ],
  charm: [
    { key: 'boxes',   name: '상자',              max: 30, unit: '%p' },
    { key: 'stones',  name: '강화석',            max: 30, unit: '%p' },
    { key: 'xp',      name: '경험치',            max: 30, unit: '%' },
  ],
};

const int = (v) => Math.max(0, Math.floor(Number(v) || 0));
// 저장된 값 정리: 부위마다 3줄 { g 등급, n 뽑은 횟수 }
function normalize(raw) {
  const o = raw && typeof raw === 'object' ? raw : {};
  const out = {};
  for (const slot of Object.keys(LINES)) {
    out[slot] = LINES[slot].map((_, i) => { const x = (Array.isArray(o[slot]) && o[slot][i]) || {}; return { g: Math.min(TOP, int(x.g)), n: int(x.n) }; });
  }
  return out;
}
const sizeOf = (line, g) => line.max * g / TOP;
const textOf = (line, g) => `${line.minus ? '-' : '+'}${sizeOf(line, g)}${line.unit}`;

// 능력별 합 { atk, critDmg, bossDmg, skill, cool, area, speed, range, stun, boxes, stones, xp }
function totals(raw) {
  const x = normalize(raw);
  const out = {};
  for (const [slot, lines] of Object.entries(LINES)) lines.forEach((l, i) => { out[l.key] = sizeOf(l, x[slot][i].g); });
  return out;
}

// 한 번 뽑기 → 등급 1~5. n = 이 줄에서 지금까지 뽑은 횟수, rand 는 시험용
function roll(n, rand = Math.random) {
  if (n + 1 >= PITY) return TOP;
  let r = rand() * 100;
  for (let i = 0; i < TOP; i++) if ((r -= GRADE_RATE[i]) < 0) return i + 1;
  return TOP;
}
// 여러 번 뽑기: 지금보다 좋은 등급이 나오면 멈춤 → { line: 뽑은 뒤, rolls: 나온 등급들 }
function rollMany(line, times, rand = Math.random) {
  const next = { ...line };
  const rolls = [];
  while (rolls.length < times && next.g < TOP) {
    const g = roll(next.n, rand);
    next.n += 1;
    rolls.push(g);
    if (g > next.g) { next.g = g; break; }
  }
  return { line: next, rolls };
}

// 화면에 보낼 것: 부위마다 3줄 + 확률
function view(raw, level) {
  const x = normalize(raw);
  const slots = {};
  for (const [slot, lines] of Object.entries(LINES)) {
    slots[slot] = lines.map((l, i) => {
      const { g, n } = x[slot][i];
      return { name: l.name, open: level >= LINE_LEVELS[i], need: LINE_LEVELS[i], cost: LINE_COSTS[i], step: g, rarity: g ? GRADES[g - 1] : null,
        value: g ? textOf(l, g) : null, best: textOf(l, TOP), left: Math.max(1, PITY - n), done: g >= TOP };
    });
  }
  return { slots, rates: Object.fromEntries(GRADES.map((k, i) => [k, GRADE_RATE[i]])), pity: PITY, times: TIMES_MAX, from: LINE_LEVELS[0] };
}

module.exports = { GRADES, GRADE_RATE, TOP, PITY, LINES, LINE_LEVELS, LINE_COSTS, TIMES_MAX, normalize, totals, textOf, roll, rollMany, view };
