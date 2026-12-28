// 맞춘 시계(2026-11-21): 방문자 기기 시계가 틀려도 시즌 2 첫 화면의 "남은 날"·"끝났어요" 글이 맞게 — 서버 시각과의 차이(밀리초)를 더한 지금.
//  서버 시각 = 이 사이트 서버가 답에 실어 주는 Date 머리글(notice.json 을 HEAD 로 한 번, 기억해 둔 답은 쓰지 않음 — 키우기 서버 함수를 깨우지 않는다).
//  시작점(app.js)이 화면을 그리는 것과 따로(기다리지 않고) syncClock 으로 묻는다. 물은 차이는 이 창 저장소(kg_s2_skew)에 적어 두고 이 창에서는 다시 묻지 않는다.
//  서버에 못 닿으면(2.5초 안에 답이 없거나 머리글이 없으면) 0 — 기기 시계 그대로.
//  (2026-12-01 예고를 걷어내며: 예전 날짜 갈래 lib/launch.js 의 askClock · parseServerDate 를 여기로 옮겼다.)
//  DOM 없이 동작(fetch·저장소·시계를 넘겨받는다 — 노드 시험).
let skew = 0;
export const SKEW_KEY = 'kg_s2_skew';
export const CLOCK_FILE = 'notice.json', CLOCK_TIMEOUT_MS = 2500;
export function setSkew(ms) { const n = Number(ms); skew = Number.isFinite(n) ? n : 0; return skew; }
export const siteNow = () => Date.now() + skew;
// 시즌 3 시작(앱 · 게임 서버와 같은 때). 키우기.com 첫 화면도 이때 저절로 시즌 3 현황으로 바뀐다.
export const S3_START = Date.parse('2027-01-01T00:00:00+09:00');

const get = (storage, key) => { try { return storage?.getItem?.(key) ?? null; } catch { return null; } };
const set = (storage, key, value) => { try { storage?.setItem?.(key, value); } catch { /* 막힌 저장소: 이번에만 */ } };

// Date 머리글 → 서버의 지금(밀리초). 머리글은 초 단위로 잘려 오므로 0.5초를 더해 가운데로 본다. 못 읽으면 null.
export function parseServerDate(value) {
  const t = Date.parse(String(value ?? ''));
  return Number.isFinite(t) ? t + 500 : null;
}

// 서버 시각 묻기 → { offset(서버 − 기기, 밀리초), source: 'server' | 'local' }
export async function askClock({ fetchFn = globalThis.fetch, url, now = Date.now, timeoutMs = CLOCK_TIMEOUT_MS } = {}) {
  const local = { offset: 0, source: 'local' };
  if (typeof fetchFn !== 'function' || !url) return local;
  let timer = null;
  try {
    const ctl = typeof AbortController === 'function' ? new AbortController() : null;
    const sent = now();
    const late = new Promise((_, no) => { timer = setTimeout(() => { ctl?.abort(); no(new Error('늦음')); }, timeoutMs); });
    const res = await Promise.race([fetchFn(url, { method: 'HEAD', cache: 'no-store', signal: ctl?.signal }), late]);
    const got = now(), server = parseServerDate(res?.headers?.get?.('date'));
    if (server === null) return local;
    return { offset: Math.round(server - (sent + got) / 2), source: 'server' };
  } catch { return local; } finally { clearTimeout(timer); }
}

// 시계 맞추기 → { offset, source: 'remembered' | 'server' | 'local' }
//  이 창에서 물은 적이 있으면(session 저장소의 kg_s2_skew) 묻지 않고 그 차이를 쓴다. 없으면 서버에 묻고, 서버가 답했을 때만 적어 둔다
//  (오래 남는 localStorage 에는 적지 않는다 — 나중에 기기 시계를 고치면 틀린 값이 된다).
export async function syncClock({ fetchFn, url, now = Date.now, session = null, timeoutMs } = {}) {
  const kept = get(session, SKEW_KEY), n = kept === null || kept === '' ? NaN : Number(kept);
  if (Number.isFinite(n)) return { offset: setSkew(n), source: 'remembered' };
  const clock = await askClock({ fetchFn, url, now, timeoutMs });
  if (clock.source === 'server') { setSkew(clock.offset); set(session, SKEW_KEY, String(clock.offset)); }
  return clock;
}
