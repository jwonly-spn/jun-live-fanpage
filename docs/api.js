// 서버와 이야기하기 — 키우기.com 시즌 3 현황. 로그인 없음. 읽기만 한다.
//  · 미리 만든 현황 파일(공개 저장소 kg-snap/season3.json)을 먼저 읽고, 1분 넘게 안 바뀐 파일이면 DJ 키우기 서버(kiugi 함수) GET season3 에 묻는다.
// 이 PC 미리 보기(localhost)에서는 진짜 서버에 묻지 않는다(현황 대신 오류 상자).
export const API_KEY = 'sb_publishable_45cIqG4dGLSlev-rmNiVDg_uG8szVzD';
export const KIUGI_BASE = 'https://aksegkhhugqvvaidgvro.supabase.co/functions/v1/kiugi/';
import { siteNow } from './lib/clock.js';
export const S3_URL = 'https://aksegkhhugqvvaidgvro.supabase.co/storage/v1/object/public/kg-snap/season3.json';

const LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]'];
export function isDemo() {
  if (typeof location === 'undefined') return false;
  const local = LOCAL_HOSTS.includes(location.hostname);
  try { if (!local) sessionStorage.removeItem('fp_demo'); } catch { /* 무시 */ }
  return local && new URLSearchParams(location.search).get('demo') !== '0';
}

export class ApiError extends Error {
  constructor(message, status) { super(message); this.status = status; }
}
const STATUS_MESSAGE = {
  400: '입력한 내용을 다시 확인해 주세요.',
  404: '찾을 수 없어요.',
  429: '잠시 뒤에 다시 해 주세요.',
  503: '서버가 잠시 쉬고 있어요. 조금 뒤에 다시 해 주세요.',
};

function qs(query) {
  const u = new URLSearchParams();
  for (const [k, v] of Object.entries(query || {})) if (v !== undefined && v !== null && v !== '') u.set(k, String(v));
  const s = u.toString();
  return s ? '?' + s : '';
}
// 읽기(GET)는 머리글 없이 공개 키를 주소 쿼리(?apikey=)로 보낸다 — 브라우저가 미리 묻기(OPTIONS)를 따로 보내지 않게(2026-10-20부터 그대로)
async function request(path, query, { timeout = 20000, fetchImpl = (u, o) => fetch(u, o) } = {}) {
  let status, json;
  if (isDemo()) ({ status, json } = { status: 404, json: { error: '찾을 수 없어요.' } });
  else {
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), timeout);
    let res;
    try { res = await fetchImpl(KIUGI_BASE + path + qs({ ...query, apikey: API_KEY }), { signal: ctl.signal, cache: 'no-store' }); }
    catch (e) { throw new ApiError(e?.name === 'AbortError' ? '응답이 늦어요. 잠시 뒤에 다시 해 주세요.' : '인터넷 연결을 확인해 주세요.', 0); }
    finally { clearTimeout(timer); }
    status = res.status;
    try { json = await res.json(); } catch { json = null; }
  }
  if (status < 200 || status >= 300) throw new ApiError(json && typeof json.error === 'string' && json.error ? json.error : STATUS_MESSAGE[status] || '문제가 생겼어요. 잠시 뒤에 다시 해 주세요.', status);
  return json || {};
}

export const kiugiApi = {
  // 시즌3 현황: 미리 만든 파일을 먼저 읽고, 1분 넘게 안 바뀐 파일이면 서버에 묻는다(그때 서버가 밀린 마감도 진행한다).
  season3: async ({ fetchImpl = (u, o) => fetch(u, o), now = siteNow() } = {}) => {
    if (!isDemo()) {
      try {
        const r = await fetchImpl(S3_URL, { signal: AbortSignal.timeout(5000) });
        const board = r.ok ? await r.json() : null;
        if (board && (board.final || now - board.snapAt < 60e3)) return board;
      } catch { /* 서버에 묻기 */ }
    }
    return request('season3', {}, { timeout: 8000, fetchImpl });
  },
};
