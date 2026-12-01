// public/profanity.js
// 욕설 검사기 — 서버(lib/lobby.js · routes/guestbook.js · lib/moderation.js)와 화면(app.js)이 같은 파일을 씁니다.
// - find(text): 걸린 단어 목록 [{ word, level, start, end }] (원문 위치)
// - mask(text): 걸린 부분을 ●●로 가린 글
// - maxLevel(text): 가장 심한 단계 (0 = 없음, 1 가벼운 비속어, 2 욕설, 3 패드립·성적·혐오 표현)
// 띄어쓰기·숫자·기호를 끼워 넣어도(시 1 발, ㅅ.ㅂ) 걸리도록 한글·영문만 남겨서 비교합니다.
// 단어를 추가할 때는 WORDS에 [단어, 단계]로 넣고, 멀쩡한 말이 걸리면 ALLOW에 넣습니다.

(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.Profanity = api;
}(typeof self !== 'undefined' ? self : this, function () {
  const WORDS = [
    // 1: 가벼운 비속어
    ['존나', 1], ['졸라', 1], ['존니', 1], ['꺼져', 1], ['닥쳐', 1], ['닥치', 1], ['등신', 1], ['멍청이', 1],
    ['미친놈', 1], ['미친년', 1], ['미친새', 1], ['ㅁㅊ', 1], ['꼰대', 1], ['찐따', 1], ['ㅈㄴ', 1],
    // 2: 욕설
    ['시발', 2], ['씨발', 2], ['씨바', 2], ['씨빨', 2], ['시빨', 2], ['씨팔', 2], ['시팔', 2], ['쓰발', 2], ['ㅅㅂ', 2], ['ㅆㅂ', 2], ['ㅅㅂㄹㅁ', 2],
    ['병신', 2], ['븅신', 2], ['빙신', 2], ['ㅂㅅ', 2], ['개새끼', 2], ['개새', 2], ['개색', 2], ['개세끼', 2], ['새끼', 2], ['ㅅㄲ', 2],
    ['지랄', 2], ['ㅈㄹ', 2], ['좆', 2], ['ㅈ같', 2], ['씹', 2], ['썅', 2], ['염병', 2], ['개소리', 2], ['개같', 2], ['호로', 2],
    ['fuck', 2], ['shit', 2], ['bitch', 2], ['asshole', 2], ['wtf', 2],
    // 3: 패드립·성적·혐오 표현
    ['느금', 3], ['니애미', 3], ['니어미', 3], ['니미', 3], ['느개비', 3], ['니애비', 3], ['엠창', 3], ['애미', 3], ['애비', 3],
    ['보지', 3], ['자지', 3], ['섹스', 3], ['창녀', 3], ['걸레년', 3], ['쌍년', 3], ['한남충', 3], ['김치녀', 3], ['틀딱', 3], ['급식충', 3],
    ['장애새끼', 3], ['애자', 3], ['sex', 3], ['porn', 3],
  ];
  // 욕설이 들어 있지만 멀쩡한 말 (먼저 지운 뒤 검사)
  const ALLOW = ['시발점', '시바견', '보지마', '보지않', '보지도', '보지못', '보지말', '자지마', '가자지', '자지러', '애자일', '애비뉴', '스시바', '새끼손가락', '새끼고양이', '새끼강아지', '애비게일', '스시발', '호로록', '호로새', '공애자'];

  const KEEP = /[가-힣ㄱ-ㅎㅏ-ㅣa-zA-Z]/;

  // 한글·영문만 남긴 글과, 각 글자가 원문 몇 번째였는지
  function normalize(text) {
    const chars = [];
    const index = [];
    const s = String(text || '');
    for (let i = 0; i < s.length; i++) {
      const ch = s[i];
      if (KEEP.test(ch)) { chars.push(ch.toLowerCase()); index.push(i); }
    }
    return { norm: chars.join(''), index };
  }

  function find(text) {
    const { norm, index } = normalize(text);
    if (!norm) return [];
    // 허용 단어 자리는 검사에서 뺍니다
    const blocked = new Array(norm.length).fill(false);
    for (const ok of ALLOW) {
      let at = norm.indexOf(ok);
      while (at !== -1) { for (let k = at; k < at + ok.length; k++) blocked[k] = true; at = norm.indexOf(ok, at + 1); }
    }
    const hits = [];
    for (const [word, level] of WORDS) {
      let at = norm.indexOf(word);
      while (at !== -1) {
        let free = true;
        for (let k = at; k < at + word.length; k++) if (blocked[k]) { free = false; break; }
        if (free) hits.push({ word, level, start: index[at], end: index[at + word.length - 1] + 1 });
        at = norm.indexOf(word, at + 1);
      }
    }
    return hits.sort((a, b) => a.start - b.start);
  }

  function mask(text) {
    const s = String(text || '');
    const hits = find(s);
    if (!hits.length) return s;
    const out = s.split('');
    for (const h of hits) for (let i = h.start; i < h.end; i++) if (out[i] !== ' ') out[i] = '●';
    return out.join('');
  }

  function maxLevel(text) {
    return find(text).reduce((m, h) => Math.max(m, h.level), 0);
  }

  return { find, mask, maxLevel, WORDS, ALLOW };
}));
