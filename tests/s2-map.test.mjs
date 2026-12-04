// 시즌 2 영토 지도 계산(docs/lib/map-core.js — DOM 없음) · 체험 지도(docs/mock.js simulate) · 그림 지도 땅 칸(docs/s2/land-grid.json)
//  지도 파일 약속(spec.md 5절 — 영토 서버 tr-snap/map.json): owner·col = "값*개수" 줄인 글, 바다 -2 · 숲 -1 · DJ = djs[].id
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as mc from '../docs/lib/map-core.js';
import { simulate, DEMO_DJS } from '../docs/mock.js';

const docs = new URL('../docs/', import.meta.url);
const grid = JSON.parse(await readFile(new URL('s2/land-grid.json', docs), 'utf8'));
const land = mc.landFromGrid(grid);
const { grow: _grow, growAt: _growAt, ...plainGrid } = grid; // 새 땅 없는 예전 모양
// (x, y) 가 고리들 안인가(짝홀 규칙 — 화면이 쓰는 evenodd 와 같다)
const inside = (rings, x, y) => { let c = false; for (const r of rings || []) for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) { const xi = r[i], yi = r[i + 1], xj = r[j], yj = r[j + 1]; if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c; } return c; };

test('줄인 글(RLE): "값*개수" 와 값 쌍·풀어 쓴 배열을 읽고, 길이가 다르거나 모양이 틀리면 null · 만들고 다시 읽으면 같다', () => {
  assert.deepEqual([...mc.decodeRle('-2*3,-1,4*2', 6)], [-2, -2, -2, -1, 4, 4]);
  assert.deepEqual([...mc.decodeRle(' 1 * 2 , 0 ', 3)], [1, 1, 0]);
  assert.deepEqual([...mc.decodeRle([[5, 2], [-1, 1]], 3)], [5, 5, -1]);
  assert.deepEqual([...mc.decodeRle([1, 2, 3], 3)], [1, 2, 3]);
  // 칸 3개짜리: 모자람 · 넘침 · 글자 · 개수 0 · 빈 글 · 빈 칸 · 모양이 아님
  for (const bad of ['1*2', '1*5', 'x', '1*0,1*3', '', '1,,2', '1.5*3', null, 3, { a: 1 }, [[1, 2, 3]]]) assert.equal(mc.decodeRle(bad, 3), null, JSON.stringify(bad));
  const v = [-2, -2, -1, 3, 3, 3, -1, 7, -2];
  assert.equal(mc.encodeRle(v), '-2*2,-1,3*3,-1,7,-2');
  assert.deepEqual([...mc.decodeRle(mc.encodeRle(v), v.length)], v);
});

test('그림 지도 땅 칸(docs/s2/land-grid.json): 240×150(2026-12-04 넓힘), 0·1 만 · 지금 대륙은 판 가운데(60·37 칸부터) 120×75 안에만 · 규칙 글 · 절차 대륙은 그대로(서버와 같은 모양)', () => {
  assert.ok(land, 'land-grid.json 을 읽는다');
  assert.equal(land.w, mc.GW); assert.equal(land.h, mc.GH); assert.deepEqual([mc.GW, mc.GH, mc.HOME_W, mc.HOME_H, mc.HOME_X, mc.HOME_Y], [240, 150, 120, 75, 60, 37]);
  const n = land.land.reduce((s, x) => s + x, 0);
  assert.ok(n > 3500 && n < 6500, `땅 칸 ${n}`);
  for (let i = 0; i < land.land.length; i++) if (land.land[i]) { const x = i % mc.GW - 60, y = Math.floor(i / mc.GW) - 37; assert.ok(x >= 0 && y >= 0 && x < 120 && y < 75, `칸 ${i} 는 지금 대륙 자리 밖`); }
  assert.match(grid.rule, /20×20 픽셀/);
  // 그 자리만 떼면(cropGrid) 예전 120×75 땅 칸과 같은 모양
  const home = mc.cropGrid(land);
  assert.equal(home.w, 120); assert.equal(home.h, 75); assert.equal(home.land.reduce((s, x) => s + x, 0), n);
  // 절차 대륙(그림이 없을 때 — report.html MapCore 와 같은 식): 바뀌면 서버와 어긋나니 칸 수를 고정해 둔다(서버 map.mjs makeLand override 없음 = 16524)
  const c = mc.continent();
  assert.equal(c.length, 36000);
  assert.equal(c.reduce((s, x) => s + x, 0), 16524);
});

test('지도 파일 읽기: DJ id 로 칸 잇기 · 바다(-2)가 있으면 그 모양 · %·식민지 % 는 서버 값, 없으면 칸으로 셈 · 모르는 값은 숲', () => {
  const w = 10, h = 8, N = w * h;
  const owner = Array(N).fill(-2), col = Array(N).fill(-1);
  for (let y = 2; y < 6; y++) for (let x = 2; x < 8; x++) owner[y * w + x] = -1;
  for (const i of [22, 23, 32, 33]) owner[i] = 7;
  for (const i of [26, 27, 36]) owner[i] = 9;
  owner[37] = 55; // 모르는 DJ → 숲
  col[36] = 7; // 9가 가진 칸, 원래 주인 7(식민지)
  const m = mc.parseMap({ grid: { w, h }, owner: mc.encodeRle(owner), col: mc.encodeRle(col), djs: [{ id: 7, name: ' 별사탕 ', color: '#e34948', pct: 12.5, cap: 22 }, { id: 9, name: '구름빵', dayDelta: 0.6 }], feed: ['보스 토벌 성공', { text: '영지전', at: '2026-12-02T12:00:00Z' }, 3], prize: {} });
  assert.equal(m.landCells, 24);
  assert.equal(m.djs[0].name, '별사탕');
  assert.equal(m.djs[0].pct, 12.5, '서버가 준 % 그대로');
  assert.equal(m.djs[1].cells, 3); assert.equal(Math.round(m.djs[1].pct * 100) / 100, 12.5, '칸으로 셈(3/24)');
  assert.equal(m.djs[1].colPct, (1 / 24) * 100); assert.equal(m.djs[0].ruledPct, (1 / 24) * 100);
  assert.equal(m.owner[37], mc.WILD);
  assert.equal(m.djs[0].cap, 22); assert.equal(m.djs[1].cap, null);
  assert.equal(m.feed.length, 2); assert.equal(m.feed[1].at, Date.parse('2026-12-02T12:00:00Z'));
  assert.equal(m.prize, mc.PRIZE_TEXT);
  assert.equal(mc.deltaText(m.djs[1].dayDelta), '어제보다 +0.6%');
  assert.equal(mc.deltaText(-0.44), '어제보다 −0.4%'); assert.equal(mc.deltaText(0.01), '어제와 같아요'); assert.equal(mc.deltaText(null), '');
  // id 가 정수가 아니면 차례 번호
  const m2 = mc.parseMap({ grid: { w, h }, owner: mc.encodeRle(owner.map((v) => (v === 7 ? 0 : v === 9 ? 1 : v === 55 ? -1 : v))), djs: [{ id: 'a', name: '가' }, { name: '나' }] });
  assert.equal(m2.djs[0].cells, 4); assert.equal(m2.djs[1].cells, 3);
  // 모양이 틀리면 null
  for (const bad of [null, [], { owner: '1*3' }, { grid: { w: 5, h: 5 }, owner: '-1*25' }, { grid: { w, h }, owner: '-1*79' }]) assert.equal(mc.parseMap(bad), null, JSON.stringify(bad));
});

test('바다가 없는 지도 파일은 그림 지도 땅 칸(setDefaultLand), 그것도 없으면 절차 대륙 · 지도 파일이 없을 때(emptyMap)도 같은 땅', () => {
  const allWild = mc.encodeRle(Array(mc.GW * mc.GH).fill(-1));
  mc.setDefaultLand(null);
  assert.equal(mc.parseMap({ owner: allWild }).landCells, 16524, '절차 대륙');
  mc.setDefaultLand(land);
  const n = land.land.reduce((s, x) => s + x, 0);
  assert.equal(mc.parseMap({ owner: allWild }).landCells, n, '그림 지도 땅 칸');
  assert.equal(mc.emptyMap().landCells, n);
  assert.equal(mc.emptyMap().empty, true);
  mc.setDefaultLand(null);
});

test('체험 지도(mock simulate): 지도 파일 모양 그대로 · 그림 지도 땅에서 · 식민지가 생기고 "○○ 땅 · △△ 지배 중" · 이름표 자리는 지도 안', () => {
  const j = simulate({ djs: 5, day: 20, land: land.land });
  assert.equal(typeof j.owner, 'string'); assert.equal(j.grid.w, mc.GW);
  for (const d of j.djs) { assert.ok(Number.isInteger(d.id)); assert.ok(DEMO_DJS.includes(d.name)); assert.ok(Number.isFinite(d.pct)); }
  const m = mc.parseMap(j);
  assert.equal(m.landCells, land.land.reduce((s, x) => s + x, 0), '바다(-2)를 넣었다');
  for (let i = 0; i < m.N; i++) if (!land.land[i]) assert.equal(m.owner[i], mc.SEA);
  const col = mc.coloniesOf(m);
  assert.ok(col.length >= 1, '20일이면 식민지가 있다');
  for (const c of col) { assert.match(mc.colonyText(c), /^.+ 땅 · .+ 지배 중$/); assert.notEqual(c.ruler, c.from); }
  const L = mc.labelsOf(m);
  assert.equal(L.length, 5);
  for (const l of L) { assert.ok(l.x > 0 && l.x < 1 && l.y > 0 && l.y < 1, l.name); assert.equal(m.owner[l.cap], l.k, '기지는 자기 땅'); }
  const r = mc.ranking(m);
  for (let i = 1; i < r.length; i++) assert.ok(r[i - 1].pct >= r[i].pct);
  // 같은 지도 / 다른 지도
  assert.equal(mc.sameMap(m, mc.parseMap(j)), true);
  assert.equal(mc.sameMap(m, mc.parseMap(simulate({ djs: 5, day: 21, land: land.land }))), false);
});

test('지도 색: 처음 16색은 모두 다르고 파랑 계열이 없다 · 그 뒤 만든 색도 파랑을 피한다 · 서버가 파랑을 주면 바꾼다 · 같은 번호는 늘 같은 색', () => {
  const key = (c) => c.join(',');
  assert.equal(new Set(mc.MAP_PALETTE.map(key)).size, 16);
  for (let i = 0; i < 200; i++) assert.equal(mc.isBlueish(mc.paletteColor(i)), false, `${i}: ${mc.paletteColor(i)}`);
  // 처음 16색끼리는 서로 충분히 멀다(빨강·초록·파랑 차이 합)
  for (let a = 0; a < 16; a++) for (let b = a + 1; b < 16; b++) {
    const [x, y] = [mc.MAP_PALETTE[a], mc.MAP_PALETTE[b]];
    assert.ok(Math.abs(x[0] - y[0]) + Math.abs(x[1] - y[1]) + Math.abs(x[2] - y[2]) > 60, `${a}·${b} 가 너무 비슷하다`);
  }
  assert.deepEqual(mc.djColor('#3b86d1', 4), mc.paletteColor(4), '파랑은 바꾼다');
  assert.deepEqual(mc.djColor('#e34948', 4), [227, 73, 72], '파랑이 아니면 서버 색');
  assert.deepEqual(mc.djColor('rgb(10, 200, 30)', 1), [10, 200, 30]);
  assert.deepEqual(mc.djColor('nope', 3), mc.paletteColor(3));
  assert.deepEqual(mc.paletteColor(40), mc.paletteColor(40));
});

test('지도 색 겹침(2026-12-02 다미 #1baf7a · 벼리 #29ae7c 가 구별이 안 됨): 먼저 들어온 방은 제 색, 늦게 온 비슷한 색은 앞 방들과 먼 색으로 · 늘 같은 결과', () => {
  const w = 12, h = 8, owner = Array(w * h).fill(-1);
  [[2, 0], [0, 1], [1, 2], [4, 3], [6, 4], [3, 5]].forEach(([id, row]) => { for (let x = 0; x < 3; x++) owner[row * w + x] = id; });
  const djs = [{ id: 2, color: '#008300' }, { id: 1, color: '#eda100' }, { id: 0, color: '#e34948' }, { id: 4, color: '#1baf7a' }, { id: 3, color: '#6250d6' }, { id: 6, color: '#29ae7c' }].map((d) => ({ ...d, name: 'DJ' + d.id }));
  const m = mc.parseMap({ grid: { w, h }, owner: mc.encodeRle(owner), djs });
  const by = (id) => m.djs.find((d) => d.key === String(id)).rgb;
  assert.ok(mc.colorGap([0x1b, 0xaf, 0x7a], [0x29, 0xae, 0x7c]) < 5, '서버 색 둘은 거의 같다');
  assert.deepEqual(by(4), [0x1b, 0xaf, 0x7a], '먼저 들어온 방(4)은 제 색');
  for (const id of [0, 1, 2, 3]) assert.deepEqual(by(id), mc.djColor(djs.find((d) => d.id === id).color, id), `${id} 는 제 색(파랑이면 예전처럼 바꾼 색)`);
  for (const a of m.djs) for (const b of m.djs) if (a !== b) assert.ok(mc.colorGap(a.rgb, b.rgb) >= mc.COLOR_GAP_MIN, `${a.key}·${b.key} 색이 너무 비슷하다`);
  assert.equal(mc.isBlueish(by(6)), false, '바꾼 색도 파랑이 아니다');
  assert.deepEqual(mc.parseMap({ grid: { w, h }, owner: mc.encodeRle(owner), djs }).djs.map((d) => d.rgb), m.djs.map((d) => d.rgb), '같은 지도면 같은 색');
  // 많아도(40개) 멈추지 않고 모두 색이 있다
  const many = Array.from({ length: 40 }, (_, i) => ({ id: i, name: 'D' + i, color: '#1baf7a' }));
  const mm = mc.parseMap({ grid: { w: 40, h: 8 }, owner: mc.encodeRle(Array.from({ length: 320 }, (_, i) => (i < 40 ? i : -1))), djs: many });
  assert.equal(mm.djs.filter((d) => Array.isArray(d.rgb) && d.rgb.length === 3).length, 40);
});

test('식민지(2026-12-02 사용자 "식민지 표시 때문에 너무 거슬려 · 색깔로만"): 지금 가진 DJ 색 하나로만 칠한다(원래 주인 줄무늬 없음) · 이름표는 DJ 마다 한 번', () => {
  const w = 30, h = 12, N = w * h, owner = Array(N).fill(-1), col = Array(N).fill(-1);
  const box = (x0, y0, x1, y1, v, c = -1) => { for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { owner[y * w + x] = v; col[y * w + x] = c; } };
  box(0, 0, 8, 6, 1); // 1 의 본 땅(기지 0번 칸)
  box(20, 0, 30, 12, 2); // 2 의 본 땅
  box(21, 2, 30, 7, 1, 2); // 2 땅 안에 1 의 식민지 45칸
  const m = mc.parseMap({ grid: { w, h }, owner: mc.encodeRle(owner), col: mc.encodeRle(col), djs: [{ id: 1, name: '먼치', color: '#e34948', cap: 0 }, { id: 2, name: '나비', color: '#008300', cap: 29 }] });
  assert.deepEqual(mc.labelsOf(m).map((l) => l.name), ['먼치', '나비'], '떨어진 식민지에 이름을 또 달지 않는다');
  assert.equal(m.djs[m.col[4 * w + 24]].name, '나비', '누르면 "원래 나비 땅" 을 알 수 있게 원래 주인은 그대로 읽어 둔다');
  // 그리기: 식민지 칸은 지금 가진 DJ 색 하나(줄무늬 없음) — 잉크 경계도 먼치 고리 안, 나비 고리 밖
  const F = mc.fieldsOf(m);
  assert.equal(F.col, undefined, '식민지 줄무늬 몫을 만들지 않는다');
  const B = mc.bordersOf(F);
  assert.ok(inside(B.get('1'), 25.5, 4.5), '식민지 한가운데는 먼치 땅으로 칠한다');
  assert.ok(!inside(B.get('2'), 25.5, 4.5), '나비 고리는 식민지를 비워 둔다');
});

test('그리기: 컴퓨터 그림(renderMap)은 모든 칸을 칠하고, 그림 지도 잉크 경계(bordersOf)는 DJ 땅만 두른다(숲 한가운데·바다는 밖)', () => {
  mc.setDefaultLand(land);
  const j = simulate({ djs: 3, day: 6, land: land.land }), m = mc.parseMap(j), F = mc.fieldsOf(m);
  const S = 2, CW = m.w * S, CH = m.h * S, tex = mc.paperTexture(CW, CH);
  const a = new Uint8ClampedArray(CW * CH * 4);
  mc.renderMap(a, { ...mc.terrain(m.land, m.w, m.h), S, CW, CH, tex }, F);
  for (let p = 3; p < a.length; p += 4) assert.equal(a[p], 255);
  const B = mc.bordersOf(F), all = [...B.values()].flat();
  const cap = m.djs[0].cap, cx = (cap % m.w) + 0.5, cy = Math.floor(cap / m.w) + 0.5;
  assert.ok(inside(B.get(m.djs[0].key), cx, cy), '기지 칸은 그 DJ 고리 안');
  assert.ok(!inside(all, 0.5, 0.5), '구석 바다는 고리 밖');
  // 숲 한가운데(주변 3칸 안에 DJ 땅이 없는 숲)
  const deep = [...Array(m.N).keys()].find((i) => { if (m.owner[i] !== mc.WILD) return false; const x = i % m.w, y = Math.floor(i / m.w); for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) { const k = (y + dy) * m.w + x + dx; if (m.owner[k] >= 0) return false; } return true; });
  assert.ok(!inside(all, (deep % m.w) + 0.5, Math.floor(deep / m.w) + 0.5), '숲 한가운데는 고리 밖(그림 그대로)');
  // 번지듯: 섞은 몫은 두 몫 사이(경계용 몫도 같이)
  const F2 = mc.fieldsOf(mc.parseMap(simulate({ djs: 3, day: 9, land: land.land }))), mid = mc.mixFields(F, F2, 0.5);
  const key = [...F2.own.keys()][0], i = cap;
  assert.ok(Math.abs(mid.own.get(key)[i] - ((F.own.get(key)?.[i] || 0) + F2.own.get(key)[i]) / 2) < 1e-6);
  assert.ok(Math.abs(mid.reach.own.get(key)[i] - ((F.reach.own.get(key)?.[i] || 0) + F2.reach.own.get(key)[i]) / 2) < 1e-6);
  assert.ok(mc.bordersOf(mid).size > 0);
  assert.equal(mc.mixFields(F, F2, 1), F2);
  mc.setDefaultLand(null);
});

test('잉크 경계(2026-12-02 사용자 "이 지도 진짜 이게 최선이야?"): 이웃 DJ 경계는 꼭 맞고 · 해안 쪽은 바다로 넓혀 두르고 · 한 칸짜리 부스러기는 그리지 않는다', () => {
  const w = 24, h = 12, N = w * h, owner = Array(N).fill(-1);
  const box = (x0, y0, x1, y1, v) => { for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) owner[y * w + x] = v; };
  box(0, 0, w, 1, -2); box(0, h - 1, w, h, -2); // 위·아래 바다
  box(2, 1, 10, 11, 1); box(10, 1, 18, 11, 2); // 먼치 | 나비(맞닿음)
  owner[5 * w + 21] = 1; // 숲 속 한 칸짜리 먼치 땅
  const m = mc.parseMap({ grid: { w, h }, owner: mc.encodeRle(owner), djs: [{ id: 1, name: '먼치', color: '#e34948' }, { id: 2, name: '나비', color: '#008300' }] });
  const F = mc.fieldsOf(m), B = mc.bordersOf(F), a = B.get('1'), b = B.get('2');
  for (let y = 2; y < 10; y++) {
    assert.ok(inside(a, 9.7, y + 0.5) && !inside(b, 9.7, y + 0.5), `경계 왼쪽(${y})은 먼치만`);
    assert.ok(inside(b, 10.3, y + 0.5) && !inside(a, 10.3, y + 0.5), `경계 오른쪽(${y})은 나비만`);
  }
  assert.ok(inside(a, 6, 0.6), '해안: 바다 쪽으로 넓혀 둘러서 띠·선이 땅 그림 밖(바다)에 놓인다');
  assert.ok(!inside(a, 21.5, 5.5), '한 칸짜리 부스러기는 고리가 없다');
  assert.equal(a.length, 1, '먼치 고리는 하나');
  assert.ok(Math.abs(mc.ringArea(mc.contours(Float32Array.from({ length: 9 * 9 }, (_, i) => ((i % 9) >= 3 && (i % 9) < 6 && i >= 27 && i < 54 ? 1 : -1)), 9, 9)[0])) > 4, '3×3 덩어리는 고리 하나');
});

test('지방(2026-12-02 — 전략 게임 지도처럼 지방째 칠한다): 모든 땅 칸이 지방 하나에 들고 · 늘 같은 나눔 · 지방 땅 40% 이상 가진 DJ 가 주인 · 이름은 길쭉한 땅을 따라 기울인다', () => {
  const P = mc.provincesOf(land.land, land.w, land.h), P2 = mc.provincesOf(land.land, land.w, land.h);
  assert.deepEqual([...P.id], [...P2.id], '늘 같은 나눔');
  for (let i = 0; i < land.land.length; i++) assert.equal(P.id[i] >= 0, Boolean(land.land[i]), `칸 ${i}`);
  assert.ok(P.n > 80 && P.n < 400, `지방 ${P.n}개`);
  // 한 지방을 골라 칸 절반(40% 넘게)을 먼치, 나머지는 숲 → 그 지방 전체가 먼치 · 다른 지방은 20%만 → 숲
  const w = land.w, h = land.h, N = w * h, owner = Array.from(land.land, (v) => (v ? -1 : -2));
  const cellsOf = (p) => [...Array(N).keys()].filter((i) => P.id[i] === p);
  const a = cellsOf(0), b = cellsOf(1);
  a.slice(0, Math.ceil(a.length * 0.5)).forEach((i) => { owner[i] = 1; });
  b.slice(0, Math.floor(b.length * 0.2)).forEach((i) => { owner[i] = 1; });
  const m = mc.parseMap({ grid: { w, h }, owner: mc.encodeRle(owner), djs: [{ id: 1, name: '먼치', color: '#e34948' }] }), v = mc.provinceView(m, P);
  assert.ok(a.every((i) => v.owner[i] === 0), '절반 가진 지방은 통째로 먼치');
  assert.ok(b.every((i) => v.owner[i] === mc.WILD), '20% 만 가진 지방은 숲');
  assert.equal(v.djs[0].cells, a.length, '보이는 칸 수');
  assert.equal(m.owner[b[0]], 0, '칸 자료는 그대로');
  assert.equal(mc.provinceRings(P, w, h).length > P.n * 0.8, true, '지방 경계 고리');
  // 이름 기울기: 가로로 길쭉하게 기운 땅은 기울이고(20도까지), 둥근 땅은 가로
  const o2 = Array(40 * 30).fill(-1); for (let x = 2; x < 38; x++) for (let t = -2; t <= 2; t++) { const y = Math.round(4 + x * 0.6) + t; if (y >= 0 && y < 30) o2[y * 40 + x] = 1; }
  const m2 = mc.parseMap({ grid: { w: 40, h: 30 }, owner: mc.encodeRle(o2), djs: [{ id: 1, name: '먼치', color: '#e34948' }] });
  const l2 = mc.labelsOf(m2)[0];
  assert.equal(l2.angle, 20, '긴 쪽 방향(약 31도)을 20도까지'); assert.ok(l2.span > 30, `길이 ${l2.span}`);
  const o3 = Array(40 * 30).fill(-1); for (let y = 8; y < 22; y++) for (let x = 13; x < 27; x++) o3[y * 40 + x] = 1;
  assert.equal(mc.labelsOf(mc.parseMap({ grid: { w: 40, h: 30 }, owner: mc.encodeRle(o3), djs: [{ id: 1, name: '먼치', color: '#e34948' }] }))[0].angle, 0, '네모난 땅은 가로');
});

// 새 땅(2026-12-04 사용자 "7일에 한번씩 지도가 조금씩 더 생기는걸로"): 해안에 붙은 바다 칸으로 지어낸 2단계
function fakeGrow() {
  const { w, h } = land, N = w * h, nb = (i) => [i - 1, i + 1, i - w, i + w].filter((j) => j >= 0 && j < N && Math.abs((j % w) - (i % w)) <= 1);
  const coastSea = [...Array(N).keys()].filter((i) => !land.land[i] && nb(i).some((j) => land.land[j]));
  const g = new Array(N).fill(0), s1 = coastSea.slice(0, 40), s2 = coastSea.slice(-40);
  s1.forEach((i) => { g[i] = 1; }); s2.forEach((i) => { g[i] = 2; });
  return { g, s1, s2, json: { ...grid, grow: mc.encodeRle(g), growAt: [Date.UTC(2026, 11, 7, 15), Date.UTC(2026, 11, 14, 15)] } };
}
test('새 땅 칸(land-grid.json grow): 단계 번호 0~9 · 원래 바다 칸만 · 모양이 틀리면 새 땅 없이 원래 땅만 · 단계가 열렸나(절반 넘게 땅) · 다음 새 땅 · 한국 날짜', () => {
  const { g, s1, s2, json } = fakeGrow(), L = mc.landFromGrid(json);
  assert.equal(L.stages, 2); assert.deepEqual(L.growAt, json.growAt); assert.deepEqual([...L.land], [...land.land], '원래 땅은 그대로');
  assert.equal(L.grow[s1[0]], 1); assert.equal(L.grow[s2[0]], 2);
  // 모양이 틀린 grow: 땅 칸에 단계 · 10 · 길이 다름 → grow 없이 땅만
  const onLand = g.slice(); onLand[land.land.indexOf(1)] = 1;
  const big = g.slice(); big[s1[0]] = 10;
  for (const bad of [mc.encodeRle(onLand), mc.encodeRle(big), mc.encodeRle(g.slice(1)), 'x']) {
    const B = mc.landFromGrid({ ...grid, grow: bad }); assert.ok(B && !B.grow && B.land.length === land.land.length);
  }
  assert.equal(mc.landFromGrid(plainGrid).grow, undefined, 'grow 없는 파일은 예전 그대로');
  // 단계: 지도 파일 땅(land)에서 단계 칸 절반 넘게가 땅이면 열림 · 차례로
  const now = Uint8Array.from(land.land);
  assert.equal(mc.growStage(L, now), 0);
  s1.slice(0, 20).forEach((i) => { now[i] = 1; }); assert.equal(mc.growStage(L, now), 0, '딱 절반은 아직');
  s1.forEach((i) => { now[i] = 1; }); assert.equal(mc.growStage(L, now), 1);
  s2.forEach((i) => { now[i] = 1; }); assert.equal(mc.growStage(L, now), 2);
  const skip = Uint8Array.from(land.land); s2.forEach((i) => { skip[i] = 1; }); assert.equal(mc.growStage(L, skip), 0, '1단계가 안 열렸으면 2단계도 0');
  assert.equal(mc.growStage(null, now), 0); assert.equal(mc.growStage(L, now.slice(1)), 0);
  // 다음 새 땅
  assert.deepEqual(mc.nextGrow(L, 0), { k: 1, at: json.growAt[0], cells: [...s1].sort((a, b) => a - b) });
  assert.equal(mc.nextGrow(L, 1).k, 2); assert.equal(mc.nextGrow(L, 2), null); assert.equal(mc.nextGrow(mc.landFromGrid(plainGrid), 0), null);
  assert.equal(mc.kstDate(Date.UTC(2026, 11, 7, 15)), '12월 8일', '12/7 15시(UTC) = 한국 12/8 0시');
  assert.equal(mc.kstDate(Date.UTC(2026, 11, 28, 15)), '12월 29일');
  // 점선 고리: 덩어리 칸들을 하나로 두른다(가운데 안 · 멀리 밖)
  const blob = []; for (let y = 10; y < 18; y++) for (let x = 20; x < 32; x++) blob.push(y * land.w + x);
  const R = mc.cellRings(blob, land.w, land.h);
  assert.equal(R.length, 1); assert.ok(inside(R, 26, 14) && !inside(R, 60, 40) && !inside(R, 20, 5));
});
test('실제 새 땅(docs/s2/land-grid.json grow — 기획 세계2\\make-world.py): 3단계 · 한국 12/7·14·21 0시 · 모두 열리면 지금 대륙의 약 3배 · 바다 칸만 · 단계마다 이어진 땅과 큰 섬이 있고 · 단계 그림(2400×1500)이 있다 · 사이트 글의 날짜와 같다', async () => {
  assert.equal(land.stages, 3);
  assert.deepEqual(land.growAt, [0, 1, 2].map((k) => Date.UTC(2026, 11, 6 + 7 * k, 15)));
  assert.deepEqual(land.growAt.map(mc.kstDate), ['12월 7일', '12월 14일', '12월 21일']);
  const { w, h } = land, nb = (i) => [i % w ? i - 1 : -1, i % w < w - 1 ? i + 1 : -1, i - w, i + w].filter((j) => j >= 0 && j < w * h);
  const before = Uint8Array.from(land.land), home = land.land.reduce((s, x) => s + x, 0);
  for (let k = 1; k <= 3; k++) {
    const cells = mc.nextGrow(land, k - 1).cells;
    assert.ok(cells.length > home * 0.5 && cells.length < home, `${k}단계 ${cells.length}칸`);
    assert.ok(cells.every((i) => !land.land[i]), '원래 바다 칸만');
    // 지금 대륙에 이어진 땅과 바다 건너 섬이 둘 다 있다(500칸 넘게)
    const set = new Set(cells), seen = new Set(); let far = 0, joined = 0;
    for (const s of cells) {
      if (seen.has(s)) continue;
      let touch = false, size = 0; const q = [s]; seen.add(s);
      while (q.length) { const c = q.pop(); size++; for (const n of nb(c)) { if (before[n]) touch = true; else if (set.has(n) && !seen.has(n)) { seen.add(n); q.push(n); } } }
      if (touch) joined += size; else far += size;
    }
    assert.ok(joined > 500 && far > 500, `${k}단계 이어진 땅 ${joined} · 섬 ${far}`);
    for (const i of cells) before[i] = 1;
    for (const f of [`s2/world/world-${k}.webp`, `s2/world/land-${k}.png`]) {
      const b = await readFile(new URL(f, docs)); assert.ok(b.length > 1000 && b.length < 900e3, `${f} ${b.length}`);
      if (f.endsWith('.png')) assert.deepEqual([b.readUInt32BE(16), b.readUInt32BE(20)], [2400, 1500], `${f} 크기`);
    }
  }
  const total = before.reduce((s, x) => s + x, 0) / home; assert.ok(total > 2.8 && total < 3.2, `모두 열리면 ${total.toFixed(2)}배`);
  const view = await readFile(new URL('views/home.js', docs), 'utf8');
  assert.match(view, /12월 7일 · 14일 · 21일 0시에 바다에서 새 땅이 생겨요/, '사이트 글 날짜 = growAt');
  // 옛 작은 새 땅(12/8·15·22·29) 글·그림이 남지 않았다
  assert.doesNotMatch(view, /12월 8일부터 7일마다|29일 0시/);
  await assert.rejects(readFile(new URL('s2/grow/continent-1.webp', docs)));
});
test('세계 판이 넓어져도 지금 대륙 지방은 그대로: 120×75 로 셈한 지방과 240×150(새 땅 열림)으로 셈한 지방이 지금 대륙 칸에서 똑같이 나뉜다', () => {
  const home = mc.cropGrid(land), P0 = mc.provincesOf(home.land, 120, 75);
  const open = Uint8Array.from(land.land); for (let i = 0; i < open.length; i++) if (land.grow[i] === 1) open[i] = 1;
  const P = mc.provincesWithGrow(open, land.w, land.h, land.grow);
  const map = new Map(), back = new Map();
  for (let y = 0; y < 75; y++) for (let x = 0; x < 120; x++) {
    const a = P0.id[y * 120 + x], j = (y + 37) * land.w + x + 60, b = P.id[j];
    if (a < 0) { assert.ok(b < 0 || land.grow[j] === 1, `칸 ${x},${y}`); continue; }
    if (!map.has(a)) map.set(a, b); assert.equal(map.get(a), b, `칸 ${x},${y} 지방`);
    if (!back.has(b)) back.set(b, a); assert.equal(back.get(b), a, `칸 ${x},${y} 지방(거꾸로)`);
  }
});
test('한 자리만 떼기(cropMap): 칸 자료·이름·% 그대로 · 기지 번호만 새 판 번호 · 그 자리 밖 기지는 없음', () => {
  const w = 20, h = 12, N = w * h, owner = Array(N).fill(-2), col = Array(N).fill(-1);
  for (let y = 1; y < 5; y++) for (let x = 1; x < 9; x++) owner[y * w + x] = -1;
  owner[2 * w + 3] = 7; col[2 * w + 4] = 7; owner[2 * w + 4] = 9; owner[8 * w + 15] = 9;
  const m = mc.parseMap({ grid: { w, h }, owner: mc.encodeRle(owner), col: mc.encodeRle(col), djs: [{ id: 7, name: '먼치', cap: 2 * w + 3, pct: 30 }, { id: 9, name: '구름빵', cap: 8 * w + 15, pct: 20 }] });
  const c = mc.cropMap(m, 10, 6, 0, 0);
  assert.equal(c.w, 10); assert.equal(c.h, 6); assert.equal(c.land.length, 60); assert.deepEqual(c.cropped, { w, h });
  assert.equal(c.owner[2 * 10 + 3], 0); assert.equal(c.col[2 * 10 + 4], 0); assert.equal(c.owner[2 * 10 + 4], 1);
  assert.equal(c.djs[0].cap, 2 * 10 + 3); assert.equal(c.djs[1].cap, null, '자리 밖 기지');
  assert.equal(c.djs[0].pct, 30); assert.equal(c.djs[1].name, '구름빵');
  assert.equal(mc.cropMap(c, 10, 6), c, '이미 작으면 그대로');
  const e = mc.cropMap(m, 10, 6, 2, 1);
  assert.equal(e.owner[1 * 10 + 1], 0, '옮겨 떼기'); assert.equal(e.djs[0].cap, 1 * 10 + 1);
  assert.deepEqual(mc.blobsOf([0, 1, 20, 5, 6, 100], w, h, 2).map((b) => b.length), [3, 2], '덩어리: 큰 것부터 · 한 칸은 뺌');
});
test('사이트 맨 아래 시즌 2 규칙: 새 땅 날짜 · 새 참가 방송은 새 땅 · 3일 동안 자동 영지전 상대로 안 나옴 · 1등 상', async () => {
  const view = await readFile(new URL('views/home.js', docs), 'utf8');
  assert.match(view, /hero\.feed, rulesSection\(\)\)/, '규칙은 맨 아래(지도 소식 다음)');
  for (const t of ['12월 7일부터 새로 참가하는 방송의 기지는 새 땅에 먼저 생겨요.', '우리 땅에 닿은 숲이 없으면 배를 타고 가까운 숲으로 건너가 땅을 넓혀요.', '참가하고 3일 동안은 다른 방송의 자동 영지전 상대로 나오지 않아요.', '참가한 지 3일이 안 된 방송은 상대로 나오지 않아요.', '21일이 마지막이에요.', '상금 486스푼']) assert.ok(view.includes(t), t);
});
test('새 땅이 생겨도 원래 지방은 그대로(provincesWithGrow): 원래 땅 칸의 지방 번호가 같고 · 새 땅은 새 지방 · 모든 땅 칸이 지방 하나에', () => {
  const { s1, json } = fakeGrow(), L = mc.landFromGrid(json), { w, h } = land;
  const P0 = mc.provincesOf(land.land, w, h);
  assert.deepEqual([...mc.provincesWithGrow(land.land, w, h, L.grow).id], [...P0.id], '아직 안 열렸으면 예전과 똑같다');
  assert.deepEqual([...mc.provincesWithGrow(land.land, w, h, undefined).id], [...P0.id]);
  const now = Uint8Array.from(land.land); s1.forEach((i) => { now[i] = 1; });
  const P = mc.provincesWithGrow(now, w, h, L.grow);
  for (let i = 0; i < now.length; i++) {
    assert.equal(P.id[i] >= 0, Boolean(now[i]), `칸 ${i}`);
    if (land.land[i]) assert.equal(P.id[i], P0.id[i], `원래 땅 칸 ${i} 지방 그대로`);
  }
  assert.ok(P.n > P0.n && s1.every((i) => P.id[i] >= P0.n), '새 땅은 새 지방 번호');
  assert.equal(P.seeds.length, P.n);
});

test('식민지는 전쟁 게임 지도처럼(2026-12-04 사용자 "더 깔끔하게"): 나라는 원래 주인 땅 통째 · 뺏긴 곳은 점령(occ = 차지한 DJ) 고을 · 성 있는 고을은 빼고 · 5칸 아래는 안 보임', () => {
  const w = 40, h = 24, N = w * h, land = new Uint8Array(N).fill(1), P = mc.provincesOf(land, w, h), Q = mc.provincesOf(land, w, h, mc.OCC_R);
  const make = (cells) => {
    const owner = Array(N).fill(0), col = Array(N).fill(-1);
    for (let i = 0; i < N; i++) if (i % w >= 30) owner[i] = 1; // 왼쪽 30칸 = 먼치, 오른쪽 = 구름빵
    for (const i of cells) { owner[i] = 1; col[i] = 0; }
    const ids = (a) => mc.encodeRle(a.map((v) => (v >= 0 ? v + 1 : v)));
    return mc.provinceView(mc.parseMap({ grid: { w, h }, owner: ids(owner), col: ids(col), djs: [{ id: 1, name: '먼치', color: '#e34948', cap: 2 * w + 2 }, { id: 2, name: '구름빵', color: '#2f6fd0', cap: 2 * w + 37 }] }), P, Q);
  };
  const blob = []; for (let y = 10; y < 14; y++) for (let x = 12; x < 16; x++) blob.push(y * w + x); // 16칸 식민지
  const v = make(blob), occ = [...v.occ.keys()].filter((i) => v.occ[i] >= 0);
  for (const i of blob) assert.equal(v.owner[i], 0, '나라는 원래 주인(먼치) 그대로');
  assert.ok(occ.length >= 8 && occ.length <= 40, `점령 ${occ.length}칸 — 뺏긴 만큼쯤`);
  assert.ok(occ.every((i) => v.occ[i] === 1 && v.owner[i] === 0), '먼치 나라 안에서 구름빵이 차지'); assert.ok(occ.some((i) => blob.includes(i)), '뺏긴 자리에');
  const O = mc.occupiedOf(v); assert.equal(O.length, 1); assert.equal(O[0].from, 0); assert.equal(O[0].ruler, 1); assert.ok(O[0].rings.length >= 1);
  assert.ok(make(blob.slice(0, 4)).occ.every((o) => o < 0), '4칸은 빗금 없음'); assert.ok(make([]).occ.every((o) => o < 0)); assert.deepEqual(mc.occupiedOf(make([])), []);
});
test('지도 소식: 0.0% 는 "조금" 으로(땅 2칸 = 0.04% 가 +0.0% 로 잘려 나오던 것) · 10.0% 는 그대로', () => {
  assert.equal(mc.feedLine('먼치 · 보스 토벌 성공 · 땅 +0.0% → 15.9%'), '먼치 · 보스 토벌 성공 · 땅 조금 넓힘 → 15.9%');
  assert.equal(mc.feedLine('먼치 vs 구름빵 영지전 · 먼치 승 · 구름빵 땅 0.0%를 식민지로'), '먼치 vs 구름빵 영지전 · 먼치 승 · 구름빵 땅 조금을 식민지로');
  assert.equal(mc.feedLine('구름빵 땅 10.0%를 식민지로 · 땅 +0.1%'), '구름빵 땅 10.0%를 식민지로 · 땅 +0.1%');
});
test('남은 날(한국 날짜): 시작 전 · 시즌 중 · 마지막 날 · 끝', () => {
  const m = { startsAt: mc.S2_START, endsAt: mc.S2_END };
  const at = (s) => mc.clockText(mc.seasonClock(m, Date.parse(s)));
  assert.equal(at('2026-11-20T10:00:00+09:00'), '12월 1일 0시에 시작해요 · 11일 남았어요');
  assert.equal(at('2026-11-30T23:00:00+09:00'), '12월 1일 0시에 시작해요 · 1일 남았어요');
  assert.equal(at('2026-12-01T00:00:00+09:00'), '12월 31일까지 30일 남았어요');
  assert.equal(at('2026-12-15T23:59:00+09:00'), '12월 31일까지 16일 남았어요');
  assert.equal(at('2026-12-31T08:00:00+09:00'), '오늘이 마지막 날이에요 · 밤 11시 59분에 끝나요');
  assert.equal(at('2027-01-01T00:00:01+09:00'), '시즌이 끝났어요 · 마지막 지도예요');
  assert.equal(mc.seasonClock({ ...m, final: true }, Date.parse('2026-12-20T00:00:00+09:00')).state, 'ended');
});

test('글 정리: 보이지 않는 글자·줄바꿈을 빼고 길이를 자른다(DJ 이름 20자)', () => {
  const zw = String.fromCharCode(0x200b), rtl = String.fromCharCode(0x202e);
  assert.equal(mc.cleanText(`  별${zw}사탕${rtl}\n방송 `, 20), '별사탕 방송');
  assert.equal([...mc.cleanText('가'.repeat(30), mc.NAME_MAX)].length, 20);
  assert.equal(mc.cleanText(3, 5), '');
});
