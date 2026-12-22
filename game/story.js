// game/story.js
// 메인 퀘스트 이야기: 5장 · 단계마다 목표 · 보상 · 대사 (진행 계산은 game/quests.js, 화면은 public/app.js 퀘스트)
//   1장은 튜토리얼: 메인만 따라가면 사냥 → 장비 → 스킬 → 상자방 → 합성 → 업그레이드 → 강화 → 던전 → 의뢰 → 랭킹 → 채팅을 한 번씩 해 봄
//   2~5장은 이야기: 깨진 "시간의 상자" 조각을 찾는 이야기. 한 장이 끝날 때마다 시간의 조각 하나
//   전체 약 10시간 (사냥 레벨 25까지). 문구를 고칠 때는 이 파일만 고치면 됩니다. docs/QUESTS.md 에 표로 정리
//
// 단계: npc 말하는 사람(chief 촌장 · smith 대장장이 · clerk 의뢰인) · text 목표 한 줄 · stat/goal 진행 값(game/quests.js) · say 대사
//   from: 'now' 이 단계가 시작된 뒤부터 셈 (없으면 지금까지 한 것도 셈) · room 이 수준 이상 던전의 기록만
//   go "가기"로 여는 곳 (npc · field · dungeon · hunt · gear · skill · home · bag · upgrade · repeat · rank · chat · plaza) · how 방법 한 줄
// 이야기 글(open 장 시작 · close 장 끝): 문자열 = 설명, [사람, 글] = 그 사람의 말 (guard 파수꾼 · you 나)
//   art = 설명 장면에 함께 보이는 그림 (public/art/)

const CHAPTERS = [
  {
    title: '멈춘 광장', art: 'ui/hourglass', tutorial: true,
    open: [
      '이 세계의 상자에는 저마다 시간이 담겨 있습니다.',
      '광장 한가운데의 시간의 상자가 그 시간을 고르게 나누어 주었습니다.',
      '어느 날 밤 시간의 상자가 다섯 조각으로 깨졌습니다. 시간을 잃은 상자들은 몬스터로 변했습니다.',
      ['you', '그리고 오늘, 낯선 상자 하나가 광장에 도착했습니다. 바로 당신입니다.'],
    ],
    steps: [
      { npc: 'chief', text: '촌장과 이야기하기', stat: 'visit', visit: 'talk', goal: 1, go: 'npc', reward: { stones: 10, boxes: 3 },
        say: '어서 오십시오. 저는 이 광장의 촌장입니다. 부탁을 하나씩 들어주시면 보답을 드립니다. 먼저 인사 선물부터 받으십시오.' },
      { npc: 'chief', text: '몬스터 3마리 잡기', stat: 'kill', goal: 3, go: 'field', how: '사냥하기 → 자유 사냥터 → 방 만들기', reward: { stones: 20, gear: { slot: 'weapon', rarity: 'rare' } },
        say: '광장 밖에 상자벌레가 들끓습니다. 자유 사냥터는 시간 제한이 없습니다. 천천히 세 마리만 잡아 주십시오.' },
      { npc: 'chief', text: '받은 무기 착용하기', stat: 'equipped', goal: 1, go: 'gear', how: '장비 → 더 좋은 장비 모두 착용', reward: { stones: 20, boxes: 5 },
        say: '맨손으로 잡으시다니 놀랍습니다. 이 무기를 드릴 테니 손에 드십시오. 한 번에 더 크게 때릴 수 있습니다.' },
      { npc: 'chief', text: '강타 스킬 쓰기', stat: 'cast', goal: 1, go: 'field', how: '몬스터 가까이에서 강타 버튼', reward: { stones: 20, boxes: 5 },
        say: '무기를 드니 자세가 나옵니다. 이번에는 강타를 써 보십시오. 공격 버튼 위에 있는 작은 버튼입니다.' },
      { npc: 'chief', text: '새 스킬 배우기', stat: 'skill', goal: 2, go: 'skill', how: '스킬 → 배우기', reward: { stones: 30, boxes: 5 },
        say: '강타 말고도 배울 것이 많습니다. 스킬 포인트가 하나 있으니 마음에 드는 것을 고르십시오.' },
      { npc: 'chief', text: '상자방에서 상자 10개 열기', stat: 'boxes', from: 'now', goal: 10, go: 'home', how: '상자방 → 상자 두드리기', reward: { stones: 20, boxes: 10 },
        say: '이제 당신의 상자방을 보여 드리겠습니다. 상자를 두드리면 열립니다. 자리를 비워도 상자는 계속 쌓입니다.' },
      { npc: 'chief', text: '같은 아이템 3개 합성하기', stat: 'crafts', goal: 1, go: 'bag', how: '가방 → 전체 합성', reward: { stones: 20, boxes: 10 },
        say: '같은 아이템이 세 개 모이면 한 등급 위로 합칠 수 있습니다. 가방에서 전체 합성을 눌러 보십시오.' },
      { npc: 'chief', text: '골드로 업그레이드 1번 하기', stat: 'upgrades', goal: 1, go: 'upgrade', how: '가방 → 강화 → 업그레이드 고르기', reward: { stones: 20, boxes: 10 },
        say: '아이템은 저절로 골드를 벌어 줍니다. 그 골드로 상자방을 키우면 상자가 더 빨리 쌓입니다.' },
      { npc: 'smith', text: '장비를 +2까지 강화하기', stat: 'enhMax', goal: 2, go: 'gear', how: '장비 → 장비 줄 누르기 → 강화', reward: { stones: 40, gear: { slot: 'gloves', rarity: 'rare' } },
        say: '대장장이입니다. 그 무기는 제가 봐 드리겠습니다. 강화석은 사냥에서, 재료는 상자에서 나옵니다. 두 번만 두드려 봅시다.' },
      { npc: 'chief', text: '던전 웨이브 3번 깨기', stat: 'wave', goal: 3, go: 'dungeon', how: '사냥하기 → 던전 → 방 만들기', reward: { stones: 40, boxes: 15 },
        say: '이제 던전입니다. 시간 안에 모두 잡으면 다음 웨이브로 내려갑니다. 위험한 만큼 보상도 큽니다.' },
      { npc: 'chief', text: '상자 대장 1마리 잡기', stat: 'boss', goal: 1, go: 'dungeon', how: '던전 5웨이브마다 나옵니다', reward: { stones: 60, gear: { slot: 'boots', rarity: 'rare' } },
        say: '다섯 번째 웨이브마다 상자 대장이 길을 막습니다. 바닥에 빨간 범위가 보이면 바로 벗어나십시오.' },
      { npc: 'clerk', text: '토벌 의뢰 보상 받기', stat: 'loop', goal: 1, go: 'repeat', how: '내 수준 몬스터 50마리 → 의뢰인에게 받기', reward: { stones: 60, boxes: 20 },
        say: '의뢰인입니다. 몬스터를 잡은 만큼 값을 치르는 것이 제 일입니다. 토벌 의뢰는 몇 번이든 다시 받을 수 있습니다.' },
      { npc: 'clerk', text: '주간 사냥 랭킹 보기', stat: 'visit', visit: 'rank', goal: 1, go: 'rank', how: '광장 오른쪽 위 랭킹', reward: { stones: 30, shards: 10 },
        say: '이번 주 사냥 점수는 모두 제 장부에 적힙니다. 월요일 오전 9시마다 순위대로 보상을 드립니다. 지금 몇 위인지 보십시오.' },
      { npc: 'chief', text: '채팅으로 인사하기', stat: 'chat', goal: 1, go: 'chat', how: '채팅 칸에 쓰고 보내기', reward: { stones: 30, shards: 10 },
        say: '던전은 네 명까지 함께 갈 수 있습니다. 함께할 사람을 만나려면 먼저 인사부터 해 보십시오.' },
      { npc: 'chief', text: '사냥 레벨 5 달성', stat: 'level', goal: 5, go: 'hunt', how: '몬스터를 잡으면 경험치가 쌓입니다', reward: { stones: 80, gear: { slot: 'charm', rarity: 'rare' } },
        say: '더 가르칠 것이 없습니다. 사냥 레벨 5가 되면 시간의 상자 이야기를 들려드리겠습니다.' },
    ],
    close: [
      '상자 대장이 쓰러진 자리에서 주운 파편이 갑자기 빛나기 시작했습니다.',
      ['chief', '이것은 시간의 조각입니다. 깨진 시간의 상자에서 떨어져 나온 것입니다.'],
      ['chief', '다섯 조각을 모두 모으면 멈춘 시간이 다시 흐를 것입니다. 이 일을 부탁할 사람은 당신뿐입니다.'],
    ],
  },
  {
    title: '대장장이의 망치', art: 'ui/hammer',
    open: [
      '시간의 조각은 다른 조각이 있는 쪽으로 빛을 기울였습니다.',
      '빛이 가리킨 곳은 던전 아래였습니다. 하지만 지금 장비로는 오래 버틸 수 없습니다.',
      ['chief', '대장장이를 찾아가 보십시오. 솜씨는 믿을 만합니다. 다만 그날 밤 이야기는 꺼내지 않는 것이 좋습니다.'],
    ],
    steps: [
      { npc: 'smith', text: '대장장이와 이야기하기', stat: 'visit', visit: 'talk', goal: 1, go: 'npc', reward: { stones: 30, boxes: 10 },
        say: '그 조각은 어디서 나셨습니까? 아닙니다. 잠시 놀랐을 뿐입니다. 더 내려가시려면 장비부터 제대로 갖추셔야 합니다.' },
      { npc: 'smith', text: '장비 4부위 모두 착용하기', stat: 'equipped', goal: 4, go: 'gear', how: '장비 → 더 좋은 장비 모두 착용', reward: { stones: 60, boxes: 20 },
        say: '무기 하나로는 부족합니다. 장갑과 장화, 부적까지 네 부위를 모두 갖추십시오. 빈틈이 없어야 오래 버팁니다.' },
      { npc: 'smith', text: '돌상자 10개 부수기', stat: 'tank', from: 'now', goal: 10, go: 'field', how: '자유 사냥터에는 늘 나옵니다', reward: { stones: 80, shards: 10 },
        say: '강한 쇠를 만들려면 돌상자의 껍데기가 필요합니다. 단단하지만 느립니다. 열 개만 부숴 주십시오.' },
      { npc: 'smith', text: '장비를 +5까지 강화하기', stat: 'enhMax', goal: 5, go: 'gear', reward: { stones: 120, boxes: 20 },
        say: '껍데기를 갈아 넣었더니 쇠가 달라졌습니다. 이제 +5까지 버틸 것입니다. 실패해도 장비는 망가지지 않으니 걱정하지 마십시오.' },
      { npc: 'smith', text: 'Lv 5 이상 던전 10웨이브 깨기', stat: 'best', room: 5, goal: 10, go: 'dungeon', how: '방 수준을 5 이상으로 고르십시오', reward: { stones: 120, shards: 20 },
        say: '시험해 볼 때입니다. 6웨이브부터는 2층입니다. 층이 깊어질수록 몬스터가 단단해지고 보상도 커집니다.' },
      { npc: 'smith', text: '상자 대장 5마리 잡기', stat: 'boss', from: 'now', goal: 5, go: 'dungeon', how: '던전 5웨이브마다 나옵니다', reward: { stones: 150, boxes: 30 },
        say: '대장들이 시간의 조각을 삼켰다는 소문이 있습니다. 다섯 마리를 잡아 확인해 주십시오.' },
      { npc: 'smith', text: '사냥 레벨 10 달성', stat: 'level', goal: 10, go: 'hunt', reward: { stones: 200, gear: { slot: 'weapon', rarity: 'epic' } },
        say: '조각의 빛이 강해졌습니다. 사냥 레벨 10이면 그 빛을 따라갈 수 있을 것입니다.' },
    ],
    close: [
      '두 번째 조각은 부러진 망치 곁에 떨어져 있었습니다.',
      ['smith', '그 망치는 제 것입니다. 그날 밤 시간의 상자에 금이 간 것을 보고 고치려다, 마지막 한 번을 잘못 두드렸습니다.'],
      ['smith', '늘 말씀드리고 싶었습니다. 이제 당신의 장비만큼은 제 이름을 걸고 지키겠습니다.'],
    ],
  },
  {
    title: '찢어진 장부', art: 'ui/book',
    open: [
      '대장장이의 말이 맞다면 시간의 상자에는 그전부터 금이 가 있었습니다.',
      '누가 금을 냈는지 알 만한 사람은 광장의 모든 일을 적어 온 의뢰인뿐입니다.',
    ],
    steps: [
      { npc: 'clerk', text: '의뢰인과 이야기하기', stat: 'visit', visit: 'talk', goal: 1, go: 'npc', reward: { stones: 40, boxes: 20 },
        say: '그날의 기록 말씀이십니까? 장부는 있습니다. 다만 몇 장이 찢겨 나갔습니다. 날쌘 미믹들이 물고 달아났습니다.' },
      { npc: 'clerk', text: '날쌘 미믹 20마리 잡기', stat: 'fast', from: 'now', goal: 20, go: 'field', how: '던전과 자유 사냥터에 모두 나옵니다', reward: { stones: 150, shards: 20 },
        say: '미믹은 빨라서 따라잡기 어렵습니다. 얼음 결박으로 멈추거나 회오리로 한꺼번에 잡아 보십시오.' },
      { npc: 'clerk', text: '광장 황금 상자 1개 열기', stat: 'golden', goal: 1, go: 'plaza', how: '광장에 3~6분마다 나타납니다', reward: { stones: 100, shards: 30 },
        say: '황금 상자는 잃어버린 시간이 뭉친 것입니다. 열면 지워진 글씨가 되살아납니다. 광장에 나타나면 놓치지 마십시오.' },
      { npc: 'smith', text: '장비를 +7까지 강화하기', stat: 'enhMax', goal: 7, go: 'gear', reward: { stones: 250, boxes: 30 },
        say: '되살아난 글에 더 깊은 곳이 적혀 있다고 들었습니다. +7은 되어야 합니다. 실패할수록 장인의 기운이 쌓이니 포기하지 마십시오.' },
      { npc: 'clerk', text: 'Lv 10 이상 던전 15웨이브 깨기', stat: 'best', room: 10, goal: 15, go: 'dungeon', how: '방 수준을 10 이상으로 고르십시오', reward: { stones: 250, shards: 40 },
        say: '장부에 세 번째 층이라고 적혀 있습니다. 찢어진 장이 그 끝에 있을 것입니다.' },
      { npc: 'clerk', text: '거대 황금 상자 레이드 성공하기', stat: 'raid', goal: 1, go: 'plaza', how: '광장에 8~12분마다 나타납니다', reward: { stones: 200, shards: 50 },
        say: '마지막 장은 거대 황금 상자가 품고 있습니다. 광장 사람들과 함께 두드리면 금방 열립니다.' },
      { npc: 'clerk', text: '사냥 레벨 15 달성', stat: 'level', goal: 15, go: 'hunt', reward: { stones: 350, gear: { slot: 'gloves', rarity: 'epic' } },
        say: '글씨가 거의 돌아왔습니다. 조금만 더 기다려 주십시오. 그동안 힘을 길러 두시는 것이 좋겠습니다.' },
    ],
    close: [
      '되찾은 마지막 장에는 이렇게 적혀 있었습니다. "파수꾼이 시간의 상자를 두드린다. 시간을 멈추어 달라고."',
      ['clerk', '이것은 제 글씨입니다. 그런데 저는 이 글을 쓴 기억이 없습니다.'],
      ['clerk', '시간이 멈추던 날, 저도 그 하루를 잃어버린 모양입니다. 장부 사이에 끼어 있던 이 조각을 가져가십시오.'],
    ],
  },
  {
    title: '깊은 곳의 목소리', art: 'ui/orb',
    open: [
      '세 조각이 모이자 어디선가 낮은 목소리가 들려왔습니다.',
      ['guard', '돌아가십시오. 시간이 흐르면 모두 사라집니다.'],
      '목소리는 던전이 깊어질수록 또렷해졌습니다.',
    ],
    steps: [
      { npc: 'chief', text: '던전 웨이브 20번 깨기', stat: 'wave', from: 'now', goal: 20, go: 'dungeon', reward: { stones: 300, boxes: 40 },
        say: '저도 그 목소리를 들었습니다. 오래전에 들어 본 목소리입니다. 던전으로 내려가 어디서 나는지 찾아봐 주십시오.' },
      { npc: 'clerk', text: '내 수준 몬스터 150마리 잡기', stat: 'fit', from: 'now', goal: 150, go: 'hunt', how: '내 사냥 레벨보다 5 낮은 몬스터까지 셉니다', reward: { stones: 300, shards: 50 },
        say: '몬스터가 떼를 지어 올라오고 있습니다. 광장까지 오기 전에 막아야 합니다.' },
      { npc: 'smith', text: '장비 강화 10번 시도하기', stat: 'enh', from: 'now', goal: 10, go: 'gear', reward: { stones: 300, boxes: 50 },
        say: '밤새 화로를 켜 두겠습니다. 성공하든 실패하든 열 번만 맡겨 주십시오. 두드린 만큼 단단해집니다.' },
      { npc: 'chief', text: '상자 대장 10마리 잡기', stat: 'boss', from: 'now', goal: 10, go: 'dungeon', how: '던전 5웨이브마다 나옵니다', reward: { stones: 350, shards: 60 },
        say: '대장들은 누군가의 명령을 따르고 있습니다. 수를 줄이면 그 누군가가 모습을 드러낼 것입니다.' },
      { npc: 'chief', text: 'Lv 15 이상 던전 20웨이브 깨기', stat: 'best', room: 15, goal: 20, go: 'dungeon', how: '방 수준을 15 이상으로 고르십시오', reward: { stones: 450, shards: 80 },
        say: '목소리가 당신의 이름을 불렀다고 하셨습니까? 4층 끝입니다. 조심해서 다녀오십시오.' },
      { npc: 'chief', text: '사냥 레벨 20 달성', stat: 'level', goal: 20, go: 'hunt', reward: { stones: 600, gear: { slot: 'boots', rarity: 'legendary' } },
        say: '이제야 기억이 납니다. 그 목소리는 시간의 상자를 지키던 파수꾼의 것입니다. 만나려면 더 강해져야 합니다.' },
    ],
    close: [
      '어둠 속에서 파수꾼이 걸어 나왔습니다. 시간의 상자를 처음부터 지켜 온 상자였습니다.',
      ['guard', '상자가 열릴 때마다 시간은 줄어듭니다. 저는 모두를 지키려고 시간을 멈추었습니다.'],
      '파수꾼은 네 번째 조각을 내려놓고 더 깊은 어둠으로 돌아갔습니다.',
      ['guard', '그래도 오시겠다면 가장 깊은 곳에서 기다리겠습니다.'],
    ],
  },
  {
    title: '다시 흐르는 시간', art: 'ui/clock',
    open: [
      '마지막 조각은 파수꾼의 가슴에 박혀 있습니다.',
      '광장 사람들이 모였습니다. 대장장이는 망치를, 의뢰인은 장부를, 촌장은 오래된 열쇠를 꺼냈습니다.',
      ['chief', '이번에는 혼자 보내지 않겠습니다. 저희가 준비를 돕겠습니다.'],
    ],
    steps: [
      { npc: 'smith', text: '장비를 +10까지 강화하기', stat: 'enhMax', goal: 10, go: 'gear', reward: { stones: 600, boxes: 80 },
        say: '그날 밤의 망치를 다시 들었습니다. 이번에는 한 번도 잘못 두드리지 않겠습니다. +10까지 함께 갑시다.' },
      { npc: 'clerk', text: '토벌 의뢰 5번 완료하기', stat: 'loop', from: 'now', goal: 5, go: 'repeat', how: '의뢰 하나는 내 수준 몬스터 50마리입니다', reward: { stones: 600, shards: 100 },
        say: '장부를 새로 쓰고 있습니다. 당신이 지켜 낸 하루하루로 채우고 싶습니다. 의뢰를 다섯 번만 더 부탁드립니다.' },
      { npc: 'chief', text: '돌상자 40개 부수기', stat: 'tank', from: 'now', goal: 40, go: 'field', how: '자유 사냥터에는 늘 나옵니다', reward: { stones: 500, shards: 80 },
        say: '파수꾼에게 가는 길이 돌상자로 막혀 있습니다. 하나씩 치워 길을 열어 주십시오.' },
      { npc: 'chief', text: '던전 웨이브 40번 깨기', stat: 'wave', from: 'now', goal: 40, go: 'dungeon', reward: { stones: 600, boxes: 100 },
        say: '길이 열렸습니다. 이제 쉬지 않고 내려가야 합니다. 함께할 사람이 있다면 지금 부르십시오.' },
      { npc: 'chief', text: '사냥 레벨 25 달성', stat: 'level', goal: 25, go: 'hunt', reward: { stones: 900, gear: { slot: 'charm', rarity: 'legendary' } },
        say: '조각 네 개가 한꺼번에 빛나고 있습니다. 사냥 레벨 25가 되면 마지막 문이 열릴 것입니다.' },
      { npc: 'chief', text: 'Lv 20 이상 던전 30웨이브 깨기', stat: 'best', room: 20, goal: 30, go: 'dungeon', how: '방 수준을 20 이상으로 고르십시오', reward: { stones: 1000, shards: 200 },
        say: '파수꾼은 6층 끝에서 기다립니다. 돌아오시면 광장의 시계가 다시 움직일 것입니다. 부탁드립니다.' },
    ],
    close: [
      '파수꾼이 무릎을 꿇자 가슴에서 마지막 조각이 떨어졌습니다.',
      ['guard', '저는 줄어드는 것이 두려워 멈추기만 했습니다. 당신은 모으고, 두드리고, 나누며 시간을 채우셨습니다.'],
      '다섯 조각이 하나가 되자 시간의 상자가 다시 열렸습니다. 광장의 시계가 움직이기 시작했습니다.',
      ['chief', '오늘부터 이 광장의 시간은 당신이 지켜 주십시오. 시간의 수호자라는 이름이 잘 어울립니다.'],
    ],
  },
];

// 모두 끝내면 한 번 받는 보상. main = 메인 이야기 전부(이름표 "시간의 수호자" 포함) · sub = 대장장이의 서브 퀘스트 전부
const FINAL = {
  main: { text: '메인 이야기 모두 끝내기', title: '시간의 수호자', reward: { stones: 5000, shards: 500, boxes: 300, gear: { slot: 'weapon', rarity: 'mythic' } } },
  sub:  { text: '서브 퀘스트 모두 끝내기', reward: { stones: 5000, shards: 500, gear: { slot: 'charm', rarity: 'mythic' } } },
};

module.exports = { CHAPTERS, FINAL };
