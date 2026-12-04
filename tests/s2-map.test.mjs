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

test('그림 지도 땅 칸(docs/s2/land-grid.json): 120×75, 0·1 만, 땅이 절반쯤 · 규칙 글 · 절차 대륙은 그대로(서버와 같은 모양)', () => {
  assert.ok(land, 'land-grid.json 을 읽는다');
  assert.equal(land.w, 120); assert.equal(land.h, 75);
  const n = land.land.reduce((s, x) => s + x, 0);
  assert.ok(n > 3500 && n < 6500, `땅 칸 ${n}`);
  assert.match(grid.rule, /20×20 픽셀/);
  // 절차 대륙(그림이 없을 때 — report.html MapCore 와 같은 식): 바뀌면 서버와 어긋나니 칸 수를 고정해 둔다
  const c = mc.continent();
  assert.equal(c.length, 9000);
  assert.equal(c.reduce((s, x) => s + x, 0), 3715);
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
  const allWild = mc.encodeRle(Array(9000).fill(-1));
  mc.setDefaultLand(null);
  assert.equal(mc.parseMap({ owner: allWild }).landCells, 3715, '절차 대륙');
  mc.setDefaultLand(land);
  const n = land.land.reduce((s, x) => s + x, 0);
  assert.equal(mc.parseMap({ owner: allWild }).landCells, n, '그림 지도 땅 칸');
  assert.equal(mc.emptyMap().landCells, n);
  assert.equal(mc.emptyMap().empty, true);
  mc.setDefaultLand(null);
});

test('체험 지도(mock simulate): 지도 파일 모양 그대로 · 그림 지도 땅에서 · 식민지가 생기고 "○○ 땅 · △△ 지배 중" · 이름표 자리는 지도 안', () => {
  const j = simulate({ djs: 5, day: 20, land: land.land });
  assert.equal(typeof j.owner, 'string'); assert.equal(j.grid.w, 120);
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
