// 화면 공통 조각: 사이트 이름, 맨 위(공지 · 비공식 한 줄 · 머리줄), 바닥글, 사이트 안 링크.
// 모양은 styles.css. style 속성은 쓰지 않는다(보안 규칙).
import { siteNow } from '../lib/clock.js';
import { h, icon, lines } from '../lib/dom.js';

// 사이트 이름(2026-10-08 사용자: "스푼 DJ 키우기" + 맨 위·아래에 비공식 표시)
export const BRAND = '스푼 DJ 키우기';
export const UNOFFICIAL = '스푼 공식 서비스가 아니에요';
export const DISCLAIMER = '스푼 DJ 키우기는 먼치킨을 쓰는 DJ 방송들의 드래곤볼 순위와 청취자가 남긴 소원을 모아 보는 비공식 팬 사이트예요. 스푼(Spoon)이 만든 서비스가 아니고, 스푼과 제휴 관계도 아니에요.';

// 사이트 안 링크(app.js가 가로채서 새로고침 없이 이동)
export function ilink(href, props, ...children) {
  return h('a', { ...props, href, 'data-link': '' }, ...children);
}

// 공지(2026-10-18 사용자 "키우기 페이지 제일 상단에 공지 쓸 수 있도록"): docs/notice.json 을 고쳐 올리면 모든 화면 맨 위에 한 줄로 나온다.
//  {id, text, from?, until} — 글이 비었거나 from(ISO 시각) 전이거나 until 이 지나면 안 보인다(from 은 2026-11-15 더함 — 미리 올려 두는 시즌 시작 공지).
//  ×로 닫으면 이 브라우저에서는 그 공지(id)를 다시 안 보인다.
//  GitHub Pages 가 파일을 10분쯤 기억하므로 1분마다 다른 주소(?t=)로 받는다. 글은 글자로만 넣는다(HTML 아님). 한 화면 묶음에서 한 번만 받는다.
export const NOTICE_FILE = 'notice.json', NOTICE_CLOSED = 'kg_notice_closed', NOTICE_MAX = 140;
export function parseNotice(j, now = Date.now()) {
  if (!j || typeof j !== 'object' || typeof j.text !== 'string') return null;
  const text = j.text.replace(/\s+/g, ' ').trim().slice(0, NOTICE_MAX);
  if (!text) return null;
  const until = typeof j.until === 'string' ? Date.parse(j.until) : NaN;
  if (Number.isFinite(until) && now > until) return null;
  const from = typeof j.from === 'string' ? Date.parse(j.from) : NaN;
  if (Number.isFinite(from) && now < from) return null;
  return { id: typeof j.id === 'string' && j.id.trim() ? j.id.trim().slice(0, 40) : text, text };
}
let noticeJob = null;
function loadNotice(base) {
  if (!noticeJob) noticeJob = fetch(`${base}${NOTICE_FILE}?t=${Math.floor(Date.now() / 60000)}`, { cache: 'no-store' })
    .then((r) => (r.ok ? r.json() : null)).then((j) => parseNotice(j)).catch(() => null);
  return noticeJob;
}
function noticeBar(app) {
  const host = h('div', { class: 'kg-topnote', role: 'status', hidden: true });
  if (typeof fetch !== 'function') return host;
  loadNotice(app.base || '/').then((n) => {
    let closed = null;
    try { closed = window.localStorage.getItem(NOTICE_CLOSED); } catch { closed = null; }
    if (!n || closed === n.id) return;
    host.replaceChildren(
      h('div', { class: 'kg-topnote-in' },
        h('span', { class: 'kg-topnote-tag' }, '공지'),
        h('p', { class: 'kg-topnote-text' }, n.text),
        h('button', { type: 'button', class: 'kg-topnote-x', 'aria-label': '공지 닫기', onclick: () => {
          try { window.localStorage.setItem(NOTICE_CLOSED, n.id); } catch { /* 이번 창에서만 */ }
          host.hidden = true;
        } }, icon('close', { size: 16 }))));
    host.hidden = false;
  });
  return host;
}

// 맨 위: 공지(있을 때만) + 비공식 한 줄 + 머리줄(로고 · 시즌 3 현황). 머리줄(header)은 늘 마지막 — 다시 그릴 때는 nightTop(…).at(-1)
export function nightTop(app) {
  const route = typeof document !== 'undefined' ? document.body?.dataset?.route : '';
  const front = app.link({ name: 'front' });
  return [
    noticeBar(app),
    h('p', { class: 'kg-unofficial' }, UNOFFICIAL),
    h('header', { class: 'fp-top' },
      h('div', { class: 'fp-top-in' },
        ilink(front, { class: 'fp-brand', 'aria-label': `${BRAND} 처음으로` },
          h('span', { class: 'fp-logo', 'aria-hidden': 'true' }, icon('flag', { size: 17 })),
          h('span', { class: 'fp-brand-name' }, BRAND),
          h('span', { class: 'fp-short-name', 'aria-hidden': 'true' }, '키우기')),
        h('nav', { class: 'fp-actions', 'aria-label': '바로 가기' },
          ilink(app.link({ name: 'season3' }), { class: 'fp-nav fp-season3', 'aria-current': route === 'season3' ? 'page' : null }, siteNow() >= Date.parse('2027-01-01T00:00:00+09:00') ? '시즌3 현황' : '시즌3 예고')))),
  ];
}

// 바닥글: 사이트 이름 · 그 페이지의 안내 줄 · 비공식 안내
export function siteFoot(app, ...notes) {
  return h('footer', { class: 'fp-foot' },
    h('div', { class: 'fp-foot-in' },
      h('div', { class: 'fp-foot-top' },
        ilink(app.link({ name: 'front' }), { class: 'fp-foot-brand' }, h('span', { class: 'fp-logo small', 'aria-hidden': 'true' }, icon('flag', { size: 14 })), BRAND)),
      ...notes.filter(Boolean).map((t) => lines(h('p', { class: 'fp-foot-note' }, t))),
      lines(h('p', { class: 'fp-foot-legal' }, DISCLAIMER))));
}
