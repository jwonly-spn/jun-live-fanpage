// 화면 도우미 — 모든 글은 textContent로만 넣는다(innerHTML 쓰지 않음). 색은 styles.css 의 :root 에 있다.

const PROPS = new Set(['value', 'checked', 'disabled', 'hidden', 'selected']);

export function h(tag, props, ...children) {
  const el = document.createElement(tag);
  if (props) {
    for (const [k, v] of Object.entries(props)) {
      if (v === null || v === undefined || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'dataset') Object.assign(el.dataset, v);
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
      else if (PROPS.has(k)) el[k] = v;
      else if ((k === 'href' || k === 'src') && /^\s*(javascript|vbscript):/i.test(String(v))) continue;
      else el.setAttribute(k, v === true ? '' : String(v));
    }
  }
  append(el, children);
  return el;
}

export function append(el, children) {
  for (const c of children.flat(Infinity)) {
    if (c === null || c === undefined || c === false || c === true) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

// 읽기 좋은 줄바꿈(2026-11-23 사용자 "글들이 너무 다 줄바꿈 없이 난해해 보여"): 글 내용은 그대로 두고 보이는 줄만 나눈다(모양은 styles.css .ln · .ph).
//  lines(el): 문장마다 새 줄(span.ln). 띄어쓰기를 빼고 10자보다 짧은 문장(예: "되찾을 때까지요.")은 앞 문장 줄에 붙인다.
//   문장 사이 띄어쓰기는 글자로 남겨 두어 복사·화면 읽기 프로그램에는 예전과 같은 글이다. 문장이 하나뿐이면 손대지 않는다.
//   글 사이에 낀 요소(<code> 등)는 그 문장 줄에 그대로 들어간다.
//   (문장이 하나여도) 짧은 괄호 덧말(20자 안 — 「(12월 n일 = n일째 보스).」)은 뒤 조사·마침표까지 한 묶음(ph) — 괄호 안에서 줄이 바뀌지 않게.
//   더 긴 괄호는 닫는 괄호 바로 뒤 조사만 앞 낱말과 한 묶음(「…25%)가」 · 「…중」으로」) — 브라우저가 「)」 와 「가」 사이에서 줄을 바꾸던 것.
const SENTENCE_END = /(?<=[.!?])\s+(?=\S)/, SHORT_SENTENCE = 10;
const KEEP = /(\([^()\s][^()]{0,18}\)[가-힣]*[.,!?]?|\S*[)」』][가-힣]+)/; // 나눈 조각 중 홀수 번째가 묶음
const glued = (t) => t.split(KEEP).map((s, i) => (!s ? null : i % 2 ? ph(s) : document.createTextNode(s))).filter(Boolean);
export function lines(el) {
  const groups = [[]];
  let glue = false;
  for (const node of [...el.childNodes]) {
    if (node.nodeType !== 3) { groups.at(-1).push(node); continue; }
    node.data.split(SENTENCE_END).forEach((t, i) => {
      if (i) groups.push([]);
      if (!t) return;
      const parts = glued(t);
      if (parts.some((p) => p.nodeType !== 3)) glue = true;
      groups.at(-1).push(...parts);
    });
  }
  const out = [];
  for (const g of groups) {
    const size = g.reduce((n, x) => n + x.textContent.replace(/\s/g, '').length, 0);
    if (out.length && size < SHORT_SENTENCE) out.at(-1).push(document.createTextNode(' '), ...g);
    else if (g.length) out.push(g);
  }
  if (out.length < 2) { if (glue) el.replaceChildren(...out.flat()); return el; }
  el.replaceChildren(...out.flatMap((g, i) => (i ? [' ', h('span', { class: 'ln' }, g)] : [h('span', { class: 'ln' }, g)])));
  return el;
}
//  ph(...): 함께 읽는 말 묶음(span.ph) — 줄이 모자라면 묶음째 다음 줄로 넘어간다(묶음이 한 줄보다 길 때만 그 안에서 바뀐다).
export const ph = (...children) => h('span', { class: 'ph' }, ...children);
//  dots(text): "가 · 나 · 다" 처럼 가운뎃점으로 이은 글을 묶음마다 ph 로 — 줄은 「·」 뒤에서만 바뀐다(「·」 로 시작하는 줄이 없다). 이은 곳이 없으면 글 그대로.
export function dots(text, sep = ' · ') {
  const parts = String(text ?? '').split(sep);
  if (parts.length < 2) return String(text ?? '');
  return parts.flatMap((p, i) => (i < parts.length - 1 ? [ph(p + sep.trimEnd()), ' '] : [ph(p)]));
}

// 아이콘(고정 모양만). filled: 속을 채운 모양(하트 등)
const ICONS = {
  share: ['M4 12v7a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-7', 'M12 3v12', 'M7 8l5-5 5 5'],
  search: ['M10.5 18a7.5 7.5 0 1 0 0-15 7.5 7.5 0 0 0 0 15Z', 'M21 21l-5.2-5.2'],
  arrow: ['M5 12h14', 'M13 6l6 6-6 6'],
  'chevron-left': ['M15 5l-7 7 7 7'],
  'chevron-right': ['M9 5l7 7-7 7'],
  book: ['M4 19V5a2 2 0 0 1 2-2h14v16H6a2 2 0 0 0-2 2v0a2 2 0 0 0 2 2h14', 'M8 7h8'],
  hanger: ['M10 6a2 2 0 1 1 2 2v1.2', 'M12 9.2 3.6 15a1.2 1.2 0 0 0 .7 2.2h15.4a1.2 1.2 0 0 0 .7-2.2L12 9.2Z'],
  heart: ['M12 20.2s-7.6-4.5-7.6-10.4A4.3 4.3 0 0 1 12 7.1a4.3 4.3 0 0 1 7.6 2.7c0 5.9-7.6 10.4-7.6 10.4Z'],
  link: ['M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1 1', 'M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1-1'],
  download: ['M12 4v11', 'M7 10.5l5 5 5-5', 'M5 20h14'],
  headphones: ['M4 15v-3a8 8 0 0 1 16 0v3', 'M4 15a2 2 0 0 1 2-2h1v7H6a2 2 0 0 1-2-2Z', 'M20 15a2 2 0 0 0-2-2h-1v7h1a2 2 0 0 0 2-2Z'],
  copy: ['M9 9h10a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1V10a1 1 0 0 1 1-1Z', 'M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1'],
  undo: ['M9 14 4 9l5-5', 'M4 9h10.5a5.5 5.5 0 0 1 0 11H11'],
  close: ['M6 6l12 12', 'M18 6 6 18'],
  // 2026-10-18 새 구조: 연속 방문(불꽃) · 더하기 · 확인 · 내 캐릭터 · 왕관(오늘의 주인공) · 반짝(달라진 것)
  flame: ['M12 21c-3.9 0-6.5-2.6-6.5-6.2 0-3.2 2.2-5.3 3.7-7.3.3 1.9 1.2 3 2.3 3.6.2-3 1.6-5.6 4.1-7.6-.3 2.8.8 4.6 2.2 6.4 1.2 1.6 1.7 3.1 1.7 4.9 0 3.6-2.6 6.2-7.5 6.2Z'],
  plus: ['M12 5v14', 'M5 12h14'],
  check: ['M5 12.5l4.2 4.2L19 7'],
  user: ['M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z', 'M4.5 20.5c1.4-3.6 4.2-5.5 7.5-5.5s6.1 1.9 7.5 5.5'],
  crown: ['M4 18h16', 'M4.5 15 3 7l5 3.5L12 5l4 5.5L21 7l-1.5 8h-15Z'],
  sparkle: ['M12 3v4', 'M12 17v4', 'M3 12h4', 'M17 12h4', 'M12 8.5 13.4 10.6 15.5 12 13.4 13.4 12 15.5 10.6 13.4 8.5 12 10.6 10.6Z'],
  // 즐겨찾기(별 — 넣으면 채운 별)
  star: ['M12 3.8l2.5 5.1 5.6.8-4.05 3.95.96 5.58L12 16.6l-5.01 2.63.96-5.58L3.9 9.7l5.6-.8L12 3.8Z'],
  // 2026-10-19: 잠긴 표정(자물쇠) · 표정(웃는 얼굴)
  lock: ['M7 11V8a5 5 0 0 1 10 0v3', 'M6 11h12a1 1 0 0 1 1 1v8a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-8a1 1 0 0 1 1-1Z'],
  smile: ['M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z', 'M8.5 14.5c.9 1.2 2.1 1.8 3.5 1.8s2.6-.6 3.5-1.8', 'M9 9.5h.01', 'M15 9.5h.01'],
  // 2026-11-15 시즌 2(몬스터 영토전): 깃발(사이트 표시) · 지도 · 칼(영지전) · 트로피(1등 상) · 발자국(산책)
  flag: ['M5 21V4', 'M5 4.5c4-2 7 2 11 0 1-.5 2-.8 3-.9v9.4c-1 .1-2 .4-3 .9-4 2-7-2-11 0'],
  map: ['M9 4 3.8 6.1a1 1 0 0 0-.6.9v12.3a.6.6 0 0 0 .8.6L9 18l6 2 5.2-2.1a1 1 0 0 0 .6-.9V4.7a.6.6 0 0 0-.8-.6L15 6 9 4Z', 'M9 4v14', 'M15 6v14'],
  swords: ['M14.5 3.5H20v5.5L9.5 19.5', 'M4 15.5 8.5 20', 'M3.5 20.5l2.5-2.5', 'M9.5 3.5H4v5.5l3 3', 'M20 15.5 15.5 20', 'M20.5 20.5 18 18', 'M14 13.5l2.5 2.5'],
  trophy: ['M8 4h8v5a4 4 0 0 1-8 0V4Z', 'M8 6H5a3 3 0 0 0 3 4', 'M16 6h3a3 3 0 0 1-3 4', 'M12 13v4', 'M8.5 20h7', 'M10 17h4v3h-4z'],
  // 2026-11-19 보스전 보기: 소리 켜짐 · 꺼짐
  'sound-on': ['M4 9.5v5h3.5L12 18.5v-13L7.5 9.5H4Z', 'M15.5 9a4.2 4.2 0 0 1 0 6', 'M18 6.5a7.6 7.6 0 0 1 0 11'],
  'sound-off': ['M4 9.5v5h3.5L12 18.5v-13L7.5 9.5H4Z', 'M16 9.5l5 5', 'M21 9.5l-5 5'],
  // 2026-12-04 시즌 2 규칙: 방패(자동 영지전)
  shield: ['M12 3 4.8 5.8v5.6c0 4.5 3 8.3 7.2 9.6 4.2-1.3 7.2-5.1 7.2-9.6V5.8L12 3Z', 'M9 12l2.2 2.2L15.5 10'],
  paw: ['M12 20c-2.5 0-5-1.4-5-3.6 0-2.3 2.6-4.4 5-4.4s5 2.1 5 4.4c0 2.2-2.5 3.6-5 3.6Z', 'M6 11.5a1.7 2.1 0 1 0 0-.01', 'M9.5 8a1.7 2.1 0 1 0 0-.01', 'M14.5 8a1.7 2.1 0 1 0 0-.01', 'M18 11.5a1.7 2.1 0 1 0 0-.01'],
};

const SVGNS = 'http://www.w3.org/2000/svg';
export function icon(name, { size = 20, label, filled = false } = {}) {
  const svg = document.createElementNS(SVGNS, 'svg');
  for (const [k, v] of Object.entries({ viewBox: '0 0 24 24', width: size, height: size, fill: filled ? 'currentColor' : 'none', stroke: 'currentColor', 'stroke-width': '1.8', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', focusable: 'false' })) svg.setAttribute(k, v);
  if (label) { svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', label); } else svg.setAttribute('aria-hidden', 'true');
  for (const d of ICONS[name] || []) {
    const path = document.createElementNS(SVGNS, 'path');
    path.setAttribute('d', d);
    svg.append(path);
  }
  return svg;
}

// 저장소(사생활 모드 등에서 실패해도 괜찮게)
export const store = {
  get(key, fallback = null) {
    try { const v = localStorage.getItem(key); return v === null ? fallback : JSON.parse(v); } catch { return fallback; }
  },
  set(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch { return false; }
  },
  remove(key) { try { localStorage.removeItem(key); } catch { /* 무시 */ } },
};

// 알림(화면 아래 잠깐)
let toastEl = null, toastTimer = 0;
export function toast(message, kind = 'info') {
  if (!toastEl) {
    toastEl = h('div', { class: 'toast', role: 'status', 'aria-live': 'polite' });
    document.body.append(toastEl);
  }
  toastEl.textContent = message;
  toastEl.dataset.kind = kind;
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('show'), 3200);
}

export async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch {
    const ta = h('textarea', { class: 'sr-only', 'aria-hidden': 'true' });
    ta.value = text; document.body.append(ta); ta.select();
    let ok = false; try { ok = document.execCommand('copy'); } catch { ok = false; }
    ta.remove(); return ok;
  }
}
