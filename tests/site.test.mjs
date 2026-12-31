// 사이트 전체(2026-11-15 시즌 2 "몬스터 영토전"): 첫 화면(영토 지도 · 아이디로 몬스터 찾기 · 땅 순위·소식 · 넓히는 법) · 몬스터 도감 · 스푼 연결 페이지(spoon.html).
// 시즌 1 화면(캐릭터 페이지 · DJ 페이지 · 옷 도감 · 입혀 보기 · 저장하기)과 그림은 걷어냈다 → 예전 주소는 첫 화면으로.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { computeBase, stripBase, parseRoute, buildPath, frontName } from '../docs/lib/route.js';

const B = '/jun-live-fanpage/';
test('첫 화면은 1월 1일 0시에 저절로 시즌 3이 된다 · 시즌 2 지도는 /map 에 남는다', async () => {
  const { S3_START } = await import('../docs/lib/clock.js');
  assert.equal(new Date(S3_START).toISOString(), '2026-12-31T15:00:00.000Z');
  assert.equal(frontName(S3_START - 1, S3_START), 'home');
  assert.equal(frontName(S3_START, S3_START), 'season3');
  assert.equal(frontName(S3_START, S3_START, '#find'), 'home', '아이디 찾기 옛 링크는 지도로');
  assert.match(await readFile(new URL('../supabase/functions/kiugi/season3.ts', import.meta.url), 'utf8'), /START = Date\.parse\("2027-01-01T00:00:00\+09:00"\)/, '서버와 같은 때');
});
test('시즌3 예고는 독립 주소로 열고 기본 화면과 아이디는 바꾸지 않는다', () => {
  for (const base of ['/', B]) {
    const path = buildPath(base, { name: 'season3' });
    assert.equal(path, base + 'season3');
    assert.deepEqual(parseRoute(path + '/', base), { name: 'season3' });
    assert.deepEqual(parseRoute(base, base, '?id=먼치'), { name: 'home', id: '먼치' });
    assert.equal(parseRoute(path + '/extra', base).name, 'notfound');
  }
});
const docs = fileURLToPath(new URL('../docs/', import.meta.url));
const text = (p) => readFile(docs + p, 'utf8');
// 주석을 뺀 코드(기록용 주석에 남은 예전 이름은 괜찮다)
const code = (src) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
async function siteScripts() {
  const out = ['app.js', 'api.js', 'mock.js', 'spoon.js'];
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

test('주소: 첫 화면·도감(?id= 아이디) · 시즌 1·예전 팬페이지 주소는 old(첫 화면으로 — 캐릭터 주소면 그 아이디) · 없는 주소', () => {
  for (const p of ['/jun-live-fanpage/', '/jun-live-fanpage', '/jun-live-fanpage/index.html', '/jun-live-fanpage/404.html']) assert.deepEqual(parseRoute(p, B), { name: 'front', id: '' }, p);
  assert.deepEqual(parseRoute('/', '/'), { name: 'front', id: '' });
  assert.deepEqual(parseRoute('/', '/', '?id=' + encodeURIComponent('밤톨')), { name: 'home', id: '밤톨' });
  assert.deepEqual(parseRoute('/dex', '/', '?id=' + encodeURIComponent('밤톨#먼치')), { name: 'dex', id: '밤톨#먼치' });
  assert.deepEqual(parseRoute('/dex/', '/', '?id=abc'), { name: 'dex', id: '' }, '아이디 모양이 아니면 빈칸');
  assert.deepEqual(parseRoute('/dex', '/', '?id=' + encodeURIComponent('밤 톨'.normalize('NFD'))), { name: 'dex', id: '밤톨' }, '풀어 쓴 한글·띄어쓰기 정리');
  for (const p of ['/items', '/k/nyangdj7', '/k/nyangdj7/x', '/p/haru', '/p/haru/story', '/studio', '/app']) assert.deepEqual(parseRoute(p, '/'), { name: 'old', id: '' }, p);
  assert.deepEqual(parseRoute('/k/nyangdj7/' + encodeURIComponent('밤톨'), '/'), { name: 'old', id: '밤톨' }, '시즌 1 캐릭터 주소 → 그 아이디로 찾기');
  for (const p of ['/xyz', '/dex/x', '/%E0%A4%A', '/kiugi/x']) assert.equal(parseRoute(p, '/').name, 'notfound', p);
  assert.equal(buildPath(B, { name: 'front' }), B);
  assert.equal(buildPath(B, { name: 'home' }), B + 'map');
  assert.deepEqual(parseRoute('/map/', '/'), { name: 'home', id: '' });
  assert.equal(buildPath('/', { name: 'home', id: '밤톨' }), '/map?id=' + encodeURIComponent('밤톨'));
  assert.equal(buildPath('/', { name: 'dex', id: '밤톨#먼치' }), '/dex?id=' + encodeURIComponent('밤톨#먼치'));
  assert.equal(buildPath('/', { name: 'dex', id: '<b>' }), '/dex', '이상한 아이디는 주소에 넣지 않는다');
});

test('모든 화면 모듈을 문법 오류 없이 읽는다 · 시즌 1 화면·그림·도구는 없다 · 시즌3 소원에만 닉네임을 표시한다', async () => {
  for (const f of (await siteScripts()).filter((x) => x !== 'app.js' && x !== 'spoon.js')) await import(`../docs/${f}`);
  for (const f of ['app.js', 'spoon.js']) {
    const r = spawnSync(process.execPath, ['--check', docs + f], { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
  }
  // 2026-12-01: 12월 1일 0시 전 예고 화면(views/teaser.js · lib/teaser-*.js · lib/me.js · lib/hearts.js · docs/teaser/)과 날짜 갈래(lib/launch.js · s2-app.js)를 걷어냈다 · lib/clock.js = 서버 시각에 맞춘 시계(시즌 2 첫 화면)
  assert.deepEqual((await readdir(docs + 'views')).sort(), ['boss.js', 'common.js', 'dex.js', 'home.js', 'monster-ui.js', 'season3-pinball.js', 'season3.js']);
  assert.deepEqual((await readdir(docs + 'lib')).sort(), ['boss-core.js', 'clock.js', 'dom.js', 'map-core.js', 'map-draw.js', 'monsters.js', 'route.js', 'sound-unlock.js', 'text.js']);
  for (const gone of ['s2-app.js', 'teaser', 'views/teaser.js', 'lib/launch.js', 'lib/me.js', 'lib/hearts.js']) assert.equal(existsSync(docs + gone), false, gone + ' 는 걷어냈다(시즌 2 예고)');
  for (const gone of ['shots-launch.cjs']) assert.equal(existsSync(fileURLToPath(new URL('../tools/' + gone, import.meta.url))), false, gone);
  for (const gone of ['kiugi-hd', 'kiugi-lite', 'pets', 'design', 'kiugi/r9', 'kiugi/kiugi-art.js', 'kiugi/season-s1.json']) assert.equal(existsSync(docs + gone), false, gone + ' 는 걷어냈다(시즌 1 그림)');
  for (const gone of ['make-lite-art.cjs', 'sync-kiugi-hd.mjs']) assert.equal(existsSync(fileURLToPath(new URL('../tools/' + gone, import.meta.url))), false, gone);
  for (const f of await siteScripts()) {
    const src = await text(f);
    assert.doesNotMatch(src, /views\/(character|items|kiugi|feed|cards|album|intro)\.js|lib\/(kiugi-draw|kiugi-hd|kiugi-save|try-on|raster|swr)\.js/, f + ': 걷어낸 시즌 1 모듈을 부르지 않는다');
    assert.doesNotMatch(code(src), /teaser|s2-app|launch\.js|kg_s2_(open|go)\b|\/(me|hearts)\.js'/, f + ': 걷어낸 예고 화면·날짜 갈래를 부르지 않는다');
    assert.doesNotMatch(src, /functions\/v1\/fanpage|fp-photos|팬페이지 꾸미기/, f);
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
  for (const f of ['views/home.js', 'views/dex.js', 'views/boss.js']) {
    const src = await text(f);
    assert.match(src, /nightTop\(app/, f + ': 맨 위 비공식 한 줄이 있는 머리줄');
    assert.match(src, /siteFoot\(app/, f + ': 바닥글');
  }
  const intro = await text('views/home.js');
  assert.doesNotMatch(intro, /\?demo=1/, '실제 사이트에는 예시 페이지 링크가 없다(2026-10-15)');
});

test('첫 화면(spec.md 7절): 지도 → 바로 아래 아이디 찾기 → 땅 순위·소식 → 넓히는 법 · 지도는 tr-snap/map.json 을 3분마다 · 1등 상 문구 · 남은 날', async () => {
  const { HOME_SECTIONS } = await import('../docs/views/home.js');
  assert.deepEqual(HOME_SECTIONS, ['mapHero', 'findSection', 'rankSection', 'monsterRankSection', 'howSection', 'feedSection', 'rulesSection']);
  const home = await text('views/home.js');
  assert.match(home, /main\.append\(hero\.el, findSection\(app, route\.id, [^)]*\)[^,]*\), hero\.rank, monsterRankSection\(app\), howSection\(app\), hero\.feed, rulesSection\(\)\)/, '차례: 찾기 → 땅 순위 → 몬스터 순위 → 넓히는 법 → 지도 소식 → 시즌 2 규칙(맨 아래 — 2026-12-04 사용자 "이런 규칙들 키우기.com 사이트 제일 하단에 규칙으로 적어놔")');
  assert.match(home, /readMapFile\(\{ fresh \}\)/); assert.match(home, /visibilitychange/, '화면이 숨으면 쉬고 다시 보이면 읽는다');
  const api = await import('../docs/api.js');
  assert.equal(api.MAP_URL, 'https://aksegkhhugqvvaidgvro.supabase.co/storage/v1/object/public/tr-snap/map.json');
  assert.equal(api.MAP_POLL_MS, 3 * 60e3);
  const mc = await import('../docs/lib/map-core.js');
  assert.equal(mc.PRIZE_TEXT, '1등 DJ에게 먼치킨 한 달 무료 이용권 + 상금 486스푼');
  for (const s of ['땅 순위', '몬스터 순위', '지도 소식', '아이디로 몬스터 찾기', '땅은 이렇게 넓혀요', '!산책', '!훈련 500', '!대표 이름', '!몬스터', '!참전']) assert.ok(home.includes(s), s);
  // 봇 명령어 목록과 같은 이름·뜻(검수 L14 · S7b): !냥 · !아이디 · !산책 1(데려가기·싸운다·1번 길) / !산책 2(지나가기·도망간다·2번 길)
  for (const s of ["cmd('!냥', '가진 냥 보기')", "cmd('!아이디 밤톨'", "cmd('!산책 1', '데려가기 · 싸운다 · 1번 길", "cmd('!산책 2', '지나가기 · 도망간다 · 2번 길"]) assert.ok(home.includes(s), s);
  // 2026-11-27 사용자 "산책은 10분 마다 훈련은 그냥 언제든" + 몬스터 골라 훈련(봇 !훈련 홍룡이 500 · !훈련 불 500): 산책·훈련을 묶은 글은 없다
  for (const s of ["cmd('!산책', '몬스터 만나기 · 경험치 · 냥 줍기 · 승부 (10분에 한 번)')", "cmd('!훈련 500', '냥 500으로 대표 몬스터 경험치 500 · !훈련 불 500 처럼 골라도 돼요 (언제든)')"]) assert.ok(home.includes(s), s);
  assert.doesNotMatch(home, /산책·훈련 합쳐|둘 중 하나/, '산책·훈련을 묶은 옛 글');
  // 그림 지도(Codex 대륙): 바탕 그림 · 땅 모양 · 땅 칸 — 휴대폰에서도 가볍게
  for (const [f, max] of [['s2/continent.webp', 400e3], ['s2/land.png', 250e3], ['s2/land-grid.json', 12e3]]) { const s = await stat(docs + f); assert.ok(s.size > 0 && s.size < max, `${f} ${s.size}`); }
  const draw = await text('lib/map-draw.js');
  assert.match(draw, /destination-in/, '물감은 땅 모양으로 잘라 바다 위로 넘치지 않는다');
});

test('도감: 18종 × 3단계 + 보스 6 · 속성별 · 상성 · 산책 길 · 대륙 이야기 · 드문 몬스터 · 설화(접어 둔 칸) · ?id= 면 만난 것은 색, 못 만난 것은 그림자(설화도 잠금)', async () => {
  const dex = await text('views/dex.js');
  for (const s of ['속성 상성', '자주 만나는 산책 길', '아직 못 만난 몬스터', '약점', 'shadow: Boolean(met)', '대륙 이야기', '설화 읽기', "h('details'", "h('summary'", '만나면 설화를 볼 수 있어요', "'???'"]) assert.ok(dex.includes(s), s);
  assert.doesNotMatch(dex, /12월 7일|12월 14일|곧 정해져요/, '그림·이름이 모두 나와 예전 안내는 뺐다');
  const ui = await text('views/monster-ui.js');
  assert.match(ui, /loading: 'lazy'/, '몬스터 그림은 화면 가까이 올 때 받는다');
  assert.match(ui, /곧 진화 모습이 나와요/); assert.match(ui, /드문 몬스터/);
  assert.match(ui, /'manifest\.json'/); assert.match(ui, /'season-s2\.json'/);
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
  const ico = await readFile(docs + 'favicon.ico');
  assert.deepEqual([...ico.subarray(0, 4)], [0, 0, 1, 0], 'ICO 머리');
  const robots = await text('robots.txt');
  assert.match(robots, /^User-agent: \*$/m);
  assert.doesNotMatch(robots, /^Disallow: *\/\s*$/m);
  assert.doesNotMatch(robots + index, /닉네임/);
});

test('모양: 보안 규칙상 style 속성을 쓰지 않고(위치·색은 CSSOM 만), 화면 클래스는 styles.css 에 있다 · 어두운 화면 색', async () => {
  const css = await text('styles.css');
  for (const cls of ['kg-unofficial', 'kg-topnote', 'kg-topnote-text', 'kg-topnote-x', 'fp-top', 'fp-logo', 'fp-foot-legal', 'kg-cmd', 'toast',
    's2-map-hero', 's2-map-head', 's2-map-scroll', 's2-map-stage', 's2-canvas', 's2-labels', 's2-label', 's2-who', 's2-map-overlay', 's2-legend', 's2-clock', 's2-prize',
    's2-board', 's2-rank', 's2-rank-row', 's2-feed', 's2-mrank', 's2-mrank-row', 's2-mrank-id', 's2-find', 's2-find-form', 's2-input', 's2-person', 's2-lead', 's2-mon-row', 's2-how-card', 's2-cmds', 's2-ring-line',
    'mon-art', 'mon-ph-ball', 'mon-ph-pips', 'mon-type', 'mon-soon', 's2-dex-banner', 's2-type', 's2-species', 's2-sp', 's2-stages', 's2-growth-list',
    's2-intro', 's2-intro-text', 's2-sp-head', 's2-rare', 's2-chips', 's2-lore', 's2-lore-in', 's2-lore-text', 's2-lore-stages', 's2-lore-stage', 's2-lore-dex', 's2-lore-locked'])
    assert.match(css, new RegExp(`\\.${cls}[\\s{.:,\\[]`), cls);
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
  assert.ok(j.text.trim().length > 0 && j.text.length <= NOTICE_MAX);
  assert.doesNotMatch(j.text, /닉네임|<|>/);
  const now = Date.parse('2026-10-18T20:00:00+09:00');
  assert.deepEqual(parseNotice({ id: 'a', text: '  점검  중이에요 ', until: '2026-10-19T06:00:00+09:00' }, now), { id: 'a', text: '점검 중이에요' });
  assert.equal(parseNotice({ id: 'a', text: '점검', until: '2026-10-18T19:00:00+09:00' }, now), null);
  assert.equal(parseNotice({ text: '   ' }, now), null);
  // from(2026-11-15): 미리 올려 둔 시즌 시작 공지는 그때부터
  assert.equal(parseNotice({ id: 'b', text: '시작했어요', from: '2026-10-19T00:00:00+09:00' }, now), null);
  assert.deepEqual(parseNotice({ id: 'b', text: '시작했어요', from: '2026-10-18T00:00:00+09:00' }, now), { id: 'b', text: '시작했어요' });
  assert.equal(parseNotice(j, Date.parse('2026-11-30T23:59:00+09:00')), null, '지금 공지는 12월 1일부터');
  assert.ok(parseNotice(j, Date.parse('2026-12-01T09:00:00+09:00')));
  const common = await text('views/common.js');
  assert.match(common, /return \[\s*noticeBar\(app\),\s*h\('p', \{ class: 'kg-unofficial' \}/);
  assert.match(common, /h\('p', \{ class: 'kg-topnote-text' \}, n\.text\)/);
});

// 2026-11-16 화면 점검(예고 화면 S2·S6 와 같은 고침)
test('시즌 1 주소로 오면 잠깐 뜨는 알림 대신 찾기 칸 맨 위에 남는 안내 + 이 브라우저에 저장한 내 아이디(읽기만 — 고치거나 보내지 않음)', async () => {
  const app = await text('app.js');
  assert.match(app, /moved = route\.name/);
  assert.match(app, /moved === 'old' \? '#find' : ''/, '시즌 1 주소는 찾기 칸으로');
  assert.match(app, /renderHome\(root, app, \{ \.\.\.route, moved \}\)/);
  assert.match(app, /if \(moved === 'notfound'\) import\('\.\/lib\/dom\.js'\)\.then\(\(\{ toast \}\) => toast\(MOVED\.notfound\)\)/, '없는 주소는 예전처럼 알림');
  const home = await text('views/home.js');
  assert.match(home, /findSection\(app, route\.id, route\.moved === 'old' \? oldNote\(app\) : null\)/);
  const { savedIds, OLD_NOTE_TEXT } = await import('../docs/views/home.js');
  assert.match(OLD_NOTE_TEXT, /11월 15일/);
  const writes = [];
  const store = (data) => ({ getItem: (k) => (k in data ? data[k] : null), setItem: (k) => writes.push(k), removeItem: (k) => writes.push(k) });
  const mine = JSON.stringify([{ slug: 'abcdefgh', id: '밤톨#먼치' }, { slug: 'abcdefgh', id: '<b>' }, { slug: 'bcdefghj', id: '사탕요정#쿠키' }, { slug: 'x', id: '밤톨#먼치' }]);
  assert.deepEqual(savedIds(store({ kg_mine: mine })), ['밤톨#먼치', '사탕요정#쿠키'], '모양이 맞는 아이디만, 한 번씩');
  assert.deepEqual(savedIds(store({ kg_me: JSON.stringify({ slug: 'abcdefgh', id: '달무리#먼치' }) })), ['달무리#먼치'], '예전 하나만 기억하던 kg_me 도');
  assert.deepEqual(savedIds(store({ kg_mine: '{깨진 글' })), []);
  assert.deepEqual(savedIds(null), []);
  assert.deepEqual(writes, [], '저장소는 읽기만');
  const fn = home.slice(home.indexOf('export function savedIds'), home.indexOf('// ---- 아이디로 몬스터 찾기'));
  assert.doesNotMatch(fn, /fetch|kiugiApi|setItem|removeItem/, '서버에 묻지 않고 저장소를 고치지 않는다');
  assert.match(await text('styles.css'), /\.s2-oldnote \{/);
});

test('읽는 글 12px 이상(지도 숫자·식민지 글·배지·단계 글·드문 표시) · 좁은 지도의 이름 깃발만 10px(2026-12-04 사용자 "모바일에 저 이름표 크기 좀 줄이자")', async () => {
  const all = await text('styles.css'), narrow = /^@container \(max-width: 640px\) \{ \.s2-label\.is-banner b \{ font-size: 10px;[^\n]*$/m;
  assert.match(all, narrow, '좁은 지도 이름 깃발 10px');
  assert.ok(all.search(narrow) > all.indexOf('.s2-label.is-banner b { font-family'), '좁은 지도 10px 규칙은 12px 규칙 뒤(같은 세기라 뒤에 있어야 이긴다)');
  const css = all.replace(narrow, '');
  const tiny = [...css.matchAll(/font-size: (?:max\()?(\d+(?:\.\d+)?)px/g)].map((m) => Number(m[1])).filter((n) => n > 0 && n < 12);
  assert.deepEqual(tiny, []);
});

// 2026-12-01 예고를 걷어낸 뒤(예전 launch.test.mjs 에서 옮김): 시작점 · 검색·공유용 글 · 찍기(stamp)
test('시작점(app.js) = 시즌 2 길잡이: 화면 모듈은 그 주소에 갈 때 받는다 · 예고·날짜 갈래 없음 · 주소로 날짜를 속이는 길 없음', async () => {
  const app = await text('app.js');
  for (const s of ["import('./views/boss.js')", "import('./views/dex.js')", "import('./views/home.js')"]) assert.ok(app.includes(s), s);
  assert.doesNotMatch(app, /^import [^\n]*from '\.\/(views\/|api\.js)/m, '화면 모듈은 정적 import 하지 않는다');
  assert.doesNotMatch(code(app), /teaser|s2-app|launch|decideScreen|LAUNCH_AT|s2-teaser/);
  assert.doesNotMatch(app, /\?now=|searchParams\.get\('now'\)/, '주소로 날짜를 속이는 길은 없다');
  assert.equal(computeBase('/app.js'), '/', '시작점 주소로 BASE 를 센다(예전 s2-app.js 와 같은 자리)');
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

test('찍기(stamp): 다시 찍어도 그대로 · 미리 받기는 시즌 2 화면이 처음 쓰는 모듈만(link 줄) · 지도 파일·supabase 는 처음부터 · 줄바꿈(CRLF/LF)이 달라도 같은 해시', async () => {
  const { plan, stampHtml, reachable } = (await import('node:module')).createRequire(import.meta.url)('../tools/stamp.cjs');
  const p = plan(), html = await text('index.html');
  assert.equal(stampHtml(html, p), html, 'node tools/stamp.cjs --check 가 "그대로예요"');
  const imports = JSON.parse(p.map).imports;
  assert.ok(!Object.keys(imports).some((m) => /teaser|launch|s2-app|\/(me|hearts)\.js$/.test(m)), '표에 걷어낸 모듈 없음');
  const pre = [...html.matchAll(/<link rel="modulepreload" href="([^"]+)">/g)].map((m) => m[1]);
  assert.deepEqual(pre, p.preload, '찍힌 미리 받기 = 지금 파일로 센 것');
  const used = reachable(undefined, '/app.js');
  for (const m of ['/app.js', '/lib/clock.js', '/lib/route.js', '/views/home.js', '/views/dex.js', '/views/common.js', '/api.js', '/lib/map-draw.js']) assert.ok(used.has(m) && pre.includes(imports[m]), m);
  for (const m of ['/views/boss.js', '/lib/sound-unlock.js', '/mock.js', '/kiugi/s2/battle/battle-scene.js']) assert.ok(!pre.includes(imports[m]), m + ' 는 처음부터 받지 않는다');
  assert.ok(html.indexOf('<script type="importmap">') < html.indexOf('<link rel="modulepreload"'), 'import map 이 먼저');
  assert.match(html, /<link rel="preconnect" href="https:\/\/aksegkhhugqvvaidgvro\.supabase\.co" crossorigin>/);
  assert.match(html, /<link rel="preload" href="https:\/\/aksegkhhugqvvaidgvro\.supabase\.co\/storage\/v1\/object\/public\/tr-snap\/map\.json" as="fetch" crossorigin>/);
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
