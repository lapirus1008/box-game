# CLAUDE.md — 시간의 상자 (box-game)

Claude Code가 이 저장소에서 작업을 시작할 때 읽는 안내입니다. 작업 전에 끝까지 읽고 따릅니다.

## 기록 규칙 (가장 중요)
- 사용자 요청 중 **나중에 다시 확인해야 할 것, 개발에 중요한 결정, 미뤄 둔 할 일**은 항상 저장소의 md 파일에 기록하고 커밋합니다.
  대화에만 남기지 않습니다. (다음 작업에서 이어받을 수 있도록)
  - 결정·할 일·나중에 점검할 것 → `docs/DEVLOG.md`
  - 플레이스토어 출시·운영 절차 → `docs/PLAY_STORE.md`
  - 파일 구조 → `info.txt`
- 작업을 시작하면 `docs/DEVLOG.md`의 "할 일"과 "나중에 점검할 것"을 먼저 확인하고, 조건에 해당하는 항목이 있으면 사용자에게 짚어 줍니다.
- 작업을 끝내면 바뀐 결정·새 할 일·끝난 할 일을 `docs/DEVLOG.md`에 반영합니다.

## 프로젝트 한눈에
- 방치형 수집 게임. 프론트 `public/`(Vercel), 백엔드 Express `server.js`·`routes/`·`lib/`·`game/`(Render), DB PostgreSQL(Neon)
- 모드는 하나뿐입니다. DB의 `mode` 칸은 늘 `collection`을 씁니다(기록모드·시즌은 2026-12-22에 없앰, 옛 데이터만 남아 있음).
- 게임 로직은 모두 서버가 계산합니다(정산 `game/store.js` settle). 화면은 서버 응답을 보여주기만 합니다.
- DB 구조 변경은 `migrations/NNN_*.sql`(서버 시작 시 자동 적용, 여러 번 실행해도 안전하게 IF NOT EXISTS)
- 실시간 광장은 WebSocket `lib/lobby.js` (서버 메모리, 방 1~9)
- 앱은 TWA(PWABuilder) 포장 — 웹을 고치면 앱도 심사 없이 반영

## 작업 방식
- 브랜치에서 작업 → 푸시 → PR → main에 merge (main 반영 = 배포). 강제 푸시는 쓰지 않습니다.
- 화면 파일을 바꾸면 커밋 전에 `node scripts/bump-version.js`를 실행합니다. `?v=` · `version.json` · 서비스 워커 버전이 함께 바뀌고, 켜 둔 앱에 새 버전 안내가 뜹니다.
  PR마다 GitHub Actions **Check**(문법·이모지·버전·마이그레이션)가 돌고, 통과해야 합칩니다. 배포 운영은 `docs/PLAY_STORE.md` 7번을 봅니다.
- 확인은 로컬 PostgreSQL + Playwright(휴대폰 크기 360~390px)로 실제 흐름까지 돌려 봅니다.
- 게임 계산·서버 API를 바꾸면 `npm test`로 자동 시험을 돌립니다(`TEST_DATABASE_URL`=시험용 빈 DB, `DB_SSL=0`. 운영 DB 주소 금지).
  새 기능에는 test/unit(계산) 또는 test/api(흐름) 시험을 함께 추가합니다. PR의 Check(test)가 통과해야 합칩니다.
  로컬 시험용 환경변수: `HUNT_WAVE_GAP_MS`, `LOBBY_GOLDEN_GAP_MS`, `LOBBY_RAID_GAP_MS`, `LOBBY_RAID_LIFE_MS`, `LOBBY_ROOM_CAPACITY`, `MAIL_DEV_LOG=1`
- 사용자에게 보이는 문구는 **합쇼체(~습니다/~십시오)**. "~요"로 끝내지 않습니다. 짧은 버튼·표시는 명사형(예: "두드리기").
- **화면에 이모지를 쓰지 않습니다.** 코드의 이모지는 아이콘 자리표시입니다. `public/icons.js`가 AI 그림(`public/art/`)으로 바꾸고, 그림이 없으면 지웁니다.
  새 이모지를 쓰면 `ICON_MAP`에 등록합니다(`node scripts/check-emoji.js`). 그림이 필요하면 `scripts/art-prompts.js`에 추가하고 사용자에게 요청합니다.
  받은 그림은 `python3 scripts/process_art.py`로 넣습니다. 요청서는 `docs/ART_PROMPTS.md`입니다.
- 여러 문장으로 된 설명은 문장마다 새 줄에서 시작합니다. 화면에서는 `icons.js`가 ". " 뒤를 자동으로 줄바꿈합니다.
  "·"로 이은 긴 설명이 두 줄을 넘으면 직접 `<br>`로 나눕니다. 효과 수치는 `splitEffectText`로 이름(왼쪽)·수치(오른쪽)를 나눠 맞춥니다.
- 코드 주석은 한국어, 주변 코드의 말투·밀도에 맞춥니다.
- 비밀값(API 키 등)은 채팅·저장소에 넣지 않고 Render Environment에만 둡니다.
