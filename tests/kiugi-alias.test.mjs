// 웹 봇 계획 2-5(2026-12-09 사용자 "지금 바로, 근데 따로 안 잡히게"): 키우기.com 함수 kiugi 가 한 회원의 PC 기기와 휴대폰 웹 기기를 한 DJ 로 본다.
//  서명·승인·한도(fp_hit)·요청 번호(nonce)는 서명한 기기 그대로 · 키우기 페이지(kg_pages)·보스전 보기(kg_fights)는 게임 기기(store.gameDevice —
//  index.ts 는 DB 함수 jl_game_device, 봇 저장소 server/webbot/sql/20261209_device_alias_up.sql) · 게임 기기를 못 물으면 서명한 기기 그대로(지금과 같다).
// 메모리 store(tests/kiugi-world.mjs)·먼치킨과 같은 서명으로만 — 실제 서버에 닿지 않는다. 기기·이름은 모두 지어낸 것.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import * as v from '../supabase/functions/kiugi/lib.ts';
import { world, signed, deviceKey, body } from './kiugi-world.mjs';

const T = Date.parse('2026-12-09T21:00:00+09:00');
const LK = crypto.createHash('sha256').update('kg-fight:지어낸방송1').digest('hex').slice(0, 32);
const BOSS = { type: 'fire', name: '화산 두꺼비', aoe: '화구분출', stage: 2 };
const V3 = (name = '먼치') => ({ enabled: true, v: 3, season: 's2', character: { name }, people: [{ id: '밤톨#' + name, lead: 'water_01', monsters: [{ sp: 'water_01', stage: 1, lv: 5 }] }] });
const read = (f) => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8').split(String.fromCharCode(13)).join(''); // 작업 사본 줄 끝(CRLF)과 상관없이

// PC·웹 두 승인 기기 · order: 요청 번호(nonce)·게임 기기(gameDevice)를 부른 차례
function setup(map = null) {
  const w = world({ now: T - 61000 }), pc = w.approve(), web = w.approve(), order = [], asked = [];
  const nonce = w.store.nonce;
  w.store.nonce = async (id, expires) => { order.push('nonce'); return nonce(id, expires); };
  if (map) w.store.gameDevice = async (d) => { order.push('gameDevice'); asked.push(d); return map(d, pc, web); };
  const send = async (k, action, payload) => { w.clock.now += 1000; return body(await w.post(signed(k, payload, { at: w.clock.now, action }))); };
  return { w, pc, web, order, asked, send };
}
const webToPc = (d, pc, web) => (d === web.id ? pc.id : d);

test('묶인 웹 기기로 부르면 PC 기기의 줄로 잡힌다: 키우기 페이지는 PC 페이지 하나 · 보스전 판도 PC 줄 · 한도·요청 번호는 서명한 웹 기기', async () => {
  const s = setup(webToPc), { w, pc, web } = s;
  let r = await w.upload(pc, V3()); assert.equal(r.status, 200); const slug = r.json.slug;
  s.order.length = 0;
  r = await w.upload(web, V3()); assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.slug, slug, '웹 기기로 올려도 PC 페이지 주소');
  assert.deepEqual(s.order, ['nonce', 'gameDevice'], '게임 기기는 요청 번호 뒤에 한 번');
  assert.equal(w.store.pages.size, 1, '페이지가 하나 더 생기지 않는다'); assert.equal(w.store.pages.get(slug).device_id, pc.id);
  // 보스전 보기: 웹 기기로 등장 → PC 줄 · PC 기기로 같은 판 → 같은 줄
  r = await s.send(web, 'fight-appear', { liveKey: LK, k: 3, boss: BOSS, joinUntil: w.clock.now + 65000 }); assert.equal(r.status, 200, JSON.stringify(r.json));
  const id = r.json.id;
  assert.deepEqual([...w.store.fights.values()].map((f) => [f.device_id, f.slug]), [[pc.id, slug]]);
  r = await s.send(web, 'fight-join', { liveKey: LK, k: 3, joined: 3 }); assert.equal(r.status, 200); assert.equal(w.store.fights.get(id).joined, 3);
  r = await s.send(pc, 'fight-join', { liveKey: LK, k: 3, joined: 4 }); assert.equal(r.status, 200); assert.equal(w.store.fights.size, 1); assert.equal(w.store.fights.get(id).joined, 4);
  // 한도·요청 번호는 서명한 기기(웹)
  assert.ok([...w.store.nonces].some((n) => n.startsWith('kg:' + web.id + ':')), '요청 번호는 웹 기기');
  assert.ok([...w.store.hits.keys()].some((k) => k.startsWith('kg:u:' + web.id)) && [...w.store.hits.keys()].some((k) => k.startsWith('kg:fw:' + web.id)), '한도는 웹 기기');
  // 키우기.com 이 읽는 페이지·판 목록에 그대로 보인다(페이지 기기 = 판 기기 = 승인된 PC)
  const list = await body(await w.get('fights'));
  assert.equal(list.status, 200); assert.deepEqual(list.json.fights.map((f) => f.dj.slug), [slug]);
});

test('승인 안 된 기기·심사용·서명 틀림은 게임 기기를 묻지 않는다(아무것도 쓰지 않고 403)', async () => {
  const s = setup(webToPc), stranger = deviceKey();
  let r = await s.w.upload(stranger, V3()); assert.equal(r.status, 403);
  const review = deviceKey(); s.w.store.devices.set(review.id, { state: 'approved', review: true });
  r = await s.w.upload(review, V3()); assert.equal(r.status, 403);
  assert.deepEqual(s.asked, []); assert.deepEqual(s.order, []);
});

test('RPC 가 실패하면 device 그대로(지금과 같다 — 게임이 멈추지 않음): 던짐·이상한 답이면 웹 기기는 따로 · 같은 캐릭터 이름이면 지금처럼 409', async () => {
  for (const map of [() => { throw new Error('rpc'); }, () => 'zzz', () => null]) {
    const s = setup(map), { w, pc, web } = s;
    let r = await w.upload(pc, V3()); assert.equal(r.status, 200);
    r = await w.upload(web, V3('달빛')); assert.equal(r.status, 200, JSON.stringify(r.json));
    assert.equal(w.store.pages.size, 2); assert.equal(w.store.pages.get(r.json.slug).device_id, web.id, '못 물으면 서명한 기기로');
    r = await w.upload(deviceKey(), V3()); assert.equal(r.status, 403);
    const other = w.approve(); r = await w.upload(other, V3()); assert.equal(r.status, 409, '같은 캐릭터 이름은 지금처럼 다른 방송');
  }
});

test('묶음 없으면 지금과 똑같다: store.gameDevice 가 없으면 기기마다 따로(예전 시험 그대로)', async () => {
  const s = setup(null), { w, pc, web } = s;
  let r = await w.upload(pc, V3()); assert.equal(r.status, 200);
  r = await w.upload(web, V3('달빛')); assert.equal(r.status, 200);
  assert.deepEqual([...w.store.pages.values()].map((p) => p.device_id).sort(), [pc.id, web.id].sort());
  assert.deepEqual(s.order, ['nonce', 'nonce']);
});

// 고침 1회(검토 I1): RPC 가 실패한 동안 웹 기기에 따로 생긴 페이지·판은 다음 부름에 서버(jl_game_device → jl_alias_merge)가 대표로 합친다.
//  아래 mergeLikeServer 는 봇 저장소 20261209_device_alias_up.sql 의 kg_pages·kg_fights 처리와 같은 일(대표 페이지가 있으면 판을 대표 페이지로 옮기고 웹 페이지·하트를 지움)
//  — 그 SQL 은 봇 저장소 tests/split/game-alias.test.mjs(PGlite)가 시험한다. 여기서는 합친 뒤 kiugi 가 웹 기기로 와도 PC 페이지·판 하나로 이어 쓰는지 본다.
function mergeLikeServer(st, from, main) {
  const page = [...st.pages.values()].find((p) => p.device_id === from), mainPage = [...st.pages.values()].find((p) => p.device_id === main);
  for (const f of st.fights.values()) if (f.device_id === from) { f.device_id = main; if (page && mainPage) f.slug = mainPage.slug; }
  if (page && mainPage) { st.pages.delete(page.slug); for (const [k, h] of st.hearts) if (h.slug === page.slug) st.hearts.delete(k); }
  else if (page) page.device_id = main;
}
test('고침 1회 I1: RPC 실패 때 웹 기기에 따로 생긴 페이지·보스전 판도 다음 부름에 PC 쪽으로 합쳐져 이어 쓴다(페이지 하나 · 판 하나)', async () => {
  let broken = true, merged = 0, s = null;
  s = setup((d, pc, web) => {
    if (broken) throw new Error('rpc');
    if (d === web.id && !merged++) mergeLikeServer(s.w.store, web.id, pc.id); // 서버: 따로 줄이 남아 있으면 다시 합치고 대표를 돌려준다
    return d === web.id ? pc.id : d;
  });
  const { w, pc, web } = s;
  let r = await w.upload(pc, V3()); assert.equal(r.status, 200); const slug = r.json.slug;
  r = await w.upload(web, V3('달빛')); assert.equal(r.status, 200); const webSlug = r.json.slug;
  assert.notEqual(webSlug, slug); assert.equal(w.store.pages.size, 2, 'RPC 실패 동안은 웹 기기에 따로 생긴다(지금과 같다)');
  r = await s.send(web, 'fight-appear', { liveKey: LK, k: 3, boss: BOSS, joinUntil: w.clock.now + 65000 }); assert.equal(r.status, 200, JSON.stringify(r.json));
  const id = r.json.id;
  assert.deepEqual([...w.store.fights.values()].map((f) => [f.device_id, f.slug]), [[web.id, webSlug]]);
  broken = false;
  r = await s.send(web, 'fight-join', { liveKey: LK, k: 3, joined: 5 }); assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(merged, 1, '다음 부름에 서버가 합쳤다');
  assert.equal(w.store.fights.size, 1, '판이 하나 더 생기지 않는다'); assert.equal(w.store.fights.get(id).joined, 5, '옮겨진 같은 판을 이어 쓴다');
  assert.deepEqual([w.store.fights.get(id).device_id, w.store.fights.get(id).slug], [pc.id, slug]);
  r = await w.upload(web, V3('달빛')); assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.slug, slug, '웹 기기로 올려도 PC 페이지'); assert.deepEqual([...w.store.pages.keys()], [slug], '페이지는 PC 것 하나');
  const list = await body(await w.get('fights'));
  assert.equal(list.status, 200); assert.deepEqual(list.json.fights.map((f) => f.dj.slug), [slug]);
});

test('게임 기기 기억(lib.ts gameDeviceCache) — 묶인 답은 5분 · 자기 자신 답은 기억 안 함 · 실패면 기기 그대로·기억 안 함 · 1000개까지', async () => {
  const A = 'a'.repeat(64), B = 'b'.repeat(64), C = 'c'.repeat(64), clock = { t: 1000 }, asked = [], logs = [];
  let answer = (d) => (d === A ? B : d), broken = false;
  const g = v.gameDeviceCache(async (d, now) => { asked.push([d, now]); if (broken) throw new Error('rpc'); return answer(d); }, { now: () => clock.t, log: (e) => logs.push(e) });
  assert.equal(await g(A), B); assert.equal(await g(A), B); assert.deepEqual(asked, [[A, 1000]]);
  clock.t += 5 * 60000 - 1; assert.equal(await g(A), B); assert.equal(asked.length, 1);
  clock.t += 1; assert.equal(await g(A), B); assert.equal(asked.length, 2, '5분이 지나면 다시 묻는다');
  assert.equal(await g(C), C); assert.equal(await g(C), C); assert.equal(asked.length, 4, '자기 자신 답은 기억하지 않는다');
  answer = () => 'not-a-device'; assert.equal(await g(C), C);
  broken = true; assert.equal(await g(C), C); assert.equal(await g(C), C); assert.equal(asked.length, 7, '실패는 기억하지 않는다');
  assert.equal(logs.length, 1, '실패 기록은 1분에 한 번');
  let n = 0;
  const many = v.gameDeviceCache(async () => { n++; return B; }, { now: () => clock.t, max: 3 });
  for (const d of ['1', '2', '3', '4'].map((c) => c.repeat(64))) await many(d);
  await many('4'.repeat(64)); assert.equal(n, 4);
  await many('1'.repeat(64)); assert.equal(n, 5, '가장 오래된 것은 버렸다');
  assert.equal(v.GAME_CACHE_MAX, 1000);
});

// 빠진 자리 막기(글 훑기): index.ts 의 kg_pages·kg_fights 기기 칸 · handler.ts 의 페이지·판 자리는 게임 기기 · 승인·한도·요청 번호는 서명한 기기
const argAt = (s, at) => { let depth = 0, i = at; for (; i < s.length; i++) { const c = s[i]; if ('([{'.includes(c)) depth++; else if (')]}'.includes(c)) { if (!depth) break; depth--; } else if (c === ',' && !depth) break; } return s.slice(at, i); };
function scanGameDevice(src, file) {
  const bad = [];
  src.split('\n').forEach((raw, i) => {
    const line = raw.replace(/(^|[^:])\/\/.*$/, '$1');
    if (!['kg_pages', 'kg_fights'].some((t) => line.includes(`'${t}'`))) return;
    const vals = [];
    for (const m of line.matchAll(/\.(?:eq|in|neq)\('(?:device|device_id)', /g)) vals.push(argAt(line, m.index + m[0].length));
    for (const m of line.matchAll(/\b(?:device|device_id): /g)) vals.push(argAt(line, m.index + m[0].length));
    for (const val of vals) if (!/^(gameDevice|gameDevices)\b/.test(val.trim()) && !/\.(device|device_id)\b/.test(val)) bad.push(`${file}:${i + 1} ${val.trim()}`);
  });
  return bad;
}
test('빠진 자리 막기: 페이지·보스전 판은 게임 기기 · 승인·한도·요청 번호는 서명한 기기 · 몬스터 순위(kg_top_monsters)는 그대로 맞음', () => {
  const index = read('supabase/functions/kiugi/index.ts'), handler = read('supabase/functions/kiugi/handler.ts'), lib = read('supabase/functions/kiugi/lib.ts');
  assert.deepEqual(scanGameDevice(index, 'index.ts'), []);
  assert.match(index, /gameDevice: v\.gameDeviceCache\(/);
  assert.match(index, /db\.rpc\('jl_game_device', \{ p_device: device, p_now: now \}\)/);
  assert.match(index, /device: \(id: string\) => q\(db\.from\('junlive_devices'\)\.select\('state,review'\)\.eq\('id', id\)/, '승인은 서명한 기기');
  // handler: 페이지·판 자리
  assert.doesNotMatch(handler, /store\.pageByDevice\(device\)|store\.fight\(device,|device_id: device\b/);
  assert.equal(handler.match(/store\.pageByDevice\(gameDevice\)/g)?.length, 3);
  assert.equal(handler.match(/device_id: gameDevice\b/g)?.length, 2);
  assert.match(handler, /store\.fight\(gameDevice, key\.liveKey, key\.k\)/);
  // handler: 한도·요청 번호는 서명한 기기, 게임 기기는 요청 번호 뒤에(upload · fightWrite 마다 한 번)
  assert.match(handler, /limit\(`kg:u:\$\{device\}`/); assert.match(handler, /limit\(`kg:fw:\$\{device\}`/);
  // 시즌3도 두 앱이 각각 서명하고 같은 회원에게 연결한다.
  assert.match(handler, /limit\(`kg:s3:\$\{device\}`/);
  assert.equal(handler.match(/store\.nonce\('kg:' \+ device \+ ':' \+ b\.nonce/g)?.length, 3);
  for (const fn of ['async function upload(', 'async function fightWrite(']) {
    const at = handler.indexOf(fn), end = handler.indexOf('\n  }\n', at), body = handler.slice(at, end);
    const n = body.indexOf("store.nonce('kg:' + device"), g = body.indexOf('await gameOf(device)');
    assert.ok(n > 0 && g > n, fn + ': 게임 기기는 요청 번호 뒤에');
    assert.equal(body.split('await gameOf(device)').length, 2, fn + ': 한 번만');
  }
  // 몬스터 순위: kg_pages.device_id 를 승인 기기와 잇는다 — 합친 페이지의 기기는 대표(승인된 기기)라 그대로 맞다(확인만 — 이 파일은 바꾸지 않음)
  assert.match(read('supabase/migrations/20261201_kg_top_monsters.sql'), /join junlive_devices d on d\.id = p\.device_id and d\.state = 'approved'/);
  for (const [f, src] of [['index.ts', index], ['handler.ts', handler], ['lib.ts', lib]]) assert.ok(!src.includes(String.fromCharCode(92) + 'u'), f + ': 유니코드 이스케이프 없음');
});
