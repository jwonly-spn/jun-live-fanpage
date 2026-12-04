// 영토 지도 그리기(화면 — 캔버스 두 장 + 이름표). 계산은 lib/map-core.js(DOM 없음).
//  · 지도가 바뀌면 경계가 물감 번지듯 움직인다: 빠른 기기는 옛 경계 → 새 경계를 0.9초 동안 섞어 그리고(mixFields),
//    한 장 그리기가 오래 걸리는 기기(휴대폰 등)는 새 지도를 뒤 캔버스에 한 번 그려 1.2초 동안 겹쳐 바꾼다. 움직임 줄이기를 켠 기기는 바로 바꾼다.
//  · 이름표(DJ 이름 — DJ 마다 한 번)는 HTML 글자(캔버스 위) — 위치는 지도 비율(%), 크기는 지도 너비(cqi).
//    예전 식민지 글("○○ 땅 · △△ 지배 중")은 휴대폰에서 지도를 가려 없앴다(2026-12-02 사용자 "너무 거슬려") — 식민지는 원래 나라 안의 얇은 빗금(차지한 DJ 색)으로만(2026-12-04).
//    떨어진 땅마다 이름을 다는 것도 해 봤으나 이름이 여러 번 나와 지저분해(사용자 "너무 지저분한 거 같은데 다른 방법 없어?") 땅을 누르면 말풍선(showWho)으로.
//  · 위치·크기는 CSSOM(el.style.left 등)으로만 바꾼다(HTML style 속성 아님 — 보안 규칙 그대로).
//  · 바탕(2026-11-15 Codex 대륙 그림): docs/s2/continent.webp 를 깔고, 그 위를 전략 게임 지도처럼(2026-12-02 사용자 "이 지도 진짜 이게 최선이야?"):
//    대륙을 고정된 지방(map-core provincesOf — 늘 같은 나눔, 약 140개)으로 나눠 점선으로 긋고, DJ 땅은 지방째 칠한다(provinceView — 칸 자료는 그대로).
//    왕국 = 진한 물감(곱하기 — 그림 선이 비친다) + 경계 안쪽 띠 + DJ 색 굵은 선 + 바깥 먹선 · 주인 없는 땅은 빛을 조금 빼 왕국이 도드라진다.
//    층마다 docs/s2/land.png(땅 = 불투명)로 잘라 바다·호수·강 위로 넘치지 않는다. 그림을 못 받으면 예전처럼 컴퓨터가 그린 대륙·산·나무(renderMap).
//  · 이름은 땅 덩어리 긴 쪽을 따라 기울이고(20도까지) 글자 사이를 벌린 명조(함렛) · 글자색은 그 DJ 색을 먹처럼 어둡게.
import { h } from './dom.js';
import { terrain, paperTexture, fieldsOf, mixFields, renderMap, bordersOf, provincesWithGrow, provinceRings, provinceView, labelsOf, capOf, occupiedOf, rough, OCC_R, cssColor, WILD, landFromGrid, setDefaultLand, growStage, nextGrow, cellRings, kstDate, pole, blobsOf, cropMap, cropGrid, HOME_W } from './map-core.js';

// 고리들(칸 단위) → 그림 크기 길 — 손으로 그은 선처럼 조금 흔든다(rough: 자리로만 정해져 나라·지방·점령지 선이 서로 꼭 맞는다)
const pathOf = (rings, sc) => { const p = new Path2D(); for (const r of rings.map(rough)) { p.moveTo(r[0] * sc, r[1] * sc); for (let i = 2; i < r.length; i += 2) p.lineTo(r[i] * sc, r[i + 1] * sc); p.closePath(); } return p; };
const reduceMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const landKey = (land) => { let s = land.length; for (let i = 0; i < land.length; i++) if (land[i]) s = (Math.imul(s, 31) + i) | 0; return s; };
// 세계 지도(새 땅이 열린 뒤): 칸이 화면에서 원래 지도의 반이라 성·나침반을 조금 크게 · 나침반은 왼쪽 아래 바다 · 첫 새 땅 전 이름표 자리(원래 대륙 그림의 오른쪽 아래 바다, %)
const CASTLE_ZOOM = 1.45, COMPASS = { x: 0.065, y: 0.86 }, SOON_AT = { x: 91, y: 87 };
const loadImage = (src) => new Promise((ok, no) => { const i = new Image(); i.decoding = 'async'; i.onload = () => ok(i); i.onerror = () => no(Error('그림을 받지 못했어요: ' + src)); i.src = src; });

// 그림 지도(바탕 그림 · 땅 모양 · 땅 칸) — 하나라도 못 받으면 null(컴퓨터가 그린 대륙으로). 땅 칸은 지도 계산의 기본 땅으로도 쓴다(setDefaultLand).
//  주소에 ?art=0 이면 쓰지 않는다(비교·시험용).
//  2026-12-04 세계 지도: land-grid.json 은 240×150 세계(원래 대륙 + grow = 새 땅 단계). continent.webp·land.png 는 원래 대륙(판 가운데 120×75) 그림 그대로 —
//  art.grid = 원래 대륙 칸(cropGrid) · art.world = 세계 칸(grow 포함). 새 땅이 열리기 전(단계 0)엔 원래 대륙만 떼어 지금처럼 그린다(MapStage crop).
let artJob = null;
export function loadMapArt(base) {
  if (typeof location !== 'undefined' && new URLSearchParams(location.search).get('art') === '0') return Promise.resolve(null);
  if (!artJob) artJob = (async () => {
    try {
      const [grid, img, mask] = await Promise.all([fetch(`${base}s2/land-grid.json`).then((r) => (r.ok ? r.json() : null)).then(landFromGrid), loadImage(`${base}s2/continent.webp`), loadImage(`${base}s2/land.png`)]);
      const home = grid ? cropGrid(grid) : null;
      if (!home || Math.abs(img.naturalWidth / img.naturalHeight - home.w / home.h) > 0.01) return null;
      setDefaultLand(grid);
      return { grid: home, world: grid, img, mask, W: img.naturalWidth, H: img.naturalHeight, stage: 0, base, maskUrl: null };
    } catch { return null; }
  })();
  return artJob;
}
// 새 땅 단계 k 의 세계 그림(2026-12-04): docs/s2/world/world-k.webp(원래 대륙 + 새 땅 1~k) · land-k.png(그 땅 모양) — 0 이면 원래 대륙 그림.
//  한 번 받은 단계는 다시 받지 않는다 · 못 받으면 null(그림 없이 컴퓨터가 그린 세계).
const stageJobs = new Map();
export function stageArt(art0, k) {
  if (!art0 || !k) return Promise.resolve(art0);
  if (!stageJobs.has(k)) stageJobs.set(k, (async () => {
    try {
      const maskUrl = `${art0.base}s2/world/land-${k}.png`, [img, mask] = await Promise.all([loadImage(`${art0.base}s2/world/world-${k}.webp`), loadImage(maskUrl)]);
      const g = art0.world;
      if (!g || Math.abs(img.naturalWidth / img.naturalHeight - g.w / g.h) > 0.01) return null;
      return { ...art0, grid: g, img, mask, W: img.naturalWidth, H: img.naturalHeight, stage: k, maskUrl };
    } catch { stageJobs.delete(k); return null; }
  })());
  return stageJobs.get(k);
}

export class MapStage {
  constructor(host, { S = 8, art = null } = {}) {
    this.host = host; this.S = S; this.art = art; this.art0 = art; this.crop = false;
    host.classList.toggle('has-art', Boolean(art));
    this.canvases = [0, 1].map((n) => h('canvas', { class: 's2-canvas' + (n === 0 ? ' is-front' : ''), role: n === 0 ? 'img' : null, 'aria-hidden': n === 0 ? null : 'true' }));
    this.front = 0;
    this.labelBox = h('div', { class: 's2-labels', 'aria-hidden': 'true' });
    // 누른 땅 주인 말풍선(showWho)
    this.who = h('div', { class: 's2-who', role: 'status', 'aria-live': 'polite', hidden: true }, h('b'), h('small'));
    // 지도 효과(2026-12-02 사용자 "바다가 일렁이건"): 바다 반짝임 두 겹(바다 모양으로 잘림 — styles.css) · 구름 그림자 · 움직임 줄이기면 멈춤
    this.fx = art ? [h('div', { class: 's2-fx s2-fx-sea', 'aria-hidden': 'true' }, h('i'), h('i')), h('div', { class: 's2-fx s2-fx-cloud', 'aria-hidden': 'true' }, h('i'))] : [];
    host.append(...this.canvases, ...this.fx, this.labelBox, this.who);
    this.geo = null; this.geoKey = null; this.F = null; this.map = null; this.lastMs = 0; this.busy = null;
    this.ro = typeof ResizeObserver === 'function' ? new ResizeObserver(() => this.#declutter()) : null;
    this.ro?.observe(host);
  }
  get canvas() { return this.canvases[this.front]; }
  // 세계 지도(새 땅이 열려 240×150 전체를 그리는 중)인가
  get world() { return Boolean(this.geo && this.geo.w > HOME_W); }
  destroy() { this.ro?.disconnect(); this.busy = null; clearTimeout(this.whoTimer); }

  // 땅 모양이 바뀔 때만 다시(산·나무·물결 자리, 종이 결)
  #ensureGeo(map) {
    const art = this.art && this.art.grid.w === map.w && this.art.grid.h === map.h ? this.art : null;
    const key = `${art ? 'art' + art.stage : 'proc'}:${map.w}x${map.h}:${landKey(map.land)}`;
    if (this.geoKey === key) return;
    const S = this.S, CW = map.w * S, CH = map.h * S;
    const tex = this.geo && this.geo.CW === CW && this.geo.CH === CH ? this.geo.tex : paperTexture(CW, CH);
    this.geo = art ? { w: map.w, h: map.h, S, CW, CH, tex, art, OW: art.W, OH: art.H } : { ...terrain(map.land, map.w, map.h), S, CW, CH, tex, art: null, OW: CW, OH: CH };
    this.geoKey = key;
    for (const c of this.canvases) { c.width = this.geo.OW; c.height = this.geo.OH; }
    this.img = null; this.layer = null; this.P = null; this.provPath = null; this.next = null; this.nextPath = null;
    if (art) {
      // 지방(땅 모양이 같으면 늘 같다 — 새 땅이 생겨도 원래 지방은 그대로) · 지방 경계 길(그림 크기)
      const sc = this.geo.OW / map.w;
      this.P = provincesWithGrow(map.land, map.w, map.h, art.grid.grow); this.Q = provincesWithGrow(map.land, map.w, map.h, art.grid.grow, OCC_R);
      this.provPath = pathOf(provinceRings(this.P, map.w, map.h), sc);
      // 다음 새 땅(아직 바다): 바다 위 점선 + "12월 14일 새 땅" — 그 칸을 누르면 말풍선
      const nx = nextGrow(art.grid, art.stage);
      if (nx && nx.cells.some((i) => !map.land[i])) { this.next = { ...nx, set: new Set(nx.cells) }; this.nextPath = pathOf(cellRings(nx.cells, map.w, map.h), sc); }
      // 원래 대륙만 보일 때(첫 새 땅 전): 점선 없이 바다 위 이름표만 "12월 7일 새 땅" — 서버가 판을 넓히기 전(지도 파일 120×75)에도
      else if (art === this.art0 && this.art0.world !== art.grid) { const n0 = nextGrow(this.art0.world, 0); if (n0) this.next = { k: n0.k, at: n0.at, cells: [], set: new Set(), far: true }; }
    }
    this.#soon(map);
  }
  // 새 땅 단계(2026-12-04): 0 = 원래 대륙만 떼어 원래 그림으로(crop) · 1~3 = 세계 전체를 그 단계 세계 그림으로(바다 반짝임 모양도).
  //  세계 그림을 못 받으면 그림 없이(컴퓨터가 그린 세계 — 새 땅이 안 보이는 것보다 낫다). 지도 판이 세계가 아니면(옛 지도 파일) 그대로.
  async #stage(map) {
    const a0 = this.art0, g = a0?.world;
    if (!g || g === a0.grid || g.w !== map.w || g.h !== map.h) { this.crop = false; return; }
    const k = growStage(g, map.land), a = k ? await stageArt(a0, k) : a0;
    this.crop = k === 0;
    if (a === this.art) return;
    this.art = a;
    const sea = this.fx[0];
    if (sea) { if (a?.maskUrl) sea.style.setProperty('--sea-mask', `url("${a.maskUrl}")`); else sea.style.removeProperty('--sea-mask'); }
    for (const f of this.fx) f.hidden = !a;
    this.host.classList.toggle('has-art', Boolean(a));
  }
  // 다음 새 땅 이름표(바다 위 — 이름표 층, 누르지 않음) · 원래 대륙만 보일 때는 오른쪽 아래 바다(SOON_AT)
  #soon(map) {
    for (const el of this.labelBox.querySelectorAll('.s2-soon')) el.remove();
    const nx = this.next;
    if (!nx) return;
    const put = (x, y) => { const el = h('div', { class: 's2-soon' }, h('b', null, nx.at ? kstDate(nx.at) : '곧'), h('small', null, '새 땅')); el.style.left = `${x}%`; el.style.top = `${y}%`; this.labelBox.prepend(el); };
    if (nx.far) { put(SOON_AT.x, SOON_AT.y); return; }
    // 이어진 땅·섬마다 하나씩(작은 섬은 뺌)
    for (const cells of blobsOf(nx.cells, map.w, map.h, 300)) {
      const set = new Set(cells), i = pole(map.w, map.h, (c) => set.has(c), cells[0]);
      put((((i % map.w) + 0.5) / map.w * 100).toFixed(2), ((Math.floor(i / map.w) + 0.5) / map.h * 100).toFixed(2));
    }
  }
  #draw(canvas, F, map) {
    const t0 = performance.now(), g = this.geo, cx = canvas.getContext('2d');
    if (g.art) {
      // 전략 지도(2026-12-02): ① 그림 ② 주인 없는 땅은 빛을 빼 흐리게 ③ 왕국 = 지방째 물감(곱하기 — 그림 선이 비친다) + 경계 안쪽 띠 + DJ 색 굵은 선
      //  ④ 지방 경계 점선 · 왕국 바깥 먹선. 층마다 land.png 로 잘라 바다·호수·강 위로 넘치지 않는다.
      const sc = g.OW / map.w, z = map.w > HOME_W ? 1.5 : 1, k = sc / 8 * z, W = g.OW, H = g.OH; // 세계 지도는 칸이 반이라 선·빗금을 조금 굵게
      if (!this.layer) { const big = h('canvas'); big.width = W; big.height = H; this.layer = { big, bx: big.getContext('2d') }; }
      const { big, bx } = this.layer;
      const begin = () => { bx.setTransform(1, 0, 0, 1, 0, 0); bx.globalAlpha = 1; bx.globalCompositeOperation = 'source-over'; bx.clearRect(0, 0, W, H); };
      const put = (op, alpha = 1) => { bx.globalCompositeOperation = 'destination-in'; bx.drawImage(g.art.mask, 0, 0, W, H); cx.globalAlpha = alpha; cx.globalCompositeOperation = op; cx.drawImage(big, 0, 0); cx.globalAlpha = 1; cx.globalCompositeOperation = 'source-over'; };
      const realms = [...bordersOf(F, 1)].map(([key, rings]) => ({ key, c: F.rgb.get(key) || [128, 128, 128], p: pathOf(rings, sc) }));
      cx.globalCompositeOperation = 'source-over'; cx.drawImage(g.art.img, 0, 0, W, H);
      // ② 주인 없는 땅: 회색으로 빛 빼기 + 아주 조금 어둡게
      begin(); bx.fillStyle = 'rgb(126, 118, 106)'; bx.fillRect(0, 0, W, H);
      bx.globalCompositeOperation = 'destination-out'; for (const r of realms) bx.fill(r.p, 'evenodd');
      put('saturation', 0.4); put('multiply', 0.08);
      // ③ 왕국: 고른 색 한 겹 + 경계 안쪽 옅은 띠
      begin(); bx.lineJoin = 'round'; bx.lineCap = 'round';
      for (const { c, p } of realms) {
        bx.fillStyle = cssColor(c, 0.5); bx.fill(p, 'evenodd');
        bx.save(); bx.clip(p, 'evenodd');
        for (const [wd, a] of [[3, 0.05], [2.3, 0.06], [1.6, 0.07], [0.9, 0.09]]) { bx.lineWidth = wd * sc; bx.strokeStyle = cssColor(c, a); bx.stroke(p); }
        bx.restore();
      }
      // ③-2 점령지(식민지): 나라 모양은 그대로 두고, 그 안을 차지한 DJ 색으로 바꿔 칠한 뒤 옅은 빗금(전쟁 게임 지도의 점령지)
      for (const o of occupiedOf(map)) {
        const home = realms.find((r) => r.key === map.djs[o.from]?.key), c = map.djs[o.ruler]?.rgb || [128, 128, 128], p = pathOf(o.rings, sc);
        bx.save(); if (home) bx.clip(home.p, 'evenodd'); bx.clip(p, 'evenodd');
        bx.globalCompositeOperation = 'destination-out'; bx.fillStyle = '#000'; bx.fillRect(0, 0, W, H);
        bx.globalCompositeOperation = 'source-over'; bx.fillStyle = cssColor(c, 0.56); bx.fillRect(0, 0, W, H);
        bx.globalCompositeOperation = 'destination-out'; bx.lineCap = 'butt'; bx.lineWidth = 0.42 * sc * z; bx.strokeStyle = 'rgba(0, 0, 0, .42)';
        bx.beginPath(); for (let x = -H; x < W; x += 1.3 * sc * z) { bx.moveTo(x, H); bx.lineTo(x + H, 0); } bx.stroke();
        bx.globalCompositeOperation = 'source-over'; bx.lineWidth = 1.8 * k; bx.strokeStyle = cssColor(c.map((v) => Math.round(v * 0.6)), 0.6); bx.stroke(p);
        bx.restore();
      }
      put('multiply');
      // ④ 지방 경계 점선 · 나라 경계선 하나(얇고 또렷하게)
      begin(); bx.lineJoin = 'round'; bx.lineCap = 'round';
      if (this.provPath) { bx.setLineDash([2.4 * k, 3.4 * k]); bx.lineWidth = 0.7 * k; bx.strokeStyle = 'rgba(70, 52, 32, .26)'; bx.stroke(this.provPath); bx.setLineDash([]); }
      bx.lineWidth = 1.7 * k; bx.strokeStyle = 'rgba(48, 34, 22, .82)'; for (const r of realms) bx.stroke(r.p);
      put('source-over');
      // ⑤ 다음 새 땅(바다 위 — 땅 위로는 안 넘침): 옅은 물빛 + 점선
      if (this.nextPath) {
        begin(); bx.lineJoin = 'round'; bx.fillStyle = 'rgba(255, 255, 255, .16)'; bx.fill(this.nextPath, 'evenodd');
        bx.setLineDash([4.2 * k, 3.4 * k]); bx.lineWidth = 1.4 * k; bx.strokeStyle = 'rgba(46, 72, 90, .62)'; bx.stroke(this.nextPath); bx.setLineDash([]);
        bx.globalCompositeOperation = 'destination-out'; bx.drawImage(g.art.mask, 0, 0, W, H);
        cx.globalCompositeOperation = 'source-over'; cx.drawImage(big, 0, 0);
      }
    } else {
      if (!this.img) this.img = cx.createImageData(g.CW, g.CH);
      renderMap(this.img.data, g, F);
      cx.putImageData(this.img, 0, 0);
    }
    this.#decorate(cx, map);
    this.lastMs = performance.now() - t0;
  }
  // 지도 놓기: animate 면 경계가 번지듯
  async setMap(map, { animate = true } = {}) {
    const first = !this.map;
    await this.#stage(map);
    // 첫 새 땅 전: 원래 대륙(판 가운데 120×75)만 떼어 그린다 — 지금 지도와 똑같이
    if (this.crop) map = cropMap(map, this.art0.grid.w, this.art0.grid.h);
    this.#ensureGeo(map);
    // 그림 지도면 지방째로 본 지도(provinceView)를 그리고 이름·성·말풍선도 그것을 따른다 · 칸 자료(map)는 그대로
    const view = this.P ? provinceView(map, this.P, this.Q) : map;
    const F = fieldsOf(view), Fo = this.F;
    this.map = map; this.view = view; this.F = F;
    map = view;
    const my = (this.busy = {});
    if (first || !animate || !Fo || reduceMotion()) { this.#draw(this.canvas, F, map); this.#labels(map); return; }
    this.#labels(map);
    if (this.lastMs > 0 && this.lastMs < 70) {
      // 빠른 기기: 옛 경계 → 새 경계로 섞어 그린다(한 장이 90ms 를 넘으면 바로 끝 모습)
      const t0 = performance.now(), dur = 900;
      await new Promise((done) => {
        const frame = () => {
          if (this.busy !== my) return done();
          const e = Math.min(1, (performance.now() - t0) / dur), te = e * e * (3 - 2 * e);
          this.#draw(this.canvas, mixFields(Fo, F, te), map);
          if (e < 1 && this.lastMs < 90) requestAnimationFrame(frame); else { if (e < 1) this.#draw(this.canvas, F, map); done(); }
        };
        requestAnimationFrame(frame);
      });
      return;
    }
    // 느린 기기: 뒤 캔버스에 새 지도를 그려 겹쳐 바꾼다(CSS opacity 1.2초 — styles.css .s2-canvas)
    const back = 1 - this.front;
    this.#draw(this.canvases[back], F, map);
    this.canvases[back].classList.add('is-front'); this.canvases[this.front].classList.remove('is-front');
    this.canvases[back].setAttribute('role', 'img'); this.canvases[back].removeAttribute('aria-hidden');
    this.canvases[this.front].removeAttribute('role'); this.canvases[this.front].setAttribute('aria-hidden', 'true');
    this.front = back;
  }
  setLabel(text) { this.canvases.forEach((c) => (c.getAttribute('role') === 'img' ? c.setAttribute('aria-label', text) : c.removeAttribute('aria-label'))); }

  // 그림 장식: 물결 · 나무(숲이 아니면 흐리게) · 산 · 나침반 · DJ 기지(성 — DJ 색)
  #decorate(cx, map) {
    const g = this.geo, S = g.OW / map.w, k8 = S / 8, CW = g.OW, CH = g.OH, z = map.w > HOME_W ? CASTLE_ZOOM : 1;
    cx.save(); cx.lineCap = 'round';
    if (g.art) { this.#compass(cx, CW, CH, k8 * z, true, z > 1); cx.restore(); this.#castles(cx, map, S, k8 * z); return; } // 산·나무·물결은 그림에 이미 있다
    const { decor } = g, own = map.owner;
    cx.lineWidth = 1.4 * k8; cx.strokeStyle = 'rgba(48,86,104,.34)';
    for (const [gx, gy] of decor.waves) { const x = gx * S, y = gy * S, a = 9 * k8, b = 4 * k8; cx.beginPath(); cx.moveTo(x - a, y); cx.quadraticCurveTo(x - a / 2, y - b, x, y); cx.quadraticCurveTo(x + a / 2, y + b, x + a, y); cx.stroke(); }
    for (const [gx, gy, i] of decor.trees) {
      const a = own[i] === -1 ? 0.8 : 0.22, x = gx * S, y = gy * S;
      cx.strokeStyle = `rgba(60,72,44,${a})`; cx.lineWidth = 1.1 * k8;
      cx.beginPath(); cx.moveTo(x, y + 4.5 * k8); cx.lineTo(x, y + 1 * k8); cx.stroke();
      cx.beginPath(); cx.arc(x, y - 1.6 * k8, 3.4 * k8, 0, Math.PI * 2); cx.fillStyle = `rgba(104,128,78,${a * 0.75})`; cx.fill(); cx.stroke();
    }
    for (const [gx, gy, , size] of decor.mts) {
      const x = gx * S, y = gy * S, s = size * k8;
      const ridge = () => { cx.moveTo(x - s, y + s * 0.45); cx.lineTo(x - s * 0.15, y - s * 0.8); cx.lineTo(x + s * 0.3, y - s * 0.1); cx.lineTo(x + s * 0.55, y - s * 0.45); cx.lineTo(x + s, y + s * 0.45); };
      cx.beginPath(); ridge(); cx.closePath(); cx.fillStyle = 'rgba(240,230,205,.88)'; cx.fill();
      cx.beginPath(); cx.moveTo(x - s * 0.15, y - s * 0.8); cx.lineTo(x + s * 0.05, y + s * 0.45); cx.lineTo(x + s, y + s * 0.45); cx.lineTo(x + s * 0.55, y - s * 0.45); cx.lineTo(x + s * 0.3, y - s * 0.1); cx.closePath(); cx.fillStyle = 'rgba(96,78,54,.2)'; cx.fill();
      cx.beginPath(); ridge(); cx.strokeStyle = 'rgba(84,66,46,.8)'; cx.lineWidth = 1.3 * k8; cx.stroke();
    }
    this.#compass(cx, CW, CH, k8 * z, false, z > 1);
    cx.restore();
    this.#castles(cx, map, S, k8 * z);
  }
  // 나침반(오른쪽 아래 바다 · 원래 대륙 그림은 오른쪽 가운데 큰 만 · 세계 지도는 COMPASS 자리 — 왼쪽 아래 바다)
  #compass(cx, CW, CH, k8, art = false, world = false) {
    cx.save();
    if (world) cx.translate(CW * COMPASS.x, CH * COMPASS.y); else cx.translate(CW - 58 * k8, art ? CH * 0.48 : CH - 58 * k8); cx.strokeStyle = 'rgba(48,62,70,.7)'; cx.fillStyle = 'rgba(247,240,222,.75)'; cx.lineWidth = 1.2 * k8;
    cx.beginPath(); cx.arc(0, 0, 22 * k8, 0, Math.PI * 2); cx.fill(); cx.stroke();
    for (let k = 0; k < 4; k++) { cx.rotate(Math.PI / 2); cx.beginPath(); cx.moveTo(0, -30 * k8); cx.lineTo(5 * k8, 0); cx.lineTo(-5 * k8, 0); cx.closePath(); cx.fillStyle = k === 3 ? 'rgba(170,60,50,.85)' : 'rgba(48,62,70,.75)'; cx.fill(); }
    cx.restore();
  }
  // DJ 기지(성 — DJ 색)
  #castles(cx, map, S, k8) {
    map.djs.forEach((d, k) => { const c = capOf(map, k); if (c !== null) this.#castle(cx, ((c % map.w) + 0.5) * S, (Math.floor(c / map.w) + 0.5) * S, d.rgb, k8); });
  }
  // 성(2026-12-02 다시 그림): 돌 성벽 + 탑 셋, 지붕·깃발이 DJ 색 · 발밑 그림자 — 그림 지도의 잉크 그림과 같은 결
  #castle(cx, x, y, rgb, k8) {
    const u = 1.55 * k8, ink = 'rgba(52, 38, 24, .95)', stone = '#efe4c8', col = cssColor(rgb), dark = cssColor(rgb.map((v) => Math.round(v * 0.62)));
    const poly = (pts, fill) => { cx.beginPath(); cx.moveTo(pts[0], pts[1]); for (let i = 2; i < pts.length; i += 2) cx.lineTo(pts[i], pts[i + 1]); cx.closePath(); cx.fillStyle = fill; cx.fill(); cx.stroke(); };
    const tower = (cxp, top, bw) => poly([cxp - bw, y + 6 * u, cxp - bw, top, cxp + bw, top, cxp + bw, y + 6 * u], stone);
    const roof = (cxp, top, bw, hh) => { poly([cxp - bw - 0.8 * u, top, cxp, top - hh, cxp + bw + 0.8 * u, top], col); cx.beginPath(); cx.moveTo(cxp, top - hh); cx.lineTo(cxp + bw + 0.8 * u, top); cx.lineTo(cxp + bw * 0.2, top); cx.closePath(); cx.fillStyle = dark; cx.fill(); };
    cx.save(); cx.lineJoin = 'round'; cx.lineWidth = 1.15 * k8; cx.strokeStyle = ink;
    cx.beginPath(); cx.ellipse(x, y + 6.4 * u, 12 * u, 3 * u, 0, 0, Math.PI * 2); cx.fillStyle = 'rgba(40, 28, 16, .32)'; cx.fill();
    // 성벽(톱니)
    const wl = x - 8 * u, wr = x + 8 * u, wt = y - 1 * u, cr = 1.2 * u;
    const wall = [wl, y + 6 * u, wl, wt];
    for (let k = 0, cxp = wl; cxp < wr - 0.1; k++, cxp += 2 * cr) wall.push(cxp, k % 2 ? wt : wt - cr, Math.min(wr, cxp + 2 * cr), k % 2 ? wt : wt - cr);
    wall.push(wr, wt, wr, y + 6 * u); poly(wall, stone);
    tower(x - 7.5 * u, y - 5 * u, 2.4 * u); roof(x - 7.5 * u, y - 5 * u, 2.4 * u, 5.5 * u);
    tower(x + 7.5 * u, y - 5 * u, 2.4 * u); roof(x + 7.5 * u, y - 5 * u, 2.4 * u, 5.5 * u);
    tower(x, y - 9 * u, 3.4 * u); roof(x, y - 9 * u, 3.4 * u, 7 * u);
    // 깃발
    const pt = y - 16 * u;
    cx.beginPath(); cx.moveTo(x, pt); cx.lineTo(x, pt - 6.5 * u); cx.stroke();
    cx.beginPath(); cx.moveTo(x, pt - 6.5 * u); cx.quadraticCurveTo(x + 4 * u, pt - 7.6 * u, x + 7.5 * u, pt - 5 * u); cx.quadraticCurveTo(x + 4 * u, pt - 4.4 * u, x, pt - 3 * u); cx.closePath(); cx.fillStyle = col; cx.fill(); cx.stroke();
    // 문·창
    cx.beginPath(); cx.moveTo(x - 1.6 * u, y + 6 * u); cx.lineTo(x - 1.6 * u, y + 2.6 * u); cx.arc(x, y + 2.6 * u, 1.6 * u, Math.PI, 0); cx.lineTo(x + 1.6 * u, y + 6 * u); cx.closePath(); cx.fillStyle = 'rgba(52, 38, 24, .9)'; cx.fill();
    cx.fillStyle = 'rgba(52, 38, 24, .85)';
    for (const wx of [x - 7.5 * u, x + 7.5 * u]) cx.fillRect(wx - 0.5 * u, y - 2.6 * u, 1 * u, 2 * u);
    cx.fillRect(x - 0.6 * u, y - 6.4 * u, 1.2 * u, 2.4 * u);
    cx.restore();
  }

  // 이름표: DJ(땅 넓을수록 큰 글씨) — DJ 마다 한 번(떨어진 식민지에는 이름을 달지 않는다 — 누르면 showWho)
  #labels(map) {
    const L = labelsOf(map), box = this.labelBox, old = new Map([...box.querySelectorAll('.s2-label')].map((e) => [e.dataset.key, e]));
    const keep = new Set();
    for (const l of L) {
      let el = old.get(l.key);
      // 이름만(2026-12-01 사용자 "지도에는 몇 포인트 점수 이런 거 빼자" — 땅 %·오늘 바뀐 % 는 전황 띠·땅 순위에만)
      if (!el) { el = h('div', { class: 's2-label', dataset: { key: l.key } }, h('b')); box.append(el); }
      keep.add(l.key);
      el.querySelector('b').textContent = l.name;
      // 이름 글자색 = 그 DJ 색을 먹처럼 어둡게(옛 지도처럼 나라 이름을 그 나라 잉크로 — 2026-12-02)
      const rgb = map.djs[l.k]?.rgb; if (rgb) el.style.setProperty('--ink', cssColor(rgb.map((v) => Math.round(v * 0.42)))); else el.style.removeProperty('--ink');
      el.style.left = `${(l.x * 100).toFixed(2)}%`; el.style.top = `${(l.y * 100).toFixed(2)}%`;
      // 지도 글씨(2026-12-02): 땅 덩어리 긴 쪽을 따라 기울이고, 그 길이의 약 60% 를 차지하게 글자 사이를 벌린다(옛 지도·전략 게임 지도처럼)
      const n = Math.max(1, [...l.name].length), Wt = (Math.max(0, l.span) * 0.6 / map.w) * 100;
      const f = Math.max(1.8, Math.min(3.6, Wt / (n + (n - 1) * 0.3))), ls = n > 1 ? Math.max(0.1, Math.min(0.42, (Wt / f - n) / (n - 1))) : 0.1;
      el.dataset.f = f.toFixed(2); el.dataset.k = String(l.k); el.dataset.rot = String(l.angle || 0); el.dataset.raw = String(l.raw || 0);
      el.style.fontSize = `max(12px, ${el.dataset.f}cqi)`;
      el.dataset.ls = `${ls.toFixed(2)}em`; el.style.setProperty('--ls', el.dataset.ls); el.style.setProperty('--rot', `${l.angle || 0}deg`);
      el.dataset.cells = String(l.cells);
    }
    for (const [k, el] of old) if (!keep.has(k)) el.remove();
    // 이름 자리 후보: DJ 마다 자기 땅 칸을 가장자리에서 먼 순으로 — #declutter 가 글자 전체가 들어가는 첫 자리를 고른다
    const { w, h: gh, owner } = map, nb4 = (i, cb) => { const x = i % w; if (x > 0) cb(i - 1); if (x < w - 1) cb(i + 1); if (i >= w) cb(i - w); if (i < w * (gh - 1)) cb(i + w); };
    this.cands = new Map(); this.caps = map.djs.map((d, k) => capOf(map, k));
    for (const l of L) {
      const k = l.k, dist = new Int16Array(w * gh).fill(-1), q = [];
      for (let i = 0; i < w * gh; i++) if (owner[i] !== k || (map.occ && map.occ[i] >= 0)) { dist[i] = 0; q.push(i); }
      for (let hd = 0; hd < q.length; hd++) { const c = q[hd]; nb4(c, (n) => { if (dist[n] < 0) { dist[n] = dist[c] + 1; q.push(n); } }); }
      const lx = l.x * w, ly = l.y * gh, list = [], d2 = (i) => ((i % w) + 0.5 - lx) ** 2 + (((i / w) | 0) + 0.5 - ly) ** 2;
      for (let i = 0; i < w * gh; i++) if (owner[i] === k) list.push(i);
      list.sort((a, b) => dist[b] - dist[a] || d2(a) - d2(b));
      // 점령지(빗금) 칸은 뒤로 — 앞 160칸에 빗금 없는 자리가 늘 들게
      const isOcc = (i) => Boolean(map.occ && map.occ[i] >= 0);
      this.cands.set(l.key, [...list.filter((i) => !isOcc(i)).slice(0, 160), ...list.filter(isOcc).slice(0, 60)]);
    }
    requestAnimationFrame(() => this.#declutter());
    // 이름표가 새 자리로 옮겨 가는 동안(0.6초 — styles.css)엔 자리가 덜 정해져 있어 끝난 뒤 한 번 더
    clearTimeout(this.again); this.again = setTimeout(() => this.#declutter(), 700);
  }
  // 이름 자리(2026-12-02 사용자 "영토 안에 이름이 들어가 있어야지"): 글자 전체(기운 네모의 21점)가 자기 땅 위 · 성·다른 이름과 안 겹치는 자리와 크기를 찾는다.
  //  큰 글씨 → 작은 글씨(12px 까지 · 크기마다 글자 사이를 좁혀 한 번 더), 땅 방향(20도) → 더 기울임(40도) → 반 → 가로 차례. 어디에도 안 들어가는 작은 땅은 성 바로 밑에 그 DJ 색 이름 깃발(is-banner).
  #declutter() {
    const box = this.labelBox, W = box.clientWidth, H = box.clientHeight, view = this.view;
    if (!W || !H || !view) return;
    // 좁은 지도(휴대폰 — 2026-12-04 사용자 "모바일에 저 이름표 크기 좀 줄이자 너무 크다")는 땅 안 이름도 10px 까지 줄여 넣는다(styles.css 이름 깃발 10px 과 같게)
    const cw = W / view.w, chh = H / view.h, u = 1.55 * (cw / 8) * (view.w > HOME_W ? CASTLE_ZOOM : 1), placed = [], minPx = W <= 640 ? 10 : 12;
    // 이름끼리는 5px, 성과는 2px 넘게 떨어지게(작은 화면에서 성 둘레를 넓게 막으면 작은 땅에 이름이 못 들어간다)
    const hit = (r) => placed.some((p) => { const G = p.castle ? 2 : 5; return r.l < p.r + G && r.r > p.l - G && r.t < p.b + G && r.b > p.t - G; });
    // 성(그림 — #castle 과 같은 크기 셈)은 미리 놓인 것으로
    const castle = (c) => ({ x: ((c % view.w) + 0.5) * cw, y: (((c / view.w) | 0) + 0.5) * chh });
    (this.caps || []).forEach((c) => { if (c === null) return; const { x, y } = castle(c); placed.push({ castle: true, l: x - 8.5 * u, r: x + 8.5 * u, t: y - 17 * u, b: y + 6.5 * u }); });
    // clear: 점령지(빗금) 칸은 자기 땅으로 치지 않는다 — 이름은 빗금 없는 자리부터 찾고, 없으면 빗금 위라도
    let clear = true;
    const at = (x, y) => { const gx = Math.floor(x / cw), gy = Math.floor(y / chh), i = gx >= 0 && gy >= 0 && gx < view.w && gy < view.h ? gy * view.w + gx : -1; return i < 0 || (clear && view.occ && view.occ[i] >= 0) ? -9 : view.owner[i]; };
    const fits = (k, x, y, ow, oh, deg) => {
      const t = (deg * Math.PI) / 180, c = Math.cos(t), sn = Math.sin(t), hw = ow / 2 - 1, hh = oh * 0.42;
      for (const fu of [-1, -0.66, -0.33, 0, 0.33, 0.66, 1]) for (const fv of [-1, 0, 1]) { const dx = fu * hw, dy = fv * hh; if (at(x + dx * c - dy * sn, y + dx * sn + dy * c) !== k) return null; }
      const ax = Math.abs(hw * c) + Math.abs(hh * sn) + 1, ay = Math.abs(hw * sn) + Math.abs(hh * c) + 1, r = { l: x - ax, r: x + ax, t: y - ay, b: y + ay };
      return hit(r) || r.l < 0 || r.t < 0 || r.r > W || r.b > H ? null : r;
    };
    const djs = [...box.querySelectorAll('.s2-label')].sort((a, b) => Number(b.dataset.cells) - Number(a.dataset.cells));
    for (const el of djs) {
      const k = Number(el.dataset.k), list = this.cands?.get(el.dataset.key) || [], base = (Number(el.dataset.f) / 100) * W, deg0 = Number(el.dataset.rot) || 0, raw = Number(el.dataset.raw) || 0;
      const degs = [...new Set([deg0, raw, Math.round(raw / 2), 0])];
      el.classList.remove('is-banner', 'is-tight', 'is-off'); el.style.translate = '';
      let done = false;
      const sizes = [...new Set([1, 0.86, 0.74, 0.64, 0.55].map((z) => Math.max(minPx, Math.round(base * z))))].sort((a, b) => b - a), ls0 = el.dataset.ls; // 읽는 글 12px 이상(사이트 규칙 — 좁은 지도만 10px)
      for (const [px, ls, free] of [true, false].flatMap((free) => sizes.flatMap((px) => [[px, ls0, free], [px, '0.04em', free]]))) {
        clear = free;
        el.style.fontSize = `${px}px`; el.style.setProperty('--ls', ls); // 안 들어가면 글자 사이를 좁혀서 한 번 더
        const ow = el.offsetWidth, oh = el.offsetHeight;
        for (const deg of degs) {
          for (const i of list) {
            const x = ((i % view.w) + 0.5) * cw, y = (((i / view.w) | 0) + 0.5) * chh, r = fits(k, x, y, ow, oh, deg);
            if (!r) continue;
            el.style.left = `${((x / W) * 100).toFixed(2)}%`; el.style.top = `${((y / H) * 100).toFixed(2)}%`; el.style.setProperty('--rot', `${deg}deg`);
            placed.push(r); done = true; break;
          }
          if (done) break;
        }
        if (done) break;
      }
      if (done) continue;
      // 이름 깃발: 성 바로 밑(성이 없으면 땅 한가운데 그대로)
      const c = this.caps?.[k], hasCap = c !== null && c !== undefined;
      el.classList.add('is-banner'); el.style.fontSize = ''; el.style.setProperty('--rot', '0deg');
      if (hasCap) { const p = castle(c); el.style.left = `${((p.x / W) * 100).toFixed(2)}%`; el.style.top = `${(((p.y + 7.5 * u) / H) * 100).toFixed(2)}%`; }
      // 깃발 네모는 놓일 자리로 셈한다(옮겨 가는 0.6초 동안의 화면 자리가 아니라 — 가로 가운데 · 위 = top)
      const by = (parseFloat(el.style.top) / 100) * H, bw = el.offsetWidth, bh = el.offsetHeight, bx0 = (parseFloat(el.style.left) / 100) * W, bx = Math.max(bw / 2 + 2, Math.min(W - bw / 2 - 2, bx0));
      if (bx !== bx0) el.style.left = `${((bx / W) * 100).toFixed(2)}%`; // 지도 가장자리에서 잘리지 않게
      const r = { l: bx - bw / 2, r: bx + bw / 2, t: by, b: by + bh };
      // 깃발이 먼저 놓인 이름·깃발과 겹치면 숨긴다(땅 넓은 DJ 부터 놓음 — 새 땅이 열려 작은 화면에 이름이 몰릴 때 · 누르면 말풍선 · 크게 보기에선 보인다)
      if (placed.some((p) => !p.castle && r.l < p.r + 2 && r.r > p.l - 2 && r.t < p.b + 2 && r.b > p.t - 2)) { el.classList.add('is-off'); continue; }
      placed.push(r);
    }
  }
  // 누른 자리의 주인(2026-12-02 — 식민지 이름표 대신): 화면 좌표 → 지도 칸 → 말풍선 "○○ 땅"(식민지면 "식민지 · 원래 △△ 땅", 숲이면 "숲") 4초.
  //  바다·지도 밖이면 말풍선을 닫고 false. 위쪽 가장자리면 말풍선을 아래로(is-below).
  showWho(clientX, clientY) {
    const map = this.map, el = this.who, r = this.host.getBoundingClientRect();
    if (!map || !r.width || !r.height) return false;
    const fx = (clientX - r.left) / r.width, fy = (clientY - r.top) / r.height;
    const i = fx >= 0 && fy >= 0 && fx < 1 && fy < 1 ? Math.floor(fy * map.h) * map.w + Math.floor(fx * map.w) : -1, o = i >= 0 ? map.owner[i] : -2;
    clearTimeout(this.whoTimer);
    const soon = o === -2 && this.next?.set?.has(i);
    if (o < 0 && o !== WILD && !soon) { el.hidden = true; return false; }
    if (soon) {
      // 다음 새 땅(아직 바다): "새 땅 · 12월 14일 0시에 생겨요"
      el.querySelector('b').textContent = '새 땅';
      el.querySelector('small').textContent = this.next.at ? `${kstDate(this.next.at)} 0시에 생겨요` : '곧 생겨요';
      el.style.setProperty('--dj', 'rgb(120, 170, 200)');
      el.style.left = `${(fx * 100).toFixed(2)}%`; el.style.top = `${(fy * 100).toFixed(2)}%`;
      el.classList.toggle('is-below', fy < 0.2); el.hidden = false;
      this.whoTimer = setTimeout(() => { el.hidden = true; }, 4000);
      return true;
    }
    // 그림 지도면 화면에 칠해진(지방째) 나라로 · 빗금(점령지)이면 누구 식민지인지
    const k = this.view && this.view !== map ? this.view.owner[i] : o;
    const dj = k >= 0 ? map.djs[k] : null, occ = this.view?.occ?.[i] ?? -1, ruler = dj && occ >= 0 ? map.djs[occ] : null;
    el.querySelector('b').textContent = dj ? `${dj.name} 땅` : '숲';
    el.querySelector('small').textContent = ruler ? `지금은 ${ruler.name}의 식민지` : dj ? '' : '아무도 없는 땅';
    el.style.setProperty('--dj', dj ? cssColor(dj.rgb) : 'rgb(150, 160, 120)');
    el.style.left = `${(fx * 100).toFixed(2)}%`; el.style.top = `${(fy * 100).toFixed(2)}%`;
    el.classList.toggle('is-below', fy < 0.2);
    el.hidden = false;
    this.whoTimer = setTimeout(() => { el.hidden = true; }, 4000);
    return true;
  }
  // 그 DJ 이름표로(휴대폰에서 옆으로 밀어 보는 지도 — 가운데로) + 잠깐 반짝
  focus(key) {
    const el = [...this.labelBox.querySelectorAll('.s2-label')].find((e) => e.dataset.key === key);
    if (!el) return false;
    const scroller = this.host.closest('.s2-map-scroll');
    if (scroller && scroller.scrollWidth > scroller.clientWidth) {
      const x = el.offsetLeft - scroller.clientWidth / 2;
      scroller.scrollTo({ left: Math.max(0, x), behavior: reduceMotion() ? 'auto' : 'smooth' });
    }
    el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash');
    return true;
  }
}
