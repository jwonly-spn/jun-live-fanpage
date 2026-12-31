// 끝난 시즌 2 요청(2027-01-01): 옛 판 먼치킨·옛 사이트 화면이 계속 보내도 서버는 500 을 내지 않고, 데이터베이스에 아무것도 쓰지 않고, 정해 둔 답만 준다.
//  · 키우기 페이지 올리기(upload) → 200(주소까지) — 옛 먼치킨(kiugi-fanpage.cjs)이 다시 보내지 않는 답
//  · 보스전 보기 올리기(fight-*) → 410 — 옛 먼치킨(kiugi-fight.cjs stopsFight)이 그 판을 멈추는 답
//  · 보스전 목록·보기 · 키우기 페이지 읽기·찾기 · 하트 → 빈 목록 또는 예전에 없을 때 주던 404
// 시즌 3 요청과 서명·승인 확인은 그대로다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as v from '../supabase/functions/kiugi/lib.ts';
import { world, signed, deviceKey, body, settle, SITE, BASE } from './kiugi-world.mjs';

const SLUG = /^[a-hjkmnp-z2-9]{8}$/;
// 옛 먼치킨이 보내던 모양(지어낸 것)
const PAGE = { enabled: true, v: 3, season: 's2', name: '먼치', people: [{ id: '밤톨#먼치', lead: 'fire_01', monsters: [{ sp: 'fire_01', stage: 1, lv: 3 }] }] };
const KEY = { liveKey: 'a'.repeat(32), k: 3 };
const FIGHTS = {
  'fight-appear': { ...KEY, boss: { type: 'fire', name: '불 보스', stage: 2 }, joinUntil: 0 },
  'fight-join': { ...KEY, joined: 4 },
  fight: { ...KEY, script: { v: 1, boss: { type: 'fire', name: '불 보스', stage: 2 }, team: [], rounds: [] } },
  'fight-land': { ...KEY, land: { win: true } },
  'fight-drop': { ...KEY },
};
// 옛 먼치킨의 판단(app/desktop/kiugi-fight.cjs): 이 상태 번호면 그 판 올리기를 멈춘다(다시 보내지 않음)
const stopsFight = (status) => Number.isInteger(status) && status >= 400 && status < 500 && status !== 408 && status !== 429;
const untouched = (w, pagesBefore) => {
  assert.deepEqual(w.store.writes, [], '한도·요청 번호·미리 만든 답 — 아무것도 쓰지 않는다');
  assert.equal(w.store.nonces.size + w.store.hits.size + w.store.snaps.size, 0);
  assert.equal(JSON.stringify([...w.store.pages]), pagesBefore, '키우기 페이지 줄은 그대로');
};

test('보스전 보기 올리기(fight-appear · fight-join · fight · fight-land · fight-drop): 410 — 옛 먼치킨이 그 판을 멈춘다 · 쓰지 않는다', async () => {
  const w = world(), key = w.approve();
  w.store.pages.set('nyangdj7', { slug: 'nyangdj7', device_id: key.id, updated: 1, name: '먼치' });
  const before = JSON.stringify([...w.store.pages]);
  assert.deepEqual(Object.keys(FIGHTS), v.FIGHT_ACTIONS, '서버가 아는 보스전 요청 모두');
  for (const [action, payload] of Object.entries(FIGHTS)) {
    const r = await body(await w.post(signed(key, payload, { at: w.clock.now, action })));
    assert.equal(r.status, 410, action);
    assert.ok(stopsFight(r.status), action + ': 옛 먼치킨이 멈추는 번호');
    assert.deepEqual(r.json, { error: '키우기 시즌 2가 끝나서 보스전 보기는 더 올리지 않아요.', closed: true }, action);
    assert.match(r.json.error, /[가-힣]/, '옛 먼치킨이 기록에 그대로 적는 한국어 글');
  }
  // 모양이 틀리거나 아주 커도 같은 답(검사하지 않는다 — 예전 400·413 이 아니다)
  const odd = await body(await w.post(signed(key, { liveKey: 'x', script: 'y'.repeat(300000) }, { at: w.clock.now, action: 'fight' })));
  assert.equal(odd.status, 410);
  await settle();
  untouched(w, before);
  assert.deepEqual([...new Set(w.store.reads)], ['device'], '기기 승인만 읽는다');
});

test('키우기 페이지 올리기(upload): 200 과 주소 — 옛 먼치킨이 다시 보내지 않는다 · 저장하지 않는다', async () => {
  const w = world(), had = w.approve(), fresh = w.approve();
  w.store.pages.set('nyangdj7', { slug: 'nyangdj7', device_id: had.id, updated: 1, name: '먼치', people: ['그대로'] });
  const before = JSON.stringify([...w.store.pages]);
  const up = (key, payload) => w.post(signed(key, payload, { at: w.clock.now })).then(body);
  // 예전에 올린 적이 있는 기기: 예전 주소 그대로
  const a = await up(had, PAGE);
  assert.equal(a.status, 200);
  assert.deepEqual(a.json, { ok: true, closed: true, enabled: true, slug: 'nyangdj7', url: SITE + 'k/nyangdj7' });
  // 올린 적이 없는 기기: 주소 모양의 늘 같은 값(옛 먼치킨은 주소가 없으면 실패로 보고 다시 보낸다) — 저장하지 않는다
  const b1 = await up(fresh, PAGE), b2 = await up(fresh, { ...PAGE, people: [] });
  assert.equal(b1.status, 200);
  assert.match(b1.json.slug, SLUG);
  assert.equal(b1.json.url, SITE + 'k/' + b1.json.slug);
  assert.equal(b2.json.slug, b1.json.slug, '같은 기기는 늘 같은 주소');
  assert.notEqual(b1.json.slug, 'nyangdj7');
  assert.equal('count' in b1.json, false, '사람 수는 답하지 않는다(옛 먼치킨이 보낸 수와 견주지 않게)');
  // 끄기: 예전 답과 같은 모양
  assert.deepEqual((await up(had, { enabled: false })).json, { ok: true, closed: true, enabled: false, slug: 'nyangdj7', url: SITE + 'k/nyangdj7' });
  assert.deepEqual((await up(fresh, { enabled: false })).json, { ok: true, closed: true, enabled: false, slug: null, url: null });
  // 모양이 틀려도(예전 400), 같은 이름이어도(예전 409), 자주 보내도(예전 429), 같은 요청을 다시 보내도(예전 409) 200
  for (const odd of [null, 'x', { enabled: true, v: 2 }, { enabled: true, v: 3, season: 's2', name: '<b>', people: 'x' }]) assert.equal((await up(fresh, odd)).status, 200, JSON.stringify(odd));
  const same = signed(had, PAGE, { at: w.clock.now });
  for (let i = 0; i < 12; i++) assert.equal((await w.post(same)).status, 200);
  // 키우기 페이지 표를 못 읽어도 500 이 아니다
  w.store.pageByDevice = async () => { throw new Error('DB 꺼짐'); };
  const err = console.error; console.error = () => {};
  try { const r = await up(had, PAGE); assert.equal(r.status, 200); assert.match(r.json.slug, SLUG); } finally { console.error = err; }
  await settle();
  untouched(w, before);
});

test('끝난 요청도 서명·승인은 그대로 본다: 승인 안 된 기기 403 · 틀린 서명 403 · 모르는 action 400', async () => {
  const w = world(), key = w.approve(), stranger = deviceKey(), review = deviceKey();
  w.store.devices.set(review.id, { state: 'approved', review: true });
  for (const action of ['upload', 'fight']) {
    assert.equal((await w.post(signed(stranger, PAGE, { at: w.clock.now, action }))).status, 403, action + ' 승인 전');
    assert.equal((await w.post(signed(review, PAGE, { at: w.clock.now, action }))).status, 403, action + ' 심사용');
    const bad = signed(key, PAGE, { at: w.clock.now, action }); bad.payload = { ...PAGE, name: '바꿈' };
    assert.equal((await w.post(bad)).status, 403, action + ' 서명과 다른 내용');
    assert.equal((await w.post(signed(key, PAGE, { at: w.clock.now - 5 * 60000, action }))).status, 400, action + ' 오래된 요청');
  }
  assert.equal((await w.post(signed(key, {}, { at: w.clock.now, action: 'fight-nope' }))).status, 400);
  assert.deepEqual(w.store.writes, []);
});

test('읽기(옛 사이트 화면): 보스전 목록은 빈 목록 · 한 판은 404 · 키우기 페이지 찾기는 빈 목록 · 페이지·사람은 404 · 하트 404 — 데이터베이스를 부르지 않는다', async () => {
  const w = world(), key = w.approve();
  w.store.pages.set('nyangdj7', { slug: 'nyangdj7', device_id: key.id, updated: 1, name: '먼치', main: true, season: { id: 's2' }, people: [{ id: '밤톨#먼치', k: '밤톨#먼치' }] });
  const before = JSON.stringify([...w.store.pages]);
  const get = (path) => w.get(path).then(body);
  for (const path of ['fights', 'fights?slug=nyangdj7', 'fights?slug=틀림']) {
    const r = await get(path);
    assert.equal(r.status, 200, path);
    assert.deepEqual(r.json, { now: w.clock.now, fights: [] }, path);
  }
  for (const path of ['fights/abcdefghjkmn', 'fights/틀린번호', 'fights/x/y']) {
    const r = await get(path);
    assert.equal(r.status, 404, path);
    assert.deepEqual(r.json, { error: '끝났거나 없는 보스전이에요.' }, path);
  }
  assert.deepEqual((await get('search?q=' + encodeURIComponent('밤톨'))).json, { results: [], exact: 0, more: false });
  assert.equal((await get('search')).status, 200, '찾는 글이 없어도(예전 400) 빈 목록');
  assert.deepEqual((await get('home')).json, { season: null, popular: [], recent: [], items: [], djs: [], totals: { djs: 0, people: 0 } });
  for (const path of ['page?slug=nyangdj7', 'find?slug=nyangdj7&q=' + encodeURIComponent('밤톨'), 'page']) {
    const r = await get(path);
    assert.equal(r.status, 404, path);
    assert.deepEqual(r.json, { error: 'DJ가 지금은 키우기 페이지를 닫아 두었어요.', closed: true }, path);
  }
  const person = await get('person?slug=nyangdj7&id=' + encodeURIComponent('밤톨'));
  assert.equal(person.status, 404);
  assert.match(person.json.error, /이 아이디를 찾을 수 없어요/);
  const heart = await body(await w.handle(new Request(BASE + 'heart', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ slug: 'nyangdj7', id: '밤톨', token: 't'.repeat(32) }) })));
  assert.equal(heart.status, 404);
  assert.equal(heart.json.closed, true);
  // 한도에 걸리지 않는다(예전에는 1분 240번 뒤 429)
  for (let i = 0; i < 300; i++) assert.equal((await w.get('fights')).status, 200);
  await settle();
  untouched(w, before);
  assert.deepEqual(w.store.reads, [], '읽지도 않는다');
  for (const r of [await w.get('fights'), await w.get('fights/abcdefghjkmn'), await w.get('search?q=x')]) {
    assert.equal(r.headers.get('access-control-allow-origin'), '*');
    assert.equal(r.headers.get('cache-control'), 'public, max-age=300');
  }
});

test('남은 길: health 는 시즌 2 가 닫혔다고 답한다 · 모르는 길은 404 · 서버 코드에 끝난 표로 쓰는 줄이 없다', async () => {
  const w = world();
  const health = await body(await w.get('health'));
  assert.equal(health.status, 200);
  assert.deepEqual(health.json, { service: 'jun-live-kiugi', season3: true, s2: false, hearts: false, snaps: true });
  assert.equal((await w.get('nope')).status, 404);
  assert.equal((await w.post({}, {}, 'fights')).status, 404);
  const dir = new URL('../supabase/functions/kiugi/', import.meta.url);
  const code = (src) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\s\/\/ .*$/gm, '');
  const index = code(await readFile(new URL('index.ts', dir), 'utf8')), handler = code(await readFile(new URL('handler.ts', dir), 'utf8'));
  assert.doesNotMatch(index, /kg_fights|kg_hearts|kg_heart_votes|kg_heart\b|jl_game_device/);
  assert.deepEqual([...index.matchAll(/from\('kg_pages'\)\.([a-z]+)/g)].map((m) => m[1]), ['select'], 'kg_pages 는 한 줄 읽기만');
  assert.doesNotMatch(handler, /saveSnapshot|clearSnapshot|createPage|insertFight|updateFight|store\.heart|releaseName|movePage|gameDevice/);
  const s3 = await readFile(new URL('season3-service.ts', dir), 'utf8') + await readFile(new URL('season3.ts', dir), 'utf8');
  assert.doesNotMatch(s3, /kg_pages|kg_hearts|kg_fights|pageByDevice/, '시즌 3 은 끝난 시즌의 표를 쓰지 않는다');
});
