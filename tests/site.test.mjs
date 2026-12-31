// 사이트 전체: 화면은 시즌 3 현황 하나(첫 화면 = /season3) · 스푼 연결 페이지(spoon.html).
// 시즌 1 화면과 시즌 2 화면(영토 지도 · 아이디로 몬스터 찾기 · 몬스터 도감 · 보스전 보기)·그림은 걷어냈다 → 지난 주소는 첫 화면으로.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import * as routeLib from '../docs/lib/route.js';
import { computeBase, stripBase, parseRoute, buildPath } from '../docs/lib/route.js';

const B = '/jun-live-fanpage/';
test('첫 화면은 날짜와 상관없이 시즌 3 화면이다(날짜 갈래 없음) · 서버의 시즌 3 시작은 그대로', async () => {
  const clock = await import('../docs/lib/clock.js');
  assert.equal('S3_START' in clock, false, '사이트는 시작 날짜로 화면을 고르지 않는다');
  assert.equal('frontName' in routeLib, false);
  const app = await readFile(new URL('../docs/app.js', import.meta.url), 'utf8');
  assert.doesNotMatch(app, /frontName|S3_START|checkFront|waitStart/);
  assert.match(app, /document\.body\.dataset\.route = 'season3';/);
  assert.deepEqual([...app.matchAll(/import\('\.\/views\/([a-z0-9-]+)\.js'\)/g)].map((m) => m[1]), ['season3'], '화면은 시즌 3 하나');
  assert.match(await readFile(new URL('../supabase/functions/kiugi/season3.ts', import.meta.url), 'utf8'), /START = Date\.parse\("2027-01-01T00:00:00\+09:00"\)/, '서버의 시작 때는 그대로');
});
test('시즌3 현황은 /season3 로도 열린다 · 첫 화면과 같은 화면', () => {
  for (const base of ['/', B]) {
    const path = buildPath(base, { name: 'season3' });
    assert.equal(path, base + 'season3');
    assert.deepEqual(parseRoute(path + '/', base), { name: 'season3' });
    assert.deepEqual(parseRoute(base, base), { name: 'front' });
    assert.equal(parseRoute(path + '/extra', base).name, 'notfound');
  }
});
const docs = fileURLToPath(new URL('../docs/', import.meta.url));
const text = (p) => readFile(docs + p, 'utf8');
// 주석을 뺀 코드(기록용 주석에 남은 예전 이름은 괜찮다)
const code = (src) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
async function siteScripts() {
  const out = ['app.js', 'api.js', 'spoon.js'];
  for (const dir of ['lib', 'views']) for (const f of (await readdir(docs + dir)).filter((x) => x.endsWith('.js'))) out.push(`${dir}/${f}`);
  return out;
}

test('BASE 와 BASE 떼기', () => {
  assert.equal(computeBase('/jun-live-fanpage/app.js'), B);
  assert.equal(computeBase('/app.js'), '/');
  assert.equal(stripBase('/jun-live-fanpage/dex', B), 'dex');
  assert.equal(stripBase('/jun-live-fanpage', B), '');
  assert.equal(stripBase('/dex/', '/'), 'dex');
});

test('주소: 첫 화면 · 지난 주소(시즌 2 지도·도감·보스전·아이디 찾기 · 시즌 1 · 예전 팬페이지)는 old → 첫 화면으로 · 정말 없는 주소만 notfound', () => {
  for (const p of ['/jun-live-fanpage/', '/jun-live-fanpage', '/jun-live-fanpage/index.html', '/jun-live-fanpage/404.html']) assert.deepEqual(parseRoute(p, B), { name: 'front' }, p);
  assert.deepEqual(parseRoute('/', '/'), { name: 'front' });
  const id = '?id=' + encodeURIComponent('밤톨#먼치');
  // 시즌 2: 지도 · 도감 · 보스전 목록 · 보스전 보기 · 채팅 생중계 링크 · 아이디 찾기(?id=)
  for (const p of ['/map', '/map/', '/dex', '/dex/', '/boss', '/boss/', '/boss/abcdefghjkmn', '/boss/틀린번호', '/b/nyangdj7', '/b/x']) {
    assert.deepEqual(parseRoute(p, '/'), { name: 'old' }, p);
    assert.deepEqual(parseRoute(p, '/', id), { name: 'old' }, p + id);
    assert.deepEqual(parseRoute(B.slice(0, -1) + p, B), { name: 'old' }, B + p);
  }
  for (const q of ['?id=' + encodeURIComponent('밤톨'), id, '?id=abc', '?id=']) assert.deepEqual(parseRoute('/', '/', q), { name: 'old' }, '첫 화면에 붙은 아이디 찾기 ' + q);
  assert.deepEqual(parseRoute('/index.html', '/', id), { name: 'old' });
  // 시즌 1 · 예전 팬페이지
  for (const p of ['/items', '/k/nyangdj7', '/k/nyangdj7/x', '/k/nyangdj7/' + encodeURIComponent('밤톨'), '/p/haru', '/p/haru/story', '/studio', '/app']) assert.deepEqual(parseRoute(p, '/'), { name: 'old' }, p);
  for (const p of ['/xyz', '/%E0%A4%A', '/kiugi/x', '/s2/land.png', '/season3/x', '/mapx', '/bossy']) assert.equal(parseRoute(p, '/').name, 'notfound', p);
  // 사이트 안 링크는 첫 화면과 /season3 뿐 — 지난 화면 이름을 줘도 첫 화면
  assert.equal(buildPath(B, { name: 'front' }), B);
  for (const name of ['home', 'dex', 'boss', 'watch', 'live', 'old', 'notfound']) assert.equal(buildPath('/', { name, id: '밤톨', fight: 'abcdefghjkmn', slug: 'nyangdj7' }), '/', name);
});

test('시작점(app.js): 지난 주소·없는 주소는 주소창을 첫 화면 주소로 바꾸고(replaceState) 시즌 3 화면을 그린다 · 알림은 없는 주소에만', async () => {
  const app = await readFile(new URL('../docs/app.js', import.meta.url), 'utf8');
  assert.match(app, /if \(route\.name === 'old' \|\| route\.name === 'notfound'\) \{\s*history\.replaceState\(null, '', app\.link\(\{ name: 'front' \}\)\);/);
  assert.match(app, /if \(route\.name === 'notfound'\) import\('\.\/lib\/dom\.js'\)\.then\(\(\{ toast \}\) => toast\(MOVED\.notfound\)\)/, '없는 주소만 알림');
  assert.doesNotMatch(app, /MOVED\.old|#find/);
  assert.match(app, /notfound: '찾는 페이지가 없어서 첫 화면으로 왔어요\.'/);
  // 가짜 창에서 실제로 돌려 본다: 지난 주소마다 주소창이 "/" 로 바뀌고 시즌 3 화면을 부른다
  const run = async (pathname, search = '') => {
    const calls = [], toasts = [];
    const location = { pathname, search, hash: '', href: 'https://example.invalid' + pathname + search, origin: 'https://example.invalid' };
    const body = { dataset: {} };
    const sandbox = {
      location, history: { replaceState: (a, b, href) => { calls.push(href); const u = new URL(href, location.href); location.pathname = u.pathname; location.search = u.search; }, pushState() {} },
      document: { getElementById: (id) => (id === 'app' ? { replaceChildren() {} } : null), body, addEventListener() {}, createElement: () => ({}) },
      window: { sessionStorage: null, addEventListener() {}, scrollTo() {} }, console,
    };
    sandbox.window.location = location;
    let src = code(app).replace(/^import [^\n]*$/gm, '').replace(/import\.meta\.url/g, "'https://example.invalid/app.js'")
      .replace("import('./lib/dom.js')", 'Promise.resolve({ toast: (t) => toasts.push(t) })')
      .replace("await import('./views/season3.js')", '{ renderSeason3: () => { shown.push(body.dataset.route); } }');
    const shown = [];
    const fn = new Function('computeBase', 'parseRoute', 'buildPath', 'syncClock', 'shown', 'toasts', 'body', ...Object.keys(sandbox), 'return (async () => {' + src + '})()');
    await fn(computeBase, parseRoute, buildPath, async () => ({}), shown, toasts, body, ...Object.values(sandbox));
    await new Promise((r) => setTimeout(r, 0));
    return { calls, toasts, shown, at: location.pathname + location.search };
  };
  for (const [p, q] of [['/map', ''], ['/dex', '?id=%EB%B0%A4%ED%86%A8'], ['/boss', ''], ['/boss/abcdefghjkmn', ''], ['/b/nyangdj7', ''], ['/', '?id=%EB%B0%A4%ED%86%A8'], ['/k/nyangdj7/x', ''], ['/items', ''], ['/p/haru', ''], ['/studio', ''], ['/app', '']]) {
    const r = await run(p, q);
    assert.deepEqual(r.calls, ['/'], p + q + ' → 첫 화면 주소로');
    assert.equal(r.at, '/');
    assert.deepEqual(r.shown, ['season3'], p + q + ' → 시즌 3 화면');
    assert.deepEqual(r.toasts, [], p + q + ' 는 알리지 않는다');
  }
  const lost = await run('/xyz');
  assert.deepEqual([lost.calls, lost.shown, lost.toasts], [['/'], ['season3'], ['찾는 페이지가 없어서 첫 화면으로 왔어요.']]);
  for (const p of ['/', '/season3']) { const r = await run(p); assert.deepEqual([r.calls, r.shown, r.toasts, r.at], [[], ['season3'], [], p], p); }
});

test('모든 화면 모듈을 문법 오류 없이 읽는다 · 시즌 1 화면·그림·도구는 없다 · 시즌3 소원에만 닉네임을 표시한다', async () => {
  for (const f of (await siteScripts()).filter((x) => x !== 'app.js' && x !== 'spoon.js')) await import(`../docs/${f}`);
  for (const f of ['app.js', 'spoon.js']) {
    const r = spawnSync(process.execPath, ['--check', docs + f], { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
  }
  // 2026-12-01: 12월 1일 0시 전 예고 화면(views/teaser.js · lib/teaser-*.js · lib/me.js · lib/hearts.js · docs/teaser/)과 날짜 갈래(lib/launch.js · s2-app.js)를 걷어냈다 · lib/clock.js = 서버 시각에 맞춘 시계(시즌 2 첫 화면)
  assert.deepEqual((await readdir(docs + 'views')).sort(), ['common.js', 'season3-pinball.js', 'season3.js']);
  assert.deepEqual((await readdir(docs + 'lib')).sort(), ['clock.js', 'dom.js', 'route.js']);
  // 2027-01-01: 끝난 시즌 2 화면(지도 · 아이디 찾기 · 도감 · 보스전 보기)과 그림 · 체험용 가짜 자료를 걷어냈다
  for (const gone of ['s2', 'kiugi', 'mock.js', 'views/home.js', 'views/dex.js', 'views/boss.js', 'views/monster-ui.js', 'lib/map-core.js', 'lib/map-draw.js', 'lib/monsters.js', 'lib/boss-core.js', 'lib/sound-unlock.js']) assert.equal(existsSync(docs + gone), false, gone + ' 는 걷어냈다(시즌 2)');
  for (const gone of ['og-image', 'make-map-art.cjs', 'shots.cjs']) assert.equal(existsSync(fileURLToPath(new URL('../tools/' + gone, import.meta.url))), false, gone);
  for (const gone of ['s2-app.js', 'teaser', 'views/teaser.js', 'lib/launch.js', 'lib/me.js', 'lib/hearts.js']) assert.equal(existsSync(docs + gone), false, gone + ' 는 걷어냈다(시즌 2 예고)');
  for (const gone of ['shots-launch.cjs']) assert.equal(existsSync(fileURLToPath(new URL('../tools/' + gone, import.meta.url))), false, gone);
  for (const gone of ['kiugi-hd', 'kiugi-lite', 'pets', 'design', 'kiugi/r9', 'kiugi/kiugi-art.js', 'kiugi/season-s1.json']) assert.equal(existsSync(docs + gone), false, gone + ' 는 걷어냈다(시즌 1 그림)');
  for (const gone of ['make-lite-art.cjs', 'sync-kiugi-hd.mjs']) assert.equal(existsSync(fileURLToPath(new URL('../tools/' + gone, import.meta.url))), false, gone);
  for (const f of await siteScripts()) {
    const src = await text(f);
    assert.doesNotMatch(src, /views\/(character|items|kiugi|feed|cards|album|intro)\.js|lib\/(kiugi-draw|kiugi-hd|kiugi-save|try-on|raster|swr)\.js/, f + ': 걷어낸 시즌 1 모듈을 부르지 않는다');
    assert.doesNotMatch(code(src), /teaser|s2-app|launch\.js|kg_s2_(open|go)\b|\/(me|hearts)\.js'/, f + ': 걷어낸 예고 화면·날짜 갈래를 부르지 않는다');
    assert.doesNotMatch(src, /functions\/v1\/fanpage|fp-photos|팬페이지 꾸미기/, f);
    if (f !== 'spoon.js') assert.doesNotMatch(code(src), /시즌 ?2|영토|몬스터|보스전|도감|지도|tr-snap|kiugi\/s2|fights|name: '(home|dex|boss|watch|live)'/, f + ': 시즌 2 화면·글·링크·요청이 없다');
    if (f === 'views/season3.js') {
      const wishView = src.match(/function wishBook\(\) \{[\s\S]+?\n\}/)?.[0];
      assert.match(wishView, /wish\.nickname/);
      assert.match(wishView, /wish\.room/);
      assert.doesNotMatch(wishView, /userId|accountId|innerHTML|\.tag\b/);
      assert.doesNotMatch(src.replace(wishView, '').replace('소원과 닉네임, DJ 방 이름이 공개돼요.', ''), /닉네임|nickname/i);
    } else {
      assert.doesNotMatch(src, /닉네임|nickname/i, f + ': 시즌3 소원 외에는 닉네임을 다루지 않는다');
    }
  }
});

test('index.html = 404.html(SPA) · 보안 규칙 · 사이트 이름 "스푼 DJ 키우기"와 비공식 표시(맨 위·아래) · 화면마다 머리줄·바닥글', async () => {
  const index = await text('index.html');
  assert.equal(await text('404.html'), index);
  assert.match(index, /<html lang="ko">/, '<html> 에 클래스 없음(예고 s2-teaser · 시즌 1 할로윈 클래스 없음)');
  assert.match(index, /<title>키우기 시즌 3 · 드래곤볼 모으기 \| 스푼 DJ 키우기<\/title>/);
  assert.match(index, /스푼 공식 서비스가 아니에요/, '검색 설명에도 비공식');
  assert.match(index, /script-src 'self' 'sha256-[A-Za-z0-9+/=]+';/, '글로 적은 스크립트는 import map 하나만(2026-12-01 맨 위 작은 스크립트를 걷어냄)'); assert.match(index, /connect-src 'self' https:\/\/aksegkhhugqvvaidgvro\.supabase\.co/);
  assert.match(index, /img-src 'self' data:;/, '그림은 이 사이트 것만(몬스터·지도 그림 docs/)');
  assert.match(index, /href="https:\/\/cdn\.jsdelivr\.net\/npm\/pretendard@1\.3\.9\/dist\/web\/variable\/pretendardvariable-dynamic-subset\.css" integrity="sha384-[A-Za-z0-9+/=]{64}" crossorigin="anonymous"/, '글꼴 Pretendard(고정 판 + SRI)');
  assert.match(index, /style-src 'self' https:\/\/cdn\.jsdelivr\.net; font-src https:\/\/cdn\.jsdelivr\.net;/);
  assert.match(index, /href="https:\/\/cdn\.jsdelivr\.net\/npm\/@fontsource\/hahmlet@5\.3\.0\/800\.css" integrity="sha384-[A-Za-z0-9+\/=]{64}" crossorigin="anonymous"/, '지도 이름 글꼴 함렛(고정 판 + SRI — 2026-12-02)');
  const { plan } = (await import('node:module')).createRequire(import.meta.url)('../tools/stamp.cjs');
  assert.ok(index.includes(plan().cspHash), '찍은 import map 해시가 지금 파일과 같다(node tools/stamp.cjs)');
  assert.doesNotMatch(index, /\sstyle=|\sonclick=/);
  assert.deepEqual([...index.matchAll(/<script\b([^>]*)>/g)].map((m) => m[1].trim()), ['type="importmap"', `type="module" src="${plan().app}"`], '스크립트는 import map 과 시작점 app.js 뿐');
  const common = await import('../docs/views/common.js');
  assert.equal(common.BRAND, '스푼 DJ 키우기');
  assert.equal(common.UNOFFICIAL, '스푼 공식 서비스가 아니에요');
  assert.match(common.DISCLAIMER, /스푼\(Spoon\)이 만든 서비스가 아니고, 스푼과 제휴 관계도 아니에요/);
  const commonSrc = await text('views/common.js');
  assert.match(commonSrc, /'kg-unofficial' \}, UNOFFICIAL/, '맨 위 비공식 한 줄');
  assert.match(commonSrc, /'fp-foot-legal' \}, DISCLAIMER/, '맨 아래 비공식 안내');
  const s3 = await text('views/season3.js');
  assert.equal(s3.match(/root\.replaceChildren\(\.\.\.nightTop\(app\), [a-z]+, siteFoot\(app\)\)/g)?.length, 2, '예고·현황 모두 머리줄과 바닥글');
  assert.doesNotMatch(commonSrc + s3, /\?demo=1/, '실제 사이트에는 예시 페이지 링크가 없다(2026-10-15)');
  // 머리줄·바닥글의 사이트 안 링크는 첫 화면과 시즌 3 뿐
  assert.deepEqual([...new Set([...(commonSrc + s3).matchAll(/app\.link\(\{ name: '([a-z0-9]+)'/g)].map((m) => m[1]))].sort(), ['front', 'season3']);
  assert.doesNotMatch(commonSrc, /fp-foot-links|icon-only/);
});



test('공유·검색용 머리 정보: 파비콘 · 테마 색 · 공통 미리보기(og 그림 1200x630 — 서버가 주는 사이트 주소와 같은 주소) · robots.txt(막지 않음)', async () => {
  const index = await text('index.html');
  const meta = (attr, name) => new RegExp(`<meta ${attr}="${name.replace(/[.:]/g, '\\$&')}" content="([^"]*)">`).exec(index)?.[1];
  assert.match(index, /<link rel="icon" href="\/favicon\.ico">/);
  assert.equal(meta('name', 'theme-color'), '#1c1e20', '시즌 2 전황판 기본 바탕색(2026-12-01)');
  assert.equal(meta('property', 'og:site_name'), '스푼 DJ 키우기');
  assert.match(meta('property', 'og:title'), /시즌 3 · 드래곤볼 모으기/);
  assert.match(meta('property', 'og:description'), /비공식 팬 사이트.*스푼 공식 서비스가 아니에요/, '미리보기 글에도 비공식');
  assert.equal(meta('name', 'twitter:card'), 'summary_large_image');
  assert.deepEqual([meta('property', 'og:image:width'), meta('property', 'og:image:height')], ['1200', '630']);
  const { SITE } = await import('../supabase/functions/kiugi/handler.ts');
  assert.equal(SITE, 'https://xn--ok0bp87bn6g.com/');
  // 2026-12-01 예고를 걷어내며 미리보기 그림을 COMING SOON(teaser/og.png)에서 지도 그림(og.png)으로, 2027-01-01 시즌 3 그림(og-s3.png)으로
  assert.equal(meta('property', 'og:image'), 'https://www.xn--ok0bp87bn6g.com/og-s3.png', 'CNAME 과 같은 www 주소(2026-11-21)');
  assert.equal(meta('property', 'og:image:alt'), '키우기 시즌 3 드래곤볼 모으기 — 달밤 아래 나전함과 비공식 팬 사이트 안내', '그림 설명도 그림에 맞게');
  assert.equal((await text('CNAME')).trim(), 'www.xn--ok0bp87bn6g.com');
  for (const name of ['og.png', 'og-s3.png']) {
    const png = await readFile(docs + name);
    assert.equal(png.toString('ascii', 1, 4), 'PNG', name);
    assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1200, 630], name);
    assert.ok(png.length < 1024 * 1024, `${name} 는 1MB 보다 작다`);
  }
  assert.ok((await readFile(docs + 'og.png')).equals(await readFile(docs + 'og-s3.png')), '예전에 공유된 링크가 가리키는 og.png 도 시즌 3 그림(시즌 2 지도 그림은 걷어냈다)');
  const ico = await readFile(docs + 'favicon.ico');
  assert.deepEqual([...ico.subarray(0, 4)], [0, 0, 1, 0], 'ICO 머리');
  const robots = await text('robots.txt');
  assert.match(robots, /^User-agent: \*$/m);
  assert.doesNotMatch(robots, /^Disallow: *\/\s*$/m);
  assert.doesNotMatch(robots + index, /닉네임/);
});

test('모양: 보안 규칙상 style 속성을 쓰지 않고(위치·색은 CSSOM 만), 화면 클래스는 styles.css 에 있다 · 어두운 화면 색', async () => {
  const css = await text('styles.css');
  for (const cls of ['kg-unofficial', 'kg-topnote', 'kg-topnote-text', 'kg-topnote-x', 'fp-top', 'fp-logo', 'fp-foot-legal', 'toast', 'fp-season3', 's3-invite', 's3-lobby'])
    assert.match(css, new RegExp(`\\.${cls}[\\s{.:,\\[]`), cls);
  assert.doesNotMatch(css, /\.(s2|mon|bl|bv|bs)-|s3-return|s3-map\b|data-route="(home|dex|boss|watch|live)"|시즌 ?2|영지전|몬스터|보스전|도감/, '시즌 2 화면 모양은 걷어냈다');
  assert.match(css, /@media \(prefers-color-scheme: dark\)/);
  for (const f of await siteScripts()) assert.doesNotMatch(await text(f), /\bstyle:\s*['"`]|setAttribute\(\s*['"]style|\.innerHTML\s*=|insertAdjacentHTML/, f + ': style 속성·HTML 글 넣기 없음');
});

test('스푼 연결 페이지(spoon.html)는 그대로 있다', async () => {
  const html = await text('spoon.html');
  assert.match(html, /src="\/spoon\.js"/); assert.match(html, /href="\/spoon\.css"/);
  const js = await text('spoon.js');
  assert.match(js, /functions\/v1\/spoon-link\/callback/);
  for (const [f, src] of [['spoon.html', html], ['spoon.js', js]]) { assert.doesNotMatch(src, /JUN LIVE/, f); assert.match(src, /먼치킨/, f); }
  assert.match(html, /스푼이 만든 공식 서비스가 아니에요/, '비공식 표시');
});

test('공지(docs/notice.json): 모든 화면 맨 위(비공식 한 줄보다 먼저) · 글자로만 · until 지나면·빈 글이면 안 보임', async () => {
  const { parseNotice, NOTICE_MAX } = await import('../docs/views/common.js');
  const j = JSON.parse(await text('notice.json'));
  assert.equal(typeof j.text, 'string');
  assert.ok(j.text.length <= NOTICE_MAX);
  assert.doesNotMatch(j.text, /닉네임|<|>/);
  const now = Date.parse('2026-10-18T20:00:00+09:00');
  assert.deepEqual(parseNotice({ id: 'a', text: '  점검  중이에요 ', until: '2026-10-19T06:00:00+09:00' }, now), { id: 'a', text: '점검 중이에요' });
  assert.equal(parseNotice({ id: 'a', text: '점검', until: '2026-10-18T19:00:00+09:00' }, now), null);
  assert.equal(parseNotice({ text: '   ' }, now), null);
  // from(2026-11-15): 미리 올려 둔 시즌 시작 공지는 그때부터
  assert.equal(parseNotice({ id: 'b', text: '시작했어요', from: '2026-10-19T00:00:00+09:00' }, now), null);
  assert.deepEqual(parseNotice({ id: 'b', text: '시작했어요', from: '2026-10-18T00:00:00+09:00' }, now), { id: 'b', text: '시작했어요' });
  assert.equal(parseNotice(j, Date.parse('2027-01-01T09:00:00+09:00')), null, '지금은 공지가 없다(시즌 2 시작 공지는 걷어냈다)');
  assert.doesNotMatch(j.text, /시즌 ?2|몬스터|영토/);
  const common = await text('views/common.js');
  assert.match(common, /return \[\s*noticeBar\(app\),\s*h\('p', \{ class: 'kg-unofficial' \}/);
  assert.match(common, /h\('p', \{ class: 'kg-topnote-text' \}, n\.text\)/);
});


test('읽는 글 12px 이상', async () => {
  const css = await text('styles.css');
  const tiny = [...css.matchAll(/font-size: (?:max\()?(\d+(?:\.\d+)?)px/g)].map((m) => Number(m[1])).filter((n) => n > 0 && n < 12);
  assert.deepEqual(tiny, []);
});

// 2026-12-01 예고를 걷어낸 뒤(예전 launch.test.mjs 에서 옮김): 시작점 · 검색·공유용 글 · 찍기(stamp)
test('시작점(app.js): 화면 모듈은 그때 받는다 · 예고·날짜 갈래 없음 · 주소로 날짜를 속이는 길 없음', async () => {
  const app = await text('app.js');
  assert.ok(app.includes("import('./views/season3.js')"));
  assert.doesNotMatch(app, /^import [^\n]*from '\.\/(views\/|api\.js)/m, '화면 모듈은 정적 import 하지 않는다');
  assert.doesNotMatch(code(app), /teaser|s2-app|launch|decideScreen|LAUNCH_AT|s2-teaser|monster-ui|renderHome|renderDex|renderBoss/);
  assert.doesNotMatch(app, /\?now=|searchParams\.get\('now'\)/, '주소로 날짜를 속이는 길은 없다');
  assert.equal(computeBase('/app.js'), '/', '시작점 주소로 BASE 를 센다');
});

test('검색·공유용 글(meta)은 시즌 3 기간 내내 맞는 말 · 예고 말 없음 · 미리보기 그림은 시즌 3 그림(og-s3.png)', async () => {
  const html = await text('index.html');
  const meta = (attr, name) => new RegExp(`<meta ${attr}="${name.replace(/[.:]/g, '\\$&')}" content="([^"]*)">`).exec(html)?.[1];
  const words = [meta('name', 'description'), meta('property', 'og:title'), meta('property', 'og:description'), meta('property', 'og:image:alt'), /<title>([^<]*)<\/title>/.exec(html)[1], /<noscript>([\s\S]*?)<\/noscript>/.exec(html)[1]];
  for (const w of words) {
    assert.ok(w && w.length > 0);
    assert.doesNotMatch(w, /COMING SOON|곧 시작|시작됐어요|시작했어요|카운트다운|예고|진행 중|지금 열렸/, w);
  }
  assert.match(meta('name', 'description'), /2027년 1월 1일 0시~1월 31일 0시/);
  assert.match(meta('property', 'og:description'), /1월 31일 0시까지/);
  assert.equal(meta('property', 'og:image'), 'https://www.xn--ok0bp87bn6g.com/og-s3.png');
  assert.doesNotMatch(html, /teaser|s2-teaser|kg_s2_(open|go)|1796050800000/, '예고 그림·클래스·날짜 갈래 흔적 없음');
});

test('찍기(stamp): 다시 찍어도 그대로 · 미리 받기는 시작점에서 닿는 모듈만(link 줄) · supabase 는 처음부터 잇고 지도 파일은 받지 않는다 · 줄바꿈(CRLF/LF)이 달라도 같은 해시', async () => {
  const { plan, stampHtml, reachable } = (await import('node:module')).createRequire(import.meta.url)('../tools/stamp.cjs');
  const p = plan(), html = await text('index.html');
  assert.equal(stampHtml(html, p), html, 'node tools/stamp.cjs --check 가 "그대로예요"');
  const imports = JSON.parse(p.map).imports;
  assert.deepEqual(Object.keys(imports), ['/app.js', '/api.js', '/lib/clock.js', '/lib/dom.js', '/lib/route.js', '/views/common.js', '/views/season3-pinball.js', '/views/season3.js'], '표에 걷어낸 모듈 없음');
  const pre = [...html.matchAll(/<link rel="modulepreload" href="([^"]+)">/g)].map((m) => m[1]);
  assert.deepEqual(pre, p.preload, '찍힌 미리 받기 = 지금 파일로 센 것');
  const used = reachable(undefined, '/app.js');
  for (const m of Object.keys(imports)) assert.ok(used.has(m) && pre.includes(imports[m]), m);
  assert.ok(html.indexOf('<script type="importmap">') < html.indexOf('<link rel="modulepreload"'), 'import map 이 먼저');
  assert.match(html, /<link rel="preconnect" href="https:\/\/aksegkhhugqvvaidgvro\.supabase\.co" crossorigin>/);
  assert.doesNotMatch(html, /tr-snap|map\.json|rel="preload"/, '시즌 2 지도 파일은 미리 받지 않는다');
  // 줄바꿈만 다른 사본(git core.autocrlf)에서도 같은 해시·같은 글
  const { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os'), path = await import('node:path');
  const { modules } = (await import('node:module')).createRequire(import.meta.url)('../tools/stamp.cjs');
  const tmp = mkdtempSync(path.join(tmpdir(), 'kiugi-stamp-'));
  try {
    const flip = (t) => (t.includes('\r\n') ? t.replace(/\r\n/g, '\n') : t.replace(/\n/g, '\r\n'));
    for (const m of [...modules(), '/styles.css', '/index.html']) {
      const to = path.join(tmp, m.slice(1));
      mkdirSync(path.dirname(to), { recursive: true });
      writeFileSync(to, flip(readFileSync(path.join(docs, m.slice(1)), 'utf8')));
    }
    const q = plan(tmp);
    assert.equal(q.map, p.map, '줄바꿈만 바뀌면 해시가 같다');
    assert.equal(q.css, p.css);
    const flipped = readFileSync(path.join(tmp, 'index.html'), 'utf8');
    assert.equal(stampHtml(flipped, q), flipped, '줄바꿈이 다른 사본에서도 --check 가 그대로');
  } finally { rmSync(tmp, { recursive: true, force: true }); }
});
