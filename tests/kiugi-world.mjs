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
export const syl = (i) => String.fromCharCode(0xac00 + i); // 한글 완성 글자 하나(가, 각, 갂 …)
export const SEASON = { id: 's1', name: '할로윈', endsAt: '2026-11-30T14:59:59.000Z' };
export const LOOK = { gender: 'f', hair: 'bob', hairColor: 'brown', skin: 's2', eyes: 'round', nose: 'dot', mouth: 'smile' };
// 사람 한 줄(아이디 = 앞 부분 + "#" + 캐릭터 이름)
export const PERSON = (base, love, extra = {}, name = '먼치') => ({ id: base + '#' + name, level: 1 + Math.min(9, Math.floor(love / 100)), love, worn: { head: 'cat-ears' }, ...extra });
export const PAYLOAD = (people = [PERSON('밤톨', 50), PERSON('사탕요정', 300), PERSON('달무리', 120)], { name = '먼치', season = SEASON, ...rest } = {}) =>
  ({ enabled: true, v: 2, at: T0, paused: false, season, character: { name, ...LOOK }, people, ...rest });

const PAGE_COLUMNS = ['slug', 'device_id', 'updated', 'name', 'season', 'character', 'main', 'people'];
const MAIN_COLUMNS = ['slug', 'device_id', 'updated', 'name', 'season', 'character', 'count', 'main', 'summary'];
const EMPTY = () => ({ updated: null, name: '', season: null, character: null, top: [], people: [], count: 0, summary: {} });
const pick = (p, cols) => (p ? structuredClone(Object.fromEntries(cols.map((c) => [c, p[c]]))) : null);

// 보스전 보기 표 kg_fights(supabase/migrations/20261118_kg_fights.sql)의 목록 칸 — index.ts FIGHT_LIST 와 같은 것
const FIGHT_LIST_COLUMNS = ['id', 'device_id', 'slug', 'phase', 'joined', 'boss', 'appear_at', 'join_until', 'start_at', 'end_at', 'expires'];

export function memoryStore(clock) {
  const s = { pages: new Map(), devices: new Map(), members: new Map(), nonces: new Set(), hits: new Map(), hearts: new Map(), votes: new Map(), calls: [], nextSave: null, nextRelease: null, snaps: new Map(), fights: new Map(), beforeFightUpdate: null };
  const byNameKey = (key) => [...s.pages.values()].find((p) => p.name_key === key) || null;
  const fightOf = (device, liveKey, k) => [...s.fights.values()].find((f) => f.device_id === device && f.live_key === liveKey && f.k === k) || null;
  return Object.assign(s, {
    // ---- 보스전 보기(kg_fights — index.ts 와 같은 약속) ----
    fight: async (device, liveKey, k) => structuredClone(fightOf(device, liveKey, k)),
    fightById: async (id) => structuredClone(s.fights.get(id) || null),
    // 새 줄: 같은 (기기, 방송 열쇠, 칸)이나 같은 id 가 있으면 'exists'
    insertFight: async (row) => {
      if (s.fights.has(row.id) || fightOf(row.device_id, row.live_key, row.k)) return 'exists';
      s.fights.set(row.id, structuredClone(row)); return 'ok';
    },
    // 바꾸기: 본 그대로(phase·updated)일 때만 → true | false(그사이 바뀜). 시험에서 "그사이 다른 요청이 바꿈"을 흉내 낼 때는 beforeFightUpdate 에 함수를 넣어 둔다(한 번 불림)
    updateFight: async (id, expect, patch) => {
      if (typeof s.beforeFightUpdate === 'function') { const f = s.beforeFightUpdate; s.beforeFightUpdate = null; f(); }
      const row = s.fights.get(id);
      if (!row || row.phase !== expect.phase || row.updated !== expect.updated) return false;
      const next = { ...row, ...structuredClone(patch) };
      s.fights.delete(id); s.fights.set(next.id, next); return true;
    },
    // 목록: expires 전이고 · 싸우는 중(끝이 아직) 또는 모집 중(마감이 joinFrom 뒤 — handler 가 now − 90초를 준다), 나온 때 최근 순 100개
    liveFights: async (now, joinFrom, slug = null) => [...s.fights.values()]
      .filter((f) => (!slug || f.slug === slug) && f.expires > now && ((f.phase === 'fight' && f.end_at >= now) || (f.phase === 'join' && f.join_until >= joinFrom)))
      .sort((a, b) => b.appear_at - a.appear_at).slice(0, 100).map((f) => pick(f, FIGHT_LIST_COLUMNS)),
    cleanFights: async (now) => { for (const [id, f] of s.fights) if (f.expires < now) s.fights.delete(id); s.calls.push('cleanFights'); },
    pagesOf: async (slugs) => [...s.pages.values()].filter((p) => slugs.includes(p.slug)).map((p) => pick(p, ['slug', 'device_id', 'updated', 'name', 'main'])),
    ipSalt: async () => 'salt',
    hit: async (key, seconds, max) => { const k = key + ':' + Math.floor(clock.now / 1000 / seconds); const n = (s.hits.get(k) || 0) + 1; s.hits.set(k, n); return n <= max; },
    nonce: async (id) => { if (s.nonces.has(id)) return false; s.nonces.add(id); return true; },
    device: async (id) => s.devices.get(id) || null,
    devicesOf: async (ids) => Object.fromEntries(ids.filter((id) => s.devices.has(id)).map((id) => [id, s.devices.get(id)])),
    pageByDevice: async (device) => { for (const p of s.pages.values()) if (p.device_id === device) return { slug: p.slug, updated: p.updated }; return null; },
    memberDevices: async (ids) => ids.filter((id) => s.members.has(id)).map((id) => ({ device: id, ...s.members.get(id) })),
    movePage: async (slug, { from, to }) => { const p = s.pages.get(slug); if (!p || p.device_id !== from) return false; p.device_id = to; s.calls.push('move'); return true; },
    nameOwner: async (key) => { const p = byNameKey(key); return p ? { slug: p.slug, device_id: p.device_id, updated: p.updated, seen: p.seen } : null; },
    // 캐릭터 이름 넘겨받기: 이름 열쇠·updated 가 본 그대로일 때만(index.ts 와 같은 약속). 시험에서 "그사이 다시 올림" 을 흉내 낼 때는 nextRelease 에 false 를 넣어 둔다
    releaseName: async (slug, key, updated) => {
      if (s.nextRelease !== null) { const r = s.nextRelease; s.nextRelease = null; return r; }
      const p = s.pages.get(slug);
      if (!p || p.name_key !== key || p.updated !== updated) return false;
      Object.assign(p, EMPTY(), { name_key: null });
      for (const [k, h] of s.hearts) if (h.slug === slug) s.hearts.delete(k);
      s.calls.push('release'); return true;
    },
    createPage: async (row) => {
      if ([...s.pages.values()].some((p) => p.device_id === row.device_id)) return 'device';
      if (s.pages.has(row.slug)) return 'slug';
      s.pages.set(row.slug, { ...row, ...EMPTY(), name_key: null, main: true, seen: row.created }); return 'ok';
    },
    saveSnapshot: async (slug, snap, now) => {
      // 시험에서 "동시에 같은 이름" 을 흉내 낼 때: nextSave 에 'name' 을 넣어 둔다
      if (s.nextSave) { const r = s.nextSave; s.nextSave = null; return r; }
      const other = byNameKey(snap.nameKey);
      if (other && other.slug !== slug) return 'name';
      Object.assign(s.pages.get(slug), structuredClone({ updated: now, seen: now, name: snap.name, name_key: snap.nameKey, main: snap.main, season: snap.season, character: snap.character, top: snap.top, people: snap.people, count: snap.count, summary: snap.summary }));
      s.calls.push('save'); return 'ok';
    },
    clearSnapshot: async (slug, now) => { Object.assign(s.pages.get(slug), EMPTY(), { seen: now }); s.calls.push('clear'); },
    publicPage: async (slug) => pick(s.pages.get(slug), ['slug', 'device_id', 'updated', 'name', 'season', 'character', 'top', 'count', 'main']),
    people: async (slug) => pick(s.pages.get(slug), PAGE_COLUMNS),
    pageByNameKey: async (key) => pick(byNameKey(key), PAGE_COLUMNS),
    mainPages: async (withPeople) => [...s.pages.values()].filter((p) => p.main && p.updated !== null).map((p) => pick(p, withPeople ? [...MAIN_COLUMNS, 'people'] : MAIN_COLUMNS)),
    heartRows: async (slugs) => [...s.hearts.values()].filter((h) => slugs.includes(h.slug) && h.hearts > 0).map((h) => ({ ...h })),
    topHearts: async (limit) => [...s.hearts.values()].filter((h) => h.hearts > 0).sort((a, b) => b.hearts - a.hearts || b.updated - a.updated).slice(0, limit).map((h) => ({ ...h })),
    // 7칸 kg_heart 와 같은 약속(supabase/migrations/20261020_kiugi_heart_ip.sql): 투표 열쇠가 처음이고, 주소 칸 열쇠(slots) 중 빈 것을 하나 차지해야 +1
    heart: async (vote, expires, slug, season, pid, now, slots = []) => {
      const key = `${slug}|${season}|${pid}`;
      const already = () => ({ hearts: s.hearts.get(key)?.hearts || 0, already: true });
      if (s.votes.has(vote)) return already();
      if (slots.length) {
        const free = slots.find((k) => !s.votes.has(k));
        if (!free) return already();
        s.votes.set(free, expires);
      }
      s.votes.set(vote, expires);
      const h = s.hearts.get(key) || { slug, season, pid, hearts: 0, updated: 0 };
      h.hearts++; h.updated = now; s.hearts.set(key, h);
      return { hearts: h.hearts, already: false };
    },
    cleanVotes: async (now) => { for (const [k, e] of s.votes) if (e < now) s.votes.delete(k); },
    pruneHearts: async (slug, season, keep) => { for (const [k, h] of s.hearts) if (h.slug === slug && (h.season !== season || !keep.has(h.pid))) s.hearts.delete(k); },
    expire: async (before) => {
      for (const p of s.pages.values()) {
        if (!(p.seen < before) || (p.updated === null && p.name_key === null)) continue;
        Object.assign(p, EMPTY(), { name_key: null });
        for (const [k, h] of s.hearts) if (h.slug === p.slug) s.hearts.delete(k);
      }
    },
    cleanNonces: async () => {},
    // 미리 만든 답(공개 저장소 kg-snap 흉내): 경로 → 받은 JSON
    putSnap: async (path, text) => { s.snaps.set(path, JSON.parse(text)); }
  });
}
// 나중에 하는 일(later — 미리 만든 답 올리기)이 끝나게 잠깐 기다린다
export const settle = () => new Promise((r) => setTimeout(r, 5));

// 시험 세계: 시계·store·handler. cacheMs 0(메인·전체 찾기 목록을 기억하지 않음), fightCacheMs 0(보스전 목록·한 판 답도 기억하지 않음 — 실제 서버는 3초), chance 0.5(가끔 하는 정리는 안 함)
//  v2Until: 시즌 1 올리기(v2)를 받는 마지막 때 — 시즌 1 시험은 시계를 두 달 넘게 넘기며 v2 로 올려서 기본은 끝 없음(Infinity).
//   시즌 2 시험(kiugi-s2.test.mjs)은 실제 서버와 같은 때(lib.ts S2_START = 2026-12-01 0시 한국)를 넣는다.
export function world({ chance = () => 0.5, cacheMs = 0, fightCacheMs = 0, v2Until = Infinity, now = T0 } = {}) {
  const clock = { now }, store = memoryStore(clock);
  let seed = 1;
  const handle = createHandler(store, { now: () => clock.now, chance, site: SITE, cacheMs, fightCacheMs, v2Until, random: (n) => Uint8Array.from({ length: n }, () => (seed = (seed * 1103515245 + 12345) % 2147483648) % 256) });
  const post = (body, headers = {}, path = 'app') => handle(new Request(BASE + path, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) }));
  const get = (path, ip = '1.1.1.1') => handle(new Request(BASE + path, { headers: { 'cf-connecting-ip': ip } }));
  // 승인된 기기 하나 만들고 올리기(1분에 2번 한도를 피하려고 시계를 61초 넘긴다)
  const approve = (key = deviceKey()) => { store.devices.set(key.id, { state: 'approved', review: false }); return key; };
  const upload = async (key, payload) => { clock.now += 61000; return body(await post(signed(key, payload, { at: clock.now }))); };
  const heart = (slug, id, token, ip = '1.1.1.1') => handle(new Request(BASE + 'heart', { method: 'POST', headers: { 'content-type': 'application/json', 'cf-connecting-ip': ip }, body: JSON.stringify({ slug, id, token }) }));
  return { store, clock, handle, post, get, approve, upload, heart };
}
export const body = async (r) => ({ status: r.status, json: await r.json(), headers: r.headers });
export const TOKEN = (n = 0) => ('t' + String(n)).padEnd(32, 'A');
