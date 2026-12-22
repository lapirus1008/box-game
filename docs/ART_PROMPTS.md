# AI 그림 요청서 (드리미나 등)

> 이 파일은 `node scripts/art-prompts.js`로 만듭니다. 직접 고치지 말고 스크립트를 고친 뒤 다시 실행하십시오.

게임 화면에는 이모지를 쓰지 않고, 모든 그림을 AI로 만든 같은 그림체의 그림으로 바꿉니다.
그림이 아직 없는 자리는 글자만 보입니다. 그림이 도착하는 대로 하나씩 채워집니다.

## 지금 할 일 (완료 184 / 전체 187)

### 1. 다시 첨부할 것: 없음


### 2. 다시 만들 것: 없음

### 3. 남은 것

- UI·광장 묶음: `L07` (아래 1·2장의 프롬프트)
- 일반~전설 아이템: 모두 완료
- 신화 아이템 0종: 한 장에 4종 묶음  (아래 4장)


## 한눈에

| 순서 | 묶음 | 개수 | 방식 |
|---|---|---|---|
| 1 | UI 아이콘 `U01`~`U11` | 50종 | 한 장에 4종 (2×2) |
| 2 | 광장 소품 `L01`~`L04` | 23종 | 한 장에 4종 (2×2) |
| 2-1 | 홈 화면 큰 상자 `C01` | 3종 | 같은 상자 3가지 상태를 한 장에 |
| 3 | 일반~전설 아이템 | 11종 | 1종씩, 4가지 버전 중 고르기 |
| 4 | 신화 아이템 (테마별) | 100종 | 한 장에 4종 `M01`~`M29` (또는 1종씩) |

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
  문제가 생기면 그때 유료 요금제로 바꾸고 워터마크 없는 원본으로 교체합니다. (사용자 결정, `docs/DEVLOG.md`)

## 지켜야 할 것

- 드리미나 일반 약관(2026-01-22판)은 비상업 이용이 기본이고, 상업 이용은 별도 약관이 허락할 때만 가능합니다. 유료로 바꿀 때 상업 이용 허락 문구를 확인하십시오. 확인 상황은 `docs/DEVLOG.md`에 있습니다.
- 프롬프트에 개인정보를 넣지 마십시오. 드리미나는 프롬프트와 생성 그림을 수집해 모델 학습에 쓸 수 있습니다.
- 프롬프트에 다른 게임·캐릭터·브랜드 이름을 넣지 마십시오. 비슷하게 따라 그린 그림은 스토어에서 문제가 됩니다.
- 그림 안에 글자·숫자가 들어간 장은 쓰지 않습니다.

## 보내는 방법

1. 고른 그림을 **원본 파일 그대로** 보내 주십시오. 채팅에 첨부하거나, 구글 드라이브 폴더에 올리고 폴더 이름을 알려 주시면 됩니다.
2. 파일 이름이나 메시지에 **묶음 이름**(예: `U03`) 또는 **파일 이름**(예: `items/rusty_coin`)을 붙여 주십시오.
3. 제가 배경을 지우고 크기를 맞춰 게임에 넣은 뒤 화면을 확인해서 배포합니다. (`scripts/process_art.py`)

## 1. UI 아이콘

### U01 · 아래 탭 (홈 · 가방 · 도감 · 강화)

| 칸 | 파일 | 쓰이는 곳 |
|---|---|---|
| 왼쪽 위 | `ui/home` | 홈 탭 |
| 오른쪽 위 | `ui/bag` | 가방 탭 |
| 왼쪽 아래 | `ui/book` | 도감 탭 · 수집모드 |
| 오른쪽 아래 | `ui/anvil` | 강화 탭 |

```
A 2x2 grid of four separate objects. Style: simple game UI icon for a mobile fantasy treasure-collecting game, hand-painted digital art, chunky readable shape with a thin dark outline, minimal detail so it reads clearly at very small size, soft lighting, rich colors. Each object is centered in its own quarter with generous empty space around it, all four in the exact same art style and lighting, no grid lines, no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, flat solid pure green (#00FF00) background. Top-left: a cozy small cottage house with a red roof. Top-right: a brown leather adventurer backpack. Bottom-left: an ornate closed codex book with a gem on the cover. Bottom-right: a blacksmith anvil with a small hammer resting on it.
```

### U02 · 아래 탭 (랭킹 · 광장 · 방명록) · 설정

| 칸 | 파일 | 쓰이는 곳 |
|---|---|---|
| 왼쪽 위 | `ui/trophy` | 랭킹 탭 |
| 오른쪽 위 | `ui/plaza` | 광장 탭 |
| 왼쪽 아래 | `ui/chat` | 방명록 탭 · 채팅 |
| 오른쪽 아래 | `ui/gear` | 설정 |

```
A 2x2 grid of four separate objects. Style: simple game UI icon for a mobile fantasy treasure-collecting game, hand-painted digital art, chunky readable shape with a thin dark outline, minimal detail so it reads clearly at very small size, soft lighting, rich colors. Each object is centered in its own quarter with generous empty space around it, all four in the exact same art style and lighting, no grid lines, no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, flat solid pure green (#00FF00) background. Top-left: a golden trophy cup. Top-right: a striped red and white festival tent with a small flag. Bottom-left: a rounded cream speech bubble with a gold rim. Bottom-right: a bronze cogwheel.
```

### U03 · 재화 · 상자 (가장 자주 보임)

| 칸 | 파일 | 쓰이는 곳 |
|---|---|---|
| 왼쪽 위 | `ui/gold` | 골드 |
| 오른쪽 위 | `ui/shard` | 신화 조각 |
| 왼쪽 아래 | `ui/box` | 상자 |
| 오른쪽 아래 | `ui/golden` | 황금 상자 |

```
A 2x2 grid of four separate objects. Style: simple game UI icon for a mobile fantasy treasure-collecting game, hand-painted digital art, chunky readable shape with a thin dark outline, minimal detail so it reads clearly at very small size, soft lighting, rich colors. Each object is centered in its own quarter with generous empty space around it, all four in the exact same art style and lighting, no grid lines, no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, flat solid pure green (#00FF00) background. Top-left: a small stack of shiny gold coins. Top-right: a glowing pink and violet crystal shard. Bottom-left: a closed wooden treasure box with iron bands. Bottom-right: a shining golden treasure chest with silver bands and a red jewel lock.
```

### U04 · 스킬 · 시간

| 칸 | 파일 | 쓰이는 곳 |
|---|---|---|
| 왼쪽 위 | `ui/sparkle` | 신화 스킬 · 반짝임 |
| 오른쪽 위 | `ui/bolt` | 충전 · 수입 2배 |
| 왼쪽 아래 | `ui/hourglass` | 자동 개봉 시간 · 보관 |
| 오른쪽 아래 | `ui/clock` | 타이머 · 남은 시간 |

```
A 2x2 grid of four separate objects. Style: simple game UI icon for a mobile fantasy treasure-collecting game, hand-painted digital art, chunky readable shape with a thin dark outline, minimal detail so it reads clearly at very small size, soft lighting, rich colors. Each object is centered in its own quarter with generous empty space around it, all four in the exact same art style and lighting, no grid lines, no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, flat solid pure green (#00FF00) background. Top-left: a four-pointed magic sparkle star, gold and white. Top-right: a lightning bolt, electric yellow. Bottom-left: a brass hourglass with blue sand. Bottom-right: a brass pocket stopwatch.
```

### U05 · 미션 · 잠금 · 합성

| 칸 | 파일 | 쓰이는 곳 |
|---|---|---|
| 왼쪽 위 | `ui/calendar` | 미션 · 시즌 |
| 오른쪽 위 | `ui/lock` | 잠금 |
| 왼쪽 아래 | `ui/unlock` | 잠금 해제 |
| 오른쪽 아래 | `ui/hammer` | 합성 · 분해 · 강화 할인 |

```
A 2x2 grid of four separate objects. Style: simple game UI icon for a mobile fantasy treasure-collecting game, hand-painted digital art, chunky readable shape with a thin dark outline, minimal detail so it reads clearly at very small size, soft lighting, rich colors. Each object is centered in its own quarter with generous empty space around it, all four in the exact same art style and lighting, no grid lines, no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, flat solid pure green (#00FF00) background. Top-left: a paper page calendar with a red ring binding. Top-right: a closed golden padlock. Bottom-left: an open golden padlock. Bottom-right: a crafting hammer with a wooden handle.
```

### U06 · 효과 (할인 · 행운 · 천장 · 불꽃)

| 칸 | 파일 | 쓰이는 곳 |
|---|---|---|
| 왼쪽 위 | `ui/tag` | 할인 |
| 오른쪽 위 | `ui/clover` | 행운 |
| 왼쪽 아래 | `ui/blossom` | 신화 천장 |
| 오른쪽 아래 | `ui/flame` | 불꽃 · 확정 |

```
A 2x2 grid of four separate objects. Style: simple game UI icon for a mobile fantasy treasure-collecting game, hand-painted digital art, chunky readable shape with a thin dark outline, minimal detail so it reads clearly at very small size, soft lighting, rich colors. Each object is centered in its own quarter with generous empty space around it, all four in the exact same art style and lighting, no grid lines, no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, flat solid pure magenta (#FF00FF) background. Top-left: a paper price tag with a string. Top-right: a green four-leaf clover. Bottom-left: a pink cherry blossom flower. Bottom-right: a stylized orange flame.
```

### U07 · 초월 · 레이드 · 업적 · 기록모드

| 칸 | 파일 | 쓰이는 곳 |
|---|---|---|
| 왼쪽 위 | `ui/galaxy` | 초월 · 은하 |
| 오른쪽 위 | `ui/dragon` | 레이드 (거대 황금 상자) |
| 왼쪽 아래 | `ui/medal` | 업적 |
| 오른쪽 아래 | `ui/flag` | 기록모드 |

```
A 2x2 grid of four separate objects. Style: simple game UI icon for a mobile fantasy treasure-collecting game, hand-painted digital art, chunky readable shape with a thin dark outline, minimal detail so it reads clearly at very small size, soft lighting, rich colors. Each object is centered in its own quarter with generous empty space around it, all four in the exact same art style and lighting, no grid lines, no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, flat solid pure green (#00FF00) background. Top-left: a swirling purple and blue galaxy spiral inside a small round orb. Top-right: a cute red dragon head emblem. Bottom-left: a gold achievement medal with a blue ribbon. Bottom-right: a checkered race flag on a short pole.
```

### U08 · 왕관 · 자동화 · 연구 · 신화 상자

| 칸 | 파일 | 쓰이는 곳 |
|---|---|---|
| 왼쪽 위 | `ui/crown` | 신화 마스터 · MVP |
| 오른쪽 위 | `ui/automaton` | 자동화 |
| 왼쪽 아래 | `ui/research` | 수집가의 연구 |
| 오른쪽 아래 | `ui/orb` | 신화 상자 (봉인) |

```
A 2x2 grid of four separate objects. Style: simple game UI icon for a mobile fantasy treasure-collecting game, hand-painted digital art, chunky readable shape with a thin dark outline, minimal detail so it reads clearly at very small size, soft lighting, rich colors. Each object is centered in its own quarter with generous empty space around it, all four in the exact same art style and lighting, no grid lines, no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, flat solid pure green (#00FF00) background. Top-left: a golden royal crown with red gems. Top-right: a small brass clockwork robot. Bottom-left: a magnifying glass over an old scroll. Bottom-right: a crystal ball on a small stand with violet mist inside.
```

### U09 · 칭호 메달

| 칸 | 파일 | 쓰이는 곳 |
|---|---|---|
| 왼쪽 위 | `ui/sprout` | 초보 수집가 |
| 오른쪽 위 | `ui/bronze` | 브론즈 수집가 |
| 왼쪽 아래 | `ui/silver` | 실버 수집가 |
| 오른쪽 아래 | `ui/goldmedal` | 골드 수집가 |

```
A 2x2 grid of four separate objects. Style: simple game UI icon for a mobile fantasy treasure-collecting game, hand-painted digital art, chunky readable shape with a thin dark outline, minimal detail so it reads clearly at very small size, soft lighting, rich colors. Each object is centered in its own quarter with generous empty space around it, all four in the exact same art style and lighting, no grid lines, no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, flat solid pure magenta (#FF00FF) background. Top-left: a small green sprout with two leaves. Top-right: a bronze medal with a red ribbon, plain face. Bottom-left: a silver medal with a blue ribbon, plain face. Bottom-right: a gold medal with a purple ribbon, plain face.
```

### U10 · 테마 세트 (서리 · 조수 · 신록 · 그림자)

| 칸 | 파일 | 쓰이는 곳 |
|---|---|---|
| 왼쪽 위 | `ui/frost` | 서리 |
| 오른쪽 위 | `ui/tide` | 조수 |
| 왼쪽 아래 | `ui/leaf` | 신록 |
| 오른쪽 아래 | `ui/shadow` | 그림자 |

```
A 2x2 grid of four separate objects. Style: simple game UI icon for a mobile fantasy treasure-collecting game, hand-painted digital art, chunky readable shape with a thin dark outline, minimal detail so it reads clearly at very small size, soft lighting, rich colors. Each object is centered in its own quarter with generous empty space around it, all four in the exact same art style and lighting, no grid lines, no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, flat solid pure magenta (#FF00FF) background. Top-left: a glittering ice snowflake crystal. Top-right: a curling teal ocean wave. Bottom-left: a fresh green leaf. Bottom-right: a dark crescent moon with a purple edge.
```

### U11 · 테마 세트 (심연) · 나머지 칸은 비움

| 칸 | 파일 | 쓰이는 곳 |
|---|---|---|
| 왼쪽 위 | `ui/abyss` | 심연 |
| 오른쪽 위 | `-` | (비움) |
| 왼쪽 아래 | `-` | (비움) |
| 오른쪽 아래 | `-` | (비움) |

```
A 2x2 grid of four separate objects. Style: simple game UI icon for a mobile fantasy treasure-collecting game, hand-painted digital art, chunky readable shape with a thin dark outline, minimal detail so it reads clearly at very small size, soft lighting, rich colors. Each object is centered in its own quarter with generous empty space around it, all four in the exact same art style and lighting, no grid lines, no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, flat solid pure green (#00FF00) background. Top-left: a swirling dark navy void portal with cyan light at its edge. Top-right: leave this quadrant empty. Bottom-left: leave this quadrant empty. Bottom-right: leave this quadrant empty.
```

### U12 · 광장 스킬 버튼 (강타 · 회오리 · 얼음 결박 · 질주)

| 칸 | 파일 | 쓰이는 곳 |
|---|---|---|
| 왼쪽 위 | `ui/skill_smash` | 강타 |
| 오른쪽 위 | `ui/skill_whirl` | 회오리 |
| 왼쪽 아래 | `ui/skill_freeze` | 얼음 결박 |
| 오른쪽 아래 | `ui/skill_haste` | 질주 |

```
A 2x2 grid of four separate objects. Style: simple game UI icon for a mobile fantasy treasure-collecting game, hand-painted digital art, chunky readable shape with a thin dark outline, minimal detail so it reads clearly at very small size, soft lighting, rich colors. Each object is centered in its own quarter with generous empty space around it, all four in the exact same art style and lighting, no grid lines, no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, flat solid pure green (#00FF00) background. Top-left: a heavy golden war hammer striking down with a bright orange impact burst. Top-right: a swirling cyan tornado whirlwind. Bottom-left: a pale blue ice crystal snowflake with frosty shards. Bottom-right: a winged golden boot.
```

### U13 · 사냥 장비 부위 (무기 · 장갑 · 장화 · 부적)

| 칸 | 파일 | 쓰이는 곳 |
|---|---|---|
| 왼쪽 위 | `ui/gear_weapon` | 무기 |
| 오른쪽 위 | `ui/gear_gloves` | 장갑 |
| 왼쪽 아래 | `ui/gear_boots` | 장화 |
| 오른쪽 아래 | `ui/gear_charm` | 부적 |

```
A 2x2 grid of four separate objects. Style: simple game UI icon for a mobile fantasy treasure-collecting game, hand-painted digital art, chunky readable shape with a thin dark outline, minimal detail so it reads clearly at very small size, soft lighting, rich colors. Each object is centered in its own quarter with generous empty space around it, all four in the exact same art style and lighting, no grid lines, no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, flat solid pure green (#00FF00) background. Top-left: a short steel sword with a golden hilt. Top-right: a pair of brown leather adventurer gloves with metal knuckle plates. Bottom-left: a pair of sturdy brown leather adventurer boots. Bottom-right: a round lucky charm amulet with a green gem on a red string.
```

### U14 · 사냥터 버튼 · 나머지 칸은 비움

| 칸 | 파일 | 쓰이는 곳 |
|---|---|---|
| 왼쪽 위 | `ui/hunt` | 사냥터 |
| 오른쪽 위 | `-` | (비움) |
| 왼쪽 아래 | `-` | (비움) |
| 오른쪽 아래 | `-` | (비움) |

```
A 2x2 grid of four separate objects. Style: simple game UI icon for a mobile fantasy treasure-collecting game, hand-painted digital art, chunky readable shape with a thin dark outline, minimal detail so it reads clearly at very small size, soft lighting, rich colors. Each object is centered in its own quarter with generous empty space around it, all four in the exact same art style and lighting, no grid lines, no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, flat solid pure green (#00FF00) background. Top-left: two crossed swords over a small wooden shield. Top-right: leave this quadrant empty. Bottom-left: leave this quadrant empty. Bottom-right: leave this quadrant empty.
```

## 2. 광장 소품

### L01 · 광장 가운데 · 연못

| 칸 | 파일 | 쓰이는 곳 |
|---|---|---|
| 왼쪽 위 | `lobby/fountain` | 분수 |
| 오른쪽 위 | `lobby/duck` | 오리 |
| 왼쪽 아래 | `lobby/lotus` | 연꽃 |
| 오른쪽 아래 | `lobby/ferris_wheel` | 관람차 |

```
A 2x2 grid of four separate objects. Style: map decoration sprite for a cozy top-down park in a mobile game, 3/4 top-down view, hand-painted digital art, soft lighting, rich colors, the object only. Each object is centered in its own quarter with generous empty space around it, all four in the exact same art style and lighting, no grid lines, no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, flat solid pure magenta (#FF00FF) background. Top-left: a round stone fountain with blue water. Top-right: a cute white duck swimming. Bottom-left: a pink lotus flower on a green lily pad. Bottom-right: a small colorful ferris wheel.
```

### L02 · 천막 · 나무

| 칸 | 파일 | 쓰이는 곳 |
|---|---|---|
| 왼쪽 위 | `lobby/tent` | 천막 |
| 오른쪽 위 | `lobby/camp` | 야영지 |
| 왼쪽 아래 | `lobby/tree` | 나무 |
| 오른쪽 아래 | `lobby/pine` | 소나무 |

```
A 2x2 grid of four separate objects. Style: map decoration sprite for a cozy top-down park in a mobile game, 3/4 top-down view, hand-painted digital art, soft lighting, rich colors, the object only. Each object is centered in its own quarter with generous empty space around it, all four in the exact same art style and lighting, no grid lines, no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, flat solid pure magenta (#FF00FF) background. Top-left: an orange camping tent. Top-right: a small campsite with a campfire and logs. Bottom-left: a round leafy deciduous tree. Bottom-right: a tall pine tree.
```

### L03 · 나무 · 꽃

| 칸 | 파일 | 쓰이는 곳 |
|---|---|---|
| 왼쪽 위 | `lobby/palm` | 야자나무 |
| 오른쪽 위 | `lobby/flower` | 노란 꽃 |
| 왼쪽 아래 | `lobby/tulip` | 튤립 |
| 오른쪽 아래 | `lobby/mushroom` | 버섯 |

```
A 2x2 grid of four separate objects. Style: map decoration sprite for a cozy top-down park in a mobile game, 3/4 top-down view, hand-painted digital art, soft lighting, rich colors, the object only. Each object is centered in its own quarter with generous empty space around it, all four in the exact same art style and lighting, no grid lines, no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, flat solid pure magenta (#FF00FF) background. Top-left: a palm tree. Top-right: a small cluster of yellow daisies. Bottom-left: a small cluster of red tulips. Bottom-right: a red mushroom with white spots.
```

### L04 · 바위 · 해바라기 · 나머지 칸은 비움

| 칸 | 파일 | 쓰이는 곳 |
|---|---|---|
| 왼쪽 위 | `lobby/rock` | 바위 |
| 오른쪽 위 | `lobby/sunflower` | 해바라기 |
| 왼쪽 아래 | `-` | (비움) |
| 오른쪽 아래 | `-` | (비움) |

```
A 2x2 grid of four separate objects. Style: map decoration sprite for a cozy top-down park in a mobile game, 3/4 top-down view, hand-painted digital art, soft lighting, rich colors, the object only. Each object is centered in its own quarter with generous empty space around it, all four in the exact same art style and lighting, no grid lines, no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, flat solid pure magenta (#FF00FF) background. Top-left: a grey boulder with a little moss. Top-right: a tall sunflower. Bottom-left: leave this quadrant empty. Bottom-right: leave this quadrant empty.
```

### L05 · 광장 황금 상자 · 레이드 (거대 황금 상자 · 미믹)

| 칸 | 파일 | 쓰이는 곳 |
|---|---|---|
| 왼쪽 위 | `lobby/golden_box` | 황금 상자 (돌아다님) |
| 오른쪽 위 | `lobby/raid_boss` | 거대 황금 상자 (레이드) |
| 왼쪽 아래 | `lobby/mimic` | 미믹 (거대 상자를 지키는 작은 상자) |
| 오른쪽 아래 | `-` | (비움) |

```
A 2x2 grid of four separate objects. Style: map decoration sprite for a cozy top-down park in a mobile game, 3/4 top-down view, hand-painted digital art, soft lighting, rich colors, the object only. Each object is centered in its own quarter with generous empty space around it, all four in the exact same art style and lighting, no grid lines, no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, flat solid pure green (#00FF00) background. Top-left: a small cute shining golden treasure chest with silver bands and a red jewel lock, little sparkles on it. Top-right: a huge ornate golden treasure chest boss with a small crown on the lid, glowing red jewel eyes on the front, big and imposing but cute. Bottom-left: a small purple wooden mimic treasure chest monster with the lid slightly open showing cartoon teeth and a playful tongue, two round eyes, mischievous and cute. Bottom-right: leave this quadrant empty.
```

### L06 · 사냥터 몬스터 (상자벌레 · 날쌘 미믹 · 돌상자)

| 칸 | 파일 | 쓰이는 곳 |
|---|---|---|
| 왼쪽 위 | `lobby/hunt_bug` | 상자벌레 (보통) |
| 오른쪽 위 | `lobby/hunt_fast` | 날쌘 미믹 (빠름) |
| 왼쪽 아래 | `lobby/hunt_tank` | 돌상자 (단단함) |
| 오른쪽 아래 | `-` | (비움) |

```
A 2x2 grid of four separate objects. Style: map decoration sprite for a cozy top-down park in a mobile game, 3/4 top-down view, hand-painted digital art, soft lighting, rich colors, the object only. Each object is centered in its own quarter with generous empty space around it, all four in the exact same art style and lighting, no grid lines, no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, flat solid pure green (#00FF00) background. Top-left: a cute small beetle-like monster whose shell is a tiny wooden treasure chest, six little legs, round eyes. Top-right: a small slim teal mimic treasure chest monster with little wings and speed lines, cheeky grin. Bottom-left: a big chunky treasure chest monster made of grey stone blocks with moss, sleepy heavy eyes. Bottom-right: leave this quadrant empty.
```

### L07 · 광장 NPC (촌장 · 대장장이 · 의뢰인)

| 칸 | 파일 | 쓰이는 곳 |
|---|---|---|
| 왼쪽 위 | `lobby/npc_chief` | 촌장 (메인 퀘스트) |
| 오른쪽 위 | `lobby/npc_smith` | 대장장이 (서브 퀘스트) |
| 왼쪽 아래 | `lobby/npc_clerk` | 의뢰인 (반복 퀘스트) |
| 오른쪽 아래 | `-` | (비움) |

```
A 2x2 grid of four separate objects. Style: map decoration sprite for a cozy top-down park in a mobile game, 3/4 top-down view, hand-painted digital art, soft lighting, rich colors, the object only. Each object is centered in its own quarter with generous empty space around it, all four in the exact same art style and lighting, no grid lines, no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, flat solid pure green (#00FF00) background. Top-left: a cute friendly old village chief character whose body is a wooden treasure chest, round eyes, long white beard, small golden crown, holding a wooden cane. Top-right: a cute sturdy blacksmith character whose body is a dark iron treasure chest, round eyes, leather apron, holding a big hammer. Bottom-left: a cute cheerful quest clerk character whose body is a blue painted treasure chest, round eyes and glasses, small cap, holding a rolled paper scroll. Bottom-right: leave this quadrant empty.
```

## 2-1. 홈 화면 큰 상자

세 칸이 **같은 상자**여야 뚜껑이 열리는 것처럼 보입니다. 꼭 한 장으로 만들고, 세 칸의 상자 모양·크기·각도가 같은 장을 골라 주십시오.

### C01 · 홈 화면 큰 상자 (닫힘 · 살짝 열림 · 활짝 열림)

| 칸 | 파일 | 쓰이는 곳 |
|---|---|---|
| 왼쪽 위 | `chest/closed` | 닫힌 상자 (평소) |
| 오른쪽 위 | `chest/ajar` | 살짝 열린 상자 (열 상자가 있을 때 들썩임) |
| 왼쪽 아래 | `chest/open` | 활짝 열린 상자 (열 때) |
| 오른쪽 아래 | `-` | (비움) |

```
A 2x2 grid of four separate objects. Style: hero treasure chest illustration for the main screen of a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, chunky cute proportions, soft lighting, rich colors, all three chests must be the identical chest design, same size and same camera angle. Each object is centered in its own quarter with generous empty space around it, all four in the exact same art style and lighting, no grid lines, no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, flat solid pure green (#00FF00) background. Top-left: a closed ornate treasure chest made of warm brown wood with polished gold metal bands and corners, the front lock is a round golden clock-face emblem with a small blue gem at the center, front 3/4 view. Top-right: the exact same treasure chest with the lid lifted just slightly, warm golden light leaking out of the gap, same angle. Bottom-left: the exact same treasure chest with the lid fully open, bright golden light and sparkles bursting upward from inside, same angle. Bottom-right: leave this quadrant empty.
```

## 3. 일반 ~ 전설 아이템

#### `items/rusty_coin` · 녹슨 동전 (일반)
> 오래된 상인의 지갑에서 나온 듯한 동전.
```
single game item icon for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle, the object fills about 80% of the frame. Subject: an old rusty bronze coin with a worn engraving, plain and modest design, slightly worn, muted colors. no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, isolated on a flat solid pure green (#00FF00) background.
```

#### `items/stone_carving` · 돌 조각상 (일반)
> 투박하지만 정성이 느껴지는 조각.
```
single game item icon for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle, the object fills about 80% of the frame. Subject: a small rough stone idol statue carving, plain and modest design, slightly worn, muted colors. no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, isolated on a flat solid pure green (#00FF00) background.
```

#### `items/torn_map` · 낡은 지도 조각 (일반)
> 나머지 조각은 어디에 있을까?
```
single game item icon for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle, the object fills about 80% of the frame. Subject: a torn piece of old parchment treasure map with a red X mark, plain and modest design, slightly worn, muted colors. no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, isolated on a flat solid pure green (#00FF00) background.
```

#### `items/small_gem` · 작은 보석 (일반)
> 작지만 은은하게 빛난다.
```
single game item icon for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle, the object fills about 80% of the frame. Subject: a small faceted blue gemstone, plain and modest design, slightly worn, muted colors. no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, isolated on a flat solid pure green (#00FF00) background.
```

#### `items/silver_pouch` · 은화 주머니 (희귀)
> 묵직한 소리가 나는 주머니.
```
single game item icon for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle, the object fills about 80% of the frame. Subject: a small leather pouch full of silver coins, tied with string, polished design with cool blue accents. no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, isolated on a flat solid pure green (#00FF00) background.
```

#### `items/lucky_charm` · 행운의 부적 (희귀)
> 지니고 있으면 왠지 좋은 일이 생길 것 같다.
```
single game item icon for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle, the object fills about 80% of the frame. Subject: a lucky charm amulet with a four-leaf clover inside, polished design with cool blue accents. no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, isolated on a flat solid pure magenta (#FF00FF) background.
```

#### `items/fairy_wing` · 요정의 날개 (희귀)
> 만지면 반짝이는 가루가 떨어진다.
```
single game item icon for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle, the object fills about 80% of the frame. Subject: a delicate translucent iridescent blue fairy wing, polished design with cool blue accents. no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, isolated on a flat solid pure green (#00FF00) background.
```

#### `items/dragon_scale` · 용의 비늘 (영웅)
> 믿기 힘들 정도로 단단하다.
```
single game item icon for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle, the object fills about 80% of the frame. Subject: a single large glossy red dragon scale, precious design with deep purple accents. no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, isolated on a flat solid pure green (#00FF00) background.
```

#### `items/star_fragment` · 별의 파편 (영웅)
> 밤하늘에서 떨어진 조각이라고 전해진다.
```
single game item icon for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle, the object fills about 80% of the frame. Subject: a jagged golden-white star fragment crystal, precious design with deep purple accents. no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, isolated on a flat solid pure green (#00FF00) background.
```

#### `items/phoenix_feather` · 불사조의 깃털 (전설)
> 전설 속에서만 존재한다던 그 깃털.
```
single game item icon for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle, the object fills about 80% of the frame. Subject: a phoenix feather in fiery orange and gold, magnificent design with rich gold accents. no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, isolated on a flat solid pure green (#00FF00) background.
```

#### `items/hourglass_sand` · 시간의 모래 (전설)
> 만지는 순간 시간이 멈춘 듯한 착각이 든다.
```
single game item icon for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle, the object fills about 80% of the frame. Subject: a small glass vial of glowing golden sand, magnificent design with rich gold accents. no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, isolated on a flat solid pure green (#00FF00) background.
```

## 4. 신화 아이템

같은 테마는 같은 색·재질로 맞춥니다. Ⅰ~Ⅳ는 신화 안의 단계이고, 높을수록 화려하게 요청합니다.

**한 장에 4종(추천)**: 같은 테마 4종을 2×2 한 장으로 만듭니다(M01~). 4장 중 가장 좋은 장을 고르고, 칸마다 섞어도 됩니다.
마음에 안 드는 칸만 아래 "1종씩" 프롬프트로 따로 다시 만들면 됩니다.

### M01 · 서리 테마

| 칸 | 파일 | 이름 |
|---|---|---|
| 왼쪽 위 | `items/frost_compass` | 서리 별의 나침반 (Ⅰ) |
| 오른쪽 위 | `items/frost_crown` | 서리 여왕의 왕관 (Ⅱ) |
| 왼쪽 아래 | `items/frost_bell` | 수정 종 (Ⅳ) |
| 오른쪽 아래 | `items/frost_wing` | 설원 천마의 날개 (Ⅰ) |

```
A 2x2 grid of four separate objects. Style: game item icons for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle. All four objects share one theme: made of glittering ice crystal, pale blue and white palette, frost patterns. Each object is centered in its own quarter with generous empty space around it, all four in the exact same art style and lighting, no grid lines, no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, flat solid pure green (#00FF00) background. Top-left: an ornate compass, elegant simple design. Top-right: a royal crown, ornate design. Bottom-left: a bell, legendary masterpiece with intricate details and inlaid gems. Bottom-right: a single wing, elegant simple design.
```

### M02 · 서리 테마

| 칸 | 파일 | 이름 |
|---|---|---|
| 왼쪽 위 | `items/frost_pearl` | 설산의 진주 (Ⅰ) |
| 오른쪽 위 | `items/frost_clover` | 서리 클로버 (Ⅰ) |
| 왼쪽 아래 | `items/frost_moon` | 은빛 보름달 (Ⅳ) |
| 오른쪽 아래 | `items/frost_star` | 북극성 조각 (Ⅲ) |

```
A 2x2 grid of four separate objects. Style: game item icons for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle. All four objects share one theme: made of glittering ice crystal, pale blue and white palette, frost patterns. Each object is centered in its own quarter with generous empty space around it, all four in the exact same art style and lighting, no grid lines, no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, flat solid pure green (#00FF00) background. Top-left: a large dragon pearl in a claw-shaped setting, elegant simple design. Top-right: a four-leaf clover charm, elegant simple design. Bottom-left: a crescent moon pendant, legendary masterpiece with intricate details and inlaid gems. Bottom-right: a five-pointed star emblem, highly ornate design with inlaid gems.
```

### M03 · 서리 테마

| 칸 | 파일 | 이름 |
|---|---|---|
| 왼쪽 위 | `items/frost_hourglass` | 얼어붙은 시간 (Ⅳ) |
| 오른쪽 위 | `items/frost_hammer` | 서리 거인의 망치 (Ⅰ) |
| 왼쪽 아래 | `items/frost_ring` | 서리꽃 반지 (Ⅲ) |
| 오른쪽 아래 | `items/frost_key` | 얼음 궁전의 열쇠 (Ⅳ) |

```
A 2x2 grid of four separate objects. Style: game item icons for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle. All four objects share one theme: made of glittering ice crystal, pale blue and white palette, frost patterns. Each object is centered in its own quarter with generous empty space around it, all four in the exact same art style and lighting, no grid lines, no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, flat solid pure green (#00FF00) background. Top-left: an hourglass, legendary masterpiece with intricate details and inlaid gems. Top-right: a war hammer, elegant simple design. Bottom-left: a signet ring, highly ornate design with inlaid gems. Bottom-right: an ornate key, legendary masterpiece with intricate details and inlaid gems.
```

### M04 · 폭풍 테마

| 칸 | 파일 | 이름 |
|---|---|---|
| 왼쪽 위 | `items/storm_orb` | 뇌운의 구슬 (Ⅲ) |
| 오른쪽 위 | `items/storm_hammer` | 천둥 신의 망치 (Ⅲ) |
| 왼쪽 아래 | `items/storm_feather` | 뇌조의 깃털 (Ⅰ) |
| 오른쪽 아래 | `items/storm_shield` | 뇌신의 방패 (Ⅰ) |

```
A 2x2 grid of four separate objects. Style: game item icons for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle. All four objects share one theme: charged with lightning, deep blue and electric yellow palette, small sparks on its surface. Each object is centered in its own quarter with generous empty space around it, all four in the exact same art style and lighting, no grid lines, no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, flat solid pure green (#00FF00) background. Top-left: a magic orb on a small stand, highly ornate design with inlaid gems. Top-right: a war hammer, highly ornate design with inlaid gems. Bottom-left: a long feather, elegant simple design. Bottom-right: a shield, elegant simple design.
```

### M05 · 폭풍 테마

| 칸 | 파일 | 이름 |
|---|---|---|
| 왼쪽 위 | `items/storm_coin` | 번개 금화 (Ⅰ) |
| 오른쪽 위 | `items/storm_sun` | 일식의 원반 (Ⅲ) |
| 왼쪽 아래 | `items/storm_dice` | 번개 주사위 (Ⅱ) |
| 오른쪽 아래 | `items/storm_eye` | 폭풍의 눈 (Ⅰ) |

```
A 2x2 grid of four separate objects. Style: game item icons for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle. All four objects share one theme: charged with lightning, deep blue and electric yellow palette, small sparks on its surface. Each object is centered in its own quarter with generous empty space around it, all four in the exact same art style and lighting, no grid lines, no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, flat solid pure green (#00FF00) background. Top-left: an ancient coin, elegant simple design. Top-right: a sun disc, highly ornate design with inlaid gems. Bottom-left: a single magic die, ornate design. Bottom-right: a mystical eye amulet, elegant simple design.
```

### M06 · 폭풍 테마

| 칸 | 파일 | 이름 |
|---|---|---|
| 왼쪽 위 | `items/storm_lantern` | 번개를 담은 등불 (Ⅰ) |
| 오른쪽 위 | `items/storm_sword` | 뇌광검 (Ⅳ) |
| 왼쪽 아래 | `-` | (비움) |
| 오른쪽 아래 | `-` | (비움) |

```
A 2x2 grid of four separate objects. Style: game item icons for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle. All four objects share one theme: charged with lightning, deep blue and electric yellow palette, small sparks on its surface. Each object is centered in its own quarter with generous empty space around it, all four in the exact same art style and lighting, no grid lines, no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, flat solid pure green (#00FF00) background. Top-left: a paper lantern, elegant simple design. Top-right: a sword, legendary masterpiece with intricate details and inlaid gems. Bottom-left: leave this quadrant empty. Bottom-right: leave this quadrant empty.
```

### M07 · 조수 테마

| 칸 | 파일 | 이름 |
|---|---|---|
| 왼쪽 위 | `items/dragon_pearl` | 용왕의 여의주 (Ⅳ) |
| 오른쪽 위 | `items/tide_chest` | 해적왕의 보물함 (Ⅲ) |
| 왼쪽 아래 | `items/tide_ring` | 파도의 반지 (Ⅱ) |
| 오른쪽 아래 | `items/tide_coin` | 아틀란티스 금화 (Ⅳ) |

```
A 2x2 grid of four separate objects. Style: game item icons for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle. All four objects share one theme: ocean themed, teal and aquamarine palette, pearl and seashell details. Each object is centered in its own quarter with generous empty space around it, all four in the exact same art style and lighting, no grid lines, no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, flat solid pure green (#00FF00) background. Top-left: a large dragon pearl in a claw-shaped setting, legendary masterpiece with intricate details and inlaid gems. Top-right: a small treasure chest, highly ornate design with inlaid gems. Bottom-left: a signet ring, ornate design. Bottom-right: an ancient coin, legendary masterpiece with intricate details and inlaid gems.
```

### M08 · 조수 테마

| 칸 | 파일 | 이름 |
|---|---|---|
| 왼쪽 위 | `items/tide_orb` | 심해의 구슬 (Ⅰ) |
| 오른쪽 위 | `items/tide_lantern` | 등대지기의 등불 (Ⅳ) |
| 왼쪽 아래 | `items/tide_shield` | 해신의 방패 (Ⅱ) |
| 오른쪽 아래 | `items/tide_sun` | 해돋이 원반 (Ⅳ) |

```
A 2x2 grid of four separate objects. Style: game item icons for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle. All four objects share one theme: ocean themed, teal and aquamarine palette, pearl and seashell details. Each object is centered in its own quarter with generous empty space around it, all four in the exact same art style and lighting, no grid lines, no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, flat solid pure green (#00FF00) background. Top-left: a magic orb on a small stand, elegant simple design. Top-right: a paper lantern, legendary masterpiece with intricate details and inlaid gems. Bottom-left: a shield, ornate design. Bottom-right: a sun disc, legendary masterpiece with intricate details and inlaid gems.
```

### M09 · 황금 테마

| 칸 | 파일 | 이름 |
|---|---|---|
| 왼쪽 위 | `items/gold_star` | 새벽별 (Ⅰ) |
| 오른쪽 위 | `items/gold_key` | 만능 황금 열쇠 (Ⅰ) |
| 왼쪽 아래 | `items/gold_clover` | 황금 네잎클로버 (Ⅳ) |
| 오른쪽 아래 | `items/gold_hourglass` | 황금 모래시계 (Ⅲ) |

```
A 2x2 grid of four separate objects. Style: game item icons for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle. All four objects share one theme: crafted from polished gold, warm gold palette with small ruby accents. Each object is centered in its own quarter with generous empty space around it, all four in the exact same art style and lighting, no grid lines, no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, flat solid pure green (#00FF00) background. Top-left: a five-pointed star emblem, elegant simple design. Top-right: an ornate key, elegant simple design. Bottom-left: a four-leaf clover charm, legendary masterpiece with intricate details and inlaid gems. Bottom-right: an hourglass, highly ornate design with inlaid gems.
```

### M10 · 황금 테마

| 칸 | 파일 | 이름 |
|---|---|---|
| 왼쪽 위 | `items/gold_chalice` | 영원의 성배 (Ⅲ) |
| 오른쪽 위 | `items/gold_eye` | 예언자의 눈 (Ⅲ) |
| 왼쪽 아래 | `items/ancient_crown` | 고대 왕의 왕관 (Ⅳ) |
| 오른쪽 아래 | `items/gold_dice` | 황금 도박사의 주사위 (Ⅰ) |

```
A 2x2 grid of four separate objects. Style: game item icons for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle. All four objects share one theme: crafted from polished gold, warm gold palette with small ruby accents. Each object is centered in its own quarter with generous empty space around it, all four in the exact same art style and lighting, no grid lines, no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, flat solid pure green (#00FF00) background. Top-left: a chalice, highly ornate design with inlaid gems. Top-right: a mystical eye amulet, highly ornate design with inlaid gems. Bottom-left: a royal crown, legendary masterpiece with intricate details and inlaid gems. Bottom-right: a single magic die, elegant simple design.
```

### M11 · 황금 테마

| 칸 | 파일 | 이름 |
|---|---|---|
| 왼쪽 위 | `items/gold_chest` | 용의 보물함 (Ⅰ) |
| 오른쪽 위 | `items/gold_hammer` | 드워프 왕의 망치 (Ⅱ) |
| 왼쪽 아래 | `items/gold_bell` | 대성당의 금종 (Ⅲ) |
| 오른쪽 아래 | `items/gold_coin` | 미다스의 금화 (Ⅱ) |

```
A 2x2 grid of four separate objects. Style: game item icons for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle. All four objects share one theme: crafted from polished gold, warm gold palette with small ruby accents. Each object is centered in its own quarter with generous empty space around it, all four in the exact same art style and lighting, no grid lines, no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, flat solid pure green (#00FF00) background. Top-left: a small treasure chest, elegant simple design. Top-right: a war hammer, ornate design. Bottom-left: a bell, highly ornate design with inlaid gems. Bottom-right: an ancient coin, ornate design.
```

### M12 · 황금 테마

| 칸 | 파일 | 이름 |
|---|---|---|
| 왼쪽 위 | `items/gold_mirror` | 태양 거울 (Ⅰ) |
| 오른쪽 위 | `-` | (비움) |
| 왼쪽 아래 | `-` | (비움) |
| 오른쪽 아래 | `-` | (비움) |

```
A 2x2 grid of four separate objects. Style: game item icons for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle. All four objects share one theme: crafted from polished gold, warm gold palette with small ruby accents. Each object is centered in its own quarter with generous empty space around it, all four in the exact same art style and lighting, no grid lines, no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, flat solid pure green (#00FF00) background. Top-left: a hand mirror, elegant simple design. Top-right: leave this quadrant empty. Bottom-left: leave this quadrant empty. Bottom-right: leave this quadrant empty.
```

### M13 · 은하 테마

| 칸 | 파일 | 이름 |
|---|---|---|
| 왼쪽 위 | `items/galaxy_hourglass` | 영겁의 모래시계 (Ⅱ) |
| 오른쪽 위 | `items/galaxy_book` | 별자리 마법서 (Ⅳ) |
| 왼쪽 아래 | `items/galaxy_mirror` | 차원 거울 (Ⅱ) |
| 오른쪽 아래 | `items/galaxy_orb` | 은하의 구슬 (Ⅳ) |

```
A 2x2 grid of four separate objects. Style: game item icons for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle. All four objects share one theme: cosmic, deep indigo and violet palette with tiny stars and nebula swirls inside. Each object is centered in its own quarter with generous empty space around it, all four in the exact same art style and lighting, no grid lines, no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, flat solid pure green (#00FF00) background. Top-left: an hourglass, ornate design. Top-right: a spellbook, legendary masterpiece with intricate details and inlaid gems. Bottom-left: a hand mirror, ornate design. Bottom-right: a magic orb on a small stand, legendary masterpiece with intricate details and inlaid gems.
```

### M14 · 은하 테마

| 칸 | 파일 | 이름 |
|---|---|---|
| 왼쪽 위 | `items/galaxy_wing` | 천사의 날개 (Ⅱ) |
| 오른쪽 위 | `items/galaxy_clover` | 별빛 클로버 (Ⅱ) |
| 왼쪽 아래 | `items/galaxy_sword` | 별을 벤 검 (Ⅲ) |
| 오른쪽 아래 | `items/astral_compass` | 천체의 나침반 (Ⅳ) |

```
A 2x2 grid of four separate objects. Style: game item icons for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle. All four objects share one theme: cosmic, deep indigo and violet palette with tiny stars and nebula swirls inside. Each object is centered in its own quarter with generous empty space around it, all four in the exact same art style and lighting, no grid lines, no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, flat solid pure green (#00FF00) background. Top-left: a single wing, ornate design. Top-right: a four-leaf clover charm, ornate design. Bottom-left: a sword, highly ornate design with inlaid gems. Bottom-right: an ornate compass, legendary masterpiece with intricate details and inlaid gems.
```

### M15 · 은하 테마

| 칸 | 파일 | 이름 |
|---|---|---|
| 왼쪽 위 | `items/galaxy_feather` | 은하새의 깃털 (Ⅲ) |
| 오른쪽 위 | `items/galaxy_ring` | 성운의 반지 (Ⅳ) |
| 왼쪽 아래 | `-` | (비움) |
| 오른쪽 아래 | `-` | (비움) |

```
A 2x2 grid of four separate objects. Style: game item icons for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle. All four objects share one theme: cosmic, deep indigo and violet palette with tiny stars and nebula swirls inside. Each object is centered in its own quarter with generous empty space around it, all four in the exact same art style and lighting, no grid lines, no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, flat solid pure green (#00FF00) background. Top-left: a long feather, highly ornate design with inlaid gems. Top-right: a signet ring, legendary masterpiece with intricate details and inlaid gems. Bottom-left: leave this quadrant empty. Bottom-right: leave this quadrant empty.
```

### M16 · 불꽃 테마

| 칸 | 파일 | 이름 |
|---|---|---|
| 왼쪽 위 | `items/flame_feather` | 주작의 깃털 (Ⅳ) |
| 오른쪽 위 | `items/flame_sun` | 태양신의 원반 (Ⅰ) |
| 왼쪽 아래 | `items/flame_compass` | 불꽃 사막의 나침반 (Ⅱ) |
| 오른쪽 아래 | `items/flame_crown` | 화염 제왕의 왕관 (Ⅲ) |

```
A 2x2 grid of four separate objects. Style: game item icons for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle. All four objects share one theme: fiery, crimson and orange palette, ember and flame-shaped details. Each object is centered in its own quarter with generous empty space around it, all four in the exact same art style and lighting, no grid lines, no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, flat solid pure green (#00FF00) background. Top-left: a long feather, legendary masterpiece with intricate details and inlaid gems. Top-right: a sun disc, elegant simple design. Bottom-left: an ornate compass, ornate design. Bottom-right: a royal crown, highly ornate design with inlaid gems.
```

### M17 · 불꽃 테마

| 칸 | 파일 | 이름 |
|---|---|---|
| 왼쪽 위 | `items/flame_hammer` | 대장장이 신의 망치 (Ⅳ) |
| 오른쪽 위 | `items/flame_lantern` | 도깨비불 등불 (Ⅲ) |
| 왼쪽 아래 | `items/flame_bell` | 축제의 종 (Ⅱ) |
| 오른쪽 아래 | `items/flame_book` | 연금술사의 비서 (Ⅱ) |

```
A 2x2 grid of four separate objects. Style: game item icons for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle. All four objects share one theme: fiery, crimson and orange palette, ember and flame-shaped details. Each object is centered in its own quarter with generous empty space around it, all four in the exact same art style and lighting, no grid lines, no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, flat solid pure green (#00FF00) background. Top-left: a war hammer, legendary masterpiece with intricate details and inlaid gems. Top-right: a paper lantern, highly ornate design with inlaid gems. Bottom-left: a bell, ornate design. Bottom-right: a spellbook, ornate design.
```

### M18 · 불꽃 테마

| 칸 | 파일 | 이름 |
|---|---|---|
| 왼쪽 위 | `items/flame_moon` | 붉은 달 (Ⅰ) |
| 오른쪽 위 | `items/flame_chalice` | 불사조의 성배 (Ⅰ) |
| 왼쪽 아래 | `items/flame_wing` | 피닉스의 날개 (Ⅳ) |
| 오른쪽 아래 | `-` | (비움) |

```
A 2x2 grid of four separate objects. Style: game item icons for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle. All four objects share one theme: fiery, crimson and orange palette, ember and flame-shaped details. Each object is centered in its own quarter with generous empty space around it, all four in the exact same art style and lighting, no grid lines, no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, flat solid pure green (#00FF00) background. Top-left: a crescent moon pendant, elegant simple design. Top-right: a chalice, elegant simple design. Bottom-left: a single wing, legendary masterpiece with intricate details and inlaid gems. Bottom-right: leave this quadrant empty.
```

### M19 · 꽃 테마

| 칸 | 파일 | 이름 |
|---|---|---|
| 왼쪽 위 | `items/blossom_chalice` | 봄의 성배 (Ⅱ) |
| 오른쪽 위 | `items/blossom_lantern` | 소원 연등 (Ⅱ) |
| 왼쪽 아래 | `items/blossom_sword` | 벚꽃검 (Ⅰ) |
| 오른쪽 아래 | `items/blossom_sun` | 노을의 원반 (Ⅱ) |

```
A 2x2 grid of four separate objects. Style: game item icons for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle. All four objects share one theme: spring cherry blossom themed, soft pink and white palette with sakura petal details. Each object is centered in its own quarter with generous empty space around it, all four in the exact same art style and lighting, no grid lines, no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, flat solid pure green (#00FF00) background. Top-left: a chalice, ornate design. Top-right: a paper lantern, ornate design. Bottom-left: a sword, elegant simple design. Bottom-right: a sun disc, ornate design.
```

### M20 · 꽃 테마

| 칸 | 파일 | 이름 |
|---|---|---|
| 왼쪽 위 | `items/blossom_mirror` | 공주의 손거울 (Ⅲ) |
| 오른쪽 위 | `items/blossom_pearl` | 벚꽃 인어의 진주 (Ⅱ) |
| 왼쪽 아래 | `items/blossom_feather` | 극락조의 깃털 (Ⅱ) |
| 오른쪽 아래 | `items/blossom_star` | 유성우의 결정 (Ⅳ) |

```
A 2x2 grid of four separate objects. Style: game item icons for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle. All four objects share one theme: spring cherry blossom themed, soft pink and white palette with sakura petal details. Each object is centered in its own quarter with generous empty space around it, all four in the exact same art style and lighting, no grid lines, no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, flat solid pure green (#00FF00) background. Top-left: a hand mirror, highly ornate design with inlaid gems. Top-right: a large dragon pearl in a claw-shaped setting, ornate design. Bottom-left: a long feather, ornate design. Bottom-right: a five-pointed star emblem, legendary masterpiece with intricate details and inlaid gems.
```

### M21 · 꽃 테마

| 칸 | 파일 | 이름 |
|---|---|---|
| 왼쪽 위 | `items/blossom_chest` | 요정 여왕의 보물함 (Ⅱ) |
| 오른쪽 위 | `items/blossom_moon` | 선녀의 초승달 (Ⅱ) |
| 왼쪽 아래 | `-` | (비움) |
| 오른쪽 아래 | `-` | (비움) |

```
A 2x2 grid of four separate objects. Style: game item icons for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle. All four objects share one theme: spring cherry blossom themed, soft pink and white palette with sakura petal details. Each object is centered in its own quarter with generous empty space around it, all four in the exact same art style and lighting, no grid lines, no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, flat solid pure green (#00FF00) background. Top-left: a small treasure chest, ornate design. Top-right: a crescent moon pendant, ornate design. Bottom-left: leave this quadrant empty. Bottom-right: leave this quadrant empty.
```

### M22 · 신록 테마

| 칸 | 파일 | 이름 |
|---|---|---|
| 왼쪽 위 | `items/verdant_dice` | 요정의 주사위 (Ⅲ) |
| 오른쪽 위 | `items/verdant_shield` | 세계수 방패 (Ⅳ) |
| 왼쪽 아래 | `items/verdant_bell` | 은방울꽃 종 (Ⅰ) |
| 오른쪽 아래 | `items/verdant_sword` | 엘프 왕의 검 (Ⅱ) |

```
A 2x2 grid of four separate objects. Style: game item icons for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle. All four objects share one theme: nature themed, fresh green and wood brown palette, vines and leaves. Each object is centered in its own quarter with generous empty space around it, all four in the exact same art style and lighting, no grid lines, no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, flat solid pure magenta (#FF00FF) background. Top-left: a single magic die, highly ornate design with inlaid gems. Top-right: a shield, legendary masterpiece with intricate details and inlaid gems. Bottom-left: a bell, elegant simple design. Bottom-right: a sword, ornate design.
```

### M23 · 신록 테마

| 칸 | 파일 | 이름 |
|---|---|---|
| 왼쪽 위 | `items/verdant_compass` | 세계수의 나침반 (Ⅲ) |
| 오른쪽 위 | `items/verdant_key` | 덩굴 열쇠 (Ⅲ) |
| 왼쪽 아래 | `items/verdant_eye` | 고목의 눈 (Ⅳ) |
| 오른쪽 아래 | `items/verdant_orb` | 숲 정령의 구슬 (Ⅱ) |

```
A 2x2 grid of four separate objects. Style: game item icons for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle. All four objects share one theme: nature themed, fresh green and wood brown palette, vines and leaves. Each object is centered in its own quarter with generous empty space around it, all four in the exact same art style and lighting, no grid lines, no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, flat solid pure magenta (#FF00FF) background. Top-left: an ornate compass, highly ornate design with inlaid gems. Top-right: an ornate key, highly ornate design with inlaid gems. Bottom-left: a mystical eye amulet, legendary masterpiece with intricate details and inlaid gems. Bottom-right: a magic orb on a small stand, ornate design.
```

### M24 · 신록 테마

| 칸 | 파일 | 이름 |
|---|---|---|
| 왼쪽 위 | `items/verdant_book` | 대현자의 책 (Ⅲ) |
| 오른쪽 위 | `items/verdant_clover` | 일곱잎 클로버 (Ⅲ) |
| 왼쪽 아래 | `-` | (비움) |
| 오른쪽 아래 | `-` | (비움) |

```
A 2x2 grid of four separate objects. Style: game item icons for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle. All four objects share one theme: nature themed, fresh green and wood brown palette, vines and leaves. Each object is centered in its own quarter with generous empty space around it, all four in the exact same art style and lighting, no grid lines, no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, flat solid pure magenta (#FF00FF) background. Top-left: a spellbook, highly ornate design with inlaid gems. Top-right: a four-leaf clover charm, highly ornate design with inlaid gems. Bottom-left: leave this quadrant empty. Bottom-right: leave this quadrant empty.
```

### M25 · 그림자 테마

| 칸 | 파일 | 이름 |
|---|---|---|
| 왼쪽 위 | `items/shadow_ring` | 상인왕의 인장 반지 (Ⅰ) |
| 오른쪽 위 | `items/shadow_moon` | 그믐달 조각 (Ⅲ) |
| 왼쪽 아래 | `items/shadow_chest` | 미믹의 보물함 (Ⅳ) |
| 오른쪽 아래 | `items/shadow_book` | 금지된 마법서 (Ⅰ) |

```
A 2x2 grid of four separate objects. Style: game item icons for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle. All four objects share one theme: dark shadow themed, black and deep purple palette, smoky wisps hugging its surface. Each object is centered in its own quarter with generous empty space around it, all four in the exact same art style and lighting, no grid lines, no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, flat solid pure green (#00FF00) background. Top-left: a signet ring, elegant simple design. Top-right: a crescent moon pendant, highly ornate design with inlaid gems. Bottom-left: a small treasure chest, legendary masterpiece with intricate details and inlaid gems. Bottom-right: a spellbook, elegant simple design.
```

### M26 · 그림자 테마

| 칸 | 파일 | 이름 |
|---|---|---|
| 왼쪽 위 | `items/shadow_chalice` | 밤의 성배 (Ⅳ) |
| 오른쪽 위 | `items/shadow_wing` | 밤까마귀의 날개 (Ⅲ) |
| 왼쪽 아래 | `items/shadow_pearl` | 그림자 진주 (Ⅲ) |
| 오른쪽 아래 | `-` | (비움) |

```
A 2x2 grid of four separate objects. Style: game item icons for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle. All four objects share one theme: dark shadow themed, black and deep purple palette, smoky wisps hugging its surface. Each object is centered in its own quarter with generous empty space around it, all four in the exact same art style and lighting, no grid lines, no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, flat solid pure green (#00FF00) background. Top-left: a chalice, legendary masterpiece with intricate details and inlaid gems. Top-right: a single wing, highly ornate design with inlaid gems. Bottom-left: a large dragon pearl in a claw-shaped setting, highly ornate design with inlaid gems. Bottom-right: leave this quadrant empty.
```

### M27 · 심연 테마

| 칸 | 파일 | 이름 |
|---|---|---|
| 왼쪽 위 | `items/abyss_eye` | 심연의 눈 (Ⅱ) |
| 오른쪽 위 | `items/abyss_coin` | 저승 뱃사공의 동전 (Ⅲ) |
| 왼쪽 아래 | `items/abyss_star` | 잠든 별의 심장 (Ⅱ) |
| 오른쪽 아래 | `items/abyss_key` | 심연의 열쇠 (Ⅱ) |

```
A 2x2 grid of four separate objects. Style: game item icons for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle. All four objects share one theme: abyssal deep-sea themed, dark navy palette with bioluminescent cyan accents. Each object is centered in its own quarter with generous empty space around it, all four in the exact same art style and lighting, no grid lines, no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, flat solid pure green (#00FF00) background. Top-left: a mystical eye amulet, ornate design. Top-right: an ancient coin, highly ornate design with inlaid gems. Bottom-left: a five-pointed star emblem, ornate design. Bottom-right: an ornate key, ornate design.
```

### M28 · 심연 테마

| 칸 | 파일 | 이름 |
|---|---|---|
| 왼쪽 위 | `items/abyss_dice` | 운명의 주사위 (Ⅳ) |
| 오른쪽 위 | `items/abyss_mirror` | 진실의 거울 (Ⅳ) |
| 왼쪽 아래 | `items/abyss_crown` | 심연 군주의 왕관 (Ⅰ) |
| 오른쪽 아래 | `items/abyss_hourglass` | 망각의 모래시계 (Ⅰ) |

```
A 2x2 grid of four separate objects. Style: game item icons for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle. All four objects share one theme: abyssal deep-sea themed, dark navy palette with bioluminescent cyan accents. Each object is centered in its own quarter with generous empty space around it, all four in the exact same art style and lighting, no grid lines, no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, flat solid pure green (#00FF00) background. Top-left: a single magic die, legendary masterpiece with intricate details and inlaid gems. Top-right: a hand mirror, legendary masterpiece with intricate details and inlaid gems. Bottom-left: a royal crown, elegant simple design. Bottom-right: an hourglass, elegant simple design.
```

### M29 · 심연 테마

| 칸 | 파일 | 이름 |
|---|---|---|
| 왼쪽 위 | `items/abyss_shield` | 공허의 방패 (Ⅲ) |
| 오른쪽 위 | `-` | (비움) |
| 왼쪽 아래 | `-` | (비움) |
| 오른쪽 아래 | `-` | (비움) |

```
A 2x2 grid of four separate objects. Style: game item icons for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle. All four objects share one theme: abyssal deep-sea themed, dark navy palette with bioluminescent cyan accents. Each object is centered in its own quarter with generous empty space around it, all four in the exact same art style and lighting, no grid lines, no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, flat solid pure green (#00FF00) background. Top-left: a shield, highly ornate design with inlaid gems. Top-right: leave this quadrant empty. Bottom-left: leave this quadrant empty. Bottom-right: leave this quadrant empty.
```


### 1종씩 만들 때 (다시 만들기용)


### 신화 · 서리 테마 (12종)

#### `items/frost_compass` · 서리 별의 나침반 (Ⅰ)
> 얼어붙은 바늘이 오로라가 뜨는 곳을 가리킨다.
```
single game item icon for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle, the object fills about 80% of the frame. Subject: an ornate compass, made of glittering ice crystal, pale blue and white palette, frost patterns, elegant simple design. no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, isolated on a flat solid pure green (#00FF00) background.
```

#### `items/frost_crown` · 서리 여왕의 왕관 (Ⅱ)
> 차가운 위엄 앞에서는 행운도 무릎을 꿇는다.
```
single game item icon for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle, the object fills about 80% of the frame. Subject: a royal crown, made of glittering ice crystal, pale blue and white palette, frost patterns, ornate design. no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, isolated on a flat solid pure green (#00FF00) background.
```

#### `items/frost_bell` · 수정 종 (Ⅳ)
> 맑은 소리를 따라 황금 상자가 모여든다.
```
single game item icon for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle, the object fills about 80% of the frame. Subject: a bell, made of glittering ice crystal, pale blue and white palette, frost patterns, legendary masterpiece with intricate details and inlaid gems. no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, isolated on a flat solid pure green (#00FF00) background.
```

#### `items/frost_wing` · 설원 천마의 날개 (Ⅰ)
> 눈보라보다 빠르게 달린다.
```
single game item icon for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle, the object fills about 80% of the frame. Subject: a single wing, made of glittering ice crystal, pale blue and white palette, frost patterns, elegant simple design. no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, isolated on a flat solid pure green (#00FF00) background.
```

#### `items/frost_pearl` · 설산의 진주 (Ⅰ)
> 눈 속에서 자란 진주. 값을 얼려버린다.
```
single game item icon for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle, the object fills about 80% of the frame. Subject: a large dragon pearl in a claw-shaped setting, made of glittering ice crystal, pale blue and white palette, frost patterns, elegant simple design. no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, isolated on a flat solid pure green (#00FF00) background.
```

#### `items/frost_clover` · 서리 클로버 (Ⅰ)
> 한겨울에도 시들지 않는 행운.
```
single game item icon for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle, the object fills about 80% of the frame. Subject: a four-leaf clover charm, made of glittering ice crystal, pale blue and white palette, frost patterns, elegant simple design. no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, isolated on a flat solid pure green (#00FF00) background.
```

#### `items/frost_moon` · 은빛 보름달 (Ⅳ)
> 가득 찬 달이 운명을 끌어당긴다.
```
single game item icon for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle, the object fills about 80% of the frame. Subject: a crescent moon pendant, made of glittering ice crystal, pale blue and white palette, frost patterns, legendary masterpiece with intricate details and inlaid gems. no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, isolated on a flat solid pure green (#00FF00) background.
```

#### `items/frost_star` · 북극성 조각 (Ⅲ)
> 길 잃은 자를 반드시 신화로 이끈다.
```
single game item icon for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle, the object fills about 80% of the frame. Subject: a five-pointed star emblem, made of glittering ice crystal, pale blue and white palette, frost patterns, highly ornate design with inlaid gems. no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, isolated on a flat solid pure green (#00FF00) background.
```

#### `items/frost_hourglass` · 얼어붙은 시간 (Ⅳ)
> 모래가 멈춘 채 반짝이고 있다.
```
single game item icon for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle, the object fills about 80% of the frame. Subject: an hourglass, made of glittering ice crystal, pale blue and white palette, frost patterns, legendary masterpiece with intricate details and inlaid gems. no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, isolated on a flat solid pure green (#00FF00) background.
```

#### `items/frost_hammer` · 서리 거인의 망치 (Ⅰ)
> 얼음 위에 새긴 룬이 푸르게 빛난다.
```
single game item icon for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle, the object fills about 80% of the frame. Subject: a war hammer, made of glittering ice crystal, pale blue and white palette, frost patterns, elegant simple design. no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, isolated on a flat solid pure green (#00FF00) background.
```

#### `items/frost_ring` · 서리꽃 반지 (Ⅲ)
> 차가운 눈빛 한 번에 흥정이 끝난다.
```
single game item icon for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle, the object fills about 80% of the frame. Subject: a signet ring, made of glittering ice crystal, pale blue and white palette, frost patterns, highly ornate design with inlaid gems. no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, isolated on a flat solid pure green (#00FF00) background.
```

#### `items/frost_key` · 얼음 궁전의 열쇠 (Ⅳ)
> 잠든 궁전의 모든 문을 연다.
```
single game item icon for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle, the object fills about 80% of the frame. Subject: an ornate key, made of glittering ice crystal, pale blue and white palette, frost patterns, legendary masterpiece with intricate details and inlaid gems. no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, isolated on a flat solid pure green (#00FF00) background.
```

### 신화 · 폭풍 테마 (10종)

#### `items/storm_orb` · 뇌운의 구슬 (Ⅲ)
> 번쩍이는 순간 황금빛이 쏟아진다.
```
single game item icon for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle, the object fills about 80% of the frame. Subject: a magic orb on a small stand, charged with lightning, deep blue and electric yellow palette, small sparks on its surface, highly ornate design with inlaid gems. no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, isolated on a flat solid pure green (#00FF00) background.
```

#### `items/storm_hammer` · 천둥 신의 망치 (Ⅲ)
> 한 번 내리치면 쇠가 저절로 단련된다.
```
single game item icon for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle, the object fills about 80% of the frame. Subject: a war hammer, charged with lightning, deep blue and electric yellow palette, small sparks on its surface, highly ornate design with inlaid gems. no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, isolated on a flat solid pure green (#00FF00) background.
```

#### `items/storm_feather` · 뇌조의 깃털 (Ⅰ)
> 번개보다 빠르게 상자가 채워진다.
```
single game item icon for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle, the object fills about 80% of the frame. Subject: a long feather, charged with lightning, deep blue and electric yellow palette, small sparks on its surface, elegant simple design. no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, isolated on a flat solid pure green (#00FF00) background.
```

#### `items/storm_shield` · 뇌신의 방패 (Ⅰ)
> 번개조차 뚫지 못한다.
```
single game item icon for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle, the object fills about 80% of the frame. Subject: a shield, charged with lightning, deep blue and electric yellow palette, small sparks on its surface, elegant simple design. no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, isolated on a flat solid pure green (#00FF00) background.
```

#### `items/storm_coin` · 번개 금화 (Ⅰ)
> 만질 때마다 찌릿하게 이자가 붙는다.
```
single game item icon for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle, the object fills about 80% of the frame. Subject: an ancient coin, charged with lightning, deep blue and electric yellow palette, small sparks on its surface, elegant simple design. no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, isolated on a flat solid pure green (#00FF00) background.
```

#### `items/storm_sun` · 일식의 원반 (Ⅲ)
> 어둠과 빛이 겹칠 때 기적이 일어난다.
```
single game item icon for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle, the object fills about 80% of the frame. Subject: a sun disc, charged with lightning, deep blue and electric yellow palette, small sparks on its surface, highly ornate design with inlaid gems. no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, isolated on a flat solid pure green (#00FF00) background.
```

#### `items/storm_dice` · 번개 주사위 (Ⅱ)
> 굴러가는 소리가 천둥처럼 울린다.
```
single game item icon for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle, the object fills about 80% of the frame. Subject: a single magic die, charged with lightning, deep blue and electric yellow palette, small sparks on its surface, ornate design. no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, isolated on a flat solid pure green (#00FF00) background.
```

#### `items/storm_eye` · 폭풍의 눈 (Ⅰ)
> 고요한 중심에서 운명이 소용돌이친다.
```
single game item icon for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle, the object fills about 80% of the frame. Subject: a mystical eye amulet, charged with lightning, deep blue and electric yellow palette, small sparks on its surface, elegant simple design. no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, isolated on a flat solid pure green (#00FF00) background.
```

#### `items/storm_lantern` · 번개를 담은 등불 (Ⅰ)
> 갇힌 번개가 쉬지 않고 일한다.
```
single game item icon for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle, the object fills about 80% of the frame. Subject: a paper lantern, charged with lightning, deep blue and electric yellow palette, small sparks on its surface, elegant simple design. no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, isolated on a flat solid pure green (#00FF00) background.
```

#### `items/storm_sword` · 뇌광검 (Ⅳ)
> 휘두르는 순간 대장간이 고요해진다.
```
single game item icon for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle, the object fills about 80% of the frame. Subject: a sword, charged with lightning, deep blue and electric yellow palette, small sparks on its surface, legendary masterpiece with intricate details and inlaid gems. no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, isolated on a flat solid pure green (#00FF00) background.
```

### 신화 · 조수 테마 (8종)

#### `items/dragon_pearl` · 용왕의 여의주 (Ⅳ)
> 바라는 것을 이루어 준다는 용왕의 구슬. 값을 깎는 데도 쓸모가 있다.
```
single game item icon for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle, the object fills about 80% of the frame. Subject: a large dragon pearl in a claw-shaped setting, ocean themed, teal and aquamarine palette, pearl and seashell details, legendary masterpiece with intricate details and inlaid gems. no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, isolated on a flat solid pure green (#00FF00) background.
```

#### `items/tide_chest` · 해적왕의 보물함 (Ⅲ)
> 바닷물이 스며들지 않는 비밀 상자.
```
single game item icon for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle, the object fills about 80% of the frame. Subject: a small treasure chest, ocean themed, teal and aquamarine palette, pearl and seashell details, highly ornate design with inlaid gems. no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, isolated on a flat solid pure green (#00FF00) background.
```

#### `items/tide_ring` · 파도의 반지 (Ⅱ)
> 밀물이 빠지듯 값이 빠져나간다.
```
single game item icon for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle, the object fills about 80% of the frame. Subject: a signet ring, ocean themed, teal and aquamarine palette, pearl and seashell details, ornate design. no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, isolated on a flat solid pure green (#00FF00) background.
```

#### `items/tide_coin` · 아틀란티스 금화 (Ⅳ)
> 가라앉은 왕국의 부가 깃들었다.
```
single game item icon for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle, the object fills about 80% of the frame. Subject: an ancient coin, ocean themed, teal and aquamarine palette, pearl and seashell details, legendary masterpiece with intricate details and inlaid gems. no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, isolated on a flat solid pure green (#00FF00) background.
```

#### `items/tide_orb` · 심해의 구슬 (Ⅰ)
> 깊은 바다 밑 황금 난파선을 비춘다.
```
single game item icon for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle, the object fills about 80% of the frame. Subject: a magic orb on a small stand, ocean themed, teal and aquamarine palette, pearl and seashell details, elegant simple design. no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, isolated on a flat solid pure green (#00FF00) background.
```

#### `items/tide_lantern` · 등대지기의 등불 (Ⅳ)
> 꺼지지 않고 밤바다를 지킨다.
```
single game item icon for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle, the object fills about 80% of the frame. Subject: a paper lantern, ocean themed, teal and aquamarine palette, pearl and seashell details, legendary masterpiece with intricate details and inlaid gems. no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, isolated on a flat solid pure green (#00FF00) background.
```

#### `items/tide_shield` · 해신의 방패 (Ⅱ)
> 밀려오는 시간을 막아선다.
```
single game item icon for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle, the object fills about 80% of the frame. Subject: a shield, ocean themed, teal and aquamarine palette, pearl and seashell details, ornate design. no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, isolated on a flat solid pure green (#00FF00) background.
```

#### `items/tide_sun` · 해돋이 원반 (Ⅳ)
> 바다 위로 떠오르는 첫 빛을 담았다.
```
single game item icon for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle, the object fills about 80% of the frame. Subject: a sun disc, ocean themed, teal and aquamarine palette, pearl and seashell details, legendary masterpiece with intricate details and inlaid gems. no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, isolated on a flat solid pure green (#00FF00) background.
```

### 신화 · 황금 테마 (13종)

#### `items/gold_star` · 새벽별 (Ⅰ)
> 가장 먼저 떠서 가장 늦게 진다.
```
single game item icon for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle, the object fills about 80% of the frame. Subject: a five-pointed star emblem, crafted from polished gold, warm gold palette with small ruby accents, elegant simple design. no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, isolated on a flat solid pure green (#00FF00) background.
```

#### `items/gold_key` · 만능 황금 열쇠 (Ⅰ)
> 어떤 상자든 저절로 열린다.
```
single game item icon for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle, the object fills about 80% of the frame. Subject: an ornate key, crafted from polished gold, warm gold palette with small ruby accents, elegant simple design. no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, isolated on a flat solid pure green (#00FF00) background.
```

#### `items/gold_clover` · 황금 네잎클로버 (Ⅳ)
> 천만 개 중 하나뿐인 황금 잎.
```
single game item icon for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle, the object fills about 80% of the frame. Subject: a four-leaf clover charm, crafted from polished gold, warm gold palette with small ruby accents, legendary masterpiece with intricate details and inlaid gems. no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, isolated on a flat solid pure green (#00FF00) background.
```

#### `items/gold_hourglass` · 황금 모래시계 (Ⅲ)
> 떨어지는 모래마다 시간이 금이 된다.
```
single game item icon for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle, the object fills about 80% of the frame. Subject: an hourglass, crafted from polished gold, warm gold palette with small ruby accents, highly ornate design with inlaid gems. no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, isolated on a flat solid pure green (#00FF00) background.
```

#### `items/gold_chalice` · 영원의 성배 (Ⅲ)
> 마시는 자의 금고는 마르지 않는다.
```
single game item icon for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle, the object fills about 80% of the frame. Subject: a chalice, crafted from polished gold, warm gold palette with small ruby accents, highly ornate design with inlaid gems. no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, isolated on a flat solid pure green (#00FF00) background.
```

#### `items/gold_eye` · 예언자의 눈 (Ⅲ)
> 다음 신화가 언제 오는지 알고 있다.
```
single game item icon for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle, the object fills about 80% of the frame. Subject: a mystical eye amulet, crafted from polished gold, warm gold palette with small ruby accents, highly ornate design with inlaid gems. no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, isolated on a flat solid pure green (#00FF00) background.
```

#### `items/ancient_crown` · 고대 왕의 왕관 (Ⅳ)
> 이 왕관을 쓴 자의 손에는 언제나 귀한 것만 쥐어졌다고 한다.
```
single game item icon for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle, the object fills about 80% of the frame. Subject: a royal crown, crafted from polished gold, warm gold palette with small ruby accents, legendary masterpiece with intricate details and inlaid gems. no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, isolated on a flat solid pure green (#00FF00) background.
```

#### `items/gold_dice` · 황금 도박사의 주사위 (Ⅰ)
> 이 주사위의 주인은 한 번도 진 적이 없다.
```
single game item icon for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle, the object fills about 80% of the frame. Subject: a single magic die, crafted from polished gold, warm gold palette with small ruby accents, elegant simple design. no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, isolated on a flat solid pure green (#00FF00) background.
```

#### `items/gold_chest` · 용의 보물함 (Ⅰ)
> 용이 평생 모은 것을 지키고 있다.
```
single game item icon for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle, the object fills about 80% of the frame. Subject: a small treasure chest, crafted from polished gold, warm gold palette with small ruby accents, elegant simple design. no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, isolated on a flat solid pure green (#00FF00) background.
```

#### `items/gold_hammer` · 드워프 왕의 망치 (Ⅱ)
> 드워프 왕국의 모든 비법이 깃들었다.
```
single game item icon for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle, the object fills about 80% of the frame. Subject: a war hammer, crafted from polished gold, warm gold palette with small ruby accents, ornate design. no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, isolated on a flat solid pure green (#00FF00) background.
```

#### `items/gold_bell` · 대성당의 금종 (Ⅲ)
> 천 년 동안 축복만 울려 퍼졌다.
```
single game item icon for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle, the object fills about 80% of the frame. Subject: a bell, crafted from polished gold, warm gold palette with small ruby accents, highly ornate design with inlaid gems. no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, isolated on a flat solid pure green (#00FF00) background.
```

#### `items/gold_coin` · 미다스의 금화 (Ⅱ)
> 닿는 모든 것이 금이 된다.
```
single game item icon for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle, the object fills about 80% of the frame. Subject: an ancient coin, crafted from polished gold, warm gold palette with small ruby accents, ornate design. no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, isolated on a flat solid pure green (#00FF00) background.
```

#### `items/gold_mirror` · 태양 거울 (Ⅰ)
> 비친 금화가 두 배로 보인다.
```
single game item icon for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle, the object fills about 80% of the frame. Subject: a hand mirror, crafted from polished gold, warm gold palette with small ruby accents, elegant simple design. no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, isolated on a flat solid pure green (#00FF00) background.
```

### 신화 · 은하 테마 (10종)

#### `items/galaxy_hourglass` · 영겁의 모래시계 (Ⅱ)
> 모래 한 알 한 알이 별빛으로 되어 있다.
```
single game item icon for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle, the object fills about 80% of the frame. Subject: an hourglass, cosmic, deep indigo and violet palette with tiny stars and nebula swirls inside, ornate design. no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, isolated on a flat solid pure green (#00FF00) background.
```

#### `items/galaxy_book` · 별자리 마법서 (Ⅳ)
> 강화의 비밀이 별자리로 적혀 있다.
```
single game item icon for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle, the object fills about 80% of the frame. Subject: a spellbook, cosmic, deep indigo and violet palette with tiny stars and nebula swirls inside, legendary masterpiece with intricate details and inlaid gems. no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, isolated on a flat solid pure green (#00FF00) background.
```

#### `items/galaxy_mirror` · 차원 거울 (Ⅱ)
> 거울 속 상점은 언제나 할인 중.
```
single game item icon for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle, the object fills about 80% of the frame. Subject: a hand mirror, cosmic, deep indigo and violet palette with tiny stars and nebula swirls inside, ornate design. no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, isolated on a flat solid pure green (#00FF00) background.
```

#### `items/galaxy_orb` · 은하의 구슬 (Ⅳ)
> 들여다보면 별들이 소용돌이친다. 황금빛 행운을 끌어당긴다.
```
single game item icon for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle, the object fills about 80% of the frame. Subject: a magic orb on a small stand, cosmic, deep indigo and violet palette with tiny stars and nebula swirls inside, legendary masterpiece with intricate details and inlaid gems. no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, isolated on a flat solid pure green (#00FF00) background.
```

#### `items/galaxy_wing` · 천사의 날개 (Ⅱ)
> 깃털 하나에 별빛이 하나씩 깃들었다.
```
single game item icon for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle, the object fills about 80% of the frame. Subject: a single wing, cosmic, deep indigo and violet palette with tiny stars and nebula swirls inside, ornate design. no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, isolated on a flat solid pure green (#00FF00) background.
```

#### `items/galaxy_clover` · 별빛 클로버 (Ⅱ)
> 잎맥을 따라 은하가 흐른다.
```
single game item icon for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle, the object fills about 80% of the frame. Subject: a four-leaf clover charm, cosmic, deep indigo and violet palette with tiny stars and nebula swirls inside, ornate design. no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, isolated on a flat solid pure green (#00FF00) background.
```

#### `items/galaxy_sword` · 별을 벤 검 (Ⅲ)
> 하늘을 가른 흔적이 아직 남아 있다.
```
single game item icon for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle, the object fills about 80% of the frame. Subject: a sword, cosmic, deep indigo and violet palette with tiny stars and nebula swirls inside, highly ornate design with inlaid gems. no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, isolated on a flat solid pure green (#00FF00) background.
```

#### `items/astral_compass` · 천체의 나침반 (Ⅳ)
> 전설조차 가리키지 못하는 곳을 가리킨다는, 전해지기만 하던 나침반.
```
single game item icon for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle, the object fills about 80% of the frame. Subject: an ornate compass, cosmic, deep indigo and violet palette with tiny stars and nebula swirls inside, legendary masterpiece with intricate details and inlaid gems. no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, isolated on a flat solid pure green (#00FF00) background.
```

#### `items/galaxy_feather` · 은하새의 깃털 (Ⅲ)
> 별 사이를 나는 새가 떨어뜨렸다.
```
single game item icon for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle, the object fills about 80% of the frame. Subject: a long feather, cosmic, deep indigo and violet palette with tiny stars and nebula swirls inside, highly ornate design with inlaid gems. no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, isolated on a flat solid pure green (#00FF00) background.
```

#### `items/galaxy_ring` · 성운의 반지 (Ⅳ)
> 우주의 모든 시장에서 통하는 반지.
```
single game item icon for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle, the object fills about 80% of the frame. Subject: a signet ring, cosmic, deep indigo and violet palette with tiny stars and nebula swirls inside, legendary masterpiece with intricate details and inlaid gems. no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, isolated on a flat solid pure green (#00FF00) background.
```

### 신화 · 불꽃 테마 (11종)

#### `items/flame_feather` · 주작의 깃털 (Ⅳ)
> 타오르는 날갯짓이 시간을 재촉한다.
```
single game item icon for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle, the object fills about 80% of the frame. Subject: a long feather, fiery, crimson and orange palette, ember and flame-shaped details, legendary masterpiece with intricate details and inlaid gems. no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, isolated on a flat solid pure green (#00FF00) background.
```

#### `items/flame_sun` · 태양신의 원반 (Ⅰ)
> 새벽마다 황금빛을 쏟아낸다.
```
single game item icon for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle, the object fills about 80% of the frame. Subject: a sun disc, fiery, crimson and orange palette, ember and flame-shaped details, elegant simple design. no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, isolated on a flat solid pure green (#00FF00) background.
```

#### `items/flame_compass` · 불꽃 사막의 나침반 (Ⅱ)
> 뜨거운 모래 속에 묻힌 보물만 가리킨다.
```
single game item icon for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle, the object fills about 80% of the frame. Subject: an ornate compass, fiery, crimson and orange palette, ember and flame-shaped details, ornate design. no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, isolated on a flat solid pure green (#00FF00) background.
```

#### `items/flame_crown` · 화염 제왕의 왕관 (Ⅲ)
> 불길 속에서 단련된 왕의 운명이 깃들었다.
```
single game item icon for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle, the object fills about 80% of the frame. Subject: a royal crown, fiery, crimson and orange palette, ember and flame-shaped details, highly ornate design with inlaid gems. no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, isolated on a flat solid pure green (#00FF00) background.
```

#### `items/flame_hammer` · 대장장이 신의 망치 (Ⅳ)
> 용광로보다 뜨겁게 달아올라 있다.
```
single game item icon for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle, the object fills about 80% of the frame. Subject: a war hammer, fiery, crimson and orange palette, ember and flame-shaped details, legendary masterpiece with intricate details and inlaid gems. no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, isolated on a flat solid pure green (#00FF00) background.
```

#### `items/flame_lantern` · 도깨비불 등불 (Ⅲ)
> 밤새도록 혼자서 상자를 열어준다.
```
single game item icon for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle, the object fills about 80% of the frame. Subject: a paper lantern, fiery, crimson and orange palette, ember and flame-shaped details, highly ornate design with inlaid gems. no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, isolated on a flat solid pure green (#00FF00) background.
```

#### `items/flame_bell` · 축제의 종 (Ⅱ)
> 울릴 때마다 축제가 시작된다.
```
single game item icon for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle, the object fills about 80% of the frame. Subject: a bell, fiery, crimson and orange palette, ember and flame-shaped details, ornate design. no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, isolated on a flat solid pure green (#00FF00) background.
```

#### `items/flame_book` · 연금술사의 비서 (Ⅱ)
> 돌을 금으로 바꾸는 법이 적혀 있다.
```
single game item icon for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle, the object fills about 80% of the frame. Subject: a spellbook, fiery, crimson and orange palette, ember and flame-shaped details, ornate design. no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, isolated on a flat solid pure green (#00FF00) background.
```

#### `items/flame_moon` · 붉은 달 (Ⅰ)
> 핏빛 달이 뜨면 신화가 깨어난다.
```
single game item icon for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle, the object fills about 80% of the frame. Subject: a crescent moon pendant, fiery, crimson and orange palette, ember and flame-shaped details, elegant simple design. no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, isolated on a flat solid pure green (#00FF00) background.
```

#### `items/flame_chalice` · 불사조의 성배 (Ⅰ)
> 재 속에서 다시 금빛으로 끓어오른다.
```
single game item icon for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle, the object fills about 80% of the frame. Subject: a chalice, fiery, crimson and orange palette, ember and flame-shaped details, elegant simple design. no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, isolated on a flat solid pure green (#00FF00) background.
```

#### `items/flame_wing` · 피닉스의 날개 (Ⅳ)
> 꺼지지 않는 불꽃이 시간을 앞당긴다.
```
single game item icon for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle, the object fills about 80% of the frame. Subject: a single wing, fiery, crimson and orange palette, ember and flame-shaped details, legendary masterpiece with intricate details and inlaid gems. no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, isolated on a flat solid pure green (#00FF00) background.
```

### 신화 · 꽃 테마 (10종)

#### `items/blossom_chalice` · 봄의 성배 (Ⅱ)
> 마르지 않는 꽃잎 술이 흘러넘친다.
```
single game item icon for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle, the object fills about 80% of the frame. Subject: a chalice, spring cherry blossom themed, soft pink and white palette with sakura petal details, ornate design. no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, isolated on a flat solid pure green (#00FF00) background.
```

#### `items/blossom_lantern` · 소원 연등 (Ⅱ)
> 소원을 담아 띄우면 상자가 저절로 열린다.
```
single game item icon for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle, the object fills about 80% of the frame. Subject: a paper lantern, spring cherry blossom themed, soft pink and white palette with sakura petal details, ornate design. no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, isolated on a flat solid pure green (#00FF00) background.
```

#### `items/blossom_sword` · 벚꽃검 (Ⅰ)
> 흩날리는 꽃잎처럼 가볍게 벤다.
```
single game item icon for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle, the object fills about 80% of the frame. Subject: a sword, spring cherry blossom themed, soft pink and white palette with sakura petal details, elegant simple design. no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, isolated on a flat solid pure green (#00FF00) background.
```

#### `items/blossom_sun` · 노을의 원반 (Ⅱ)
> 하루의 끝에 찾아오는 선물.
```
single game item icon for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle, the object fills about 80% of the frame. Subject: a sun disc, spring cherry blossom themed, soft pink and white palette with sakura petal details, ornate design. no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, isolated on a flat solid pure green (#00FF00) background.
```

#### `items/blossom_mirror` · 공주의 손거울 (Ⅲ)
> 비춰 보면 어떤 값도 예뻐 보인다.
```
single game item icon for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle, the object fills about 80% of the frame. Subject: a hand mirror, spring cherry blossom themed, soft pink and white palette with sakura petal details, highly ornate design with inlaid gems. no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, isolated on a flat solid pure green (#00FF00) background.
```

#### `items/blossom_pearl` · 벚꽃 인어의 진주 (Ⅱ)
> 인어의 노래를 들으면 상인들도 값을 깎아준다.
```
single game item icon for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle, the object fills about 80% of the frame. Subject: a large dragon pearl in a claw-shaped setting, spring cherry blossom themed, soft pink and white palette with sakura petal details, ornate design. no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, isolated on a flat solid pure green (#00FF00) background.
```

#### `items/blossom_feather` · 극락조의 깃털 (Ⅱ)
> 춤추듯 흔들리며 바람을 부른다.
```
single game item icon for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle, the object fills about 80% of the frame. Subject: a long feather, spring cherry blossom themed, soft pink and white palette with sakura petal details, ornate design. no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, isolated on a flat solid pure green (#00FF00) background.
```

#### `items/blossom_star` · 유성우의 결정 (Ⅳ)
> 소원을 빌 틈도 없이 행운이 쏟아진다.
```
single game item icon for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle, the object fills about 80% of the frame. Subject: a five-pointed star emblem, spring cherry blossom themed, soft pink and white palette with sakura petal details, legendary masterpiece with intricate details and inlaid gems. no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, isolated on a flat solid pure green (#00FF00) background.
```

#### `items/blossom_chest` · 요정 여왕의 보물함 (Ⅱ)
> 작아 보이지만 무엇이든 들어간다.
```
single game item icon for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle, the object fills about 80% of the frame. Subject: a small treasure chest, spring cherry blossom themed, soft pink and white palette with sakura petal details, ornate design. no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, isolated on a flat solid pure green (#00FF00) background.
```

#### `items/blossom_moon` · 선녀의 초승달 (Ⅱ)
> 선녀가 떨어뜨린 달 조각.
```
single game item icon for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle, the object fills about 80% of the frame. Subject: a crescent moon pendant, spring cherry blossom themed, soft pink and white palette with sakura petal details, ornate design. no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, isolated on a flat solid pure green (#00FF00) background.
```

### 신화 · 신록 테마 (10종)

#### `items/verdant_dice` · 요정의 주사위 (Ⅲ)
> 언제나 원하는 눈이 나온다는 소문이 있다.
```
single game item icon for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle, the object fills about 80% of the frame. Subject: a single magic die, nature themed, fresh green and wood brown palette, vines and leaves, highly ornate design with inlaid gems. no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, isolated on a flat solid pure magenta (#FF00FF) background.
```

#### `items/verdant_shield` · 세계수 방패 (Ⅳ)
> 뿌리처럼 단단하게 시간을 붙든다.
```
single game item icon for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle, the object fills about 80% of the frame. Subject: a shield, nature themed, fresh green and wood brown palette, vines and leaves, legendary masterpiece with intricate details and inlaid gems. no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, isolated on a flat solid pure magenta (#FF00FF) background.
```

#### `items/verdant_bell` · 은방울꽃 종 (Ⅰ)
> 숲속 요정들이 선물을 들고 찾아온다.
```
single game item icon for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle, the object fills about 80% of the frame. Subject: a bell, nature themed, fresh green and wood brown palette, vines and leaves, elegant simple design. no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, isolated on a flat solid pure magenta (#FF00FF) background.
```

#### `items/verdant_sword` · 엘프 왕의 검 (Ⅱ)
> 더 강화할 필요가 없을 만큼 완벽하다.
```
single game item icon for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle, the object fills about 80% of the frame. Subject: a sword, nature themed, fresh green and wood brown palette, vines and leaves, ornate design. no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, isolated on a flat solid pure magenta (#FF00FF) background.
```

#### `items/verdant_compass` · 세계수의 나침반 (Ⅲ)
> 뿌리가 닿는 모든 땅의 풍요를 알고 있다.
```
single game item icon for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle, the object fills about 80% of the frame. Subject: an ornate compass, nature themed, fresh green and wood brown palette, vines and leaves, highly ornate design with inlaid gems. no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, isolated on a flat solid pure magenta (#FF00FF) background.
```

#### `items/verdant_key` · 덩굴 열쇠 (Ⅲ)
> 자라나는 덩굴이 자물쇠를 풀어준다.
```
single game item icon for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle, the object fills about 80% of the frame. Subject: an ornate key, nature themed, fresh green and wood brown palette, vines and leaves, highly ornate design with inlaid gems. no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, isolated on a flat solid pure magenta (#FF00FF) background.
```

#### `items/verdant_eye` · 고목의 눈 (Ⅳ)
> 천 년을 지켜보며 때를 기다렸다.
```
single game item icon for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle, the object fills about 80% of the frame. Subject: a mystical eye amulet, nature themed, fresh green and wood brown palette, vines and leaves, legendary masterpiece with intricate details and inlaid gems. no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, isolated on a flat solid pure magenta (#FF00FF) background.
```

#### `items/verdant_orb` · 숲 정령의 구슬 (Ⅱ)
> 정령들이 반짝이는 선물을 숨겨둔다.
```
single game item icon for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle, the object fills about 80% of the frame. Subject: a magic orb on a small stand, nature themed, fresh green and wood brown palette, vines and leaves, ornate design. no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, isolated on a flat solid pure magenta (#FF00FF) background.
```

#### `items/verdant_book` · 대현자의 책 (Ⅲ)
> 세상 모든 장인의 지혜를 담았다.
```
single game item icon for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle, the object fills about 80% of the frame. Subject: a spellbook, nature themed, fresh green and wood brown palette, vines and leaves, highly ornate design with inlaid gems. no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, isolated on a flat solid pure magenta (#FF00FF) background.
```

#### `items/verdant_clover` · 일곱잎 클로버 (Ⅲ)
> 전설보다 귀한 일곱 장의 잎.
```
single game item icon for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle, the object fills about 80% of the frame. Subject: a four-leaf clover charm, nature themed, fresh green and wood brown palette, vines and leaves, highly ornate design with inlaid gems. no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, isolated on a flat solid pure magenta (#FF00FF) background.
```

### 신화 · 그림자 테마 (7종)

#### `items/shadow_ring` · 상인왕의 인장 반지 (Ⅰ)
> 이 반지를 보면 상인들이 알아서 값을 내린다.
```
single game item icon for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle, the object fills about 80% of the frame. Subject: a signet ring, dark shadow themed, black and deep purple palette, smoky wisps hugging its surface, elegant simple design. no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, isolated on a flat solid pure green (#00FF00) background.
```

#### `items/shadow_moon` · 그믐달 조각 (Ⅲ)
> 가장 어두운 밤 끝에 신화가 온다.
```
single game item icon for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle, the object fills about 80% of the frame. Subject: a crescent moon pendant, dark shadow themed, black and deep purple palette, smoky wisps hugging its surface, highly ornate design with inlaid gems. no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, isolated on a flat solid pure green (#00FF00) background.
```

#### `items/shadow_chest` · 미믹의 보물함 (Ⅳ)
> 가끔 혼자 입맛을 다신다.
```
single game item icon for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle, the object fills about 80% of the frame. Subject: a small treasure chest, dark shadow themed, black and deep purple palette, smoky wisps hugging its surface, legendary masterpiece with intricate details and inlaid gems. no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, isolated on a flat solid pure green (#00FF00) background.
```

#### `items/shadow_book` · 금지된 마법서 (Ⅰ)
> 읽으면 강화 비용이 스르르 사라진다.
```
single game item icon for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle, the object fills about 80% of the frame. Subject: a spellbook, dark shadow themed, black and deep purple palette, smoky wisps hugging its surface, elegant simple design. no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, isolated on a flat solid pure green (#00FF00) background.
```

#### `items/shadow_chalice` · 밤의 성배 (Ⅳ)
> 어둠 속에서도 수입은 차오른다.
```
single game item icon for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle, the object fills about 80% of the frame. Subject: a chalice, dark shadow themed, black and deep purple palette, smoky wisps hugging its surface, legendary masterpiece with intricate details and inlaid gems. no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, isolated on a flat solid pure green (#00FF00) background.
```

#### `items/shadow_wing` · 밤까마귀의 날개 (Ⅲ)
> 어둠을 가르는 소리 없는 날갯짓.
```
single game item icon for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle, the object fills about 80% of the frame. Subject: a single wing, dark shadow themed, black and deep purple palette, smoky wisps hugging its surface, highly ornate design with inlaid gems. no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, isolated on a flat solid pure green (#00FF00) background.
```

#### `items/shadow_pearl` · 그림자 진주 (Ⅲ)
> 보는 이마다 원래 값을 잊어버린다.
```
single game item icon for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle, the object fills about 80% of the frame. Subject: a large dragon pearl in a claw-shaped setting, dark shadow themed, black and deep purple palette, smoky wisps hugging its surface, highly ornate design with inlaid gems. no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, isolated on a flat solid pure green (#00FF00) background.
```

### 신화 · 심연 테마 (9종)

#### `items/abyss_eye` · 심연의 눈 (Ⅱ)
> 아직 오지 않은 신화를 바라보고 있다.
```
single game item icon for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle, the object fills about 80% of the frame. Subject: a mystical eye amulet, abyssal deep-sea themed, dark navy palette with bioluminescent cyan accents, ornate design. no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, isolated on a flat solid pure green (#00FF00) background.
```

#### `items/abyss_coin` · 저승 뱃사공의 동전 (Ⅲ)
> 강을 건너간 자들의 재산이 흘러든다.
```
single game item icon for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle, the object fills about 80% of the frame. Subject: an ancient coin, abyssal deep-sea themed, dark navy palette with bioluminescent cyan accents, highly ornate design with inlaid gems. no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, isolated on a flat solid pure green (#00FF00) background.
```

#### `items/abyss_star` · 잠든 별의 심장 (Ⅱ)
> 언젠가 반드시 깨어날 운명을 품었다.
```
single game item icon for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle, the object fills about 80% of the frame. Subject: a five-pointed star emblem, abyssal deep-sea themed, dark navy palette with bioluminescent cyan accents, ornate design. no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, isolated on a flat solid pure green (#00FF00) background.
```

#### `items/abyss_key` · 심연의 열쇠 (Ⅱ)
> 닫힌 시간마저 열어버린다.
```
single game item icon for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle, the object fills about 80% of the frame. Subject: an ornate key, abyssal deep-sea themed, dark navy palette with bioluminescent cyan accents, ornate design. no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, isolated on a flat solid pure green (#00FF00) background.
```

#### `items/abyss_dice` · 운명의 주사위 (Ⅳ)
> 던지기 전부터 이미 결과를 알고 있다.
```
single game item icon for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle, the object fills about 80% of the frame. Subject: a single magic die, abyssal deep-sea themed, dark navy palette with bioluminescent cyan accents, legendary masterpiece with intricate details and inlaid gems. no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, isolated on a flat solid pure green (#00FF00) background.
```

#### `items/abyss_mirror` · 진실의 거울 (Ⅳ)
> 부풀려진 값을 꿰뚫어 본다.
```
single game item icon for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle, the object fills about 80% of the frame. Subject: a hand mirror, abyssal deep-sea themed, dark navy palette with bioluminescent cyan accents, legendary masterpiece with intricate details and inlaid gems. no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, isolated on a flat solid pure green (#00FF00) background.
```

#### `items/abyss_crown` · 심연 군주의 왕관 (Ⅰ)
> 어둠 속에서도 귀한 것만은 반짝인다.
```
single game item icon for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle, the object fills about 80% of the frame. Subject: a royal crown, abyssal deep-sea themed, dark navy palette with bioluminescent cyan accents, elegant simple design. no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, isolated on a flat solid pure green (#00FF00) background.
```

#### `items/abyss_hourglass` · 망각의 모래시계 (Ⅰ)
> 흘러가 버린 시간을 다시 담아둔다.
```
single game item icon for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle, the object fills about 80% of the frame. Subject: an hourglass, abyssal deep-sea themed, dark navy palette with bioluminescent cyan accents, elegant simple design. no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, isolated on a flat solid pure green (#00FF00) background.
```

#### `items/abyss_shield` · 공허의 방패 (Ⅲ)
> 모든 것을 집어삼켜 보관한다.
```
single game item icon for a mobile fantasy treasure-collecting game, stylized cartoon hand-painted digital art with a thick dark outline, not photorealistic, clean bold silhouette, soft studio lighting with gentle rim light, rich colors, centered, slight 3/4 angle, the object fills about 80% of the frame. Subject: a shield, abyssal deep-sea themed, dark navy palette with bioluminescent cyan accents, highly ornate design with inlaid gems. no text, no letters, no numbers, no watermark, no border, no frame, no glow or particles outside the object, no ground shadow, isolated on a flat solid pure green (#00FF00) background.
```
