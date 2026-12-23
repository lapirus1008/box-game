// lib/text.js
// 사용자가 쓴 글 정리 (광장 · 사냥방 채팅, 방명록, 의견)
// - 조합이 풀린 한글(ㅅ + ㅣ)은 한 글자로 합칩니다. 욕설 검사를 피하지 못하게 하려는 것입니다.
// - 제어 문자 · 글 방향을 뒤집는 문자 · 겹겹이 쌓은 부호를 지웁니다. DB 저장 오류와 다른 사람 화면이 깨지는 것을 막습니다.
// - 눈에 보이는 글자가 하나도 없으면 빈 글로 봅니다.

const BIDI = /[\u202A-\u202E\u2066-\u2069]/g;
const STACKED_MARKS = /(\p{M}{2})\p{M}+/gu;
const INVISIBLE_ONLY = /^[\s\p{Cf}\p{M}\p{Cc}\u115F\u1160\u3164\uFFA0]*$/u;

function cleanText(raw, { multiline = false } = {}) {
  if (typeof raw !== 'string') return '';
  let text = raw.normalize('NFC').replace(BIDI, '').replace(STACKED_MARKS, '$1');
  text = multiline
    ? text.replace(/\r\n?/g, '\n').replace(/[^\S\n]/g, ' ').replace(/[^\P{Cc}\n]/gu, '') // 줄바꿈은 남김
    : text.replace(/[\s\p{Cc}]+/gu, ' ');
  text = text.trim();
  return INVISIBLE_ONLY.test(text) ? '' : text;
}

module.exports = { cleanText };
