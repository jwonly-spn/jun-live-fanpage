// 서버 시각에 맞춘 시계(docs/lib/clock.js — 시즌 2 첫 화면의 "남은 날"·"끝났어요").
//  2026-11-21 날짜 갈래 시험(launch.test.mjs)에서 시계 쪽만 남겼다 — 2026-12-01 예고를 걷어내며 예고/시즌 2 를 고르는 시험은 지웠다.
//  진짜 오늘 날짜에 기대지 않는다(시계·서버 답·저장소를 모두 지어내 넘긴다).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { SKEW_KEY, CLOCK_FILE, setSkew, siteNow, parseServerDate, askClock, syncClock } from '../docs/lib/clock.js';
import { S2_START, S2_END, seasonClock, clockText } from '../docs/lib/map-core.js';

const text = (name) => readFile(new URL('../docs/' + name, import.meta.url), 'utf8');
const kst = (s) => Date.parse(s + '+09:00');
const MID = kst('2026-12-15T12:00:00'), LAST = kst('2026-12-31T23:59:00');
// 지어낸 서버: Date 머리글로 serverNow() 를 답한다
const server = (serverNow, log = []) => async (url, opts) => { log.push({ url, opts }); return { headers: { get: (k) => (k.toLowerCase() === 'date' ? new Date(serverNow()).toUTCString() : null) } }; };
const store = (data = {}) => ({ data, getItem: (k) => (k in data ? data[k] : null), setItem: (k, v) => { data[k] = String(v); } });
const ASK = 'https://example.invalid/notice.json';

test('시즌 2 시각: 2026-12-01 00:00 ~ 12-31 23:59:59 한국 시각 · 서버 시각을 물을 파일이 있다', async () => {
  assert.equal(S2_START, Date.parse('2026-12-01T00:00:00+09:00'));
  assert.equal(S2_START, 1796050800000);
  assert.equal(S2_END, Date.parse('2026-12-31T23:59:59+09:00'));
  assert.equal(CLOCK_FILE, 'notice.json');
  assert.ok((await text(CLOCK_FILE)).length > 0);
});

test('서버 시각(Date 머리글)을 한 번 묻는다 — 방문자 시계가 며칠 빠르거나 늦어도 차이를 맞게 잰다 · 머리글만 · 기억해 둔 답은 쓰지 않음', async () => {
  for (const [skewName, skew] of [['맞는 시계', 0], ['3일 빠른 시계', 3 * 86400e3], ['20일 늦은 시계', -20 * 86400e3], ['2분 늦은 시계', -120e3]]) {
    const log = [];
    const r = await askClock({ fetchFn: server(() => MID, log), url: ASK, now: () => MID + skew });
    assert.equal(r.source, 'server', skewName);
    assert.ok(Math.abs(r.offset + skew) <= 1000, `${skewName}: 시계 차이 ${r.offset}`);
    assert.deepEqual([log.length, log[0].url, log[0].opts.method, log[0].opts.cache], [1, ASK, 'HEAD', 'no-store']);
  }
});

test('서버에 못 닿으면 차이 0(기기 시계 그대로) — 못 닿음 · 머리글 없음 · 깨진 머리글 · 늦은 답 · fetch 없음', async () => {
  const cases = {
    '못 닿음': async () => { throw new TypeError('Failed to fetch'); },
    '머리글 없음': async () => ({ headers: { get: () => null } }),
    '깨진 머리글': async () => ({ headers: { get: () => '어제쯤' } }),
    '늦은 답': () => new Promise(() => {}),
  };
  for (const [name, fetchFn] of Object.entries(cases)) {
    assert.deepEqual(await askClock({ fetchFn, url: ASK, now: () => MID, timeoutMs: 20 }), { offset: 0, source: 'local' }, name);
  }
  assert.deepEqual(await askClock({ fetchFn: null, url: ASK }), { offset: 0, source: 'local' });
  assert.equal(parseServerDate('Mon, 30 Nov 2026 15:00:00 GMT'), S2_START + 500, '초 단위로 잘린 머리글은 가운데(0.5초)로 본다');
  assert.equal(parseServerDate(''), null); assert.equal(parseServerDate(null), null);
});

test('시계 맞추기(syncClock): 서버가 답하면 차이를 이 창 저장소에만 적고, 이 창에서 다시 열면 묻지 않고 그 차이를 쓴다 · 못 닿으면 적지 않는다 · 막힌 저장소에서도 된다', async () => {
  const realNow = Date.now;
  try {
    const slow = -120e3, session = store(), local = store();
    const first = await syncClock({ fetchFn: server(() => MID), url: ASK, now: () => MID + slow, session });
    assert.equal(first.source, 'server');
    assert.ok(Math.abs(Number(session.data[SKEW_KEY]) + slow) <= 1000, '차이를 이 창에 적어 둔다');
    assert.deepEqual(local.data, {}, '오래 남는 저장소에는 적지 않는다(나중에 기기 시계를 고치면 틀린 값이 된다)');
    Date.now = () => MID + slow;
    assert.ok(Math.abs(siteNow() - MID) <= 1000, '맞춘 시계 = 서버 시각');
    setSkew(0);
    let asked = 0;
    const again = await syncClock({ fetchFn: async () => { asked++; throw new Error('묻지 않아야 한다'); }, url: ASK, session });
    assert.deepEqual([again.source, asked], ['remembered', 0]);
    assert.ok(Math.abs(again.offset + slow) <= 1000);
    assert.ok(Math.abs(siteNow() - MID) <= 1000, '적어 둔 차이를 바로 넣는다(묻기를 기다리지 않음)');
    // 못 닿으면: 0, 적지 않음
    setSkew(0);
    const s2 = store();
    const lost = await syncClock({ fetchFn: async () => { throw new Error('막힘'); }, url: ASK, session: s2, timeoutMs: 20 });
    assert.deepEqual([lost.source, lost.offset, s2.data[SKEW_KEY]], ['local', 0, undefined]);
    assert.equal(siteNow(), Date.now());
    // 깨진 적어 둔 값은 없는 것으로 보고 다시 묻는다
    const s3 = store({ [SKEW_KEY]: '깨진 값' });
    assert.equal((await syncClock({ fetchFn: server(() => MID), url: ASK, now: () => MID, session: s3 })).source, 'server');
    // 막힌 저장소(사생활 모드)
    const blocked = { getItem() { throw new Error('막힘'); }, setItem() { throw new Error('막힘'); } };
    assert.equal((await syncClock({ fetchFn: server(() => MID), url: ASK, now: () => MID, session: blocked })).source, 'server');
    assert.equal((await syncClock({ fetchFn: server(() => MID), url: ASK, now: () => MID, session: null })).source, 'server');
  } finally { Date.now = realNow; setSkew(0); }
});

test('맞춘 시계로 "남은 날": 기기 시계가 틀려도 서버 시각대로(마지막 날 밤에 기기 시계가 5분 빠르면 "끝났어요"가 아니다)', () => {
  const realNow = Date.now;
  try {
    Date.now = () => LAST + 5 * 60e3; // 기기는 벌써 1월 1일 0:04
    setSkew(-5 * 60e3);
    assert.equal(seasonClock(null, siteNow()).state, 'during');
    assert.equal(clockText(seasonClock(null, siteNow())), '오늘이 마지막 날이에요 · 밤 11시 59분에 끝나요');
    assert.equal(seasonClock(null, Date.now()).state, 'ended', '(기기 시계 그대로면 "끝났어요"로 보였을 것)');
    assert.equal(setSkew('깨진 값'), 0); assert.equal(setSkew(null), 0);
    assert.equal(siteNow(), Date.now());
  } finally { Date.now = realNow; setSkew(0); }
});

test('시작점(app.js)이 시계를 맞춘다: 화면 그리기와 따로(기다리지 않음) · 이 창 저장소 · 첫 화면이 맞춘 시계를 쓴다', async () => {
  const app = await text('app.js');
  assert.match(app, /^import \{ syncClock, siteNow, S3_START \} from '\.\/lib\/clock\.js';$/m);
  assert.match(app, /syncClock\(\{ url: new URL\('\.\/notice\.json', import\.meta\.url\)\.href, session \}\)\.catch\(\(\) => \{\}\)\.then\(\(\) => checkFront\(\)\);/);
  assert.doesNotMatch(app, /await syncClock/, '시계를 기다리지 않고 바로 그린다');
  assert.match(app, /try \{ return window\.sessionStorage; \} catch \{ return null; \}/, '막힌 저장소에서도 멈추지 않는다');
  assert.match(await text('views/home.js'), /map\.updatedAt : siteNow\(\), c = seasonClock\(map, now\)/);
});
