// DJ 키우기 — 요청 처리(데이터베이스는 store 로 받는다: index.ts 가 Supabase 로, 노드 시험은 메모리로 넣는다).
// 길(모든 답에 CORS — 사이트가 부른다):
//  GET health · GET season3(시즌 3 현황) · POST app(먼치킨이 서명해 보냄 — action season3) · POST season3-admin(운영자)
// 끝난 시즌 2(2027-01-01 — 사용자 "이것도 없애 그냥 전부"): 아래 길은 데이터베이스를 읽지도 쓰지도 않고(한도·요청 번호 표에도 쓰지 않음) 정해 둔 답만 준다.
//  옛 판 먼치킨·옛 사이트 화면이 계속 보내도 500 을 내지 않고, 되풀이해 다시 보내지 않게 고른 답이다(아래 "끝난 시즌 2").
//  · POST app 의 action upload(키우기 페이지 올리기) · fight-appear·fight-join·fight·fight-land·fight-drop(보스전 보기 올리기)
//  · GET fights · GET fights/<id>(보스전 목록·보기) · GET page · find · person · home · search(키우기 페이지 읽기·찾기) · POST heart(하트)
import * as v from './lib.ts';
import { admin as s3Admin, season3, tick as s3Tick } from './season3-service.ts';
import { END, START } from './season3.ts';

// 사이트 주소(올리기 답의 url). 2026-10-20 ~ 11-08 은 임시로 http 였다(GitHub Pages 인증서가 "new" 에서 멈춤).
//  2026-11-08 키우기.com 을 Cloudflare 로 옮겨 https 가 열렸고(항상 HTTPS — http 는 https 로, 키우기.com 은 www 로 넘어간다) 2026-11-09 https 로 되돌림.
export const SITE = 'https://xn--ok0bp87bn6g.com/';
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Max-Age': '86400' };
// 시즌3 뽑기: 예측할 수 없는 0 이상 1 미만
const s3Fair = () => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32;
const json = (body: unknown, status = 200, cache = 'no-store') => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': cache, 'X-Content-Type-Options': 'nosniff' } });
// Cloudflare 가 넣는 cf-connecting-ip(사용자가 바꿀 수 없음) → 없으면 x-forwarded-for 첫 칸
const clientIp = (req: Request) => req.headers.get('cf-connecting-ip') || (req.headers.get('x-forwarded-for') || '').split(',')[0].trim();
const CLOSED = 'DJ가 지금은 키우기 페이지를 닫아 두었어요.';
const NO_PERSON = '이 아이디를 찾을 수 없어요. 이번 시즌 아이디가 맞는지 확인해 주세요.';
const FIGHT_GONE = '끝났거나 없는 보스전이에요.';
const FIGHT_OVER = '키우기 시즌 2가 끝나서 보스전 보기는 더 올리지 않아요.';
// 끝난 시즌 2 읽기 답은 5분 기억해도 된다(바뀌지 않는다)
const GONE_CACHE = 'public, max-age=300';

// store(모두 Promise):
//  ipSalt() → 주소 해시에 섞는 비밀 값 · hit(key, seconds, max) → 아직 한도 안이면 true · nonce(id, expires) → 처음 보는 요청 번호면 true
//  device(id) → {state, review} | null · pageByDevice(device) → {slug, updated} | null(읽기만 — 끝난 올리기의 답에 예전 주소를 그대로 주려고)
//  memberDevices(ids) → [{device, member, program}] (bj_member_devices — 시즌 3 이 쓴다)
//  s3Read · s3Write · s3Board · s3Due · s3Claim · s3Admin · s3SetBalls · s3Draw · adminHash(시즌 3 — season3-service.ts)
//  putSnap(path, text, seconds)(있으면) — 공개 저장소 kg-snap 에 미리 만든 답(season3.json)을 덮어쓴다
export function createHandler(store: Record<string, any>, opts: Record<string, any> = {}) {
  const now: () => number = opts.now || Date.now;
  const later: (p: Promise<unknown>) => void = opts.later || ((p: Promise<unknown>) => { p.catch((e) => console.error(e)); });
  const site: string = opts.site || SITE;
  // 시즌 3 현황 답은 이 함수 안에서 잠깐 기억해 둔다(보는 사람이 많아도 데이터베이스를 덜 부르게). 시험은 0 으로 끈다.
  const cacheMs: number = opts.cacheMs ?? 30000;
  const urlOf = (slug: string) => site + 'k/' + slug;
  const memo = new Map<string, { at: number; ttl: number; value: Promise<any> }>();
  function cached<T>(key: string, make: () => Promise<T>, ttl: number = cacheMs): Promise<T> {
    const t = now(), hit = memo.get(key);
    if (ttl > 0 && hit && t - hit.at < ttl) return hit.value;
    const value = make();
    if (ttl > 0) { memo.set(key, { at: t, ttl, value }); value.catch(() => memo.delete(key)); }
    return value;
  }

  async function ipHash(req: Request) { return (await v.sha256hex('ip:' + await store.ipSalt() + ':' + clientIp(req))).slice(0, 32); }
  async function limit(key: string, seconds: number, max: number, message = '요청이 많아요. 잠시 뒤에 다시 해 주세요.') {
    if (!await store.hit(key, seconds, max)) throw v.fail(429, message);
  }
  // 보는 사람 한도(주소 해시 → 횟수)를 데이터 읽기와 함께 묻는다(2026-10-18 "사이트 반응 빠르게": 예전에는 한도 → 페이지 → 하트를 차례로 물어 데이터베이스를 4~5번 오갔다)
  const limitBy = (req: Request, tag: string, max: number, message?: string) => (async () => limit(`kg:${tag}:${await ipHash(req)}`, 60, max, message))();

  // 미리 만든 답: 시즌 3 현황을 공개 저장소(kg-snap)에도 올려 둔다 — 사이트가 이 파일을 먼저 읽어 서버가 깨어나는 1~2초를 건너뛴다.
  //  store.putSnap(path, text) 이 있을 때만. 같은 파일은 이 함수 안에서 snapGapMs(기본 15초)에 한 번. 파일에는 답 그대로 + snapAt(만든 때).
  const snapGapMs: number = opts.snapGapMs ?? 15000;
  const snapAt = new Map<string, number>();
  function putSnap(path: string, body: Record<string, unknown>, force = false, seconds = 60) {
    if (typeof store.putSnap !== 'function') return;
    const t = now();
    if (!force && t - (snapAt.get(path) || 0) < snapGapMs) return;
    snapAt.set(path, t);
    later(Promise.resolve().then(() => store.putSnap(path, JSON.stringify({ ...body, snapAt: t }), seconds)));
  }
  // 시즌3 현황(이름·수량·소원만). 방송이 꺼진 방의 마감도 이때 대신 진행한다. 사이트는 미리 만든 파일을 먼저 읽는다.
  const s3Random = () => opts.seasonRandom ?? s3Fair;
  function refreshS3Snap() {
    if (typeof store.putSnap !== 'function' || now() - (snapAt.get('season3.json') || 0) < snapGapMs) return;
    later((async () => putSnap('season3.json', await store.s3Board(now(), END), false, 10))());
  }
  async function s3Operate(req: Request) {
    const given = req.headers.get('x-junlive-admin') || '';
    await limitBy(req, 's3:admin', 60);
    const stored = await store.adminHash(), actual = given.length >= 32 ? await v.sha256hex(given) : '';
    let diff = actual.length === 64 && typeof stored === 'string' && stored.length === 64 ? 0 : 1;
    for (let i = 0; i < 64; i++) diff |= (actual.charCodeAt(i) || 0) ^ (typeof stored === 'string' ? stored.charCodeAt(i) || 0 : 0);
    if (diff !== 0) throw v.fail(403, '관리자 키가 맞지 않아요.');
    const text = await req.text();
    if (text.length > 4096) throw v.fail(413, '요청이 너무 커요.');
    let b: any = null;
    try { b = JSON.parse(text); } catch { /* 아래 */ }
    if (!b || typeof b !== 'object') throw v.fail(400, '요청을 읽지 못했어요.');
    return json(await s3Admin(store, b, now(), s3Random()));
  }

  // 먼치킨이 서명해 보내는 요청(POST app): 몸통을 읽고 서명·기기 승인을 확인한 뒤 action 으로 나눈다 — season3 · 끝난 시즌 2(upload · fight-*)
  async function app(req: Request) {
    if (!req.headers.get('content-type')?.startsWith('application/json')) throw v.fail(415, 'JSON 요청이 필요해요.');
    const text = await req.text();
    if (text.length > v.MAX_BODY_CHARS) throw v.fail(413, '올릴 내용이 너무 커요.');
    let b: Record<string, any>;
    try { b = JSON.parse(text); } catch { throw v.fail(400, '요청을 읽지 못했어요.'); }
    const at = now();
    const device = await v.verify(b, at);
    // 승인 확인(읽기만)을 먼저: 아무 키나 새로 만들어 보내는 요청은 횟수·요청 번호 표에 아무것도 쓰지 못한다.
    const dev = await store.device(device);
    if (dev?.review) throw v.fail(403, '심사용 먼치킨은 키우기 페이지를 올리지 않아요.');
    if (dev?.state !== 'approved') throw v.fail(403, '먼치킨 사용 승인을 먼저 받아 주세요.');
    if (b.action === 'season3') {
      if (text.length > 4096) throw v.fail(413, '시즌3 요청이 너무 커요.');
      await limit(`kg:s3:${device}`, 60, 600, '잠시 뒤에 다시 참여해 주세요.');
      if (!await store.nonce('kg:' + device + ':' + b.nonce, at + v.NONCE_MS)) throw v.fail(409, '이미 처리한 요청이에요.');
      const out = await season3(store, device, b.payload, at, s3Random());
      later(s3Tick(store, at, s3Random()));
      refreshS3Snap();
      return json(out);
    }
    return b.action === 'upload' ? await closedUpload(b, device) : closedFight();
  }

  // ---- 끝난 시즌 2: 옛 판 먼치킨·옛 사이트 화면에 주는 정해 둔 답(데이터베이스에 쓰지 않는다 — 한도·요청 번호 표에도) ----
  // 키우기 페이지 올리기(action upload): 200 {ok:true, closed:true, …} — 아무것도 저장하지 않는다.
  //  옛 먼치킨(app/desktop/kiugi-fanpage.cjs)은 200 이 아니면 1분 → 30분 간격으로 끝없이 다시 보내고 화면에 오류를 남긴다.
  //  200 이어도 올리기(enabled 가 false 가 아님)에 주소(slug)가 없으면 실패로 보고 다시 보낸다 → 주소를 꼭 준다:
  //  그 기기의 예전 주소(pageByDevice — 읽기만)가 있으면 그것, 없거나 못 읽으면 기기 번호에서 만든 늘 같은 주소(저장하지 않는다 — k/<주소> 는 사이트가 첫 화면으로 보낸다).
  //  게임 기기(jl_game_device)는 묻지 않는다(그 DB 함수가 쓰기를 할 수 있어서) — 서명한 기기로만 예전 주소를 찾는다.
  //  끄기(enabled:false)는 예전 답과 같은 모양(주소가 있으면 그대로, 없으면 null). 보낸 사람 수(count)는 주지 않는다(옛 먼치킨이 견주지 않게).
  async function closedUpload(b: Record<string, any>, device: string) {
    const enabled = b.payload?.enabled !== false;
    let slug: string | null = null;
    try { const page = await store.pageByDevice(device); if (v.SLUG.test(page?.slug || '')) slug = page.slug; } catch (e) { console.error(e); }
    if (!slug && enabled) { const seed = Uint8Array.from((await v.sha256hex('kg-closed-slug:' + device)).match(/../g)!, (x) => parseInt(x, 16)); slug = v.makeSlug(() => seed); }
    return json({ ok: true, closed: true, enabled, slug, url: slug ? urlOf(slug) : null });
  }
  // 보스전 보기 올리기(fight-*): 410. 옛 먼치킨(app/desktop/kiugi-fight.cjs stopsFight)은 408·429 말고 4xx 를 받으면 그 판 올리기를 멈춘다(다시 보내지 않음 · 기록 한 줄).
  //  5xx·408·429 는 5초 → 30초 간격으로 다시 보내고, 200 은 그 판의 다음 단계(참전 수·대본·땅)를 계속 보내게 한다 — 그래서 4xx.
  const closedFight = () => json({ error: FIGHT_OVER, closed: true }, 410);
  // 읽기(옛 사이트 화면이 열려 있을 때): 목록·찾기는 빈 목록(200 — 그 화면의 "없어요" 글), 하나를 고른 것은 예전에 없을 때 주던 404 그대로.
  const CLOSED_GET: Record<string, () => Response> = {
    fights: () => json({ now: now(), fights: [] }, 200, GONE_CACHE),
    home: () => json({ season: null, popular: [], recent: [], items: [], djs: [], totals: { djs: 0, people: 0 } }, 200, GONE_CACHE),
    search: () => json({ results: [], exact: 0, more: false }, 200, GONE_CACHE),
    page: () => json({ error: CLOSED, closed: true }, 404, GONE_CACHE),
    find: () => json({ error: CLOSED, closed: true }, 404, GONE_CACHE),
    person: () => json({ error: NO_PERSON }, 404, GONE_CACHE),
  };

  return async function handle(req: Request): Promise<Response> {
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
    try {
      const url = new URL(req.url);
      const route = url.pathname.replace(/^\/(functions\/v1\/)?kiugi\/?/, '').replace(/\/$/, '');
      if (req.method === 'GET') {
        if (route === 'health') return json({ service: 'jun-live-kiugi', season3: true, s2: false, hearts: false, snaps: typeof store.putSnap === 'function' });
        if (route === 'season3' && now() >= START) {
          await limitBy(req, 's3:view', 120, '잠시 뒤에 다시 확인해 주세요.');
          later(s3Tick(store, now(), s3Random()));
          refreshS3Snap();
          return json(await cached('s3', () => store.s3Board(now(), END), 3000), 200, 'public, max-age=3');
        }
        if (Object.hasOwn(CLOSED_GET, route)) return CLOSED_GET[route]();
        if (route.startsWith('fights/')) return json({ error: FIGHT_GONE }, 404, GONE_CACHE);
      }
      // 하트(시즌 1 사이트가 보내던 것 — 키우기 페이지가 모두 닫혔다): 예전에 닫힌 페이지에 주던 404 그대로, 세지 않는다
      if (req.method === 'POST' && route === 'heart') return json({ error: CLOSED, closed: true }, 404);
      if (req.method === 'POST' && route === 'app') return await app(req);
      if (req.method === 'POST' && route === 'season3-admin') return await s3Operate(req);
      return json({ error: '찾을 수 없어요.' }, 404);
    } catch (error) {
      const e = error as v.Fail;
      if (!e?.status) console.error(error);
      return json({ error: e?.status ? e.message : '잠시 문제가 생겼어요. 조금 뒤에 다시 해 주세요.', ...(e?.extra || {}) }, e?.status || 503);
    }
  };
}

