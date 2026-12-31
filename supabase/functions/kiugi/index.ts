// DJ 키우기 — Supabase Edge Function "kiugi" (API.md).
// JWT 확인을 끄고 올린다(verify_jwt false): 보는 사람은 로그인하지 않고, 먼치킨은 승인받은 기기 키로 서명한다.
// 지금 하는 일은 시즌 3(kg_s3_* 함수 — supabase/migrations/20261228_kg_s3.sql)뿐이다.
// 끝난 시즌 1·2 의 표(kg_pages · kg_hearts · kg_heart_votes · kg_fights)에는 더 쓰지 않는다 — kg_pages 는 끝난 올리기의 답에 예전 주소를 주려고 한 줄 읽기만 한다(handler.ts "끝난 시즌 2").
// 함께 쓰는 것: junlive_devices·junlive_access_nonces(승인 서버), fp_hit·junlive_secrets(팬페이지 schema.sql), bj_member_devices(시즌 3).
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
let saltPromise: Promise<string> | null = null;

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
  // 끝난 시즌 2 올리기의 답에 줄 예전 주소(읽기만)
  pageByDevice: (device: string) => q(db.from('kg_pages').select('slug,updated').eq('device_id', device).maybeSingle()),
  // 로그인한 먼치킨 기기와 회원(박제관 munchkin_accounts 마이그레이션 — 같은 프로젝트)
  memberDevices: (ids: string[]) => q(db.from('bj_member_devices').select('device,member,program').in('device', ids)),
  // 미리 만든 답(사이트가 먼저 읽는 공개 파일, 버킷 kg-snap · supabase/kiugi-snap.sql — 지금은 season3.json 하나). 실패해도 답에는 영향 없음(기록만).
  putSnap: async (path: string, text: string, seconds = 60) => {
    const { error } = await db.storage.from('kg-snap').upload(path, new Blob([text], { type: 'application/json' }), { upsert: true, contentType: 'application/json', cacheControl: String(seconds) });
    if (error) console.error('kg-snap', path, error.message);
  }
};

declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void } | undefined;
const later = (p: Promise<unknown>) => { const safe = p.catch((e) => console.error(e)); try { EdgeRuntime?.waitUntil(safe); } catch { /* local */ } };

Deno.serve(createHandler(store, { later }));
