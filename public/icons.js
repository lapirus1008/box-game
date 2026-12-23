// public/icons.js
// 화면에 이모지를 쓰지 않습니다. 코드·서버 문구에 남아 있는 이모지는 "아이콘 자리표시"로만 쓰이고,
// 화면에 그려지기 직전에 이 파일이 AI로 만든 그림(public/art/…)으로 바꾸거나 지웁니다.
//   - ICON_MAP에 그림 경로가 있고 그 그림이 실제로 있으면(art/manifest.js의 ART) → <img class="ui-ic">
//   - 그림이 아직 없거나 null(꾸밈용)이면 → 이모지와 뒤 칸 하나를 지움
//   - ★ ✦ ✔ ✕ 같은 글자 기호는 이모지가 아니라 그대로 둡니다.
// 새 이모지를 코드에 쓰면 여기 ICON_MAP에 추가해야 합니다 (scripts/check-emoji.js가 검사).
// 같은 자리에서 문장 줄바꿈도 합니다: 한 덩어리 글에 문장이 여러 개면("…합니다. 다음…") 문장마다 새 줄에서 시작.
// 사용자가 직접 쓴 글(채팅·방명록)은 data-user-text 안에 있어서 건드리지 않습니다.

(function () {
  const ART = window.ART || {};

  // 이모지 → 그림 경로 (art/<경로>.webp). null = 꾸밈용, 그림 없이 지움
  const ICON_MAP = {
    // 재화 · 기본
    '💰': 'ui/gold', '🪙': 'ui/gold', '💎': 'ui/shard', '📦': 'ui/box', '🎁': 'ui/golden',
    '✨': 'ui/sparkle', '🌟': 'ui/sparkle', '⚡': 'ui/bolt', '🔊': null, '💾': null, '⏳': 'ui/hourglass', '⌛': 'ui/hourglass',
    '⏱': 'ui/clock', '⏰': 'ui/clock', '📅': 'ui/calendar', '🗓': 'ui/calendar', '⚙': 'ui/gear',
    '🔒': 'ui/lock', '🔓': 'ui/unlock', '🔨': 'ui/hammer', '⚒': 'ui/hammer', '🛠': 'ui/anvil',
    '🏷': 'ui/tag', '🍀': 'ui/clover', '🌸': 'ui/blossom', '🔥': 'ui/flame', '🌌': 'ui/galaxy',
    '🐉': 'ui/dragon', '🐲': 'ui/dragon', '🏅': 'ui/medal', '🏆': 'ui/trophy', '📖': 'ui/book', '📘': 'ui/book',
    '🎒': 'ui/bag', '🏠': 'ui/home', '🎪': 'ui/plaza', '💬': 'ui/chat', '🏁': 'ui/flag', '👑': 'ui/crown',
    '🤖': 'ui/automaton', '🔬': 'ui/research', '🔮': 'ui/orb',
    '⚔': 'ui/hunt',
    // 칭호
    '🌱': 'ui/sprout', '🥉': 'ui/bronze', '🥈': 'ui/silver', '🥇': 'ui/goldmedal',
    // 테마 세트
    '❄': 'ui/frost', '🌊': 'ui/tide', '🌿': 'ui/leaf', '🌑': 'ui/shadow', '🕳': 'ui/abyss',
    // 신화 모양 · 아이템 (아이템 그림을 그대로 사용)
    '🧭': 'items/frost_compass', '🪶': 'items/flame_feather', '🗝': 'items/gold_key', '🎲': 'items/verdant_dice',
    '🔔': 'items/frost_bell', '💍': 'items/shadow_ring', '👁': 'items/abyss_eye', '🧰': 'items/tide_chest',
    '🪽': 'items/frost_wing', '🏮': 'items/blossom_lantern', '☀': 'items/flame_sun', '🪞': 'items/galaxy_mirror',
    '🌙': 'items/shadow_moon', '🛡': 'items/verdant_shield', '🗡': 'items/blossom_sword',
    '🟤': 'items/rusty_coin', '🗿': 'items/stone_carving', '🗺': 'items/torn_map', '👛': 'items/silver_pouch', '🧚': 'items/fairy_wing',
    // 광장 소품
    '⛲': 'lobby/fountain', '🦆': 'lobby/duck', '🪷': 'lobby/lotus', '🎡': 'lobby/ferris_wheel', '⛺': 'lobby/tent',
    '🏕': 'lobby/camp', '🌳': 'lobby/tree', '🌲': 'lobby/pine', '🌴': 'lobby/palm', '🌼': 'lobby/flower',
    '🌷': 'lobby/tulip', '🍄': 'lobby/mushroom', '🪨': 'lobby/rock', '🌻': 'lobby/sunflower',
    // 꾸밈용 (그림 없이 지움)
    '📧': null, '📲': null, '🚫': null, '🚩': null, '⚠': null, '✅': null, '🎉': null, '💨': null, '💥': null,
    '👆': null, '👊': null, '🟢': null, '👥': null, '✏': null, '🔄': null, '🚪': null, '🎮': null, '🔑': null,
    '📄': null, '🗑': null, '🔁': null, '♾': null, '🌀': null, '⬆': null, '🕯': null, '🧹': null, '💡': null,
    '📜': null, '🧩': null,
  };

  // 이모지로 볼 범위. 글자 기호(★☆✦✧✔✓✕➤)는 제외
  const EMOJI_RE = /(?![★☆✦✧✔✓✕➤])[⌀-⏿☀-➿⬀-⯿\u{1F000}-\u{1FAFF}]️?/gu;
  const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'TEXTAREA', 'INPUT', 'NOSCRIPT']);

  function artSrc(path) {
    const ver = ART[path];
    return ver ? `art/${path}.webp?v=${ver}` : null;
  }

  function hasEmoji(text) {
    EMOJI_RE.lastIndex = 0;
    return EMOJI_RE.test(text);
  }

  // 글자에서 이모지만 지운 문자열 (title·placeholder 같은 속성용)
  function stripEmoji(text) {
    return String(text).replace(new RegExp(`${EMOJI_RE.source} ?`, 'gu'), '').trim();
  }

  function iconImg(path) {
    const img = document.createElement('img');
    img.className = 'ui-ic';
    img.src = artSrc(path);
    img.alt = '';
    img.decoding = 'async';
    img.draggable = false;
    return img;
  }

  function inUserText(node) {
    const el = node.nodeType === 1 ? node : node.parentElement;
    return Boolean(el && el.closest('[data-user-text]'));
  }

  // 문장 끝(. ! ? …) 뒤에 띄어쓰고 새 문장이 이어지는 자리. "_ - . 만"처럼 기호 앞이 빈칸이면 문장 끝으로 보지 않음
  const SENTENCE_RE = /(?<=[^\s.])[.!?…]+\s+(?=[가-힣(“"'A-Z])|(?<=[가-힣])[.!?…]+\s+(?=\d)/g; // 뒤쪽: 숫자로 시작하는 문장 ("…입니다. 5웨이브마다…")
  function hasSentenceBreak(text) {
    SENTENCE_RE.lastIndex = 0;
    return SENTENCE_RE.test(text);
  }

  // 글자 조각을 문장마다 <br>로 나눠 frag에 넣습니다. 줄을 나눴으면 true
  function appendSentences(frag, text) {
    let last = 0;
    let broke = false;
    SENTENCE_RE.lastIndex = 0;
    let m;
    while ((m = SENTENCE_RE.exec(text))) {
      frag.appendChild(document.createTextNode(text.slice(last, m.index) + m[0].trimEnd()));
      frag.appendChild(document.createElement('br'));
      last = m.index + m[0].length;
      broke = true;
    }
    if (last < text.length) frag.appendChild(document.createTextNode(text.slice(last)));
    return broke;
  }

  function convertTextNode(node) {
    const text = node.nodeValue;
    if (!text) return;
    const emoji = hasEmoji(text);
    if (!emoji && !hasSentenceBreak(text)) return;
    const parent = node.parentNode;
    if (!parent || SKIP_TAGS.has(parent.nodeName) || inUserText(node)) return;

    const frag = document.createDocumentFragment();
    let broke = false;
    let last = 0;
    let buffer = '';
    const flush = () => { if (buffer) broke = appendSentences(frag, buffer) || broke; buffer = ''; };
    EMOJI_RE.lastIndex = 0;
    let m;
    while (emoji && (m = EMOJI_RE.exec(text))) {
      buffer += text.slice(last, m.index);
      last = m.index + m[0].length;
      const base = m[0].replace('\uFE0F', '');
      const path = ICON_MAP[base];
      if (path && artSrc(path)) {
        flush();
        frag.appendChild(iconImg(path));
      } else if (text[last] === ' ') {
        last += 1; // 그림이 없으면 이모지 뒤 띄어쓰기도 함께 지웁니다
      }
    }
    buffer += text.slice(last);
    flush();

    if (!frag.childNodes.length) { parent.removeChild(node); return; }
    const mixed = frag.querySelector('img') && [...frag.childNodes].some(n => n.nodeType === 3 && n.nodeValue.trim());
    if (broke || mixed) {
      // 한 덩어리(span)로 감쌉니다. flex 안에서도 그림·글자·<br>이 따로 떨어지지 않게
      const wrap = document.createElement('span');
      wrap.className = broke ? 'sentences' : 'ic-run';
      wrap.appendChild(frag);
      parent.replaceChild(wrap, node);
    } else {
      parent.replaceChild(frag, node);
    }
  }

  const ATTRS = ['title', 'placeholder', 'aria-label'];
  function convertAttrs(el) {
    for (const name of ATTRS) {
      const value = el.getAttribute(name);
      if (value && hasEmoji(value)) el.setAttribute(name, stripEmoji(value));
    }
  }

  function convertTree(root) {
    if (root.nodeType === 3) { convertTextNode(root); return; }
    if (root.nodeType !== 1 || SKIP_TAGS.has(root.nodeName) || inUserText(root)) return;
    convertAttrs(root);
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, {
      acceptNode(node) {
        if (node.nodeType === 1) {
          if (SKIP_TAGS.has(node.nodeName) || node.hasAttribute('data-user-text')) return NodeFilter.FILTER_REJECT;
          convertAttrs(node);
          return NodeFilter.FILTER_SKIP;
        }
        return hasEmoji(node.nodeValue) || hasSentenceBreak(node.nodeValue) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP;
      },
    });
    const found = [];
    while (walker.nextNode()) found.push(walker.currentNode);
    found.forEach(convertTextNode);
  }

  const observer = new MutationObserver((mutations) => {
    for (const m of mutations) {
      if (m.type === 'characterData') convertTextNode(m.target);
      else if (m.type === 'attributes') convertAttrs(m.target);
      else m.addedNodes.forEach(convertTree);
    }
  });

  function start() {
    convertTree(document.body);
    observer.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
    if (hasEmoji(document.title)) document.title = stripEmoji(document.title);
  }

  // 아이템 그림: AI 그림이 있으면 그것, 없으면 예전 SVG
  function itemArtSrc(key) {
    return artSrc(`items/${key}`) || `icons/items/${key}.svg`;
  }

  window.GameIcons = { ICON_MAP, EMOJI_RE, stripEmoji, artSrc, itemArtSrc, convertTree };
  if (document.body) start();
  else document.addEventListener('DOMContentLoaded', start);
})();
