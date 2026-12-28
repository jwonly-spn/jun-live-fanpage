// DJ 키우기 페이지 — Supabase Edge Function "kiugi" (API.md "DJ 키우기 페이지").
// JWT 확인을 끄고 올린다(verify_jwt false): 보는 사람은 로그인하지 않고, 먼치킨은 승인받은 기기 키로 서명한다.
// people 칸(jsonb)에는 청취자가 직접 만든 시즌 아이디·레벨·애정도·입은 옷·찾기 열쇠·새로 꾸민 때만 들어간다(lib.ts person·withChanges).
// 표: kg_pages(supabase/kiugi.sql + kiugi-stage2.sql), kg_hearts·kg_heart_votes·함수 kg_heart(kiugi-stage2.sql),
//  kg_fights(보스전 보기 — 함수 v4, supabase/migrations/20261118_kg_fights.sql: 판 줄에는 기기 번호·방송 열쇠(방송 번호의 sha256 앞 32자)·보스·참전 수·대본(키우기 아이디만)·땅 결과·시각만).
// 함께 쓰는 것: junlive_devices·junlive_access_nonces(승인 서버), fp_hit·junlive_secrets(팬페이지 schema.sql).
// 게임 기기(2026-12-09 — 봇 저장소 웹 봇 계획 2-5): 한 회원의 PC·휴대폰(웹) 기기를 한 DJ 로. DB 함수 jl_game_device(봇 저장소 server/webbot/sql/20261209_device_alias_up.sql —
//  이 함수보다 먼저 올린다. 없으면 서명한 기기 그대로)가 서명한 기기 → 대표 기기를 준다. kg_pages·kg_fights 는 게임 기기로, 승인·한도·요청 번호는 서명한 기기로(handler.ts).
import { createClient } from 'jsr:@supabase/supabase-js@2';
import * as v from './lib.ts';
import { createHandler } from './handler.ts';

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
const BROKEN = '잠시 문제가 생겼어요. 조금 뒤에 다시 해 주세요.';

async function q<T = any>(p: PromiseLike<{ data: T; error: any }>): Promise<T> {
  const { data, error } = await p;
  if (error) { console.error(error); throw v.fail(503, BROKEN); }
  return data;
}
// 끄기·60일 지남: 내용만 비운다(끄기는 캐릭터 이름 열쇠·main 을 남기고, 60일 지남은 이름 열쇠도 지운다)
const EMPTY = { updated: null, name: '', season: null, character: null, top: [], people: [], count: 0, summary: {} };
const PAGE_COLUMNS = 'slug,device_id,updated,name,season,character,main,people';
// 보스전 보기 줄(kg_fights): 전부 · 목록에 쓰는 칸(대본·땅·방송 열쇠는 빼고)
const FIGHT_COLUMNS = 'id,device_id,slug,live_key,k,phase,boss,join_until,joined,script,land,appear_at,start_at,end_at,updated,expires';
const FIGHT_LIST = 'id,device_id,slug,phase,joined,boss,appear_at,join_until,start_at,end_at,expires';
let saltPromise: Promise<string> | null = null;
const chunks = <T>(list: T[], n: number) => Array.from({ length: Math.ceil(list.length / n) }, (_, i) => list.slice(i * n, i * n + n));

const store = {
  s3Read: (receipt: string | null, room: string, user: string, full: boolean) =>
    q(db.rpc('kg_s3_read', { p_receipt: receipt, p_room: room, p_user: user, p_full: full })),
  s3Write: (p: unknown) => q(db.rpc('kg_s3_write', { p })),
  s3Board: (now: number, end: number) => q(db.rpc('kg_s3_board', { p_now: now, p_end: end })),
  s3Due: async (now: number, end: number) => (await q(db.rpc('kg_s3_due', { p_now: now, p_end: end }))) || [],
  s3Claim: (now: number) => q(db.rpc('kg_s3_claim', { p_now: now })),
  s3Admin: () => q(db.rpc('kg_s3_admin')),
  s3SetBalls: (room: string, before: number, after: number, note: string, now: number) =>
    q(db.rpc('kg_s3_set_balls', { p_room: room, p_before: before, p_after: after, p_note: note, p_now: now })),
  s3Draw: (winner: string, rooms: unknown, now: number, end: number) =>
    q(db.rpc('kg_s3_draw', { p_winner: winner, p_rooms: rooms, p_now: now, p_end: end })),
  // 운영자 키(사용 승인 관리 화면과 같은 키) — 서버에는 해시만 있다
  adminHash: () => q(db.rpc('junlive_admin_token_hash')),
  ipSalt: () => (saltPromise ||= (async () => {
    const r = await q(db.from('junlive_secrets').select('value').eq('key', 'ip_salt').maybeSingle());
    if (!r?.value) throw v.fail(503, '잠시 문제가 생겼어요.');
    return r.value as string;
  })().catch((e) => { saltPromise = null; throw e; })),
  hit: async (key: string, seconds: number, max: number) => Boolean(await q(db.rpc('fp_hit', { p_key: key, p_seconds: seconds, p_max: max }))),
  nonce: async (id: string, expires: number) => {
    const { error } = await db.from('junlive_access_nonces').insert({ id, expires });
    if (!error) return true;
    if (error.code === '23505') return false;
    console.error(error); throw v.fail(503, BROKEN);
  },
  device: (id: string) => q(db.from('junlive_devices').select('state,review').eq('id', id).maybeSingle()),
  // 서명한 기기 → 게임 기기(위 머리말). 못 물으면 서명한 기기 그대로(lib.ts gameDeviceCache — 묶인 답만 5분 기억).
  gameDevice: v.gameDeviceCache(async (device: string, now: number) => {
    const { data, error } = await db.rpc('jl_game_device', { p_device: device, p_now: now });
    if (error) throw new Error(error.message || 'jl_game_device');
    return data;
  }),
  devicesOf: async (ids: string[]) => {
    const out: Record<string, any> = {};
    for (const part of chunks(ids, 100)) for (const d of await q(db.from('junlive_devices').select('id,state,review').in('id', part))) out[d.id] = d;
    return out;
  },
  pageByDevice: (gameDevice: string) => q(db.from('kg_pages').select('slug,updated').eq('device_id', gameDevice).maybeSingle()),
  // 봇 → 무무 옮김(2026-12-18): 로그인한 먼치킨 기기와 회원(박제관 munchkin_accounts 마이그레이션 — 같은 프로젝트)
  memberDevices: (ids: string[]) => q(db.from('bj_member_devices').select('device,member,program').in('device', ids)),
  movePage: async (slug: string, gameDevices: { from: string; to: string }) => ((await q(db.from('kg_pages').update({ device_id: gameDevices.to }).eq('slug', slug).eq('device_id', gameDevices.from).select('slug'))) || []).length === 1,
  nameOwner: (nameKey: string) => q(db.from('kg_pages').select('slug,device_id,updated,seen').eq('name_key', nameKey).maybeSingle()),
  // 캐릭터 이름 넘겨받기(2026-10-20): 이름 열쇠가 아직 그 이름이고 updated 가 본 그대로일 때만(그사이 다시 올렸으면 그대로 둔다) 내용·이름 열쇠를 비우고 하트 줄을 지운다
  releaseName: async (slug: string, nameKey: string, updated: number | null) => {
    const base = db.from('kg_pages').update({ ...EMPTY, name_key: null }).eq('slug', slug).eq('name_key', nameKey);
    const rows = await q((updated === null ? base.is('updated', null) : base.eq('updated', updated)).select('slug'));
    if (!rows?.length) return false;
    await q(db.from('kg_hearts').delete().eq('slug', slug));
    return true;
  },
  createPage: async (row: { slug: string; device_id: string; created: number }) => {
    const { error } = await db.from('kg_pages').insert(row);
    if (!error) return 'ok';
    if (error.code !== '23505') { console.error(error); throw v.fail(503, BROKEN); }
    // 겹친 것이 기기면(동시에 두 번 올림) 이미 있는 주소를 쓰고, 주소면 새 주소로 다시
    return (await q(db.from('kg_pages').select('slug').eq('device_id', row.device_id).maybeSingle())) ? 'device' : 'slug';
  },
  saveSnapshot: async (slug: string, s: Record<string, any>, now: number) => {
    const { error } = await db.from('kg_pages').update({ updated: now, seen: now, name: s.name, name_key: s.nameKey, main: s.main, season: s.season, character: s.character, top: s.top, people: s.people, count: s.count, summary: s.summary }).eq('slug', slug);
    if (!error) return 'ok';
    // 바꾸는 줄의 slug·device_id 는 그대로라 겹칠 수 있는 것은 캐릭터 이름 열쇠뿐(동시에 같은 이름으로 올린 경우)
    if (error.code === '23505') return 'name';
    console.error(error); throw v.fail(503, BROKEN);
  },
  clearSnapshot: (slug: string, now: number) => q(db.from('kg_pages').update({ ...EMPTY, seen: now }).eq('slug', slug)),
  publicPage: (slug: string) => q(db.from('kg_pages').select('slug,device_id,updated,name,season,character,top,count,main').eq('slug', slug).maybeSingle()),
  people: (slug: string) => q(db.from('kg_pages').select(PAGE_COLUMNS).eq('slug', slug).maybeSingle()),
  pageByNameKey: (nameKey: string) => q(db.from('kg_pages').select(PAGE_COLUMNS).eq('name_key', nameKey).maybeSingle()),
  mainPages: (withPeople: boolean) => q(db.from('kg_pages').select('slug,device_id,updated,name,season,character,count,main,summary' + (withPeople ? ',people' : '')).eq('main', true).not('updated', 'is', null).limit(1000)),
  heartRows: async (slugs: string[]) => {
    const out: any[] = [];
    for (const part of chunks(slugs, 100)) out.push(...await q(db.from('kg_hearts').select('slug,season,pid,hearts').in('slug', part).gt('hearts', 0)));
    return out;
  },
  topHearts: (limit: number) => q(db.from('kg_hearts').select('slug,season,pid,hearts').gt('hearts', 0).order('hearts', { ascending: false }).order('updated', { ascending: false }).limit(limit)),
  // 7칸 kg_heart(supabase/migrations/20261020_kiugi_heart_ip.sql — 주소 칸 열쇠 p_slots). 예전 6칸 kg_heart 는 함수 판 11 이 쓰던 것.
  heart: (vote: string, expires: number, slug: string, season: string, pid: string, now: number, slots: string[]) =>
    q(db.rpc('kg_heart', { p_vote: vote, p_expires: expires, p_slug: slug, p_season: season, p_pid: pid, p_now: now, p_slots: slots })),
  cleanVotes: (now: number) => q(db.from('kg_heart_votes').delete().lt('expires', now)),
  // 이 페이지의 지난 시즌 하트 줄과, 지금 사람 목록에 없는 아이디의 하트 줄을 지운다
  pruneHearts: async (slug: string, season: string, keep: Set<string>) => {
    await q(db.from('kg_hearts').delete().eq('slug', slug).neq('season', season));
    const rows = await q(db.from('kg_hearts').select('pid').eq('slug', slug).eq('season', season));
    const gone = rows.map((r: any) => r.pid).filter((pid: string) => !keep.has(pid));
    for (const part of chunks(gone, 50)) await q(db.from('kg_hearts').delete().eq('slug', slug).eq('season', season).in('pid', part));
  },
  // 60일 동안 아무것도 올리지 않은(끈 것 포함) 페이지는 내용·캐릭터 이름 열쇠·하트를 지운다(주소 묶음은 남긴다 — 다시 올리면 같은 주소)
  expire: async (before: number) => {
    const rows = await q(db.from('kg_pages').update({ ...EMPTY, name_key: null }).lt('seen', before).or('updated.not.is.null,name_key.not.is.null').select('slug'));
    const slugs = (rows || []).map((r: any) => r.slug);
    for (const part of chunks(slugs, 100)) await q(db.from('kg_hearts').delete().in('slug', part));
  },
  cleanNonces: (now: number) => q(db.from('junlive_access_nonces').delete().lt('expires', now)),
  // ---- 보스전 보기(kg_fights, 함수 v4 — handler.ts fightWrite·fights·fight) ----
  //  한 판 = (기기, 방송 열쇠, 칸) 한 줄. 바꾸기는 본 그대로(phase·updated)일 때만 — 같은 판 요청이 겹치면 handler 가 다시 읽어 정한다.
  fight: (gameDevice: string, liveKey: string, k: number) => q(db.from('kg_fights').select(FIGHT_COLUMNS).eq('device_id', gameDevice).eq('live_key', liveKey).eq('k', k).maybeSingle()),
  fightById: (id: string) => q(db.from('kg_fights').select(FIGHT_COLUMNS).eq('id', id).maybeSingle()),
  insertFight: async (row: Record<string, unknown>) => {
    const { error } = await db.from('kg_fights').insert(row);
    if (!error) return 'ok';
    if (error.code === '23505') return 'exists'; // 같은 판을 동시에 처음 올림 → handler 가 다시 읽는다
    console.error(error); throw v.fail(503, BROKEN);
  },
  updateFight: async (id: string, expect: { phase: string; updated: number }, patch: Record<string, unknown>) =>
    ((await q(db.from('kg_fights').update(patch).eq('id', id).eq('phase', expect.phase).eq('updated', expect.updated).select('id'))) || []).length > 0,
  // 지금 판: expires 전이고 · 싸우는 중(끝 end_at 이 아직) 또는 모집 중(마감 join_until 이 joinFrom = now − 90초 뒤) — 나온 때 최근 순 100개
  //  slug 를 주면 그 DJ 주소의 판만(GET fights?slug= — 채팅 생중계 링크)
  liveFights: (now: number, joinFrom: number, slug: string | null = null) => q((slug ? db.from('kg_fights').select(FIGHT_LIST).eq('slug', slug) : db.from('kg_fights').select(FIGHT_LIST)).gt('expires', now)
    .or(`and(phase.eq.fight,end_at.gte.${now}),and(phase.eq.join,join_until.gte.${joinFrom})`).order('appear_at', { ascending: false }).limit(100)),
  cleanFights: (now: number) => q(db.from('kg_fights').delete().lt('expires', now)),
  // 판의 DJ 이름(키우기 페이지 이름)·열림(updated)·기기·메인에 보이기(main — false 면 목록에서 뺀다)
  pagesOf: async (slugs: string[]) => {
    const out: any[] = [];
    for (const part of chunks(slugs, 100)) out.push(...await q(db.from('kg_pages').select('slug,device_id,updated,name,main').in('slug', part)));
    return out;
  },
  // 미리 만든 답(2026-10-18 — 사이트가 먼저 읽는 공개 파일, 버킷 kg-snap · supabase/kiugi-snap.sql). 실패해도 답에는 영향 없음(기록만).
  //  cacheControl 60초(2026-10-20, 예전 5초): 저장소 CDN·브라우저가 1분 동안 같은 파일을 내준다 — 저장소 읽기를 줄이는 대신 내용이 최대 1분 늦다.
  //  사이트(docs/api.js SNAP_STALE_MS 3분)는 이 1분 + 다시 쓰는 간격(15초)보다 오래된 파일일 때만 뒤에서 함수에 묻는다(캐시 때문에 모두가 함수를 부르지 않게).
  putSnap: async (path: string, text: string, seconds = 60) => {
    const { error } = await db.storage.from('kg-snap').upload(path, new Blob([text], { type: 'application/json' }), { upsert: true, contentType: 'application/json', cacheControl: String(seconds) });
    if (error) console.error('kg-snap', path, error.message);
  }
};

declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void } | undefined;
const later = (p: Promise<unknown>) => { const safe = p.catch((e) => console.error(e)); try { EdgeRuntime?.waitUntil(safe); } catch { /* local */ } };

Deno.serve(createHandler(store, { later }));
