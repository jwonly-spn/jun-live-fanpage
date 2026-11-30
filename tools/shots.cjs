// 시즌 2 사이트 확인 사진(2026-11-21 날짜 전환 사진 도구 shots-launch.cjs → 2026-12-01 예고를 걷어내며 시즌 2 만 남김): 지어낸 시각으로 docs/ 를 열어 찍는다.
//  쓰는 법: <electron.exe> tools/shots.cjs <사진 폴더> [--docs <docs 폴더>] [--set 비교|색] [--dark] [--with <견줄 사진 폴더>] [--at 2026-12-15T21:00:00]
//   · --set 비교(기본): 시계 멈춤 · 움직임 줄이기 — 첫 화면(/?still=1 — 긴 사진도) · 도감 /dex · 보스전 목록 /boss × PC(1440x900)·휴대폰(390x844, 2배).
//     --with 를 주면 같은 이름 사진과 픽셀로 견줘 비교-결과(-어두운).json 에 적는다(예: 바꾸기 전 docs 로 찍은 폴더).
//   · --set 색: 사진 대신 계산된 색(밝은·어두운 — 바탕·글색·색 변수·Tab 으로 옮긴 키보드 초점 테두리) → 기록-색.json(tests/s2-colors.test.mjs 가 씀)
//   · --dark: 어두운 모드(prefers-color-scheme: dark) 흉내 — 사진 이름 끝에 "-어두운". 밝은 모드도 이 PC 설정에 기대지 않고 정해 준다.
//   · --at: 지어낸 지금(한국 시각, 기본 2026-12-15 21:00). 이 PC 안의 작은 서버(127.0.0.1 임의 포트)가 답의 Date 머리글을 이 시각으로 주고(lib/clock.js 가 묻는 서버 시각),
//     화면(방문자 기기) 시계도 이 시각에 멈춘다(미리 넣는 스크립트가 Date 를 바꿈).
//   · 영토·키우기 서버(supabase)로 가는 요청은 모두 막는다(진짜 서버에 묻지 않음). 127.0.0.1 에서는 사이트의 체험용 mock.js 가 지어낸 지도·보스전을 답한다.
//   · 숨은 창으로만 일한다. 결과: <사진 폴더>/*.png + 기록-<묶음>(-어두운).json(사진마다 화면·요청한 주소·콘솔 오류) + 기록.log.
'use strict';
const { app, BrowserWindow, session, dialog, nativeImage } = require('electron');
const http = require('node:http'), fs = require('node:fs'), path = require('node:path'), os = require('node:os');

const args = process.argv.slice(2);
const flag = (name, def) => { const i = args.indexOf(name); return i >= 0 && args[i + 1] ? args[i + 1] : def; };
const OUT = path.resolve(args.find((a, i) => !a.startsWith('--') && !(i > 0 && args[i - 1].startsWith('--')) && !/shots\.cjs$/.test(a)) || path.join(os.tmpdir(), 'kiugi-shots'));
const DOCS = path.resolve(flag('--docs', path.join(__dirname, '..', 'docs')));
const SET = flag('--set', '비교');
const DARK = args.includes('--dark');
const TAIL = DARK ? '-어두운' : ''; // 어두운 모드 사진·기록 이름 끝
const AT = Date.parse(flag('--at', '2026-12-15T21:00:00') + '+09:00');
fs.mkdirSync(OUT, { recursive: true });
const logFile = path.join(OUT, '기록.log');
fs.writeFileSync(logFile, '');
const log = (m) => fs.appendFileSync(logFile, m + '\n');
dialog.showErrorBox = (t, c) => log('오류 상자(띄우지 않음) ' + t + ' ' + c);
process.on('uncaughtException', (e) => { log('멈춤 ' + ((e && e.stack) || e)); app.exit(1); });
process.on('unhandledRejection', (e) => { log('멈춤 ' + ((e && e.stack) || e)); app.exit(1); });
setTimeout(() => { log('시간 초과'); app.exit(2); }, 9 * 60e3).unref?.();
if (!Number.isFinite(AT)) { log('--at 시각을 읽지 못했어요'); process.exit(1); }
app.disableHardwareAcceleration();
app.on('window-all-closed', () => {});

const SIZES = { pc: { width: 1440, height: 900, scale: 1 }, 휴대폰: { width: 390, height: 844, scale: 2 } };

// 지어낸 서버 시각(멈춤)
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon', '.mp3': 'audio/mpeg', '.txt': 'text/plain; charset=utf-8' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p.endsWith('/')) p += 'index.html';
  let file = path.normalize(path.join(DOCS, p)), status = 200;
  if (!file.startsWith(DOCS) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { file = path.join(DOCS, '404.html'); status = 404; }
  res.sendDate = false;
  res.writeHead(status, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store', Date: new Date(AT).toUTCString() });
  res.end(req.method === 'HEAD' ? undefined : fs.readFileSync(file));
});

// 화면 시계 바꾸기(창마다 미리 넣는 스크립트 파일 — 지어낸 시각에 멈춘 시계)
function preloadFile() {
  const f = path.join(os.tmpdir(), `kiugi-shot-preload-${process.pid}-${Math.random().toString(36).slice(2)}.js`);
  fs.writeFileSync(f, `(() => { const R = Date, base = ${AT};
    class D extends R { constructor(...a) { if (a.length === 0) super(base); else super(...a); } static now() { return base; } }
    window.Date = D; })();`);
  return f;
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let shotN = 0;
const records = [];
// 한 장 찍기. opt: { name, size, path, settle(ms), full(긴 사진도), calm(움직임 줄이기), scheme('light'|'dark' — 없으면 --dark 를 따름), steps(async (…) => …) }
async function shot(port, opt) {
  const size = SIZES[opt.size];
  const part = `shot-${process.pid}-${++shotN}`;
  const ses = session.fromPartition(part);
  const asked = [], failed = [];
  ses.webRequest.onBeforeRequest((d, cb) => {
    const u = new URL(d.url);
    if (u.hostname === '127.0.0.1') { asked.push(`${d.method} ${u.pathname}`); cb({}); return; }
    asked.push(`${d.method} ${u.origin}${u.pathname}`);
    cb({ cancel: /supabase\.co$/.test(u.hostname) }); // 진짜 서버에는 묻지 않는다(글꼴 CDN 만 그대로)
  });
  ses.webRequest.onCompleted((d) => { if (d.statusCode >= 400) failed.push(`${d.statusCode} ${d.method} ${d.url}`); });
  const pre = preloadFile();
  const win = new BrowserWindow({ show: false, frame: false, useContentSize: true, width: size.width, height: size.height, webPreferences: { offscreen: true, partition: part, preload: pre, contextIsolation: false, sandbox: false, nodeIntegration: false, backgroundThrottling: false } });
  win.webContents.setAudioMuted(true);
  const errors = [], warnings = [];
  // Electron 35+ 는 (event) 하나에 level·message 를 싣고, 예전 판은 (event, level 숫자, message) — 받는 칸이 하나여야 새 판이 "예전 인자" 경고를 내지 않는다
  win.webContents.on('console-message', function onConsole(e) {
    const level = typeof e?.level === 'string' ? e.level : ['debug', 'info', 'warning', 'error'][arguments[1]] || 'info';
    const text = String(e?.message ?? arguments[2]).slice(0, 300);
    if (level === 'error') errors.push(text); else if (level === 'warning') warnings.push(text);
  });
  const origin = `http://127.0.0.1:${port}`;
  // 화면 크기 흉내는 글 하나를 먼저 연 뒤에 건다(빈 창에 바로 걸면 이 Electron 이 멈춘다)
  await win.loadURL(origin + '/robots.txt');
  const dbg = win.webContents.debugger;
  dbg.attach('1.3');
  await dbg.sendCommand('Emulation.setDeviceMetricsOverride', { width: size.width, height: size.height, deviceScaleFactor: size.scale, mobile: opt.size === '휴대폰' });
  const features = [{ name: 'prefers-color-scheme', value: opt.scheme || (DARK ? 'dark' : 'light') }];
  if (opt.calm) features.push({ name: 'prefers-reduced-motion', value: 'reduce' });
  await dbg.sendCommand('Emulation.setEmulatedMedia', { features });
  asked.length = 0; errors.length = 0; warnings.length = 0; failed.length = 0;
  await win.loadURL(origin + opt.path).catch((e) => log(`${opt.name}: 열기 ${e.message}`));
  await wait(opt.settle ?? 4000);
  const grab = async (suffix, full) => {
    let clip;
    if (full) {
      const m = await dbg.sendCommand('Page.getLayoutMetrics');
      const h = Math.min(Math.ceil(m.cssContentSize.height), 14000);
      clip = { x: 0, y: 0, width: size.width, height: h, scale: 1 };
    }
    const r = await dbg.sendCommand('Page.captureScreenshot', { format: 'png', ...(full ? { captureBeyondViewport: true, clip } : {}) });
    const file = path.join(OUT, `${opt.name}${suffix}${TAIL}.png`);
    fs.writeFileSync(file, Buffer.from(r.data, 'base64'));
    return file;
  };
  const state = () => win.webContents.executeJavaScript(`({ cls: document.documentElement.className, route: document.body.dataset.route || null, title: document.title, path: location.pathname + location.search + location.hash, theme: document.querySelector('meta[name="theme-color"]')?.content, h1: (document.querySelector('h1')?.textContent || '').trim().slice(0, 60), clock: (document.querySelector('.s2-clock')?.textContent || '').trim(), dark: matchMedia('(prefers-color-scheme: dark)').matches })`);
  const rec = { name: opt.name, size: opt.size, url: opt.path, at: new Date(AT).toISOString(), files: [] };
  rec.files.push(path.basename(await grab('', false)));
  rec.state = await state();
  if (opt.steps) await opt.steps({ win, grab, state, rec, wait });
  if (opt.full) rec.files.push(path.basename(await grab('-긴', true)));
  rec.asked = [...new Set(asked)];
  rec.supabase = rec.asked.filter((x) => /supabase/.test(x));
  rec.errors = errors; rec.warnings = warnings; rec.failed = failed;
  records.push(rec);
  log(`${opt.name}${TAIL}: ${rec.state.route} · ${rec.state.title} · 콘솔 오류 ${errors.length}`);
  try { dbg.detach(); } catch { /* 이미 떼어짐 */ }
  win.destroy();
  try { fs.unlinkSync(pre); } catch { /* 무시 */ }
  return rec;
}

// 계산된 색 읽기(--set 색): 바탕·글색·색 변수 + Tab 을 눌러 차례로 옮긴 키보드 초점의 테두리(진짜 키 입력 — :focus-visible 이 걸리게)
async function readColors({ win, rec, wait: w }) {
  const wc = win.webContents, dbg = wc.debugger;
  rec.colors = await wc.executeJavaScript(`(() => { const h = document.documentElement, b = document.body, cs = (e) => getComputedStyle(e);
    return { dark: matchMedia('(prefers-color-scheme: dark)').matches, colorScheme: cs(h).colorScheme,
      htmlBg: cs(h).backgroundColor, bodyBg: cs(b).backgroundColor, bodyColor: cs(b).color,
      vars: Object.fromEntries(['--bg', '--text', '--text-2', '--ink', '--on-ink', '--accent'].map((n) => [n, cs(h).getPropertyValue(n).trim()])) }; })()`);
  await dbg.sendCommand('Emulation.setFocusEmulationEnabled', { enabled: true }); // 숨은 창도 "창이 앞에 있음"으로 — 그래야 :focus 가 걸린다
  const key = (type) => dbg.sendCommand('Input.dispatchKeyEvent', { type, key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9, nativeVirtualKeyCode: 9 });
  const focus = [];
  for (let i = 0; i < 120; i++) {
    await key('keyDown'); await key('keyUp'); await w(30);
    const f = await wc.executeJavaScript(`(() => { const e = document.activeElement; if (!e || e === document.body) return null; if (e.__kgN) return { again: true }; e.__kgN = ${i + 1};
      const s = getComputedStyle(e), c = typeof e.className === 'string' ? e.className.trim() : '';
      return { who: e.tagName.toLowerCase() + (c ? '.' + c.split(/\\s+/).join('.') : '') + (e.getAttribute('href') ? '[' + e.getAttribute('href') + ']' : ''), text: (e.getAttribute('aria-label') || e.textContent || '').replace(/\\s+/g, ' ').trim().slice(0, 24),
        visible: e.matches(':focus-visible'), outline: [s.outlineStyle, s.outlineWidth, s.outlineColor, s.outlineOffset].join(' ') }; })()`);
    if (!f) { if (focus.length) break; continue; }
    if (f.again) break;
    focus.push(f);
  }
  rec.colors.focus = focus;
}

// 두 사진이 같은지(픽셀) — 다른 픽셀 수와 비율(big = 색 차이가 큰 픽셀)
function diffPng(a, b) {
  const A = nativeImage.createFromPath(a), B = nativeImage.createFromPath(b), sa = A.getSize(), sb = B.getSize();
  if (sa.width !== sb.width || sa.height !== sb.height) return { same: false, why: `크기 다름 ${sa.width}x${sa.height} / ${sb.width}x${sb.height}` };
  const x = A.toBitmap(), y = B.toBitmap();
  let n = 0, big = 0;
  for (let i = 0; i < x.length; i += 4) { const d = Math.abs(x[i] - y[i]) + Math.abs(x[i + 1] - y[i + 1]) + Math.abs(x[i + 2] - y[i + 2]); if (d > 0) n++; if (d > 48) big++; }
  return { same: n === 0, size: `${sa.width}x${sa.height}`, differ: n, big, pct: Number((100 * n / (x.length / 4)).toFixed(4)) };
}

app.whenReady().then(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  log(`docs ${DOCS} · 포트 ${port} · 묶음 ${SET} · 지금 ${new Date(AT).toISOString()}${DARK ? ' · 어두운 모드' : ''}`);
  if (SET === '비교') {
    for (const size of ['pc', '휴대폰']) {
      await shot(port, { name: `첫화면-${size}`, size, path: '/?still=1', calm: true, full: true, settle: 5000 });
      await shot(port, { name: `dex-${size}`, size, path: '/dex', calm: true, full: true, settle: 4500 });
      await shot(port, { name: `boss-${size}`, size, path: '/boss', calm: true, settle: 4500 });
    }
    const other = flag('--with', '');
    if (other) {
      const out = {};
      for (const f of records.flatMap((r) => r.files)) out[f] = fs.existsSync(path.join(other, f)) ? diffPng(path.join(OUT, f), path.join(other, f)) : { same: false, why: '견줄 사진 없음' };
      fs.writeFileSync(path.join(OUT, `비교-결과${TAIL}.json`), JSON.stringify(out, null, 1));
    }
  } else if (SET === '색') {
    // 계산된 색(사진 아님): 밝은·어두운 모드 — 움직임은 켠 채
    for (const scheme of ['light', 'dark']) {
      await shot(port, { name: `색-${scheme}`, size: 'pc', path: '/?still=1', scheme, settle: 4000, steps: readColors });
    }
  } else {
    log(`모르는 묶음: ${SET}`);
  }
  fs.writeFileSync(path.join(OUT, `기록-${SET}${TAIL}.json`), JSON.stringify(records, null, 1));
  server.close();
  app.exit(0);
});
