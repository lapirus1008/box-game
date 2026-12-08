// 처음 그리기 전에 실행: 저장된 로그인(또는 손님 계정)이 있으면 처음부터 "자동 로그인 중"만 보이게
// (로그인 · 손님 시작 버튼이 잠깐 보였다 사라지지 않도록). 보안 정책(CSP)상 HTML 안 스크립트 대신 파일로 둡니다.
try { if (localStorage.getItem('boxGameToken') || localStorage.getItem('boxGameGuest')) document.documentElement.classList.add('boot-login'); } catch (e) { /* 무시 */ }

// 앱처럼 설치(홈 화면 추가 · 플레이스토어 TWA)할 수 있도록 서비스 워커를 등록합니다.
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
