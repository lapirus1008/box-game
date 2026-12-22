// game/starter.js
// 초보 미션: 처음 온 사람이 "다음에 뭘 하면 되는지" 알 수 있게 한 단계씩 보여 주는 미션 5개 (모드마다 따로)
// 조건은 누적 기록(lifetime_stats)과 강화 레벨로 판단합니다. 보상은 상자 N개를 그 자리에서 바로 엽니다
// (기록모드는 골드를 직접 주지 않는다는 원칙 + 상자 열기가 이 게임의 재미라서).
// 진행은 box_claims.starter_step (0 = 첫 단계, STARTER_STEPS.length = 다 끝남)

const STARTER_STEPS = [
  { key: 'open10',  text: '상자 10개 열기',        stat: 'boxes',   goal: 10,  rewardBoxes: 10, hint: '내 상자방에서 상자를 두드려 여십시오.' },
  { key: 'craft1',  text: '같은 아이템 3개로 합성', stat: 'crafts',  goal: 1,   rewardBoxes: 10, hint: '가방에서 같은 아이템 3개를 합성하십시오.', tab: 'bag' },
  { key: 'upgrade1', text: '강화에서 업그레이드 1번', stat: 'upgrades', goal: 1, rewardBoxes: 15, hint: '가방 위쪽의 강화에서 수입 증가 등을 올려 보십시오.', tab: 'upgrade' },
  { key: 'golden1', text: '황금 상자 터치',        stat: 'golden',  goal: 1,   rewardBoxes: 15, hint: '내 상자방에 가끔 나타나는 황금 상자를 누르십시오.' },
  { key: 'open100', text: '상자 100개 열기',       stat: 'boxes',   goal: 100, rewardBoxes: 30, hint: '상자를 계속 두드려 여십시오.' },
];

// 세이브(claim)에서 조건 값을 꺼냅니다
function starterValue(claim, stat) {
  if (stat === 'upgrades') {
    return ['upgrade_income', 'upgrade_charge_speed', 'upgrade_capacity', 'upgrade_luck', 'upgrade_research']
      .reduce((sum, col) => sum + (Number(claim[col]) || 0), 0);
  }
  return Number((claim.lifetime_stats || {})[stat]) || 0;
}

// 화면용: 지금 단계 (다 끝났으면 null)
function starterState(claim) {
  const step = Math.max(0, Number(claim.starter_step) || 0);
  if (step >= STARTER_STEPS.length) return null;
  const s = STARTER_STEPS[step];
  const progress = Math.min(s.goal, starterValue(claim, s.stat));
  return {
    step: step + 1, total: STARTER_STEPS.length,
    key: s.key, stat: s.stat, text: s.text, goal: s.goal, progress,
    rewardBoxes: s.rewardBoxes, hint: s.hint, tab: s.tab || null,
    claimable: progress >= s.goal,
  };
}

module.exports = { STARTER_STEPS, starterValue, starterState };
