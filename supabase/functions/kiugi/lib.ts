// DJ 키우기 — Supabase Edge Function "kiugi"의 순수 검사(지울 수 있는 TypeScript 만).
// Edge Function(Deno)과 노드 시험이 같이 쓴다. 암호는 WebCrypto(crypto.subtle)만 쓴다(Deno·Node 24 모두 있음).
// 먼치킨이 승인받은 기기 키로 서명해 보내는 요청(POST app)의 모양·시간·서명을 확인한다.
// 2027-01-01: 끝난 시즌 1·2 의 검사·모양 만들기(키우기 페이지 올리기·찾기·하트·보스전 보기)는 걷어냈다 — 지금 하는 일은 시즌 3(season3*.ts)뿐.
export class Fail extends Error {
  status: number;
  extra: Record<string, unknown> | undefined;
  constructor(status: number, message: string, extra?: Record<string, unknown>) { super(message); this.status = status; this.extra = extra; }
}
export const fail = (status: number, message: string, extra?: Record<string, unknown>) => new Fail(status, message, extra);

export const PREFIX = 'JUN-LIVE-KIUGI/1';
// 서명한 요청의 action: season3(지금 시즌) · 끝난 시즌 2 의 upload(키우기 페이지 올리기)·보스전 보기.
//  끝난 것도 이름은 알아본다 — 옛 판 먼치킨이 보내면 서명을 확인한 뒤 정해 둔 답만 준다(handler.ts "끝난 시즌 2").
export const FIGHT_ACTIONS = ['fight-appear', 'fight-join', 'fight', 'fight-land', 'fight-drop'];
export const ACTIONS = ['upload', 'season3', ...FIGHT_ACTIONS];
// 주소(slug): 헷갈리는 글자(i·l·o·0·1)를 뺀 소문자·숫자 8자.
export const SLUG_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';
export const SLUG = /^[a-hjkmnp-z2-9]{8}$/;
export const MAX_BODY_CHARS = 1_600_000;
export const CLOCK_SKEW_MS = 60000, NONCE_MS = 120000;

const enc = new TextEncoder();
const isObject = (v: unknown): v is Record<string, unknown> => Boolean(v) && typeof v === 'object' && !Array.isArray(v);

// 고르게 뽑는다(31 글자 → 248 이상 바이트는 버림)
export function makeSlug(random: (n: number) => Uint8Array) {
  let out = '';
  while (out.length < 8) for (const b of random(16)) { if (b < 248 && out.length < 8) out += SLUG_ALPHABET[b % 31]; }
  return out;
}

const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
export const sha256hex = async (s: string | Uint8Array) => hex(await crypto.subtle.digest('SHA-256', typeof s === 'string' ? enc.encode(s) : new Uint8Array(s)));
export const decode64url = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
export async function signedMessage(b: Record<string, any>) {
  return `${PREFIX}\n${b.action}\n${b.timestamp}\n${b.nonce}\n${b.publicKey}\n${await sha256hex(JSON.stringify(b.payload ?? null))}`;
}
// 요청 모양·시간·서명을 확인하고 기기 번호(공개키 DER 의 SHA-256, 승인 서버와 같은 번호)를 돌려준다.
export async function verify(b: unknown, now: number) {
  if (!isObject(b) || typeof b.action !== 'string' || !ACTIONS.includes(b.action) || !Number.isSafeInteger(b.timestamp) || Math.abs(now - (b.timestamp as number)) > CLOCK_SKEW_MS
    || typeof b.nonce !== 'string' || !/^[-_A-Za-z0-9]{32}$/.test(b.nonce) || typeof b.publicKey !== 'string' || !/^[-_A-Za-z0-9]{122}$/.test(b.publicKey)
    || typeof b.signature !== 'string' || !/^[-_A-Za-z0-9]{86}$/.test(b.signature)) throw fail(400, '요청이 만료되었거나 올바르지 않아요. PC 시간을 확인해 주세요.');
  let valid = false;
  try {
    const key = await crypto.subtle.importKey('spki', decode64url(b.publicKey), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    valid = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, decode64url(b.signature), enc.encode(await signedMessage(b)));
  } catch { /* 이상한 키 */ }
  if (!valid) throw fail(403, '기기 확인에 실패했어요.');
  return await sha256hex(decode64url(b.publicKey));
}
