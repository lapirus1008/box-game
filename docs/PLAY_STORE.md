# 플레이스토어 출시 가이드 (시간의 상자)

이 게임은 웹(Vercel)에서 돌아가는 게임이라, 앱을 새로 만들지 않고 **TWA(Trusted Web Activity)** 방식으로 올립니다.
TWA는 크롬 엔진으로 우리 웹 게임을 주소창 없이 전체 화면으로 띄우는 "포장지" 앱입니다.

- 장점: 코드를 다시 만들 필요가 없고, **게임을 고치면 스토어 심사 없이 바로 반영**됩니다. (main 반영 = 앱도 업데이트)
- 다시 앱 파일(.aab)을 올려야 하는 경우: 앱 이름·아이콘·패키지 설정을 바꿀 때, 구글이 요구하는 Android 버전(target API)이 올라갈 때뿐입니다.

---

## 0. 코드 쪽 준비 (완료)
| 항목 | 위치 |
|---|---|
| 앱 설치 정보(PWA manifest) | `public/manifest.webmanifest` |
| 서비스 워커 | `public/sw.js` |
| 앱 아이콘 192/512/maskable | `public/icons/app/` |
| 개인정보처리방침 | `https://box-game-eight-jade.vercel.app/privacy.html` |
| 계정 삭제 (앱 안) | 오른쪽 위 **⚙️ 설정 → 계정 삭제** |
| 계정 삭제 (웹, 스토어 제출용) | `https://box-game-eight-jade.vercel.app/delete-account.html` |
| 사용자 제작 콘텐츠 신고·차단 | 광장: 다른 사람 캐릭터·채팅 줄을 누르면 신고·차단 / 방명록: 글마다 신고·차단 / 설정 → 🚫 차단 목록 |
| 앱 주소창 제거(Digital Asset Links) | `public/.well-known/assetlinks.json` (업로드 키 + 앱 서명 키 지문 등록됨) |
| 스토어 그래픽·스크린샷·설명 문구 | `store/` 폴더, `store/listing.md` |

> 문의 이메일: lapirus1008@gmail.com (개인정보처리방침에 기재됨)

---

## 1. 앱 파일(.aab) 만들기 — PWABuilder (10분)
1. main 반영 후 `https://box-game-eight-jade.vercel.app/manifest.webmanifest` 가 열리는지 확인
2. https://www.pwabuilder.com 접속 → 게임 주소 입력 → **Start**
3. **Package For Stores → Android → Generate Package**
   - Package ID: `com.lapirus.boxgame` (한 번 정하면 못 바꿉니다)
   - App name: `시간의 상자`, Launcher name: `시간의 상자`
   - Version: `1.0.0` / Version code: `1`
   - Signing key: **Create new** (PWABuilder가 만들어 줌)
4. 받은 zip 안의 파일
   - `*.aab` → 플레이 콘솔에 올릴 파일
   - `signing.keystore`, `signing-key-info.txt` → **절대 잃어버리면 안 됨!** (클라우드·USB에 따로 백업)
   - `assetlinks.json` → 3단계에서 사용

## 2. 플레이 콘솔에 앱 만들기
1. Play Console → **앱 만들기**: 앱 이름, 기본 언어 한국어, **게임**, **무료**
2. **테스트 → 비공개 테스트** 트랙에 `.aab` 업로드 (처음엔 프로덕션이 잠겨 있음, 아래 5번 참고)
3. 앱 서명은 기본값(**Google Play 앱 서명**) 그대로 사용

## 3. 주소창 없애기 (Digital Asset Links)
이걸 안 하면 앱 위쪽에 크롬 주소창이 보입니다.
1. Play Console → **설정 → 앱 서명** 맨 아래 **Digital Asset Links JSON** 복사
   (구글이 다시 서명한 키의 SHA-256이 들어 있음. PWABuilder의 assetlinks.json에는 업로드 키만 있음)
2. 두 지문(앱 서명 키 + 업로드 키)을 `store/assetlinks.template.json` 형식으로 합쳐서
   `public/.well-known/assetlinks.json` 으로 저장 → main 반영
3. `https://box-game-eight-jade.vercel.app/.well-known/assetlinks.json` 이 열리는지 확인
   → 이 파일은 저에게 SHA-256 값만 알려주시면 만들어 드릴게요.

## 4. 스토어 등록정보 · 앱 콘텐츠
- **스토어 등록정보**: `store/listing.md` 문구 + `store/` 그래픽
- **개인정보처리방침 URL**: `https://box-game-eight-jade.vercel.app/privacy.html`
- **광고**: 없음
- **앱 액세스 권한**: "일부 기능 로그인 필요" → 심사용 테스트 계정(이메일/비밀번호)을 하나 만들어서 적기
- **콘텐츠 등급(IARC 설문)**: 폭력·선정성 없음. "무작위 아이템" 질문은 **실제 돈으로 살 수 없음(게임 내 화폐만)** 으로 답변
  - 방명록·광장 채팅이 있으므로 "사용자끼리 소통/사용자 생성 콘텐츠 공유" 질문은 **예**
    - 방명록: 신고하면 본인에게 즉시 숨김, 3명 이상 신고 시 전체 숨김, 작성자 차단 가능
    - 광장 채팅: 채팅·사용자 신고(서버 기록·Render 로그 `[REPORT]`), 하루 3명 이상 신고 시 채팅 제한, 사용자 차단
  - 구글 플레이 사용자 제작 콘텐츠(UGC) 정책의 "신고 기능 + 차단 기능" 요건을 앱 안에서 충족합니다.
- **타겟층**: 만 16세 이상(16~17, 18+) 선택 권장 — 13세 미만이 포함되면 '가족 정책' 심사가 추가됨
- **데이터 보안(Data safety)** — 아래처럼 체크
  | 데이터 유형 | 수집 | 용도 | 필수 여부 |
  |---|---|---|---|
  | 개인 정보 → 이메일 주소 | 예 | 계정 관리 | 필수 |
  | 개인 정보 → 사용자 ID (닉네임) | 예 | 앱 기능, 계정 관리 | 필수 |
  | 메시지 → 기타 인앱 메시지 (광장 채팅) | 예 | 앱 기능 | 선택 (광장에 들어갈 때만) |
  | 앱 활동 → 기타 사용자 제작 콘텐츠 (방명록 글) | 예 | 앱 기능 | 선택 |
  | 앱 활동 → 앱 상호작용 (게임 진행 기록, 신고·차단 기록) | 예 | 앱 기능, 사기 방지·보안 | 필수 |
  | 앱 정보 및 성능 → 진단 (화면 오류 기록) | 예 | 분석(문제 해결) | 필수 |
  - 공유: 없음 / 전송 중 암호화: 예(HTTPS)
  - 광장 채팅은 DB에 저장하지 않고 서버 메모리에만 잠시 머묾 (그래도 "수집"에는 체크: 서버로 전송되므로)
  - 계정 삭제 요청 가능: 예 → URL `https://box-game-eight-jade.vercel.app/delete-account.html`

## 5. 비공개 테스트 12명 × 14일 (개인 개발자 계정 필수 조건)
2023년 11월 13일 이후 만든 **개인** 개발자 계정은, 프로덕션(일반 공개) 전에
**테스터 12명 이상이 14일 연속으로 참여한 비공개 테스트**를 해야 합니다. 그 전엔 프로덕션 메뉴가 잠겨 있어요.
- 비공개 테스트 → 테스터: 구글 그룹 또는 이메일 목록으로 12명 이상 등록
  - **테스터 구글 그룹: `boxgame-testers@googlegroups.com`** ("시간의 상자 테스터", 2026-12-02 생성, 누구나 가입) — 콘솔에 등록됨(2026-12-03). 예전 `lapirus-testers`도 그대로 등록돼 있음
    테스터는 이 그룹에 가입 → 콘솔 참여 링크에서 "테스터 되기" → 스토어에서 설치
- 테스터에게 **참여 링크**를 보내서 "테스터 되기" → 스토어에서 설치까지 하게 하기
- 14일 동안 테스터가 12명 밑으로 떨어지지 않게 유지 (실제로 플레이하는지도 봅니다)
- 14일 후 **프로덕션 액세스 신청** (테스트 소감 등 설문) → 승인되면 프로덕션 출시 → 심사(보통 수일)

### 링크만 있으면 누구나 테스터가 되게 하기 (친구끼리 링크만 주고받기)
비공개 테스트는 "등록된 사람"만 받을 수 있는데, 그 등록을 **구글 그룹 가입**으로 하면 그룹을 누구나 들어올 수 있게 열어 둘 수 있습니다.
게임 전용으로 **새 그룹 `boxgame-testers`** 를 만들어 씁니다. (예전 `lapirus-testers`는 그대로 둬도 됨)
1. **새 구글 그룹 만들기** — groups.google.com → 왼쪽 위 "그룹 만들기"
   - 그룹 이름: `시간의 상자 테스터` · 그룹 이메일: `boxgame-testers` (→ `boxgame-testers@googlegroups.com`)
     이미 쓰는 이름이라고 나오면 `boxgame-testers-kr` 처럼 바꾸고, 바꾼 주소를 알려 주면 게임 안 초대 문구도 고칩니다
   - 다음 → 개인정보 보호 설정
     - 그룹 검색 가능 사용자: **웹의 모든 사용자**
     - 그룹 참여 가능 사용자: **누구나 그룹 참여 가능** (승인 없이 바로 가입)
     - 대화 보기 · 게시: **그룹 관리자** (테스터끼리 메일 폭탄 방지)
   - 다음 → 회원 추가는 건너뛰고 → 그룹 만들기
2. **Play Console에 그룹 연결** — 테스트 및 출시 → 테스트 → 비공개 테스트 → 트랙 관리 → **테스터** 탭
   - "Google 그룹" 칸에 `boxgame-testers@googlegroups.com` 넣고 저장 (예전 이메일 목록·그룹은 그대로 둬도 됨)
   - 같은 화면 아래 **"테스터가 참여하는 방법" → 웹에서 참여** 링크 복사 (https://play.google.com/apps/testing/com.lapirus.boxgame)
3. **주고받을 링크 두 개** (이 순서대로)
   - ① 그룹 가입: `https://groups.google.com/g/boxgame-testers` → "그룹 가입" (구글 계정 로그인)
   - ② 테스터 참여: `https://play.google.com/apps/testing/com.lapirus.boxgame` → "테스터 되기" → "Google Play에서 다운로드"
   - 플레이 스토어에 앱이 보이기까지 몇 분 걸릴 수 있음. 안 보이면 ②를 다시 열기
4. 게임 안 **설정 → 친구 초대**를 누르면 이 두 링크가 담긴 문구가 메신저로 공유됩니다. 받은 친구도 그대로 다시 보내면 됩니다. (관리자 승인 필요 없음)
- 주의: 그룹을 연 상태에서는 링크를 아는 누구나 테스터가 될 수 있습니다. 정식 출시 뒤에는 그대로 두어도 무방합니다.
- 14일 집계는 "테스터로 참여 중인 사람"이 12명 이상인 날이 14일 연속이어야 합니다. 여유 있게 15~20명을 모으는 것이 안전합니다.

## 6. 필수 기술 조건
- 2026년 8월 31일부터 새 앱·업데이트는 **Android 16(API 36) 이상을 target** 해야 합니다.
  PWABuilder 최신 버전은 보통 최신 target으로 만들어 주지만, 업로드 시 경고가 뜨면 PWABuilder에서 다시 생성하세요.

## 7. 배포 · 업데이트 운영 (출시 후)

앱은 TWA라서 **앱 안 화면 = Vercel에 올라간 웹**입니다. 그래서 바꾼 내용에 따라 할 일이 다릅니다.

| 바꾼 것 | 할 일 | 스토어 심사 |
|---|---|---|
| 화면(`public/`) · 서버(`routes/`·`lib/`·`game/`) · 그림(`public/art/`) | PR → **Check 통과 확인** → main에 합치기 (Vercel·Render 자동 배포) | 없음 |
| 앱 이름 · 런처 아이콘 · 테마 색 · 시작 화면 · 패키지 설정 · 앱 플러그인 | GitHub Actions **Android app**으로 `.aab` 다시 만들기(버전 코드 자동 +1) → 콘솔에 업로드 (8번) | 있음 |
| 데이터 수집 방식 · 광고 · 결제 · 알림 같은 새 권한 | 콘솔 "앱 콘텐츠"(데이터 보안 등) 먼저 수정 | 있음 |

### 화면을 바꿀 때 (매번)
1. 화면 파일을 고친 뒤 `node scripts/bump-version.js` 실행. `?v=` · `version.json` · 서비스 워커 버전이 함께 바뀝니다.
2. PR을 올리면 GitHub Actions **Check**가 자동 검사합니다. JS 문법 · 이모지 등록 · 버전 일치 · 마이그레이션 번호를 봅니다. 빨간불이면 합치지 않습니다.
3. 합치면 몇 분 안에 배포됩니다. 앱을 켜 둔 사람에게는 **"새 버전이 있습니다 · 눌러서 새로고침"** 안내가 뜹니다.
   앱으로 돌아올 때와 15분마다 `version.json`을 확인합니다.
4. 서버 API를 바꿀 때는 **예전 화면도 잠깐 동작하도록**(응답 필드를 지우지 말고 추가) 만듭니다. 안내를 보고 새로고침하기 전까지 예전 화면이 돌아가기 때문입니다.

### 미리보기 주의
- PR마다 Vercel 미리보기 주소가 생기지만, **미리보기도 실제 서버·실제 DB를 씁니다.** 미리보기에서 한 행동(상자 열기·강화)은 실제 계정에 반영됩니다.

### 그림(AI) 넣기
- 요청서 `docs/ART_PROMPTS.md` → 받은 그림을 `python3 scripts/process_art.py`로 처리 → `public/art/`(WebP, 아이콘 128px · 아이템·소품 256px)
- 그림 주소에 내용 해시가 붙어서 앱이 저장해 둔 예전 그림을 쓰지 않습니다. 그림만 바꿀 때도 위 "화면을 바꿀 때" 순서를 그대로 따릅니다.
- 그림·글꼴은 서비스 워커가 따로 보관해서 배포 때마다 다시 받지 않습니다. 앱 크기·데이터 사용이 늘지 않습니다.

### 앱(.aab)을 다시 만들 때
- 2026-12-04부터 새 앱(Capacitor)은 8번 순서로 만듭니다. 아래 PWABuilder 설명은 예전 방식(TWA) 기록입니다.
- PWABuilder에서 **처음과 같은 Package ID(`com.lapirus.boxgame`)와 같은 서명 키(`signing.keystore`)**를 써야 업데이트로 올라갑니다.
  키 파일을 잃어버리면 콘솔 "앱 무결성 → 업로드 키 재설정"을 요청해야 하고 며칠 걸립니다.
- Version code는 올릴 때마다 1씩 올립니다(1 → 2 → 3). Version(1.0.0)은 사람이 보는 번호라 자유롭게 정합니다.
- 런처 아이콘을 AI 그림으로 바꾸려면 `public/icons/app/`과 `manifest.webmanifest`를 먼저 배포한 뒤 `.aab`를 다시 만듭니다.

---

## 8. 새 앱(Capacitor) 만들기 · 올리기 (2026-12-04~)
예전 앱(TWA)은 휴대폰 기본 브라우저를 빌려 써서 삼성 인터넷에서 알림이 안 오는 문제가 있었습니다.
새 앱은 앱 안에 화면(WebView)을 직접 넣고, 게임 화면은 지금처럼 Vercel 주소를 불러옵니다. 화면·서버를 고칠 때는 심사 없이 반영됩니다.
- 코드: `android-app/` (설정 `capacitor.config.json`, 안드로이드 프로젝트 `android/`)
- 빌드: GitHub Actions **Android app** (`.github/workflows/android.yml`). 내 컴퓨터에 안드로이드 개발 도구가 필요 없습니다.
- 패키지 이름 `com.lapirus.boxgame`, 업로드 키(`signing.keystore`, 별칭 `my-key-alias`)는 예전 앱과 같아서 **업데이트로 올라갑니다.**

### 처음 한 번: GitHub Secrets 넣기
저장소 Settings → Secrets and variables → Actions → New repository secret
| 이름 | 값 |
|---|---|
| `ANDROID_KEYSTORE_BASE64` | `signing.keystore`를 base64 글자로 바꾼 것 (Claude가 만든 `keystore-base64.txt` 내용 전체) |
| `ANDROID_KEYSTORE_PASSWORD` | PWABuilder에서 받은 signing-key-info.txt의 **Key store password** |
| `ANDROID_KEY_PASSWORD` | 같은 파일의 **Key password** (같으면 안 넣어도 됨) |
| `GOOGLE_SERVICES_JSON` | (알림용) Firebase의 `google-services.json` 파일 내용 전체 |

### 알림(Firebase) 준비 — 처음 한 번
1. https://console.firebase.google.com → 프로젝트 추가(이름 예: box-game, 애널리틱스 꺼도 됨)
2. 안드로이드 앱 추가 → 패키지 이름 `com.lapirus.boxgame` → `google-services.json` 내려받기 → 위 `GOOGLE_SERVICES_JSON` Secret에 내용 전체 붙여 넣기
3. 프로젝트 설정 → 서비스 계정 → **새 비공개 키 생성** → 받은 JSON 파일 내용 전체를 Render Environment `FIREBASE_SERVICE_ACCOUNT`에 넣기 (저장소·채팅에 올리지 않음)
- 서버는 `lib/fcm.js`가 이 키로 앱 기기에 알림을 보냅니다. 웹(브라우저)은 예전처럼 웹 푸시를 씁니다.

### 만들기 · 올리기 (매번)
1. GitHub → Actions → **Android app** → Run workflow (버전 이름은 그대로 두거나 2.0.1처럼 올림)
2. 10분쯤 뒤 초록불 → 실행 기록 아래 **Artifacts**의 `boxgame-aab-run번호` 내려받기 → 압축을 풀면 `app-release.aab`
3. Play Console → 테스트 → 비공개 테스트 → 새 버전 만들기 → `.aab` 업로드 → 출시 노트 → 검토 후 출시
- 버전 코드는 100 + 실행 번호로 자동으로 올라갑니다(예전 앱은 1~2).
- 결과물은 7일만 보관합니다(저장소가 공개라서). 키 파일·비밀번호는 결과물에 들어가지 않습니다.

### 새 앱으로 바꿀 때 주의
- 새 앱은 앱 안에 저장소가 따로 있어서 **한 번 다시 로그인**해야 합니다.
  **손님 계정은 업데이트 전에 설정 → 계정 저장(이메일)** 을 해 두어야 이어서 할 수 있습니다. 테스터에게 미리 알립니다.
- 처음 알림을 켜면 안드로이드가 "알림 허용"을 한 번 묻습니다. 삼성 인터넷·Chrome 설정과는 상관없습니다.
- Digital Asset Links(3번)는 새 앱에서는 필요 없습니다. 지워도 되고 그대로 둬도 됩니다.

## DB 백업·복구 (GitHub Actions, 매주)

워크플로: `.github/workflows/backup.yml`이 매주 일요일 새벽 3시 17분(한국 시간)에 실행됩니다.
- 결과는 저장소 **Actions → DB backup → 실행 기록 → Artifacts**에 90일 동안 보관됩니다.
  - `db-backup-날짜`: 전체 데이터입니다. **암호화되어 있습니다.** 저장소가 공개라 누구나 내려받을 수 있기 때문입니다.
  - `db-schema-날짜`: 표 구조와 표별 행 수입니다. 데이터는 없습니다.
- Neon 서버는 PostgreSQL 18입니다(2026-12 확인). pg_dump는 서버보다 낮으면 멈추므로, Neon이 올라가면 backup.yml의 18도 올립니다.
- 1차 안전장치는 Neon 자체의 되돌리기(Neon 콘솔 → Branches → Restore)입니다. 무료 요금제는 되돌릴 수 있는 기간이 짧아서 주간 백업을 함께 둡니다.

### 처음 한 번: Secrets 넣기
1. Neon 콘솔 → 프로젝트 → **Connect**에서 "Connection pooling"을 **끈** 주소를 복사합니다(주소에 `-pooler`가 없는 것).
2. GitHub 저장소 → **Settings → Secrets and variables → Actions → New repository secret**
   - `BACKUP_DATABASE_URL` = 1번 주소
   - `BACKUP_PASSPHRASE` = 길고 무작위인 암호. **비밀번호 관리자 등 안전한 곳에 따로 보관하십시오.** 잃어버리면 백업을 열 수 없습니다.
3. **Actions → DB backup → Run workflow**로 한 번 실행해 초록불인지 확인합니다.
4. 비밀값은 채팅이나 저장소에 붙여 넣지 않습니다.

### 복구 (사고가 났을 때)
1. 원하는 날짜의 `db-backup-날짜` Artifact를 내려받아 압축을 풉니다(`boxgame-날짜.dump.gpg`).
2. 복호화합니다: `gpg -d boxgame-날짜.dump.gpg > boxgame.dump` (BACKUP_PASSPHRASE 입력)
3. **새 Neon 브랜치(또는 새 DB)를 만들어** 거기에 먼저 복구해서 확인합니다: `pg_restore --no-owner --no-privileges -d "새 DB 주소" boxgame.dump`
   운영 DB에 바로 덮어쓰지 마십시오.
4. 확인되면 Render `DATABASE_URL`을 새 DB로 바꾸거나, 필요한 표만 옮깁니다.
5. 복구용 평문 파일 `boxgame.dump`는 작업이 끝나면 지웁니다. 이메일·비밀번호 해시가 들어 있습니다.

## 비밀번호 찾기 메일 설정 (Brevo, 무료 하루 300통)
설정 전에는 비밀번호 찾기를 누르면 "지금은 비밀번호 찾기를 쓸 수 없습니다"가 나옵니다.
1. https://www.brevo.com 가입 (무료)
2. **Senders, Domains & Dedicated IPs → Senders → Add a sender**: 보내는 사람 이메일(예: 게임용 Gmail) 추가 → 그 메일함에서 인증 링크 클릭
3. **SMTP & API → API Keys → Generate a new API key** → 키 복사
4. Render → 서비스 → **Environment**에 추가하고 저장(자동 재배포)
   - `BREVO_API_KEY` = 3번 키
   - `MAIL_FROM` = 2번에서 인증한 이메일
   - `MAIL_FROM_NAME` = `시간의 상자` (선택)
5. **IP 차단 끄기**: Brevo는 처음 보는 IP의 API 요청을 막고 "unusual IP address" 메일을 보냄.
   Render 서버 IP는 고정이 아니라서 IP 하나만 허용하면 나중에 다시 막힘 →
   메일의 **Stop the review of IP addresses** 또는 Brevo **Settings → Security → Authorized IPs**에서 차단 끄기
6. 게임 로그인 화면 → 비밀번호를 잊으셨습니까? → 내 이메일로 코드가 오는지 확인
   - 안 오면 Render Logs에서 `[MAIL]`로 검색 (실패 이유가 남음), 스팸함도 확인

## 푸시 알림
- 게임 설정 → 알림에서 기기마다 켭니다(골드 창고 가득 · 상자 충전 가득 · 광장 레이드). 서버 설정은 필요 없습니다(키는 서버가 만들어 DB에 보관).
- **새 앱(Capacitor, 8번)** 은 Firebase(FCM)로 보냅니다. Render `FIREBASE_SERVICE_ACCOUNT`가 있어야 합니다. Render Logs에서 `[FCM]`으로 실패를 확인합니다.
- **예전 앱(TWA)에서 알림이 오지 않으면** PWABuilder로 `.aab`를 다시 만들 때 **Notification delegation(알림 위임)** 을 켜고, Version code를 올려 업로드합니다.
  Android 13 이상은 처음 켤 때 알림 권한을 묻습니다.
- 데이터 보안 양식: "기기 또는 기타 ID"(알림 구독 정보)를 수집 · 앱 기능 · 공유 안 함 · 사용자가 끌 수 있음으로 추가합니다.
- 확인: Render Logs에서 `[PUSH]`를 검색합니다(보내기 실패만 찍힘).

## 앱 전용으로 바꾸기 (웹 브라우저 접속 막기)
- Render Environment에 `APP_ONLY` = `1`을 넣고 저장하면(서버 다시 시작), 웹 브라우저로 들어온 사람에게는 게임 대신 **"Google Play에서 받기" 안내**만 보입니다. 끄려면 값을 지우거나 `0`.
  - 앱(TWA)으로 연 기기는 그대로 들어갑니다(앱이 처음 열릴 때 기억).
  - **운영자 계정(`ADMIN_EMAIL`과 같은 이메일)은 웹에서도 들어갈 수 있습니다** → 안내 화면 아래 "운영자 로그인". PC로 확인할 때 씁니다.
  - 웹에서 손님으로 하던 사람에게는 "계정 저장" 버튼이 함께 보입니다. 저장한 이메일로 앱에서 로그인하면 이어집니다(손님 기록은 브라우저에만 있어서 저절로 옮겨지지 않음).
  - 안내 화면의 Play 주소를 바꾸려면 `PLAY_URL` (기본: `https://play.google.com/store/apps/details?id=com.lapirus.boxgame`)
- 화면에서만 막는 가벼운 장치입니다(서버 API는 앱도 같이 쓰므로 막을 수 없음). 일반 사용자가 웹으로 하는 것을 막는 정도로 충분합니다.
- **켜는 때**: 비공개 테스트 중에는 Play 주소가 테스터에게만 열립니다. 지금 웹으로 하는 사람이 모두 테스터면 지금 켜도 되고(테스터를 앱으로 모으는 효과), 아니면 정식 출시 때 켭니다.

## 채팅 운영 (욕설 필터 · 운영자 알림)
- Render Environment에 `ADMIN_EMAIL`을 넣으면, 욕설이 반복되거나 신고가 쌓인 사람이 생길 때 그 주소로 **운영 검토 메일**이 옵니다.
- 메일에는 추천 조치(주의·1일·7일·영구 채팅 제한), 최근 걸린 글, 최근 신고가 들어 있습니다.
- 버튼을 누르면 확인 화면이 열리고 **한 번 더 눌러야** 적용됩니다. 링크는 7일 동안 쓸 수 있고, "제재 해제" 링크로 풀 수 있습니다.
- 메일 없이 보려면 Render Logs에서 `[MODERATION]`을 검색합니다.
- 콘텐츠 등급 설문의 "채팅 조정" 답은 **예**입니다(필터·신고·차단·운영자 검토가 있음).

## 신고 확인 방법 (운영)
- Render → Logs 에서 `[REPORT]` 로 검색하면 신고가 실시간으로 보입니다.
- 쌓인 신고는 Neon SQL Editor 에서:
  ```sql
  SELECT r.created_at, r.context, a.nickname AS 신고자, b.nickname AS 대상, r.message
  FROM user_reports r JOIN users a ON a.id = r.reporter_id JOIN users b ON b.id = r.target_id
  ORDER BY r.created_at DESC LIMIT 50;
  ```

## 나중에 점검할 것 (운영 중 확인)
- **비밀번호 찾기 메일의 보내는 주소 (지금: 개인 Gmail)**
  - 2026-11-10 결정: 우선 개인 Gmail을 `MAIL_FROM`으로 사용. 유저에게 보내는 사람 주소로 보이고, 답장도 그 메일함으로 옴
  - 바꿀 때가 된 신호: "코드 메일이 안 온다/스팸함에 있다" 문의가 반복됨, Render Logs `[MAIL]` 실패가 잦음,
    개인 메일함에 유저 답장이 섞여 불편함, 하루 발송이 Brevo 무료 한도(300통)에 가까워짐
  - 바꾸는 법: 도메인 구입(예: boxgame.kr) → Brevo **Domains**에서 도메인 인증(DNS 레코드 추가) →
    Render `MAIL_FROM`을 `noreply@도메인`으로 변경 (코드 수정 없음). 개인 메일 분리만 원하면 게임 전용 Gmail로 바꿔도 됨

## 출시 전에 꼭 고려할 것 (추천)
1. **서버 잠들기(가장 중요)**: Render 무료 서버는 15분 동안 아무도 안 쓰면 잠들고, 다음 접속 때 깨어나는 데
   **30~60초** 걸립니다. 스토어에서 받은 사람은 "앱이 안 된다"고 생각하고 지울 수 있어요.
   → Render **Starter(월 7달러)** 로 올리거나, 최소한 UptimeRobot 같은 무료 서비스로 `/health`를 10분마다 호출
2. **비밀번호 찾기**가 없습니다. 일반 사용자는 비밀번호를 자주 잊어요. (메일 발송 서비스 연결 필요 — 원하시면 만들어 드릴게요)
3. 스토어 등록정보의 개발자 연락처도 개인정보처리방침과 같은 이메일로 맞추기
4. Neon 무료 요금제는 저장 용량·사용 시간 한도가 있으니 사용자가 늘면 확인
