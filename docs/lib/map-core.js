// 시즌 2 "몬스터 영토전" 지도 계산 — DOM 없이 동작(노드 시험이 그대로 부른다).
// 그리는 규칙은 기획 보고서(기획\시즌2-몬스터영토전\report.html)의 MapCore 를 옮겼다: 종이 결 · 물감처럼 번진 경계 · 산·나무·물결.
//  나라는 원래 주인 땅 통째로, 식민지는 그 안에 차지한 DJ 색 빗금으로(2026-12-04 사용자 "전쟁 시뮬 게임에서 보면 지저분해 보이지 않던데" — provinceView·occupiedOf). 글 상자·깃발은 없다(누르면 map-draw.js showWho).
// 지도 파일 = 영토 서버가 공개 저장소에 올리는 tr-snap/map.json (약속 문서 spec.md 5절):
//   {season, updatedAt, endsAt, grid:{w,h}, owner:"RLE", col:"RLE", djs:[{id,name,color,cap,pct,colPct,ruledPct,dayDelta}], feed:[…], prize:{text}}
//   · owner·col 은 칸(가로 w × 세로 h, 왼쪽 위부터 줄마다)마다 값 하나를 "값*개수" 로 줄인 글: 예 "-2*240,-1*12,3*4,-1" (개수가 1이면 "*1" 생략)
//     owner 값: -2 바다 · -1 아무도 없는 숲 · 그 밖 = 그 칸을 가진 DJ(djs[].id). col 값: -1 = 식민지 아님 · 그 밖 = 원래 주인 DJ(djs[].id)
//     djs[].id 가 모두 정수가 아니면 값 = djs 차례 번호(0부터). 값 쌍 배열([[값,개수],…])·풀어 쓴 배열([값,…])도 받는다.
//   · owner 에 바다(-2)가 하나도 없으면 땅 모양은 사이트가 만든 절차 대륙(continent — report.html MapCore 와 같은 규칙)을 쓴다.
//     Codex 지도 그림(land_mask)이 오면 서버가 바다를 -2 로 넣어야 사이트가 같은 모양을 그린다.
// 청취자 정보는 다루지 않는다(DJ 이름·땅 비율·경계·식민지만).

// 지도 판(2026-12-04 넓힘 — 영토 서버 map.mjs 와 같게): 240×150. 원래 대륙(HOME_W×HOME_H = 120×75)은 판 가운데 (HOME_X, HOME_Y) 자리,
//  나머지는 바다였다가 12/7 · 12/14 · 12/21 0시에 본토에 이어진 땅과 섬이 열린다(docs/s2/land-grid.json grow · growAt — 서버 tr_grow 와 같은 칸).
export const GW = 240, GH = 150, HOME_W = 120, HOME_H = 75, HOME_X = 60, HOME_Y = 37;
export const SEA = -2, WILD = -1;
export const S2_START = Date.parse('2026-12-01T00:00:00+09:00');
export const S2_END = Date.parse('2026-12-31T23:59:59+09:00');
export const PRIZE_TEXT = '1등 DJ에게 먼치킨 한 달 무료 이용권 + 상금 486스푼';
export const FEED_MAX = 20, NAME_MAX = 20;

// ---- 노이즈(MapCore 와 같은 식 — 서버의 절차 대륙과 같은 모양이 나와야 한다) ----
export function hash(ix, iy, s) {
  let h = (Math.imul(ix | 0, 374761393) + Math.imul(iy | 0, 668265263) + Math.imul(s | 0, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
function vn(x, y, s) {
  const ix = Math.floor(x), iy = Math.floor(y);
  let fx = x - ix, fy = y - iy;
  fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
  const a = hash(ix, iy, s), b = hash(ix + 1, iy, s), c = hash(ix, iy + 1, s), d = hash(ix + 1, iy + 1, s);
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}
export function fbm(x, y, s, o) {
  let v = 0, amp = 0.5, f = 1, t = 0;
  for (let k = 0; k < o; k++) { v += amp * vn(x * f, y * f, s + k * 17); t += amp; f *= 2; amp *= 0.5; }
  return v / t;
}
// 네 이웃 칸
export function neighbors(w, h) {
  return (i, cb) => { const x = i % w, y = (i - x) / w; if (x > 0) cb(i - 1); if (x < w - 1) cb(i + 1); if (y > 0) cb(i - w); if (y < h - 1) cb(i + w); };
}
function blur(src, w, h) {
  const N = w * h, t = new Float32Array(N), o = new Float32Array(N);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; t[i] = (src[x > 0 ? i - 1 : i] + src[i] + src[x < w - 1 ? i + 1 : i]) / 3; }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; o[i] = (t[y > 0 ? i - w : i] + t[i] + t[y < h - 1 ? i + w : i]) / 3; }
  return o;
}
export const blur2 = (a, w, h) => blur(blur(a, w, h), w, h);

// ---- 절차 대륙(Codex 지도 그림이 오기 전 — 서버와 같은 규칙) ----
export function continent(w = GW, h = GH) {
  const N = w * h, land = new Uint8Array(N), nb4 = neighbors(w, h);
  for (let cy = 0; cy < h; cy++) for (let cx = 0; cx < w; cx++) {
    const i = cy * w + cx, wx = cx + 16 * (fbm(cx * 0.03, cy * 0.03, 5, 3) - 0.5), wy = cy + 12 * (fbm(cx * 0.03 + 40, cy * 0.03 + 40, 6, 3) - 0.5);
    const nx = wx / w * 2 - 1, ny = wy / h * 2 - 1, d = Math.sqrt(nx * nx * 0.72 + ny * ny * 1.0);
    const hh = fbm(wx * 0.055, wy * 0.055, 11, 4) * 0.85 + 0.6 - d * 0.92;
    land[i] = (hh > 0.4 && cx > 3 && cy > 2 && cx < w - 4 && cy < h - 3) ? 1 : 0;
  }
  // 가장 큰 덩어리만 남긴다
  const comp = new Int32Array(N).fill(-1);
  let best = -1, bs = 0, id = 0;
  for (let s = 0; s < N; s++) {
    if (!land[s] || comp[s] >= 0) continue;
    const q = [s]; let sz = 0; comp[s] = id;
    while (q.length) { const c = q.pop(); sz++; nb4(c, (n) => { if (land[n] && comp[n] < 0) { comp[n] = id; q.push(n); } }); }
    if (sz > bs) { bs = sz; best = id; }
    id++;
  }
  for (let k = 0; k < N; k++) land[k] = comp[k] === best ? 1 : 0;
  return land;
}
let continentMemo = null, landOverride = null;
function defaultLand(w, h) {
  if (landOverride && landOverride.w === w && landOverride.h === h) return landOverride.land;
  if (w !== GW || h !== GH) return new Uint8Array(w * h).fill(1);
  return (continentMemo ||= continent(GW, GH));
}
// Codex 대륙 그림(docs/s2/land-grid.json — tools/make-map-art.cjs 가 land_mask 에서 만든 120×75 땅 칸)이 있으면 그 땅 모양을 쓴다(지도 파일 owner 에 바다가 없을 때·시즌 전)
//  새 땅(2026-12-04 사용자 "7일에 한번씩 지도가 조금씩 더 생기는걸로"): grow = 칸마다 단계 번호(0 = 아님 · 1~9 = 그 단계에 땅이 되는 바다 칸 — 영토 서버 tr_grow 와 같은 칸)
//   · growAt = 단계마다 여는 시각(ms). 모양이 틀리면 새 땅 없이(grow 없음) 원래 땅만.
export function landFromGrid(json) {
  const w = json?.w, h = json?.h;
  if (!Number.isSafeInteger(w) || !Number.isSafeInteger(h) || w < 8 || h < 8 || w > 400 || h > 400) return null;
  const v = decodeRle(json.land, w * h);
  if (!v || !v.every((x) => x === 0 || x === 1)) return null;
  const out = { w, h, land: Uint8Array.from(v) };
  const g = json.grow ? decodeRle(json.grow, w * h) : null;
  if (g && g.every((x, i) => x >= 0 && x <= 9 && (x === 0 || v[i] === 0))) {
    let stages = 0; for (const x of g) if (x > stages) stages = x;
    if (stages) Object.assign(out, { grow: Uint8Array.from(g), stages, growAt: Array.isArray(json.growAt) ? json.growAt.slice(0, 9).map((t) => (Number.isFinite(t) ? Number(t) : null)) : [] });
  }
  return out;
}
// 지금 지도(land — 지도 파일의 땅)에서 새 땅이 몇 단계까지 열렸나: 단계 k 칸의 절반 넘게가 땅이면 열림 · 차례로(앞 단계가 안 열렸으면 거기까지) → 0~9
export function growStage(grid, land) {
  if (!grid?.grow || !land || land.length !== grid.grow.length) return 0;
  const tot = new Int32Array(10), on = new Int32Array(10);
  for (let i = 0; i < land.length; i++) { const k = grid.grow[i]; if (k) { tot[k]++; if (land[i]) on[k]++; } }
  let s = 0;
  for (let k = 1; k <= 9 && tot[k]; k++) { if (on[k] * 2 > tot[k]) s = k; else break; }
  return s;
}
// 다음에 열릴 새 땅 {k, at(ms 또는 null), cells:[칸…]} · 없으면 null
export function nextGrow(grid, stage) {
  if (!grid?.grow) return null;
  const k = stage + 1, cells = [];
  for (let i = 0; i < grid.grow.length; i++) if (grid.grow[i] === k) cells.push(i);
  return cells.length ? { k, at: grid.growAt?.[k - 1] ?? null, cells } : null;
}
// 지도에서 (ox, oy) 부터 w×h 만 떼어 본 지도(첫 새 땅이 열리기 전 — 원래 대륙만 보여 줄 때): 칸 자료·이름·%는 그대로, 기지(cap) 번호만 새 판 번호로
//  (그 자리 밖 기지는 없음) · 판이 이미 w×h 이하면 그대로
export function cropMap(map, w = HOME_W, h = HOME_H, ox = HOME_X, oy = HOME_Y) {
  if (!map || (map.w <= w && map.h <= h)) return map;
  const N = w * h, at = (i) => (Math.floor(i / w) + oy) * map.w + (i % w) + ox;
  const land = new Uint8Array(N), owner = new Int16Array(N), col = new Int16Array(N);
  for (let i = 0; i < N; i++) { const j = at(i); land[i] = map.land[j]; owner[i] = map.owner[j]; col[i] = map.col[j]; }
  const cap = (c) => { if (c === null || c === undefined) return null; const x = c % map.w - ox, y = Math.floor(c / map.w) - oy; return x >= 0 && y >= 0 && x < w && y < h ? y * w + x : null; };
  return { ...map, w, h, N, land, owner, col, djs: map.djs.map((d) => ({ ...d, cap: cap(d.cap) })), cropped: { w: map.w, h: map.h } };
}
// 땅 칸 지도(landFromGrid)의 (ox, oy) 부터 w×h(새 땅 표시 없이)
export function cropGrid(grid, w = HOME_W, h = HOME_H, ox = HOME_X, oy = HOME_Y) {
  if (!grid || (grid.w <= w && grid.h <= h)) return grid;
  const land = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) land[y * w + x] = grid.land[(y + oy) * grid.w + x + ox];
  return { w, h, land };
}
// 한국 시각 "12월 8일"
export const kstDate = (ms) => { const d = new Date(ms + 9 * 3600e3); return `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일`; };
export function setDefaultLand(grid) { landOverride = grid && grid.land?.length === grid.w * grid.h ? grid : null; }

// 땅 모양에서 나오는 것: 바다에서 거리(coast)·땅에서 거리(seaD)·산·경계 흔들림·흐린 땅 모양(Lb)·산 그림자(Mb)·장식 자리
export function terrain(land, w, h) {
  const N = w * h, nb4 = neighbors(w, h);
  const mount = new Float32Array(N), lobe = new Float32Array(N), jit = new Float32Array(N);
  for (let cy = 0; cy < h; cy++) for (let cx = 0; cx < w; cx++) {
    const i = cy * w + cx;
    mount[i] = fbm(cx * 0.09 + 7, cy * 0.09 + 3, 31, 3); lobe[i] = fbm(cx * 0.11, cy * 0.11, 77, 3); jit[i] = hash(cx, cy, 99);
  }
  const bfs = (seedTest) => {
    const d = new Int16Array(N).fill(-1), q = [];
    for (let k = 0; k < N; k++) if (seedTest(k)) { d[k] = 0; q.push(k); }
    for (let hd = 0; hd < q.length; hd++) { const c = q[hd]; nb4(c, (n) => { if (d[n] < 0) { d[n] = d[c] + 1; q.push(n); } }); }
    return d;
  };
  const coast = bfs((k) => !land[k]), seaD = bfs((k) => land[k]);
  const mv = [];
  for (let k = 0; k < N; k++) if (land[k] && coast[k] > 3) mv.push(mount[k]);
  mv.sort((a, b) => a - b);
  const MT = mv[Math.floor(mv.length * 0.8)] || 1;
  const Lb = blur2(Float32Array.from(land), w, h);
  const Mb = blur2(Float32Array.from(mount, (v, i) => (land[i] && coast[i] > 3 && v > MT ? Math.min(1, (v - MT) * 12 + 0.4) : 0)), w, h);
  // 장식 자리(칸 단위 좌표): 산 [x, y, 칸, 크기(8칸 그림 기준 px)] · 나무 [x, y, 칸] · 물결 [x, y]
  const mts = [], trees = [], waves = [];
  for (let y = 1; y < h - 1; y += 2) for (let x = 1; x < w - 1; x += 2) {
    const i = y * w + x, j = hash(x, y, 5), jx = x + 0.5 + (hash(x, y, 6) - 0.5) * 1.6, jy = y + 0.5 + (hash(x, y, 7) - 0.5) * 1.6;
    if (land[i] && coast[i] > 3 && mount[i] > MT && j < 0.55) mts.push([jx, jy, i, 8 + Math.min(1, (mount[i] - MT) * 10) * 6]);
    else if (land[i] && coast[i] > 1 && j < 0.42) trees.push([jx, jy, i]);
    else if (!land[i] && seaD[i] >= 3 && seaD[i] <= 10 && j < 0.1) waves.push([jx, jy]);
  }
  return { w, h, N, land, coast, seaD, mount, MT, lobe, jit, Lb, Mb, decor: { mts, trees, waves } };
}

// 종이 결(그림 칸 하나마다) — 칸 크기 S 에 따라 한 번만 만든다
export function paperTexture(CW, CH) {
  const tex = new Float32Array(CW * CH);
  for (let py = 0; py < CH; py++) for (let px = 0; px < CW; px++) tex[py * CW + px] = fbm(px * 0.018, py * 0.018, 21, 3) * 0.7 + hash(px, py, 3) * 0.3;
  return tex;
}

// ---- 줄인 글(RLE) ----
const TOKEN = /^\s*(-?\d{1,6})(?:\s*\*\s*(\d{1,6}))?\s*$/;
export function decodeRle(input, n) {
  if (!Number.isSafeInteger(n) || n <= 0) return null;
  const out = new Int32Array(n);
  let at = 0;
  const put = (v, c) => {
    if (!Number.isSafeInteger(v) || !Number.isSafeInteger(c) || c < 1 || at + c > n) return false;
    out.fill(v, at, at + c); at += c; return true;
  };
  if (typeof input === 'string') {
    if (!input.trim()) return null;
    for (const t of input.split(',')) { const m = TOKEN.exec(t); if (!m || !put(Number(m[1]), m[2] === undefined ? 1 : Number(m[2]))) return null; }
  } else if (Array.isArray(input)) {
    for (const x of input) {
      if (Array.isArray(x)) { if (x.length !== 2 || !put(x[0], x[1])) return null; }
      else if (!put(x, 1)) return null;
    }
  } else return null;
  return at === n ? out : null;
}
export function encodeRle(values) {
  const out = [];
  for (let i = 0; i < values.length;) {
    let j = i + 1;
    while (j < values.length && values[j] === values[i]) j++;
    out.push(j - i > 1 ? `${values[i]}*${j - i}` : String(values[i]));
    i = j;
  }
  return out.join(',');
}

// ---- 색: DJ 가 많아도 서로 구별되게 · 바다와 헷갈리는 파랑 계열은 쓰지 않는다 ----
// 손으로 고른 처음 16색(밝기·채도를 섞어 이웃끼리 구별) → 그 뒤는 파랑을 뺀 색상 고리를 황금각으로 돌며 만든다.
//  빨강 · 호박 · 초록 · 보라 · 청록빛 초록 · 분홍 · 갈색 · 산호 · 주황 · 올리브 · 산딸기 · 먹회색 · 연두 · 황토 · 밤색 · 자홍
export const MAP_PALETTE = [
  [227, 73, 72], [237, 161, 0], [31, 138, 46], [160, 63, 191], [27, 173, 122], [224, 96, 126], [140, 90, 43], [250, 128, 96],
  [212, 86, 28], [107, 142, 35], [184, 51, 106], [92, 92, 98], [154, 205, 50], [200, 160, 110], [120, 50, 50], [208, 60, 168],
];
export function hueSat([r, g, b]) {
  const R = r / 255, G = g / 255, B = b / 255, max = Math.max(R, G, B), min = Math.min(R, G, B), d = max - min;
  let hue = 0;
  if (d > 0) hue = max === R ? ((G - B) / d) % 6 : max === G ? (B - R) / d + 2 : (R - G) / d + 4;
  hue = (hue * 60 + 360) % 360;
  const l = (max + min) / 2, s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  return { hue, sat: s, light: l };
}
// 파랑 계열(바다·하늘): 색상 175~265도이고 채도가 있는 색
export const isBlueish = (rgb) => { const { hue, sat } = hueSat(rgb); return sat > 0.18 && hue >= 175 && hue < 265; };
function hslRgb(hue, s, l) {
  const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs(((hue / 60) % 2) - 1)), m = l - c / 2;
  const [r, g, b] = hue < 60 ? [c, x, 0] : hue < 120 ? [x, c, 0] : hue < 180 ? [0, c, x] : hue < 240 ? [0, x, c] : hue < 300 ? [x, 0, c] : [c, 0, x];
  return [Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255)];
}
export function paletteColor(seed) {
  const n = Math.abs(Math.trunc(Number(seed) || 0));
  if (n < MAP_PALETTE.length) return MAP_PALETTE[n].slice();
  const k = n - MAP_PALETTE.length, t = (k * 0.618033988749895) % 1;
  // 쓸 수 있는 색상: 0~175도 + 265~360도(파랑 175~265 빼고)
  let hue = t * 270; if (hue >= 175) hue += 90;
  const light = [0.42, 0.52, 0.34][k % 3], sat = [0.72, 0.6, 0.8][(k >> 1) % 3];
  return hslRgb(hue % 360, sat, light);
}
export function parseColor(value) {
  if (Array.isArray(value) && value.length >= 3 && value.slice(0, 3).every((x) => Number.isFinite(x) && x >= 0 && x <= 255)) return value.slice(0, 3).map(Math.round);
  if (typeof value !== 'string') return null;
  let m = /^#([0-9a-f]{6})$/i.exec(value.trim());
  if (m) return [0, 2, 4].map((o) => parseInt(m[1].slice(o, o + 2), 16));
  m = /^#([0-9a-f]{3})$/i.exec(value.trim());
  if (m) return [...m[1]].map((c) => parseInt(c + c, 16));
  m = /^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})/i.exec(value.trim());
  if (m) { const c = [m[1], m[2], m[3]].map(Number); return c.every((x) => x <= 255) ? c : null; }
  return null;
}
// 서버가 준 색이 있으면 그 색(파랑 계열이면 바꾼다), 없으면 고정 번호로 고른 색
export function djColor(value, seed) {
  const c = parseColor(value);
  return c && !isBlueish(c) ? c : paletteColor(seed);
}
// 눈에 보이는 색 차이(CIELAB ΔE76 — 30 아래면 지도 위 물감에서 헷갈린다. 2026-12-02 다미 #1baf7a · 벼리 #29ae7c = 2.6)
export function colorGap(a, b) {
  const lab = ([r, g, b2]) => {
    const f = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
    const R = f(r), G = f(g), B = f(b2), t = (v) => (v > 0.008856 ? Math.cbrt(v) : 7.787 * v + 16 / 116);
    const X = t((R * 0.4124 + G * 0.3576 + B * 0.1805) / 0.95047), Y = t(R * 0.2126 + G * 0.7152 + B * 0.0722), Z = t((R * 0.0193 + G * 0.1192 + B * 0.9505) / 1.08883);
    return [116 * Y - 16, 500 * (X - Y), 200 * (Y - Z)];
  };
  const p = lab(a), q = lab(b);
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
}
export const COLOR_GAP_MIN = 30, HUE_GAP_MIN = 25;
// 바꿔 줄 때 먼저 써 보는 색(물감을 얇게 칠해도 색깔 종류가 또렷한 것부터): 자홍 · 산딸기 · 주황 · 갈색 · 분홍 · 연두 · 올리브 · 산호 · 황토 · 밤색
const SPARE = [[208, 60, 168], [184, 51, 106], [212, 86, 28], [140, 90, 43], [224, 96, 126], [154, 205, 50], [107, 142, 35], [250, 128, 96], [200, 160, 110], [120, 50, 50]];
// 색깔 종류(색상) 차이(0~180도) — 회색처럼 채도가 낮은 색은 색상이 없어 180(늘 다름)
function hueGap(a, b) {
  const p = hueSat(a), q = hueSat(b);
  if (p.sat < 0.25 || q.sat < 0.25) return 180;
  const d = Math.abs(p.hue - q.hue) % 360;
  return d > 180 ? 360 - d : d;
}
// 지도에 함께 있는 DJ 색이 서로 헷갈리지 않게: 먼저 들어온 방(번호 작은 순)은 제 색 그대로, 앞 방들과 너무 비슷한 색(ΔE 30 아래)이면 바꾼다.
//  물감을 얇게 칠하면 밝기 차이는 줄고 색깔 종류만 남아서(2026-12-02 — 밝은 연두로 바꿔도 초록 셋이 돼 보임) 고르는 차례:
//  ① SPARE → 처음 16색 → 만든 색(파랑 없음 · 회색·너무 어둡거나 밝은 색 뺌) 가운데 앞 방들과 ΔE 30 이상이고 색상도 25도 넘게 다른 첫 색
//  ② 그런 색이 없으면(방이 아주 많을 때) 앞 방들과 ΔE 가 가장 먼 색. 같은 지도면 늘 같은 결과(새 방이 들어와도 앞 방 색은 그대로).
export function distinctColors(list) {
  const pool = [], seen = new Set();
  for (const c of [...SPARE, ...MAP_PALETTE, ...Array.from({ length: 48 }, (_, i) => paletteColor(16 + i))]) {
    const { sat, light } = hueSat(c), k = c.join();
    if (sat >= 0.35 && light >= 0.28 && light <= 0.72 && !isBlueish(c) && !seen.has(k)) { seen.add(k); pool.push(c); }
  }
  const kept = [];
  for (const d of list.slice().sort((a, b) => a.seed - b.seed)) {
    const gap = (c) => kept.reduce((m, k) => Math.min(m, colorGap(c, k)), Infinity);
    const hue = (c) => kept.reduce((m, k) => Math.min(m, hueGap(c, k)), 180);
    if (gap(d.rgb) < COLOR_GAP_MIN) {
      let best = pool.find((c) => gap(c) >= COLOR_GAP_MIN && hue(c) >= HUE_GAP_MIN);
      if (!best) { let bestGap = gap(d.rgb); best = d.rgb; for (const c of pool) { const g = gap(c); if (g > bestGap + 0.01) { best = c; bestGap = g; } } }
      d.rgb = best.slice();
    }
    kept.push(d.rgb);
  }
  return list;
}
export const cssColor = ([r, g, b], a = 1) => (a === 1 ? `rgb(${r}, ${g}, ${b})` : `rgba(${r}, ${g}, ${b}, ${a})`);

// ---- 지도 파일 읽기 ----
// 보이지 않는 글자·줄바꿈·글 방향 글자(글자 번호로 만든다 — 소스에 유니코드 표기를 쓰면 쓰는 도구가 글자로 풀어 정규식이 깨진다)
const HIDDEN = new RegExp('[' + [[0x00, 0x1f], [0x7f, 0x9f], [0xad, 0xad], [0x200b, 0x200f], [0x2028, 0x202e], [0x2060, 0x206f], [0xfeff, 0xfeff]].map(([a, b]) => String.fromCharCode(a) + '-' + String.fromCharCode(b)).join('') + ']', 'g');
export function cleanText(value, max) {
  if (typeof value !== 'string') return '';
  // 줄바꿈·탭은 띄어쓰기로(붙지 않게), 그 밖의 보이지 않는 글자는 뺀다
  const s = value.replace(/[\t\n\v\f\r]+/g, ' ').replace(HIDDEN, '').replace(/\s+/g, ' ').trim();
  return [...s].slice(0, max).join('');
}
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
function timeOf(v, fallback) {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  const t = typeof v === 'string' ? Date.parse(v) : NaN;
  return Number.isFinite(t) ? t : fallback;
}
function capIndex(v, w, h) {
  let x, y;
  if (Number.isSafeInteger(v)) { if (v < 0 || v >= w * h) return null; return v; }
  if (Array.isArray(v) && v.length >= 2) [x, y] = v;
  else if (v && typeof v === 'object') ({ x, y } = v);
  if (!Number.isSafeInteger(x) || !Number.isSafeInteger(y) || x < 0 || y < 0 || x >= w || y >= h) return null;
  return y * w + x;
}
// json → 그릴 수 있는 지도 | null(모양이 틀림)
export function parseMap(json) {
  if (!json || typeof json !== 'object' || Array.isArray(json)) return null;
  const w = Number.isSafeInteger(json.grid?.w) ? json.grid.w : GW, h = Number.isSafeInteger(json.grid?.h) ? json.grid.h : GH;
  if (w < 8 || h < 8 || w > 400 || h > 400) return null;
  const N = w * h;
  const ownerRaw = decodeRle(json.owner, N);
  if (!ownerRaw) return null;
  const colRaw = json.col === undefined || json.col === null ? null : decodeRle(json.col, N);
  const list = (Array.isArray(json.djs) ? json.djs : []).filter((d) => d && typeof d === 'object' && !Array.isArray(d)).slice(0, 500);
  const byId = list.length > 0 && list.every((d) => Number.isSafeInteger(d.id));
  const idx = new Map(byId ? list.map((d, i) => [d.id, i]) : list.map((_, i) => [i, i]));
  const djOf = (v) => (v >= 0 && idx.has(v) ? idx.get(v) : -1);
  let hasSea = false;
  for (let i = 0; i < N; i++) if (ownerRaw[i] <= SEA) { hasSea = true; break; }
  const land = hasSea ? Uint8Array.from(ownerRaw, (v) => (v > SEA ? 1 : 0)) : defaultLand(w, h);
  const owner = new Int16Array(N), col = new Int16Array(N).fill(-1), cells = new Array(list.length).fill(0), colCells = new Array(list.length).fill(0), ruledCells = new Array(list.length).fill(0);
  let landCells = 0;
  for (let i = 0; i < N; i++) {
    if (!land[i]) { owner[i] = SEA; continue; }
    landCells++;
    const k = djOf(ownerRaw[i]);
    owner[i] = k >= 0 ? k : WILD;
    if (k < 0) continue;
    cells[k]++;
    const c = colRaw ? djOf(colRaw[i]) : -1;
    if (c >= 0 && c !== k) { col[i] = c; colCells[k]++; ruledCells[c]++; }
  }
  const pctOf = (n) => (landCells ? (n / landCells) * 100 : 0);
  const djs = list.map((d, i) => {
    const seed = byId ? d.id : i;
    return {
      i, key: String(byId ? d.id : i), name: cleanText(d.name, NAME_MAX) || `DJ ${i + 1}`,
      rgb: djColor(d.color, seed), cap: capIndex(d.cap, w, h), cells: cells[i],
      pct: num(d.pct) ?? pctOf(cells[i]), colPct: num(d.colPct) ?? pctOf(colCells[i]), ruledPct: num(d.ruledPct) ?? pctOf(ruledCells[i]), dayDelta: num(d.dayDelta),
    };
  });
  // 비슷한 색끼리 헷갈리지 않게(서버 색이 겹쳐도 — 2026-12-02)
  const tint = distinctColors(djs.map((d, i) => ({ seed: byId ? list[i].id : i, rgb: d.rgb })));
  tint.forEach((t, i) => { djs[i].rgb = t.rgb; });
  const feed = (Array.isArray(json.feed) ? json.feed : []).map((x) => (typeof x === 'string' ? { text: feedLine(cleanText(x, 160)) } : x && typeof x === 'object' ? { text: feedLine(cleanText(x.text, 160)), at: timeOf(x.at, null) } : null))
    .filter((x) => x && x.text).slice(0, FEED_MAX);
  const prize = cleanText(json.prize?.text, 80) || PRIZE_TEXT;
  const season = typeof json.season === 'string' ? cleanText(json.season, 20) : cleanText(json.season?.id, 20) || 's2';
  return {
    w, h, N, land, owner, col, djs, landCells, feed, prize, season,
    startsAt: timeOf(json.startsAt ?? json.season?.startsAt, S2_START), endsAt: timeOf(json.endsAt ?? json.season?.endsAt, S2_END),
    updatedAt: timeOf(json.updatedAt, null), wildPct: pctOf(landCells - cells.reduce((s, n) => s + n, 0)), final: json.final === true,
  };
}
// 지도 파일이 없을 때(시즌 시작 전 등): 아무도 없는 땅
export function emptyMap(now = Date.now()) {
  const land = defaultLand(GW, GH), N = GW * GH; // 그림 지도가 있으면 그 땅 칸(setDefaultLand), 없으면 절차 대륙
  const owner = Int16Array.from(land, (v) => (v ? WILD : SEA));
  let landCells = 0; for (const v of land) landCells += v;
  return { w: GW, h: GH, N, land, owner, col: new Int16Array(N).fill(-1), djs: [], landCells, feed: [], prize: PRIZE_TEXT, season: 's2', startsAt: S2_START, endsAt: S2_END, updatedAt: null, wildPct: 100, final: false, empty: true, checkedAt: now };
}
// 같은 지도인가(바뀌었을 때만 다시 그린다)
export function sameMap(a, b) {
  if (!a || !b || a.N !== b.N || a.djs.length !== b.djs.length) return false;
  for (let i = 0; i < a.N; i++) if (a.owner[i] !== b.owner[i] || a.col[i] !== b.col[i]) return false;
  return a.djs.every((d, i) => d.key === b.djs[i].key && d.name === b.djs[i].name && d.rgb.join() === b.djs[i].rgb.join() && d.cap === b.djs[i].cap);
}

// ---- 물감 경계(흐린 땅 몫) ----
// 지도 → {wild, own: Map(DJ 열쇠 → 흐린 몫), rgb: Map(열쇠 → 색)}
//  owner 에 적힌 DJ 색 한 가지로만 칠한다(화면은 provinceView 가 나라 = 원래 주인으로 바꿔 넘긴다 · 식민지 빗금은 map-draw.js)
export function fieldsOf(map) {
  const { w, h, N, owner, djs } = map;
  const ind = (test) => { const a = new Float32Array(N); let any = false; for (let i = 0; i < N; i++) if (test(i)) { a[i] = 1; any = true; } return any ? blur2(a, w, h) : null; };
  const own = new Map(), rgb = new Map();
  djs.forEach((d, k) => {
    rgb.set(d.key, d.rgb);
    const f = ind((i) => owner[i] === k); if (f) own.set(d.key, f);
  });
  // 잉크 경계용(bordersOf): 바다 칸을 가까운 땅 주인으로 REACH 칸까지 넓힌 몫 — 해안에는 띠·선이 생기지 않게(해안선은 화면에서 land.png 로 자른다)
  const ext = reachOf(map), rOwn = new Map();
  djs.forEach((d, k) => { const f = ind((i) => ext[i] === k); if (f) rOwn.set(d.key, f); });
  const reach = { own: rOwn, wild: ind((i) => ext[i] === WILD), none: ind((i) => ext[i] === SEA) };
  return { N, w, h, wild: ind((i) => owner[i] === WILD) || new Float32Array(N), own, rgb, reach };
}
// 두 흐린 몫 사이(t=0 옛 지도, 1 새 지도) — 경계가 번지듯 움직인다
export function mixFields(a, b, t) {
  if (!a || t >= 1) return b;
  if (t <= 0) return a;
  const N = b.N, lerp = (x, y) => { const o = new Float32Array(N); for (let i = 0; i < N; i++) { const p = x ? x[i] : 0, q = y ? y[i] : 0; o[i] = p + (q - p) * t; } return o; };
  const mixMap = (A, B) => { const out = new Map(); for (const k of new Set([...A.keys(), ...B.keys()])) out.set(k, lerp(A.get(k), B.get(k))); return out; };
  const reach = a.reach && b.reach ? { own: mixMap(a.reach.own, b.reach.own), wild: lerp(a.reach.wild, b.reach.wild), none: lerp(a.reach.none, b.reach.none) } : b.reach;
  return { N, w: b.w, h: b.h, wild: lerp(a.wild, b.wild), own: mixMap(a.own, b.own), rgb: new Map([...a.rgb, ...b.rgb]), reach };
}

// ---- 잉크 경계(2026-12-02 사용자 "이 지도 진짜 이게 최선이야?") ----
// 옛 손채색 지도처럼: 칸 격자에서 등고선(마칭 스퀘어)으로 매끈한 경계 고리를 뽑아 캔버스 길(Path2D)로 그린다(lib/map-draw.js).
//  예전 픽셀 물감 층(renderOverlay — 120×75 를 960×600 으로 그려 1600×1000 으로 늘림)은 경계가 흐린 얼룩처럼 보였다.
export const REACH = 3;
// 바다 칸 → 가장 가까운 땅 칸의 주인(REACH 칸까지, 넘으면 바다 그대로)
export function reachOf(map, R = REACH) {
  const { w, h, N, owner } = map, nb4 = neighbors(w, h), ext = Int16Array.from(owner), d = new Int16Array(N).fill(-1), q = [];
  for (let i = 0; i < N; i++) if (owner[i] !== SEA) { d[i] = 0; q.push(i); }
  for (let hd = 0; hd < q.length; hd++) {
    const c = q[hd]; if (d[c] >= R) continue;
    nb4(c, (n) => { if (d[n] < 0) { d[n] = d[c] + 1; ext[n] = ext[c]; q.push(n); } });
  }
  return ext;
}
// 값 d(칸 가운데에서 잰 값)가 0 보다 큰 곳을 두르는 닫힌 고리들(칸 단위 좌표 [x0,y0,x1,y1,…]) — 격자 밖은 -1 로 본다(늘 닫힌다)
export function contours(d, w, h) {
  const W2 = w + 2, at = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? -1 : d[y * w + x]);
  const key = (x, y, v) => ((y + 1) * W2 + (x + 1)) * 2 + v; // 가로 변(x,y)-(x+1,y) = 0 · 세로 변(x,y)-(x,y+1) = 1
  const seg = [], link = new Map();
  const point = (k, x0, y0, x1, y1, a, b) => { if (!link.has(k)) { const t = a / (a - b); link.set(k, { x: x0 + (x1 - x0) * t + 0.5, y: y0 + (y1 - y0) * t + 0.5, s: [] }); } return k; };
  const add = (p, q) => { const n = seg.length; seg.push([p, q]); link.get(p).s.push(n); link.get(q).s.push(n); };
  for (let y = -1; y < h; y++) for (let x = -1; x < w; x++) {
    const a = at(x, y), b = at(x + 1, y), c = at(x + 1, y + 1), e = at(x, y + 1);
    const A = a > 0, B = b > 0, C = c > 0, E = e > 0;
    if (A === B && B === C && C === E) continue;
    const top = A !== B ? point(key(x, y, 0), x, y, x + 1, y, a, b) : -1, right = B !== C ? point(key(x + 1, y, 1), x + 1, y, x + 1, y + 1, b, c) : -1;
    const bottom = E !== C ? point(key(x, y + 1, 0), x, y + 1, x + 1, y + 1, e, c) : -1, left = A !== E ? point(key(x, y, 1), x, y, x, y + 1, a, e) : -1;
    const ks = [top, right, bottom, left].filter((k) => k >= 0);
    if (ks.length === 2) { add(ks[0], ks[1]); continue; }
    // 안장(마주 보는 두 꼭짓점만 안): 가운데 값으로 이어지는 쪽을 정한다
    const mid = (a + b + c + e) / 4 > 0;
    if (A === mid) { add(top, right); add(bottom, left); } else { add(left, top); add(right, bottom); }
  }
  const used = new Uint8Array(seg.length), rings = [];
  for (let s0 = 0; s0 < seg.length; s0++) {
    if (used[s0]) continue;
    const ring = []; let s = s0, from = seg[s0][0];
    while (!used[s]) {
      used[s] = 1; const p = link.get(from); ring.push(p.x, p.y);
      const to = seg[s][0] === from ? seg[s][1] : seg[s][0], next = link.get(to).s.find((n) => !used[n]);
      from = to; if (next === undefined) break; s = next;
    }
    if (ring.length >= 6) rings.push(ring);
  }
  return rings;
}
// 닫힌 고리를 모서리 깎기(Chaikin)로 둥글게 — 이웃 DJ 와 같이 쓰는 경계는 양쪽에서 같은 곡선이 된다
export function smoothRing(ring, times = 2) {
  let r = ring;
  for (let t = 0; t < times; t++) {
    const n = r.length / 2, o = new Array(n * 4);
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, x0 = r[i * 2], y0 = r[i * 2 + 1], x1 = r[j * 2], y1 = r[j * 2 + 1];
      o[i * 4] = x0 * 0.75 + x1 * 0.25; o[i * 4 + 1] = y0 * 0.75 + y1 * 0.25; o[i * 4 + 2] = x0 * 0.25 + x1 * 0.75; o[i * 4 + 3] = y0 * 0.25 + y1 * 0.75;
    }
    r = o;
  }
  return r;
}
// 경계를 손으로 그은 선처럼 조금 흔든다(2026-12-04 — 매끈한 물방울 모양이 아니게). 흔들림은 자리로만 정해져 이웃 경계·지방 점선이 똑같이 흔들린다
const ROUGH = 1.1;
export function rough(ring) {
  const o = new Array(ring.length);
  for (let i = 0; i < ring.length; i += 2) { const x = ring[i], y = ring[i + 1]; o[i] = x + (fbm(x * 0.62, y * 0.62, 901, 3) - 0.5) * ROUGH * 2; o[i + 1] = y + (fbm(x * 0.62, y * 0.62, 902, 3) - 0.5) * ROUGH * 2; }
  return o;
}
// 고리 넓이(칸², 방향에 따라 +/-)
export function ringArea(r) { let a = 0; for (let i = 0, n = r.length; i < n; i += 2) { const j = (i + 2) % n; a += r[i] * r[j + 1] - r[j] * r[i + 1]; } return a / 2; }
// DJ 마다 경계 고리: 그 DJ 몫이 다른 모든 몫(다른 DJ·숲·먼 바다) 가운데 가장 큰 곳 = 이웃끼리 경계가 꼭 맞는다(틈·겹침 없음)
//  → Map(DJ 열쇠 → 고리 배열, 칸 단위 좌표)
export function bordersOf(F, ww = 1) {
  const R = F.reach, N = F.N, w = F.w, h = F.h, out = new Map();
  if (!R || !w || !h) return out;
  const wild = R.wild && ww !== 1 ? R.wild.map((v) => v * ww) : R.wild;
  const keys = [...R.own.keys()], fs = [wild, R.none, ...keys.map((k) => R.own.get(k))];
  const v1 = new Float32Array(N).fill(-1), k1 = new Int16Array(N).fill(-1), v2 = new Float32Array(N).fill(-1);
  fs.forEach((f, j) => { if (!f) return; for (let i = 0; i < N; i++) { const v = f[i]; if (v > v1[i]) { v2[i] = v1[i]; v1[i] = v; k1[i] = j; } else if (v > v2[i]) v2[i] = v; } });
  keys.forEach((key, n) => {
    const j = n + 2, f = fs[j], d = new Float32Array(N);
    for (let i = 0; i < N; i++) d[i] = f[i] - (k1[i] === j ? Math.max(0, v2[i]) : v1[i]);
    // 아주 작은 고리(넓이 1.5칸 아래 — 해안에서 잘린 부스러기 등)는 그리지 않는다
    const rings = contours(d, w, h).filter((r) => Math.abs(ringArea(r)) >= 1.5).map((r) => smoothRing(r));
    if (rings.length) out.set(key, rings);
  });
  return out;
}

// ---- 지방(2026-12-02 — 전략 게임 지도처럼 대륙을 고정된 지방으로 나눠 지방째 칠한다) ----
//  칸 자료(서버)는 그대로, 화면만 지방 단위: 지방 땅의 40% 이상을 가진 DJ(여럿이면 많은 쪽)가 그 지방 주인, 아니면 숲 · 성 있는 지방은 늘 그 DJ.
//  아메바처럼 흐물거리던 땅 모양이 지방 경계(산·강을 닮은 굽은 선)를 따라 또렷해진다. 땅 % 는 서버 값 그대로(전황 띠·순위).
export const PROV_R = 5.2, PROV_TAKE = 0.4;
class Heap { constructor() { this.a = []; } push(v, k) { const a = this.a; a.push([v, k]); let i = a.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (a[p][0] <= a[i][0]) break; [a[p], a[i]] = [a[i], a[p]]; i = p; } }
  pop() { const a = this.a, top = a[0], last = a.pop(); if (a.length) { a[0] = last; let i = 0; for (;;) { const l = i * 2 + 1, r = l + 1; let m = i; if (l < a.length && a[l][0] < a[m][0]) m = l; if (r < a.length && a[r][0] < a[m][0]) m = r; if (m === i) break; [a[m], a[i]] = [a[i], a[m]]; i = m; } } return top; } get size() { return this.a.length; } }
// 땅 칸 → 지방 번호(바다 -1): 고르게 흩은 씨앗(서로 PROV_R 칸 넘게 떨어짐 · 늘 같은 자리)에서 굽은 거리로 넓힌다(경계가 곧은 칸 선이 아니게)
//  세계 판(240×150)에서는 원래 대륙 왼쪽 위를 (0, 0) 으로 세어 무늬를 정한다 — 새 땅이 열려도 원래 대륙 지방 모양이 그대로다
export function provincesOf(land, w, h, r = PROV_R) {
  const N = w * h, nb4 = neighbors(w, h), cand = [], ox = w === GW && h === GH ? HOME_X : 0, oy = ox ? HOME_Y : 0;
  for (let i = 0; i < N; i++) if (land[i]) cand.push(i);
  cand.sort((a, b) => hash(a % w - ox, ((a / w) | 0) - oy, 404) - hash(b % w - ox, ((b / w) | 0) - oy, 404));
  const seeds = [], r2 = r * r;
  for (const i of cand) { const x = i % w, y = (i / w) | 0; if (!seeds.some((s) => { const dx = s % w - x, dy = ((s / w) | 0) - y; return dx * dx + dy * dy < r2; })) seeds.push(i); }
  const id = new Int16Array(N).fill(-1), dist = new Float64Array(N).fill(Infinity), q = new Heap();
  seeds.forEach((s, k) => { dist[s] = 0; id[s] = k; q.push(0, s); });
  while (q.size) {
    const [d, c] = q.pop(); if (d > dist[c]) continue;
    nb4(c, (n) => { if (!land[n]) return; const x = n % w - ox, y = ((n / w) | 0) - oy, nd = d + 0.55 + fbm(x * 0.35, y * 0.35, 515, 2) * 0.9; if (nd < dist[n]) { dist[n] = nd; id[n] = id[c]; q.push(nd, n); } });
  }
  // 씨앗에 닿지 못한 땅(물 건너 작은 섬): 덩어리마다 지방 하나
  let n = seeds.length;
  for (const s0 of cand) {
    if (id[s0] >= 0) continue;
    const st = [s0]; id[s0] = n; seeds.push(s0);
    while (st.length) { const c = st.pop(); nb4(c, (m) => { if (land[m] && id[m] < 0) { id[m] = n; st.push(m); } }); }
    n++;
  }
  // 8칸 아래 자투리는 맞닿은 가장 긴 이웃 지방에 붙인다(섬 하나짜리는 그대로) → 번호를 다시 0부터
  const size = new Int32Array(n); for (let i = 0; i < N; i++) if (id[i] >= 0) size[id[i]]++;
  for (let p = 0; p < n; p++) {
    if (size[p] >= 8 || !size[p]) continue;
    const touch = new Map();
    for (let i = 0; i < N; i++) if (id[i] === p) nb4(i, (m) => { const o = id[m]; if (o >= 0 && o !== p) touch.set(o, (touch.get(o) || 0) + 1); });
    if (!touch.size) continue;
    const to = [...touch].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0][0];
    for (let i = 0; i < N; i++) if (id[i] === p) id[i] = to;
    size[to] += size[p]; size[p] = 0;
  }
  const re = new Int32Array(n).fill(-1), kept = []; let m = 0;
  for (let p = 0; p < n; p++) if (size[p]) { re[p] = m++; kept.push(seeds[p]); }
  for (let i = 0; i < N; i++) if (id[i] >= 0) id[i] = re[id[i]];
  return { id, n: m, seeds: kept };
}
// 새 땅이 있는 지도의 지방(2026-12-04): 원래 땅(새 땅 칸을 뺀 땅)은 예전 그대로 나누고(새 땅이 생겨도 원래 지방 경계가 안 바뀐다),
//  새 땅은 단계마다 그 땅만 따로 나눠 뒤 번호로 붙인다. grow 가 없으면 provincesOf 그대로.
export function provincesWithGrow(land, w, h, grow, r = PROV_R) {
  if (!grow) return provincesOf(land, w, h, r);
  const N = w * h, base = Uint8Array.from(land, (v, i) => (v && !grow[i] ? 1 : 0));
  const P = provincesOf(base, w, h, r), id = Int16Array.from(P.id), seeds = [...P.seeds];
  let n = P.n;
  for (let k = 1; k <= 9; k++) {
    const reg = new Uint8Array(N); let any = false;
    for (let i = 0; i < N; i++) if (land[i] && grow[i] === k) { reg[i] = 1; any = true; }
    if (!any) continue;
    const Q = provincesOf(reg, w, h, r);
    for (let i = 0; i < N; i++) if (Q.id[i] >= 0) id[i] = Q.id[i] + n;
    seeds.push(...Q.seeds); n += Q.n;
  }
  return { id, n, seeds };
}
// 칸 묶음 → 이어진 덩어리들(min 칸 이상, 큰 것부터) — 다음 새 땅 이름표를 땅·섬마다 하나씩
export function blobsOf(cells, w, h, min = 1) {
  const left = new Set(cells), nb4 = neighbors(w, h), out = [];
  for (const s of cells) {
    if (!left.delete(s)) continue;
    const q = [s]; for (let k = 0; k < q.length; k++) nb4(q[k], (n) => { if (left.delete(n)) q.push(n); });
    if (q.length >= min) out.push(q);
  }
  return out.sort((a, b) => b.length - a.length);
}
// 칸 묶음을 두르는 부드러운 고리(칸 단위 — 다음 새 땅 점선)
export function cellRings(cells, w, h) {
  const a = new Float32Array(w * h); for (const i of cells) a[i] = 1;
  const b = blur2(a, w, h), d = Float32Array.from(b, (v) => v - 0.45);
  return contours(d, w, h).filter((r) => Math.abs(ringArea(r)) >= 4).map((r) => smoothRing(r));
}
// 지방 경계 고리(한 번만 — 모든 지방 경계를 한 길로): 지방 번호를 "주인"처럼 보고 잉크 경계와 같은 셈
export function provinceRings(P, w, h) {
  const N = w * h, owner = Int16Array.from(P.id, (v) => (v < 0 ? SEA : v)), ext = reachOf({ w, h, N, owner });
  const ind = (test) => { const a = new Float32Array(N); for (let i = 0; i < N; i++) if (test(i)) a[i] = 1; return blur2(a, w, h); };
  const own = new Map(); for (let p = 0; p < P.n; p++) own.set(String(p), ind((i) => ext[i] === p));
  return [...bordersOf({ N, w, h, reach: { own, wild: null, none: ind((i) => ext[i] === SEA) } }, 1).values()].flat();
}
// 지방째로 본 지도(그리기·이름·성·누른 자리 말풍선이 쓴다)
//  2026-12-04 사용자 "더 깔끔하게 보이게는 안돼? 전쟁 시뮬 게임에서 보면 이런식으로 지저분해 보이지 않던데": 전쟁 게임 지도처럼
//   · 나라(owner) = 원래 주인 땅 통째 — 식민지도 원래 주인 나라 안에 그대로 둔다(뺏긴 조각마다 굵은 테두리·다른 색이 생겨 조각보처럼 보였다)
//   · 점령(occ) = 그 안에서 남이 차지한 고을(Q = provincesOf(…, OCC_R)) → 차지한 DJ 색 빗금(lib/map-draw.js). 뺏긴 칸 수만큼 고을째로(자잘한 조각이 없게) ·
//     OCC_MIN 칸부터 · 성이 있는 고을은 점령되지 않는다(기지는 못 뺏는다)
export const OCC_MIN = 5, OCC_R = 3.7;
export function provinceView(map, P, Q = P) {
  const { N, owner, col } = map, L = map.djs.length, cnt = new Map(), size = new Int32Array(P.n), out = new Int16Array(N), cells = new Array(L).fill(0);
  const land = (i) => (owner[i] >= 0 && col[i] >= 0 && col[i] < L ? col[i] : owner[i]), add = (m, k) => m.set(k, (m.get(k) || 0) + 1);
  for (let i = 0; i < N; i++) { const p = P.id[i]; if (p < 0 || owner[i] === SEA) continue; size[p]++; if (owner[i] >= 0) add(cnt, p * L + land(i)); }
  const win = new Int16Array(P.n).fill(WILD);
  for (let p = 0; p < P.n; p++) { let best = WILD, bv = PROV_TAKE * size[p] - 1e-9; for (let k = 0; k < L; k++) { const v = cnt.get(p * L + k) || 0; if (v >= bv && v > 0 && (best === WILD || v > bv)) { best = k; bv = v; } } win[p] = best; }
  // 땅이 있는 DJ 는 지도에서 사라지지 않게(2026-12-02 벼리 — 50칸이 흩어져 40% 넘는 지방이 없었다):
  //  ① 성(기지)이 있는 지방은 그 DJ 땅 ② 그래도 지방이 없으면 그 DJ 칸이 가장 많은 지방(다른 DJ 성 지방은 빼고)
  const capP = new Set();
  map.djs.forEach((d, k) => { const c = d.cap; if (c !== null && c !== undefined && owner[c] === k && P.id[c] >= 0) { win[P.id[c]] = k; capP.add(P.id[c]); } });
  map.djs.forEach((d, k) => {
    if (!d.cells || win.includes(k)) return;
    let bp = -1, bv = 0; for (let p = 0; p < P.n; p++) { const v = cnt.get(p * L + k) || 0; if (v > bv && !capP.has(p)) { bv = v; bp = p; } }
    if (bp >= 0) win[bp] = k;
  });
  for (let i = 0; i < N; i++) { const p = P.id[i]; out[i] = owner[i] === SEA ? SEA : p < 0 ? owner[i] : win[p]; if (out[i] >= 0) cells[out[i]]++; }
  // 점령: 고을(Q — 지방을 더 잘게 나눈 것)마다 어느 나라 안인지 세고, 나라마다 뺏긴 칸 수만큼 고을을 나눠 준다
  //  (차지한 DJ 마다 적어도 하나 · 가장 많이 걸친 고을부터 · 성 있는 고을은 빼고 · 걸친 고을을 다른 DJ 가 먼저 가져갔으면 가장 가까운 빈 고을)
  const part = new Map(), lost = new Map(), capQ = new Set();
  map.djs.forEach((d, k) => { const c = d.cap; if (c !== null && c !== undefined && owner[c] === k) capQ.add(Q.id[c]); });
  // 나라 안에 조금(8칸 아래) 걸친 고을은 맞닿은 고을에 붙인다(점령지 옆에 실오라기 같은 조각이 남지 않게)
  const raw = (i) => (Q.id[i] < 0 || out[i] < 0 ? -1 : Q.id[i] * L + out[i]), full = new Map(), join = new Map(), near = new Map();
  for (let i = 0; i < N; i++) if (raw(i) >= 0) add(full, raw(i));
  { const nb = neighbors(map.w, map.h); for (let i = 0; i < N; i++) { const a = raw(i); if (a < 0 || full.get(a) >= 8) continue; nb(i, (n) => { const b = raw(n); if (b >= 0 && b !== a && b % L === a % L && full.get(b) >= 8) { if (!near.has(a)) near.set(a, new Map()); add(near.get(a), b); } }); } }
  for (const [a, m] of near) join.set(a, [...m].sort((x, y) => y[1] - x[1] || x[0] - y[0])[0][0]);
  const town = (i) => { const a = raw(i); return join.get(a) ?? a; };
  for (let i = 0; i < N; i++) {
    if (Q.id[i] < 0 || out[i] < 0) continue;
    const x = i % map.w, y = (i / map.w) | 0, t = part.get(town(i)) || { key: town(i), from: out[i], q: (town(i) - out[i]) / L, n: 0, x: 0, y: 0 };
    t.n++; t.x += x; t.y += y; part.set(t.key, t);
  }
  const ok = (t) => t && t.n >= 8 && !capQ.has(t.q), towns = [...part.values()].filter(ok), avg = towns.length ? towns.reduce((s, t) => s + t.n, 0) / towns.length : 1;
  for (let i = 0; i < N; i++) {
    if (owner[i] < 0 || col[i] < 0 || col[i] >= L || owner[i] === col[i]) continue;
    const key = col[i] * L + owner[i], v = lost.get(key) || { from: col[i], ruler: owner[i], n: 0, x: 0, y: 0, at: new Map() };
    v.n++; v.x += i % map.w; v.y += (i / map.w) | 0; if (out[i] === col[i] && ok(part.get(town(i)))) add(v.at, town(i)); lost.set(key, v);
  }
  const all = [...lost.values()].filter((v) => v.n >= OCC_MIN), ruler = new Map();
  for (const v of all) v.left = Math.max(1, Math.round(v.n / avg));
  const give = (v, key) => { if (ruler.has(key) || !v.left) return; ruler.set(key, v.ruler); v.left--; v.got = true; };
  for (const [v, key] of all.flatMap((v) => [...v.at].map(([key, n]) => [v, key, n])).sort((a, b) => b[2] - a[2] || a[1] - b[1])) give(v, key);
  for (const v of all.filter((x) => !x.got).sort((a, b) => b.n - a.n)) {
    const d = (t) => (t.x / t.n - v.x / v.n) ** 2 + (t.y / t.n - v.y / v.n) ** 2;
    const free = towns.filter((t) => t.from === v.from && !ruler.has(t.key)).sort((a, b) => d(a) - d(b) || a.key - b.key)[0];
    if (free && d(free) < 100) give(v, free.key);
  }
  const occ = new Int16Array(N).fill(-1);
  for (let i = 0; i < N; i++) if (Q.id[i] >= 0 && out[i] >= 0) { const r = ruler.get(town(i)); if (r !== undefined) occ[i] = r; }
  const djs = map.djs.map((d, k) => ({ ...d, cells: cells[k] }));
  return { ...map, owner: out, col: new Int16Array(N).fill(-1), occ, djs, provinces: P };
}
// 점령한 지방 고리: 나라(from)마다 차지한 DJ 별로 [{from, ruler, rings}] — 나라 밖 3칸까지 넓혀 두르므로 그리는 쪽이 그 나라 경계로 잘라 쓴다(나라 테두리와 꼭 맞게)
export function occupiedOf(map) {
  const { w, h, N, owner, occ } = map, nb4 = neighbors(w, h), out = [];
  if (!occ) return out;
  const froms = new Set(); for (let i = 0; i < N; i++) if (occ[i] >= 0) froms.add(owner[i]);
  for (const from of froms) {
    const lab = new Int16Array(N).fill(-9), d = new Int16Array(N).fill(-1), q = [];
    for (let i = 0; i < N; i++) if (owner[i] === from) { lab[i] = occ[i]; d[i] = 0; q.push(i); }
    for (let hd = 0; hd < q.length; hd++) { const c = q[hd]; if (d[c] >= 4) continue; nb4(c, (n) => { if (d[n] < 0) { d[n] = d[c] + 1; lab[n] = lab[c]; q.push(n); } }); }
    const ind = (v) => { const a = new Float32Array(N); for (let i = 0; i < N; i++) if (lab[i] === v) a[i] = 1; return blur2(a, w, h); };
    const own = new Map([...new Set(lab)].filter((r) => r >= 0).map((r) => [r, ind(r)]));
    for (const [ruler, rings] of bordersOf({ N, w, h, reach: { own, wild: ind(-1), none: ind(-9) } })) out.push({ from, ruler, rings });
  }
  return out;
}
// ---- 그리기(픽셀) ----
// geo = {w, h, S, CW, CH, tex, Lb, Mb} · F = fieldsOf/mixFields 결과 · data = ImageData.data(CW×CH×4)
const K = 8, EPS = 0.002;
export function renderMap(data, geo, F) {
  const { w, h, S, CW, CH, tex, Lb, Mb } = geo, N = w * h;
  const layers = [...F.own.keys()], L = layers.length, lf = layers.map((k) => F.own.get(k)), lc = layers.map((k) => F.rgb.get(k) || [128, 128, 128]);
  // 칸마다 가까이 있는 주인 목록(숲 = L) — 그림 칸마다 모든 DJ 를 보지 않게
  const cand = new Int16Array(N * K).fill(-1);
  for (let i = 0; i < N; i++) {
    let n = 0;
    if (F.wild[i] > EPS) cand[i * K + n++] = L;
    for (let k = 0; k < L && n < K; k++) if (lf[k][i] > EPS) cand[i * K + n++] = k;
  }
  const seen = new Int32Array(L + 1).fill(-1);
  let p = 0;
  for (let py = 0; py < CH; py++) {
    const gy = (py + 0.5) / S - 0.5, iy = Math.floor(gy), fy = gy - iy, y0 = iy < 0 ? 0 : iy, y1 = iy + 1 > h - 1 ? h - 1 : iy + 1;
    for (let px = 0; px < CW; px++, p++) {
      const gx = (px + 0.5) / S - 0.5, ix = Math.floor(gx), fx = gx - ix, x0 = ix < 0 ? 0 : ix, x1 = ix + 1 > w - 1 ? w - 1 : ix + 1;
      const A = y0 * w + x0, B = y0 * w + x1, C = y1 * w + x0, D = y1 * w + x1, w0 = (1 - fx) * (1 - fy), w1 = fx * (1 - fy), w2 = (1 - fx) * fy, w3 = fx * fy;
      const l = Lb[A] * w0 + Lb[B] * w1 + Lb[C] * w2 + Lb[D] * w3, T = tex[p];
      let r, g, b;
      if (l < 0.5) {
        const s = Math.min(1, (0.5 - l) * 2.6); r = 200 - 52 * s; g = 222 - 34 * s; b = 226 - 20 * s;
        const sh = 0.94 + 0.1 * T; r *= sh; g *= sh; b *= sh;
        if (l > 0.46) { const e = (l - 0.46) / 0.04; r += (68 - r) * e * 0.75; g += (78 - g) * e * 0.75; b += (80 - b) * e * 0.75; }
      } else {
        let bk = -1, bv = -1, sk = -1, sv = 0;
        for (const corner of [A, B, C, D]) for (let j = 0; j < K; j++) {
          const k = cand[corner * K + j]; if (k < 0) break;
          if (seen[k] === p) continue; seen[k] = p;
          const f = k === L ? F.wild : lf[k], v2 = f[A] * w0 + f[B] * w1 + f[C] * w2 + f[D] * w3;
          if (v2 > bv) { sk = bk; sv = bv < 0 ? 0 : bv; bk = k; bv = v2; } else if (v2 > sv) { sv = v2; sk = k; }
        }
        let mt = Mb[A] * w0 + Mb[B] * w1 + Mb[C] * w2 + Mb[D] * w3; if (mt > 1) mt = 1;
        r = 242 - 12 * mt; g = 233 - 20 * mt; b = 208 - 26 * mt;
        const edge = bv - sv;
        if (bk === L || bk < 0) {
          r += (196 - r) * 0.55; g += (208 - g) * 0.55; b += (160 - b) * 0.55;
          if (sk >= 0 && sk < L && edge < 0.08) { const c0 = lc[sk], z = (1 - edge / 0.08) * 0.7; r += (c0[0] * 0.62 - r) * z; g += (c0[1] * 0.62 - g) * z; b += (c0[2] * 0.62 - b) * z; }
        } else {
          const c1 = lc[bk]; let al = 0.3 + 0.34 * (1 - Math.min(1, edge / 0.5)); al *= 0.88 + 0.24 * T;
          r += (c1[0] - r) * al; g += (c1[1] - g) * al; b += (c1[2] - b) * al;
          if (edge < 0.08) { const z2 = (1 - edge / 0.08) * 0.75; r += (c1[0] * 0.62 - r) * z2; g += (c1[1] * 0.62 - g) * z2; b += (c1[2] * 0.62 - b) * z2; }
        }
        const sh2 = 0.9 + 0.15 * T; r *= sh2; g *= sh2; b *= sh2;
        if (l < 0.53) { const e2 = 1 - (l - 0.5) / 0.03; r += (68 - r) * e2 * 0.75; g += (78 - g) * e2 * 0.75; b += (80 - b) * e2 * 0.75; }
      }
      const q4 = p * 4; data[q4] = r; data[q4 + 1] = g; data[q4 + 2] = b; data[q4 + 3] = 255;
    }
  }
}

// ---- 이름 자리 ----
// inside(i) 인 칸 중 밖에서 가장 먼 칸(덩어리 한가운데)
export function pole(w, h, inside, fallback) {
  const N = w * h, nb4 = neighbors(w, h), dist = new Int16Array(N).fill(-1), q = [];
  for (let i = 0; i < N; i++) if (!inside(i)) { dist[i] = 0; q.push(i); }
  for (let hd = 0; hd < q.length; hd++) { const c = q[hd]; nb4(c, (m) => { if (dist[m] < 0) { dist[m] = dist[c] + 1; q.push(m); } }); }
  let bi = fallback, bd = -1;
  for (let i = 0; i < N; i++) if (inside(i) && dist[i] > bd) { bd = dist[i]; bi = i; }
  return bi;
}
// 기지(성) 자리: 서버가 준 cap, 없으면 자기 땅 한가운데
export function capOf(map, k) {
  const d = map.djs[k];
  if (d.cap !== null && d.cap !== undefined && map.owner[d.cap] === k) return d.cap;
  if (!d.cells) return null;
  return pole(map.w, map.h, (i) => map.owner[i] === k && map.col[i] < 0, pole(map.w, map.h, (i) => map.owner[i] === k, null));
}
// 칸 at 이 든 그 DJ 땅 덩어리(네 이웃으로 이어진 것)의 긴 쪽 방향(도, 화면 기준 · 시계 방향 +)과 그 방향 길이(칸)
export function axisOf(map, k, at) {
  const { w, h, owner } = map, nb4 = neighbors(w, h);
  if (at === null || at === undefined || owner[at] !== k) return { angle: 0, span: 0 };
  const seen = new Uint8Array(w * h), q = [at], xs = [], ys = []; seen[at] = 1;
  while (q.length) { const c = q.pop(); xs.push(c % w); ys.push((c / w) | 0); nb4(c, (n) => { if (!seen[n] && owner[n] === k) { seen[n] = 1; q.push(n); } }); }
  const n = xs.length, mx = xs.reduce((a, b) => a + b, 0) / n, my = ys.reduce((a, b) => a + b, 0) / n;
  let sxx = 0, syy = 0, sxy = 0; for (let i = 0; i < n; i++) { const dx = xs[i] - mx, dy = ys[i] - my; sxx += dx * dx; syy += dy * dy; sxy += dx * dy; }
  let t = 0.5 * Math.atan2(2 * sxy, sxx - syy);
  if (t > Math.PI / 2) t -= Math.PI; if (t < -Math.PI / 2) t += Math.PI;
  const ux = Math.cos(t), uy = Math.sin(t); let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < n; i++) { const v = (xs[i] - mx) * ux + (ys[i] - my) * uy; if (v < lo) lo = v; if (v > hi) hi = v; }
  // 길쭉한 땅만 기울인다(긴 쪽 ÷ 짧은 쪽 퍼짐이 2배 넘을 때) · 20도까지 · 6도 아래는 가로
  const tr = sxx + syy, det = sxx * syy - sxy * sxy, l1 = tr / 2 + Math.sqrt(Math.max(0, (tr * tr) / 4 - det)), l2 = tr - l1;
  // raw: 땅에 안 들어갈 때 더 기울여 볼 각도(40도까지 — 휴대폰처럼 작은 화면에서 길쭉한 땅)
  const deg = (t * 180) / Math.PI, flat = Math.abs(deg) < 6 || l1 < 2 * Math.max(l2, 1e-6);
  const angle = flat ? 0 : Math.max(-20, Math.min(20, deg)), raw = Math.abs(deg) < 6 ? 0 : Math.max(-40, Math.min(40, deg));
  return { angle: Math.round(angle), raw: Math.round(raw), span: n > 1 ? hi - lo + 1 : 1 };
}
// DJ 이름표: 땅이 있는 DJ 만 — {k, key, name, x, y(0~1 비율), cells, pct, colPct, ruledPct, dayDelta, cap}
export function labelsOf(map) {
  const { w, h } = map, out = [];
  map.djs.forEach((d, k) => {
    if (!d.cells) return;
    const cap = capOf(map, k);
    // 이름 자리: 땅 한가운데이되 성에서 4.5칸 안은 빼고 고른다(이름이 커져 성을 가리지 않게 — 2026-12-02) · 그런 칸이 없으면 예전처럼
    //  성이 있으면 성이 있는 본 땅 덩어리 안에서만(떨어진 식민지 조각에 이름이 붙지 않게 — 2026-12-02 체험 지도 꽈배기)
    let body = null;
    if (cap !== null) { body = new Uint8Array(w * h); const nb4 = neighbors(w, h), q = [cap]; body[cap] = 1; while (q.length) { const c = q.pop(); nb4(c, (n) => { if (!body[n] && map.owner[n] === k) { body[n] = 1; q.push(n); } }); } }
    const own = (i) => map.owner[i] === k && map.col[i] < 0 && !(map.occ && map.occ[i] >= 0) && (!body || body[i] === 1);
    const far = cap === null ? null : (i) => { const dx = (i % w) - (cap % w), dy = ((i / w) | 0) - ((cap / w) | 0); return dx * dx + dy * dy > 20; };
    let bi = far ? pole(w, h, (i) => own(i) && far(i), -1) : -1;
    if (bi < 0 || !own(bi)) bi = pole(w, h, own, cap ?? pole(w, h, (i) => map.owner[i] === k, 0));
    let lx = (bi % w) + 0.5, ly = Math.floor(bi / w) + 0.5;
    if (cap !== null) {
      const kx = (cap % w) + 0.5, ky = Math.floor(cap / w) + 0.5;
      // 이름이 성을 가리면 성 위나 아래로 — 그 자리가 다른 DJ 땅이면 그 DJ 이름처럼 보여서(2026-12-02 벼리 이름이 다미 땅 위에)
      //  바로 아래 → 위 → 아래 → 왼쪽 → 오른쪽 차례로, 다른 DJ 땅에 걸리지 않는 첫 자리 · 모두 걸리면 가장 덜 걸리는 자리
      if (Math.abs(lx - kx) < 5 && Math.abs(ly - ky) < 4) {
        const at = (x, y) => { const cx = Math.floor(x), cy = Math.floor(y); return cx >= 0 && cy >= 0 && cx < w && cy < h ? map.owner[cy * w + cx] : SEA; };
        // 걸림 점수: 다른 DJ 땅 2 · 숲·바다 1 · 자기 땅 0(2026-12-02 벼리 이름이 성 아래 빈 숲 위에 떠 그 숲이 벼리 땅처럼 보임)
        const other = ([x, y]) => [-2, 0, 2].reduce((s, dx) => { const o = at(x + dx, y); return s + (o === k ? 0 : o >= 0 ? 2 : 1); }, 0);
        const spots = [[kx, ky + 3.4], [kx, ky - 5.6], [kx, ky + 4.6], [kx - 8, ky], [kx + 8, ky]]; // 작은 땅은 성 바로 아래가 제 땅인 때가 많다
        [lx, ly] = spots.reduce((a, b) => (other(b) < other(a) ? b : a));
      }
    }
    // 이름 방향·길이(2026-12-02): 이름 자리가 있는 땅 덩어리의 긴 쪽 방향(±28도까지 기울임, 6도 아래는 가로) · 그 방향 길이(칸)
    const { angle, raw, span } = axisOf(map, k, bi);
    out.push({ k, key: d.key, name: d.name, x: lx / w, y: Math.max(0.04, ly / h), cells: d.cells, pct: d.pct, colPct: d.colPct, ruledPct: d.ruledPct, dayDelta: d.dayDelta, cap, angle, raw, span });
  });
  return out;
}
// 식민지 덩어리마다 "○○ 땅 · △△ 지배 중" (○○ = 원래 주인, △△ = 지금 가진 DJ) — 작은 조각(min 칸 아래)은 글을 쓰지 않는다
export function coloniesOf(map, min = 10) {
  const { w, h, N, owner, col } = map, nb4 = neighbors(w, h), seen = new Uint8Array(N), out = [];
  for (let s = 0; s < N; s++) {
    if (seen[s] || col[s] < 0) continue;
    const ruler = owner[s], from = col[s], q = [s], cells = [];
    seen[s] = 1;
    while (q.length) { const c = q.pop(); cells.push(c); nb4(c, (m) => { if (!seen[m] && owner[m] === ruler && col[m] === from) { seen[m] = 1; q.push(m); } }); }
    if (cells.length < min) continue;
    const set = new Set(cells), bi = pole(w, h, (i) => set.has(i), cells[0]);
    out.push({ ruler, from, list: cells, rulerName: map.djs[ruler]?.name || '', fromName: map.djs[from]?.name || '', x: ((bi % w) + 0.5) / w, y: (Math.floor(bi / w) + 0.5) / h, cells: cells.length, pct: map.landCells ? (cells.length / map.landCells) * 100 : 0 });
  }
  return out;
}
export const colonyText = (c) => `${c.fromName} 땅 · ${c.rulerName} 지배 중`;
// ---- 글 ----
// 지도 소식: 땅 1칸은 0.02% 라 2칸을 얻으면 서버 글이 "+0.0%" 로 나온다(2026-12-04 사용자 "여기 나오는 것들도 이상해") → "조금"
export const feedLine = (t) => t.replace(/땅 \+0\.0%/g, '땅 조금 넓힘').replace(/땅 [−-]0\.0%/g, '땅 조금 잃음').replace(/(^|[^0-9])0\.0%를/g, '$1조금을');
export const f1 = (v) => (Math.round((Number(v) || 0) * 10) / 10).toFixed(1);
export function pctText(v) { return `${f1(v)}%`; }
// 어제보다: +0.6% · −0.4% · 그대로
export function deltaText(v) {
  if (v === null || v === undefined || !Number.isFinite(v)) return '';
  const r = Math.round(v * 10) / 10;
  if (r === 0) return '어제와 같아요';
  return `어제보다 ${r > 0 ? '+' : '−'}${Math.abs(r).toFixed(1)}%`;
}
const KST = 9 * 3600000, DAY = 86400000;
const kstDay = (t) => Math.floor((t + KST) / DAY);
// 남은 날: before(시작 전 — days = 시작까지) · during(days = 끝나는 날까지, 0 = 오늘이 마지막 날) · ended
export function seasonClock(map, now = Date.now()) {
  const starts = map?.startsAt ?? S2_START, ends = map?.endsAt ?? S2_END;
  if (map?.final || now > ends) return { state: 'ended', days: 0 };
  if (now < starts) return { state: 'before', days: kstDay(starts) - kstDay(now) };
  return { state: 'during', days: kstDay(ends) - kstDay(now) };
}
export function clockText(c) {
  if (c.state === 'ended') return '시즌이 끝났어요 · 마지막 지도예요';
  if (c.state === 'before') return c.days <= 0 ? '오늘 밤 0시에 시작해요' : `12월 1일 0시에 시작해요 · ${c.days}일 남았어요`;
  return c.days <= 0 ? '오늘이 마지막 날이에요 · 밤 11시 59분에 끝나요' : `12월 31일까지 ${c.days}일 남았어요`;
}
// 순위(땅 넓은 순, 같으면 이름 순)
export function ranking(map) {
  return map.djs.filter((d) => d.cells > 0 || d.pct > 0).slice().sort((a, b) => b.pct - a.pct || a.name.localeCompare(b.name, 'ko'));
}
