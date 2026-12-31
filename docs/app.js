// 시작점: 주소를 읽고 화면을 그린다(history.pushState 방식, 새로고침 없이 이동).
// 화면은 시즌 3 현황 하나(views/season3.js) — 첫 화면과 /season3 이 같다.
// 지난 주소(시즌 2 지도·도감·보스전·아이디 찾기, 시즌 1 k/…·items, 예전 팬페이지 p/…·studio·app)는 알림 없이 첫 화면으로 바꾼다(주소창도).
// 정말 없는 주소만 첫 화면으로 바꾸고 한 줄 알린다.
import { computeBase, parseRoute, buildPath } from './lib/route.js';
import { syncClock } from './lib/clock.js';

// 서버 시각에 맞춘 시계(lib/clock.js — 시즌 3 시작·마감 글): 화면 그리기와 따로 묻는다(기다리지 않음). 이 창에서 물은 적이 있으면 묻지 않고 그 차이를 바로 쓴다.
const session = (() => { try { return window.sessionStorage; } catch { return null; } })();
syncClock({ url: new URL('./notice.json', import.meta.url).href, session }).catch(() => {});

const BASE = computeBase(new URL(import.meta.url).pathname);
const root = document.getElementById('app');

const app = {
  base: BASE,
  onLeave: null,
  link: (route) => buildPath(BASE, route),
  navigate(href, { replace = false } = {}) {
    if (replace) history.replaceState(null, '', href); else history.pushState(null, '', href);
    render({ scroll: true });
  },
};

// 없는 주소는 잠깐 알림(toast). 지난 주소(old)는 알리지 않는다.
const MOVED = {
  notfound: '찾는 페이지가 없어서 첫 화면으로 왔어요.',
};

let token = 0, lastPath = location.pathname + location.search;
async function render({ scroll = false } = {}) {
  const my = ++token;
  // 떠나는 화면이 맡긴 뒷정리
  const leave = app.onLeave; app.onLeave = null;
  try { leave?.(); } catch (e) { console.error(e); }
  const route = parseRoute(location.pathname, BASE, location.search);
  if (route.name === 'old' || route.name === 'notfound') {
    history.replaceState(null, '', app.link({ name: 'front' }));
    if (route.name === 'notfound') import('./lib/dom.js').then(({ toast }) => toast(MOVED.notfound)).catch(() => {});
  }
  lastPath = location.pathname + location.search;
  document.body.dataset.route = 'season3';
  try {
    const { renderSeason3 } = await import('./views/season3.js');
    if (my === token) renderSeason3(root, app);
  } catch (e) {
    console.error(e);
    root.replaceChildren(Object.assign(document.createElement('p'), { className: 'boot-error', textContent: '화면을 여는 중에 문제가 생겼어요. 새로고침해 주세요.' }));
  }
  if (scroll || location.hash) {
    if (location.hash && location.hash.length > 1) document.getElementById(decodeURIComponent(location.hash.slice(1)))?.scrollIntoView();
    else window.scrollTo(0, 0);
    document.getElementById('main')?.focus?.({ preventScroll: true });
  }
}

// 사이트 안 링크 가로채기
document.addEventListener('click', (e) => {
  const a = e.target.closest?.('a[data-link]');
  if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || a.target === '_blank') return;
  const url = new URL(a.href, location.href);
  if (url.origin !== location.origin) return;
  e.preventDefault();
  if (url.pathname === location.pathname && url.hash) {
    history.replaceState(null, '', url.pathname + location.search + url.hash);
    const target = document.getElementById(decodeURIComponent(url.hash.slice(1)));
    target?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    return;
  }
  app.navigate(url.pathname + url.search + url.hash);
});

// 같은 페이지 안 이동(#…)은 다시 그리지 않는다
window.addEventListener('popstate', () => { if (location.pathname + location.search === lastPath) return; render(); });

render();
