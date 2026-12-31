// 주소 해석 — BASE(예: /jun-live-fanpage/)를 떼고 경로를 나눈다. DOM 없이 동작.
// 화면은 시즌 3 현황 하나다: 첫 화면(front)과 /season3 이 같은 화면.
// 지난 주소는 'old' → app.js 가 알림 없이 첫 화면으로 바꾼다(주소창도 첫 화면 주소로):
//  시즌 2(지도 map · 몬스터 도감 dex · 보스전 boss, boss/<판 번호>, b/<DJ 주소> · 아이디 찾기 ?id=),
//  시즌 1(캐릭터·DJ 페이지 k/…, 옷 도감 items), 예전 팬페이지(p/…, studio, app).
// 그 밖의 없는 주소는 'notfound' → 첫 화면으로 바꾸고 한 줄 알린다.

export function computeBase(scriptPath) {
  const p = String(scriptPath || '/');
  const i = p.lastIndexOf('/');
  return i >= 0 ? p.slice(0, i + 1) : '/';
}

export function stripBase(pathname, base) {
  let p = String(pathname || '/');
  const b = String(base || '/');
  if (b !== '/' && (p === b.slice(0, -1) || p.startsWith(b))) p = p.slice(b.length - 1);
  return p.replace(/^\/+/, '').replace(/\/+$/, '');
}

const OLD = new Set(['map', 'dex', 'boss', 'b', 'k', 'items', 'p', 'studio', 'app']);

function decode(s) {
  try { return decodeURIComponent(s); } catch { return null; }
}
function hasId(search) {
  try { return new URLSearchParams(search || '').has('id'); } catch { return false; }
}

export function parseRoute(pathname, base = '/', search = '') {
  const rel = stripBase(pathname, base);
  // 첫 화면에 아이디 찾기(?id=)가 붙어 온 옛 링크도 지난 주소다(주소창에서 ?id= 를 뗀다)
  if (rel === '' || rel === 'index.html' || rel === '404.html') return { name: hasId(search) ? 'old' : 'front' };
  const parts = rel.split('/').map(decode);
  if (parts.some((x) => x === null)) return { name: 'notfound' };
  if (parts[0] === 'season3' && parts.length === 1) return { name: 'season3' };
  if (OLD.has(parts[0])) return { name: 'old' };
  return { name: 'notfound' };
}

export function buildPath(base, route) {
  const b = base.endsWith('/') ? base : base + '/';
  return route?.name === 'season3' ? `${b}season3` : b;
}
