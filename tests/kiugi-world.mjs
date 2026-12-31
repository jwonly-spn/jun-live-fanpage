// DJ 키우기 서버 시험 도우미(시험 파일이 아님): 먼치킨과 같은 서명, 메모리 store(index.ts 의 Supabase store 와 같은 약속), 요청 보내기.
// 실제 서버·스푼에 닿지 않는다. 이름은 모두 지어낸 것.
import crypto from 'node:crypto';
import { createHandler } from '../supabase/functions/kiugi/handler.ts';

export const SITE = 'https://xn--ok0bp87bn6g.com/';
export const BASE = 'https://x.supabase.co/functions/v1/kiugi/';
export const T0 = Date.parse('2026-10-20T12:00:00Z');

export function deviceKey() {
  const { privateKey, publicKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const spki = publicKey.export({ type: 'spki', format: 'der' });
  return { privateKey, publicKey: spki.toString('base64url'), id: crypto.createHash('sha256').update(spki).digest('hex') };
}
// 먼치킨(app/desktop/kiugi-fanpage.cjs)과 같은 서명
export function signed(key, payload, { at = T0, nonce = crypto.randomBytes(24).toString('base64url'), action = 'upload' } = {}) {
  const body = { action, payload, publicKey: key.publicKey, timestamp: at, nonce };
  const digest = crypto.createHash('sha256').update(JSON.stringify(payload)).digest('hex');
  body.signature = crypto.sign('sha256', Buffer.from(`JUN-LIVE-KIUGI/1\n${action}\n${at}\n${nonce}\n${key.publicKey}\n${digest}`), { key: key.privateKey, dsaEncoding: 'ieee-p1363' }).toString('base64url');
  return body;
}

// 메모리 store: 쓰기(hit · nonce · putSnap)는 writes 에 이름을 남긴다 — "아무것도 쓰지 않는다"를 시험이 볼 수 있게.
//  pages: 끝난 시즌 2 의 키우기 페이지(kg_pages) 흉내 — 서버는 읽기만 한다(pageByDevice).
export function memoryStore(clock) {
  const s = { pages: new Map(), devices: new Map(), members: new Map(), nonces: new Set(), hits: new Map(), snaps: new Map(), writes: [], reads: [] };
  return Object.assign(s, {
    ipSalt: async () => 'salt',
    hit: async (key, seconds, max) => { s.writes.push('hit'); const k = key + ':' + Math.floor(clock.now / 1000 / seconds); const n = (s.hits.get(k) || 0) + 1; s.hits.set(k, n); return n <= max; },
    nonce: async (id) => { s.writes.push('nonce'); if (s.nonces.has(id)) return false; s.nonces.add(id); return true; },
    device: async (id) => { s.reads.push('device'); return s.devices.get(id) || null; },
    pageByDevice: async (device) => { s.reads.push('pageByDevice'); for (const p of s.pages.values()) if (p.device_id === device) return { slug: p.slug, updated: p.updated }; return null; },
    memberDevices: async (ids) => ids.filter((id) => s.members.has(id)).map((id) => ({ device: id, ...s.members.get(id) })),
    // 미리 만든 답(공개 저장소 kg-snap 흉내): 경로 → 받은 JSON
    putSnap: async (path, text) => { s.writes.push('putSnap'); s.snaps.set(path, JSON.parse(text)); }
  });
}
// 나중에 하는 일(later — 미리 만든 답 올리기)이 끝나게 잠깐 기다린다
export const settle = () => new Promise((r) => setTimeout(r, 5));

// 시험 세계: 시계·store·handler. cacheMs 0(현황 답을 기억하지 않음)
export function world({ cacheMs = 0, now = T0 } = {}) {
  const clock = { now }, store = memoryStore(clock);
  const handle = createHandler(store, { now: () => clock.now, site: SITE, cacheMs });
  const post = (body, headers = {}, path = 'app') => handle(new Request(BASE + path, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) }));
  const get = (path, ip = '1.1.1.1') => handle(new Request(BASE + path, { headers: { 'cf-connecting-ip': ip } }));
  const approve = (key = deviceKey()) => { store.devices.set(key.id, { state: 'approved', review: false }); return key; };
  return { store, clock, handle, post, get, approve };
}
export const body = async (r) => ({ status: r.status, json: await r.json(), headers: r.headers });
