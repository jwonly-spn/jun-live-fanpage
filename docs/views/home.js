// 첫 화면(시즌 2 "몬스터 영토전" — spec.md 7절): 영토 지도를 화면 가득 → 바로 아래 아이디로 몬스터 찾기 → 땅 순위 → 몬스터 순위 → 땅을 넓히는 법 → 지도 소식(맨 아래 — 2026-12-01 사용자).
//  · 지도 = 영토 서버의 tr-snap/map.json(api.js readMapFile). 3분마다 다시 읽고(화면이 숨어 있으면 쉼) 바뀌면 경계가 번지듯 바뀐다(lib/map-draw.js).
//  · 지도 파일이 아직 없으면(시즌 시작 전) 아무도 없는 대륙 + "12월 1일 0시에 시작해요".
//  · 맨 위 "지금 보스전" 띠(판이 있을 때만 — kiugi 함수 fights, 15초마다) → 보스전 보기(views/boss.js).
//  · 아이디 찾기 = kiugi 함수 search(아이디와 몬스터만 — 스푼 계정 정보는 없음). 주소 ?id= 로 와도 바로 찾는다.
import { h, icon, lines, ph, dots } from '../lib/dom.js';
import { relativeTime, formatDate } from '../lib/text.js';
import { kiugiApi, readMapFile, readTopMonsters, pollMs, isDemo, MAP_WAKE_MS } from '../api.js';
import { parseMap, emptyMap, sameMap, ranking, seasonClock, clockText, pctText, deltaText, cssColor, f1 } from '../lib/map-core.js';
import { MapStage, loadMapArt } from '../lib/map-draw.js';
import { ID_QUERY, cleanId } from '../lib/route.js';
import { siteNow } from '../lib/clock.js';
import { LIST_POLL_MS, failWaitMs, listOf, stripItems, phaseText, djText, joinedText } from '../lib/boss-core.js';
import { RING, TYPE, sortMonsters } from '../lib/monsters.js';
import { nightTop, siteFoot, secHead, ilink, errorBox, loading, SEASON_TITLE } from './common.js';
import { monsterCtx, monsterArtEl, stageName, typeChip, rareChip, statLine, soonNote } from './monster-ui.js';

// 차례(2026-12-01 사용자 "지도 소식을 제일 밑에 두고 땅순위 -> 몬스터 순위 -> 지도소식"): 지도 → 아이디 찾기 → 땅 순위 → 몬스터 순위 → 땅을 넓히는 법 → 지도 소식
export const HOME_SECTIONS = ['mapHero', 'findSection', 'rankSection', 'monsterRankSection', 'howSection', 'feedSection', 'rulesSection'];
export const TOP_SHOW = 10; // 몬스터 순위: 처음 10마리 · [더 보기]로 30마리까지
export const EMPTY_FIND = '아이디를 찾지 못했어요. 방송에서 만든 이번 시즌 아이디(예: 밤톨#먼치)가 맞는지 확인해 주세요.';
export const NO_MONSTER = '아직 몬스터가 없어요. 방송에서 !산책 으로 첫 몬스터를 만나 보세요.';

export async function renderHome(root, app, route) {
  const main = h('main', { id: 'main', class: 's2-home', tabindex: '-1' });
  const hero = mapHero(app);
  main.append(hero.el, findSection(app, route.id, route.moved === 'old' ? oldNote(app) : null), hero.rank, monsterRankSection(app), howSection(app), hero.feed, rulesSection());
  root.replaceChildren(...nightTop(app), main, siteFoot(app, '지도에는 참가한 방송의 이름과 땅 비율·경계·식민지만 보여요. 청취자 정보는 올라가지 않아요.'));
  document.title = `${SEASON_TITLE} · 스푼 DJ 키우기`;
  // 맨 위 "지금 보스전" 띠(판이 있을 때만 — 없으면 자리도 차지하지 않는다)
  const strip = bossStrip(app);
  main.prepend(strip.el);
  strip.start();
  hero.start();
}

// ---- 지금 보스전 띠(2026-11-19 보스전 보기): 판이 있을 때만 · 3개까지 · 틀 없이 한 줄씩(방송 · 보스 · 참전 n명 · 상태) → 누르면 보기. 15초마다(화면이 숨으면 쉼) ----
function bossStrip(app) {
  const list = h('ul', { class: 's2-boss-list' });
  const all = ilink(app.link({ name: 'boss' }), { class: 's2-boss-item is-more' }, '모두 보기');
  const el = h('section', { class: 's2-boss-strip', 'aria-label': '지금 보스전', hidden: true }, h('h2', { class: 's2-boss-h' }, h('span', { 'aria-hidden': 'true' }, '👹 '), '지금 보스전'), list, all); // 👹 지금 보스전
  let timer = 0;
  async function read() {
    clearTimeout(timer);
    if (!el.isConnected) return;
    let wait = LIST_POLL_MS;
    if (document.visibilityState !== 'hidden') {
      try {
        const { items, more } = stripItems(listOf(await kiugiApi.fights()));
        list.replaceChildren(...items.map((f) => h('li', null, ilink(app.link({ name: 'watch', fight: f.id }), { class: 's2-boss-item' },
          h('i', { class: 's2-boss-dot' + (f.phase === 'fight' ? ' is-fight' : ''), 'aria-hidden': 'true' }),
          h('b', null, djText(f)), h('span', { class: 's2-boss-name' }, f.boss.name), h('span', { class: 's2-boss-n' }, joinedText(f)), h('em', null, phaseText(f))))));
        all.textContent = more ? `${more}개 더 보기` : '모두 보기';
        el.hidden = !items.length;
      } catch (e) { wait = failWaitMs(e, LIST_POLL_MS); /* 띠는 없어도 되는 것 — 다음에 다시(한도에 걸렸으면 30초 뒤) */ }
    }
    if (el.isConnected) timer = setTimeout(read, wait);
  }
  // 화면이 다시 보이면 바로 새로(숨어 있던 동안은 읽지 않았다)
  const onVis = () => { if (!el.isConnected) { document.removeEventListener('visibilitychange', onVis); return; } if (document.visibilityState === 'visible') read(); };
  document.addEventListener('visibilitychange', onVis);
  return { el, start: read };
}

// ---- 지도 ----
function mapHero(app) {
  const clock = h('p', { class: 's2-clock' }), prize = h('p', { class: 's2-prize' }), stamp = h('p', { class: 's2-stamp' });
  // 전황 띠(2026-12-01 몰입 다듬기): 참가 방송 · 1위 · 숲 · 남은 날 — paint 가 채운다
  const hud = h('dl', { class: 's2-hud', 'aria-label': '지금 전황' });
  const head = h('div', { class: 's2-map-head' },
    h('div', { class: 's2-head-a' }, h('p', { class: 's2-eyebrow' }, '키우기 시즌 2 · 12월 1일 ~ 12월 31일'), h('h1', { class: 's2-title' }, SEASON_TITLE)),
    h('div', { class: 's2-head-b' }, clock, prize, stamp));
  const stage = h('div', { class: 's2-map-stage' });
  // 지도 위 안내(시즌 전 등)는 밀어 보는 지도 밖 틀에 — 휴대폰에서도 보이는 칸 한가운데
  const overlay = h('div', { class: 's2-map-overlay', hidden: true });
  const scroller = h('div', { class: 's2-map-scroll', tabindex: '0', role: 'region', 'aria-label': '영토 지도' }, stage);
  // 휴대폰 크게 보기(2026-12-01 사용자 "모바일에서 보기가 어렵더라. 크게 보기 같은 게 있으면"): 단추나 지도를 누르면 화면 가득 — 넓은 화면(900px 이상)은 단추가 숨는다.
  //  단추는 지도 바로 아래(지도 위에 두면 그 자리에 땅이 생겼을 때 가린다 — 사용자)
  const narrow = () => typeof matchMedia === 'function' && matchMedia('(max-width: 899px)').matches;
  const bigOpen = h('button', { type: 'button', class: 's2-big-open', onclick: () => openBig(stage, scroller, bigOpen) }, icon('search', { size: 17 }), '지도 크게 보기');
  scroller.addEventListener('click', () => { if (narrow() && !stage.closest('.s2-big')) openBig(stage, scroller, bigOpen); });
  // 땅을 누르면 누구 땅인지 말풍선(2026-12-02 — 식민지 이름표 대신): 넓은 화면은 바로, 휴대폰은 크게 보기 안에서(작은 지도를 누르면 크게 보기가 열린다)
  stage.addEventListener('click', (e) => { if (!narrow() || stage.closest('.s2-big')) ms?.showWho(e.clientX, e.clientY); });
  const frame = h('div', { class: 's2-map-frame' }, scroller, overlay);
  const hint = h('p', { class: 's2-pan-hint' }, icon('arrow', { size: 14 }), '옆으로 밀어서 지도 전체를 보세요');
  const legend = h('ul', { class: 's2-legend', 'aria-label': '지도 보는 법' },
    h('li', null, h('i', { class: 'lg-wild' }), '숲(아무도 없는 땅 — 보스를 잡으면 우리 땅)'),
    h('li', null, h('i', { class: 'lg-dj' }), 'DJ 땅(물감으로 칠해요)'),
    h('li', null, h('i', { class: 'lg-col' }), '식민지(빗금 — 차지한 DJ 색)'),
    h('li', null, h('i', { class: 'lg-tap' }), '땅을 누르면 누구 땅인지 보여요'),
    h('li', null, h('i', { class: 'lg-cap' }), '성 = 기지 1%(식민지가 되지 않아요)'));
  const el = h('section', { class: 's2-map-hero', 'aria-labelledby': 's2-title' }, h('div', { class: 's2-map-wrap' }, head, hud, frame, bigOpen), h('div', { class: 's2-under' }, hint, legend));
  el.querySelector('.s2-title').id = 's2-title';

  const podium = h('ol', { class: 's2-podium', 'aria-label': '땅 순위 1~3위' });
  const rankList = h('ol', { class: 's2-rank' }), feedList = h('ul', { class: 's2-feed' }), boardNote = h('p', { class: 'note' });
  const rank = h('section', { id: 'rank', class: 's2-board s2-board-rank', 'aria-label': '땅 순위' },
    h('div', { class: 's2-panel' }, secHead('땅 순위', '땅은 보스 토벌과 영지전으로만 움직여요.', null, { level: 'h2' }), podium, rankList, boardNote));
  const feed = h('section', { id: 'feed', class: 's2-board s2-board-feed', 'aria-label': '지도 소식' },
    h('div', { class: 's2-panel' }, secHead('지도 소식', '보스 토벌 · 영지전 결과예요.', null, { level: 'h2' }), feedList));

  let ms = null, shown = null, timer = 0, lastRead = 0, failed = false;
  const paint = (map, { error = null } = {}) => {
    const now = isDemo() && map.updatedAt ? map.updatedAt : siteNow(), c = seasonClock(map, now); // 서버 시각에 맞춘 지금(기기 시계가 틀려도 "시작 전"으로 보이지 않게)
    clock.textContent = clockText(c);
    prize.replaceChildren(icon('trophy', { size: 17 }), h('span', null, map.prize));
    stamp.textContent = error ? error : map.updatedAt ? `${formatDate(new Date(map.updatedAt).toISOString(), now)} ${new Date(map.updatedAt + 9 * 3600e3).toISOString().slice(11, 16)} 기준 · 몇 분마다 새로 그려요` : '';
    stamp.classList.toggle('is-error', Boolean(error));
    // 지도 위 안내(시즌 전 · 참가한 방송 없음)
    const say = map.empty || !map.djs.some((d) => d.cells > 0)
      ? (c.state === 'before' ? ['12월 1일 0시에 시작해요', '먼치킨을 쓰는 DJ 방송이 지도에 참가하면 기지 1%가 생기고, 보스 토벌과 영지전으로 땅을 넓혀요.'] : ['아직 땅을 가진 방송이 없어요', '방송에서 보스를 잡으면 이 대륙에 첫 땅이 생겨요.'])
      : null;
    overlay.hidden = !say;
    if (say) overlay.replaceChildren(h('div', { class: 's2-map-overlay-in' }, h('b', null, say[0]), h('span', null, dots(say[1], ', ')))); // 줄은 쉼표 뒤에서(2026-11-23)
    // 순위: 1~3위는 시상대(깃발 카드), 4위부터 목록
    const rows = ranking(map);
    const subOf = (d) => [d.colPct >= 0.05 ? `식민지 ${f1(d.colPct)}%` : '', d.ruledPct >= 0.05 ? `지배당하는 땅 ${f1(d.ruledPct)}%` : '', deltaText(d.dayDelta)].filter(Boolean).join(' · ');
    podium.hidden = !rows.length;
    podium.replaceChildren(...rows.slice(0, 3).map((d, n) => {
      const sub = subOf(d);
      const card = h('button', { type: 'button', class: 's2-pod-card', onclick: () => ms?.focus(d.key) },
        h('span', { class: 's2-pod-flag', 'aria-hidden': 'true' }), h('span', { class: 's2-pod-rank' }, `${n + 1}위`), h('b', { class: 's2-pod-name' }, d.name),
        h('span', { class: 's2-pod-pct' }, pctText(d.pct)), sub ? h('small', { class: 's2-pod-sub' }, dots(sub)) : null);
      card.style.setProperty('--dj', cssColor(d.rgb)); // DJ 색(깃발·카드 위 빛) — CSSOM 으로만
      return h('li', { class: `s2-pod s2-pod-${n + 1}` }, card);
    }));
    rankList.start = 4;
    rankList.replaceChildren(...rows.slice(3).map((d, i) => { const n = i + 3;
      const sub = subOf(d);
      const dot = h('span', { class: 's2-dot' }); dot.style.background = cssColor(d.rgb);
      return h('li', null, h('button', { type: 'button', class: 's2-rank-row' + (n === 0 ? ' is-top' : ''), onclick: () => ms?.focus(d.key) },
        h('span', { class: 's2-rank-n' }, String(n + 1)), dot,
        h('span', { class: 's2-rank-name' }, h('b', null, d.name), sub ? h('small', null, dots(sub)) : null),
        h('span', { class: 's2-rank-pct' }, pctText(d.pct))));
    }), h('li', { class: 'is-wild' }, h('div', { class: 's2-rank-row' }, h('span', { class: 's2-rank-n' }), h('span', { class: 's2-dot lg-wild' }), h('span', { class: 's2-rank-name' }, h('b', null, '숲'), h('small', null, '아무도 없는 땅')), h('span', { class: 's2-rank-pct' }, pctText(map.wildPct)))));
    const lead = rows[0];
    const stat = (k, v, cls = '') => [h('dt', null, k), h('dd', { class: cls }, v)];
    hud.replaceChildren(...stat('참가 방송', `${rows.length}곳`), ...stat('선두', lead ? `${lead.name} ${pctText(lead.pct)}` : '아직 없음', 'is-lead'), ...stat('주인 없는 숲', pctText(map.wildPct)), ...stat('마감', '12월 31일 23:59'));
    boardNote.textContent = rows.length ? `12월 31일 밤 11시 59분에 가장 넓은 땅을 가진 DJ가 1등이에요. 땅이 같으면 그 땅에 먼저 닿은 DJ예요.` : '';
    lines(boardNote);
    feedList.replaceChildren(...(map.feed.length ? map.feed.map((f) => h('li', { class: /영지전|식민지|독립/.test(f.text) ? 'is-war' : /보스/.test(f.text) ? 'is-boss' : '' }, h('span', null, dots(f.text)), f.at ? h('time', { datetime: new Date(f.at).toISOString() }, relativeTime(new Date(f.at).toISOString(), now)) : null))
      : [h('li', { class: 'is-empty' }, c.state === 'before' ? '시즌이 시작되면 보스 토벌과 영지전 소식이 여기에 나와요.' : '아직 소식이 없어요.')]));
    const top = rows.slice(0, 5).map((d) => `${d.name} ${pctText(d.pct)}`).join(', ');
    ms?.setLabel(`영토 지도: ${top || '아직 땅을 가진 방송이 없어요'}${map.wildPct ? `, 숲 ${pctText(map.wildPct)}` : ''}`);
  };
  async function read(fresh) {
    lastRead = Date.now();
    let map = null, error = null;
    try { const j = await readMapFile({ fresh }); map = j ? parseMap(j) : emptyMap(); if (!map) error = '지도 파일 모양이 달라 그리지 못했어요.'; failed = false; }
    catch (e) { error = e.message || '지도를 불러오지 못했어요.'; failed = true; }
    if (!el.isConnected && shown) return;
    if (!map) map = shown || emptyMap();
    if (!shown || !sameMap(shown, map) || shown.empty !== map.empty) {
      await ms.setMap(map, { animate: Boolean(shown) });
      // 세계 지도(새 땅이 열린 뒤 — 2026-12-04): 넓은 화면에도 [지도 크게 보기] · 크게 보기 한 단계 더(styles.css .is-world · openBig)
      el.querySelector('.s2-map-wrap').classList.toggle('is-world', ms.world);
      if (ms.world) stage.dataset.world = '1'; else delete stage.dataset.world;
    }
    shown = map;
    paint(map, { error: error ? `${error} 잠시 뒤에 다시 읽어요.` : null });
  }
  const schedule = () => { clearTimeout(timer); timer = setTimeout(tick, failed ? 30e3 : pollMs()); };
  async function tick() {
    if (!el.isConnected) return stop();
    if (document.visibilityState === 'hidden') return schedule();
    await read(true); schedule();
  }
  const onVis = () => { if (!el.isConnected) return stop(); if (document.visibilityState === 'visible' && Date.now() - lastRead > MAP_WAKE_MS) { clearTimeout(timer); tick(); } };
  function stop() { clearTimeout(timer); document.removeEventListener('visibilitychange', onVis); ms?.destroy(); }
  return {
    el, rank, feed,
    async start() {
      // Codex 대륙 그림(있으면 바탕 — 땅 칸도 이 그림 기준). 지도 파일은 index.html 이 이미 미리 받고 있다.
      ms = new MapStage(stage, { art: await loadMapArt(app.base) });
      // 휴대폰처럼 좁은 화면: 지도가 화면보다 넓다 — 처음엔 가운데를 보인다
      requestAnimationFrame(() => { if (scroller.scrollWidth > scroller.clientWidth) scroller.scrollLeft = (scroller.scrollWidth - scroller.clientWidth) / 2; });
      document.addEventListener('visibilitychange', onVis);
      await read(false);
      schedule();
    },
  };
}

// ---- 지도 크게 보기(휴대폰) ----
//  같은 지도(stage — MapStage 가 그린 캔버스·이름표)를 화면 가득한 창으로 옮겼다가, 닫으면 제자리(home)로 되돌린다(다시 그리지 않는다 — 이름표는 MapStage 의 ResizeObserver 가 다시 놓는다).
//  크기 세 단계: 전체(화면 너비) · 크게(화면 높이에 맞춤 — 처음) · 더 크게. 손가락으로 밀어 본다. 휴대폰 뒤로 가기·Esc·닫기 단추로 닫는다.
const BIG_LEVELS = ['전체', '크게', '더 크게'], BIG_LEVELS_WORLD = [...BIG_LEVELS, '아주 크게']; // 세계 지도(칸이 반)는 한 단계 더
function openBig(stage, home, opener) {
  if (stage.closest('.s2-big')) return;
  let level = 1, pushed = false, tipTimer = 0;
  const LEVELS = stage.dataset.world === '1' ? BIG_LEVELS_WORLD : BIG_LEVELS;
  const scroll = h('div', { class: 's2-big-scroll', tabindex: '0', role: 'region', 'aria-label': '영토 지도 — 손가락으로 밀어서 둘러보기' });
  const pad = h('div', { class: 's2-big-pad' });
  scroll.append(pad);
  const levelText = h('span', { class: 's2-big-level', 'aria-live': 'polite' });
  const minus = h('button', { type: 'button', class: 's2-big-btn', 'aria-label': '작게 보기', onclick: () => zoom(-1) }, h('span', { 'aria-hidden': 'true' }, '−'));
  const plus = h('button', { type: 'button', class: 's2-big-btn', 'aria-label': '크게 보기', onclick: () => zoom(1) }, icon('plus', { size: 18 }));
  const closer = h('button', { type: 'button', class: 's2-big-btn s2-big-close', onclick: () => close(false) }, icon('close', { size: 18 }), '닫기');
  const tip = h('p', { class: 's2-big-tip' }, '밀어서 둘러보고, 땅을 누르면 주인이 보여요');
  const box = h('div', { class: 's2-big', role: 'dialog', 'aria-modal': 'true', 'aria-label': '영토 지도 크게 보기' },
    h('div', { class: 's2-big-bar' }, h('b', { class: 's2-big-title' }, icon('map', { size: 18 }), '영토 지도'), h('div', { class: 's2-big-tools' }, minus, levelText, plus), closer),
    scroll, tip);
  const widthAt = (n) => {
    const W = scroll.clientWidth, H = scroll.clientHeight, fitH = Math.round(H * 1.6);
    return n === 0 ? W : Math.max(W, Math.round(fitH * 1.6 ** (n - 1)));
  };
  // 크기를 바꿔도 보고 있던 곳이 가운데에 남게
  const size = (center) => {
    const cx = center ? center[0] : (scroll.scrollLeft + scroll.clientWidth / 2) / Math.max(1, scroll.scrollWidth);
    const cy = center ? center[1] : (scroll.scrollTop + scroll.clientHeight / 2) / Math.max(1, scroll.scrollHeight);
    stage.style.width = `${widthAt(level)}px`;
    levelText.textContent = LEVELS[level];
    minus.disabled = level === 0; plus.disabled = level === LEVELS.length - 1;
    scroll.scrollLeft = cx * scroll.scrollWidth - scroll.clientWidth / 2;
    scroll.scrollTop = cy * scroll.scrollHeight - scroll.clientHeight / 2;
  };
  const zoom = (d) => { const n = Math.max(0, Math.min(LEVELS.length - 1, level + d)); if (n !== level) { level = n; size(); } };
  const onResize = () => size();
  const onKey = (e) => { if (e.key === 'Escape') close(false); };
  const onPop = () => close(true);
  function close(fromHistory) {
    if (!box.isConnected) return;
    clearTimeout(tipTimer);
    window.removeEventListener('resize', onResize); document.removeEventListener('keydown', onKey); window.removeEventListener('popstate', onPop);
    stage.style.width = ''; home.append(stage); box.remove();
    document.documentElement.classList.remove('s2-big-on');
    try { opener.focus({ preventScroll: true }); } catch { /* 비움 */ }
    if (!fromHistory && pushed && history.state?.s2big) history.back(); // 주소는 그대로 — app.js popstate 는 같은 주소면 다시 그리지 않는다
  }
  document.documentElement.classList.add('s2-big-on');
  document.body.append(box);
  pad.append(stage);
  size([0.5, 0.5]);
  try { history.pushState({ ...(history.state || {}), s2big: true }, ''); pushed = true; } catch { /* 비움 */ }
  window.addEventListener('resize', onResize); document.addEventListener('keydown', onKey); window.addEventListener('popstate', onPop);
  tipTimer = setTimeout(() => tip.classList.add('is-gone'), 2600);
  scroll.addEventListener('pointerdown', () => tip.classList.add('is-gone'), { once: true });
  closer.focus({ preventScroll: true });
}

// ---- 시즌 2 규칙(2026-12-04 사용자 "이런 규칙들 키우기.com 사이트 제일 하단에 규칙으로 적어놔") — 페이지 맨 아래 ----
//  숫자는 서버와 같게: 기지 1% · 보스 땅 = 남은 숲 1% ÷ 참가 방송 수 × 그날 승리 차례(4·2·1) × 좁은 방 2배(territory map.mjs LAND_TUNE)
//  · 영지전 10% + 1만 냥마다 5%(최대 25%) · 자동 영지전 1시간마다(battle AUTO) · 참가 3일 보호(battle AUTO.shieldMs)
//  · 새 땅 12/7 · 12/14 · 12/21 0시(docs/s2/land-grid.json growAt · 서버 tr_grow) · 새 참가자 기지는 새 땅 먼저(territory map.mjs placeCapital).
const RULES = [
  ['user', '참가', [
    '먼치킨 봇에서 지도에 참가하면 기지(성)가 생겨요. 기지는 대륙 땅의 1%이고 식민지가 되지 않아요.',
    '12월 7일부터 새로 참가하는 방송의 기지는 새 땅에 먼저 생겨요.',
    '참가하고 3일 동안은 다른 방송의 자동 영지전 상대로 나오지 않아요. 그동안에도 우리 방은 자동 영지전으로 겨룰 수 있어요.']],
  ['flag', '보스 토벌', [
    '방송을 시작하고 30분 뒤부터 30분마다 보스가 나와요.',
    '이기면 남은 숲의 1%를 참가 방송 수로 나눈 만큼 우리 땅이 돼요. 그날 첫 승리는 4배, 둘째 승리는 2배예요.',
    '우리 땅이 다른 방송 평균보다 좁으면 2배를 더 받아요. 지면 그날 첫 실패만 땅이 줄어요.']],
  ['swords', '영지전', [
    '다른 방송과 냥을 걸고 겨뤄요. 이기면 진 방송 땅의 10%가 우리 식민지가 돼요. 판돈 1만 냥마다 5%씩 늘고 25%까지예요.',
    '진 방송이 나중에 그 방송을 이기면 빼앗긴 식민지를 모두 되찾아요.']],
  ['shield', '자동 영지전', [
    '방송 중에는 1시간마다 우리 방 대표팀 5마리가 다른 방 대표팀과 저절로 겨뤄요. 세 판을 먼저 이기면 승리예요.',
    '이기면 진 방송 땅의 10%가 식민지가 되고, 져도 땅을 잃지 않아요. 방송을 쉬는 방송도 상대가 될 수 있어요.',
    '그날 이미 이긴 방송, 기지만 남은 방송, 참가한 지 3일이 안 된 방송은 상대로 나오지 않아요.']],
  ['map', '새 땅', [
    '12월 7일 · 14일 · 21일 0시에 바다에서 새 땅이 생겨요. 지금 대륙에 이어진 땅도 있고, 바다 건너 섬도 있어요. 21일이 마지막이에요.',
    '새 땅은 모두 숲이에요. 숲이 넓어지니 보스를 이기면 얻는 땅도 커져요.',
    '우리 땅에 닿은 숲이 없으면 배를 타고 가까운 숲으로 건너가 땅을 넓혀요.',
    '새 땅이 생기면 모든 방송의 땅 %는 작아져요. 가진 땅은 그대로예요.']],
  ['trophy', '1등', [
    '12월 31일 밤 11시 59분에 땅이 가장 넓은 DJ가 1등이에요. 땅이 같으면 그 땅에 먼저 닿은 DJ예요.',
    '1등 DJ에게 먼치킨 한 달 무료 이용권과 상금 486스푼을 드려요.']],
];
function rulesSection() {
  return h('section', { id: 'rules', class: 's2-board s2-rules', 'aria-labelledby': 's2-rules-h' },
    h('div', { class: 's2-panel' },
      secHead('시즌 2 규칙', '땅이 움직이는 규칙을 한곳에 모았어요.', null, { level: 'h2', id: 's2-rules-h' }),
      h('div', { class: 's2-rules-grid' }, ...RULES.map(([ic, title, items]) => h('div', { class: 's2-rules-group' },
        h('h3', null, h('span', { class: 's2-rules-ic', 'aria-hidden': 'true' }, icon(ic, { size: 17 })), title),
        h('ul', null, ...items.map((t) => h('li', null, lines(h('span', null, t))))))))));
}

// ---- 몬스터 순위(2026-12-01 사용자 "몬스터들 레벨별로, 해당 몬스터의 주인 아이디"): 아이디를 만든 청취자의 몬스터를 레벨 높은 순으로 ----
//  데이터 = 데이터베이스 함수 kg_top_monsters(api.js readTopMonsters — 메인에 보이는 방송만 · 30마리). 처음 한 번 읽는다.
function monsterRankSection(app) {
  const champs = h('ol', { class: 's2-champs', 'aria-label': '몬스터 순위 1~3위' });
  const list = h('ol', { class: 's2-mrank', start: '4' }), out = h('div', { class: 's2-mrank-out', 'aria-live': 'polite' }, loading('불러오는 중…'));
  const el = h('section', { id: 'monsters', class: 's2-mrank-sec', 'aria-labelledby': 's2-mrank-h' },
    secHead('몬스터 순위', '레벨이 높은 몬스터부터예요. 아이디를 누르면 그 청취자의 몬스터를 모두 볼 수 있어요.', ilink(app.link({ name: 'dex' }), { class: 'btn btn-line btn-sm' }, icon('book', { size: 16 }), '몬스터 도감'), { id: 's2-mrank-h' }),
    out);
  const row = (ctx, m, n) => h('li', { class: 's2-mrank-row' + (n < 3 ? ` is-top is-top${n + 1}` : '') },
    h('span', { class: 's2-mrank-n' }, String(n + 1)),
    monsterArtEl(ctx, m.sp, m.stage, { size: 's' }),
    h('span', { class: 's2-mrank-mon' }, h('b', null, stageName(ctx, m.sp, m.stage)), h('small', null, statLine(m))),
    typeChip(m.sp.split('_')[0]),
    h('span', { class: 's2-mrank-owner' }, m.lead ? h('em', { class: 's2-mrank-lead' }, '대표') : null,
      ilink(app.link({ name: 'home', id: m.id }) + '#find', { class: 's2-mrank-id', 'aria-label': `주인 아이디 ${m.id}` }, m.id)));
  (async () => {
    try {
      const [rows, ctx] = await Promise.all([readTopMonsters(), monsterCtx(app.base)]);
      const good = rows.filter((m) => m && typeof m.id === 'string' && typeof m.sp === 'string' && Number.isSafeInteger(m.lv) && Number.isSafeInteger(m.stage));
      if (!good.length) { out.replaceChildren(lines(h('p', { class: 'empty' }, '아직 순위에 오른 몬스터가 없어요. 방송에서 !아이디 를 만들고 !산책 으로 몬스터를 만나 보세요.'))); return; }
      const champ = (m, n) => h('li', { class: `s2-champ s2-champ-${n + 1} t-${m.sp.split('_')[0]}` },
        h('span', { class: 's2-champ-rank' }, `${n + 1}위`),
        h('span', { class: 's2-champ-art' }, monsterArtEl(ctx, m.sp, m.stage, { size: 'l', alt: stageName(ctx, m.sp, m.stage) })),
        h('b', { class: 's2-champ-name' }, stageName(ctx, m.sp, m.stage)),
        h('span', { class: 's2-champ-lv' }, `Lv.${m.lv}`),
        h('small', { class: 's2-champ-stat' }, statLine(m)),
        h('span', { class: 's2-champ-chips' }, typeChip(m.sp.split('_')[0]), m.lead ? h('em', { class: 's2-mrank-lead' }, '대표') : null),
        ilink(app.link({ name: 'home', id: m.id }) + '#find', { class: 's2-mrank-id s2-champ-owner', 'aria-label': `주인 아이디 ${m.id}` }, m.id));
      champs.replaceChildren(...good.slice(0, 3).map(champ));
      list.replaceChildren(...good.slice(3, TOP_SHOW).map((m, i) => row(ctx, m, i + 3)));
      const more = good.length > TOP_SHOW ? h('button', { type: 'button', class: 'btn btn-line btn-sm s2-mrank-more', onclick: () => { list.append(...good.slice(TOP_SHOW).map((m, n) => row(ctx, m, n + TOP_SHOW))); more.remove(); } }, `${good.length - TOP_SHOW}마리 더 보기`) : null;
      out.replaceChildren(champs, ...(good.length > 3 ? [list] : []), ...(more ? [more] : []));
    } catch (e) {
      out.replaceChildren(errorBox(e.message || '몬스터 순위를 불러오지 못했어요.'));
    }
  })();
  return el;
}

// ---- 시즌 1 주소로 왔을 때(2026-11-16 화면 점검 S2) ----
// 이 브라우저에 시즌 1 사이트가 저장해 둔 내 캐릭터(kg_mine 목록 · 예전 kg_me 하나)의 아이디만 읽는다 — 고치거나 서버로 보내지 않는다.
export const OLD_NOTE_TEXT = '시즌 1의 캐릭터 페이지와 옷 도감은 11월 15일에 닫혔어요. 아이디는 시즌 2로 그대로 이어져요. 아래에서 아이디로 내 몬스터를 찾아보세요.';
export function savedIds(storage) {
  const out = [];
  const add = (v) => { const id = cleanId(v && typeof v === 'object' ? v.id : ''); if (ID_QUERY.test(id) && !out.includes(id)) out.push(id); };
  const read = (k) => { try { return JSON.parse(storage?.getItem?.(k) ?? 'null'); } catch { return null; } };
  const mine = read('kg_mine');
  if (Array.isArray(mine)) mine.forEach(add);
  add(read('kg_me'));
  return out.slice(0, 12);
}
function oldNote(app) {
  let ids = [];
  try { ids = savedIds(window.localStorage); } catch { ids = []; }
  return h('div', { class: 's2-oldnote', role: 'note' },
    h('p', { class: 's2-oldnote-title' }, '시즌 1 페이지는 닫혔어요'),
    lines(h('p', null, OLD_NOTE_TEXT)),
    ids.length ? h('p', { class: 's2-oldnote-me' }, h('span', null, '이 브라우저에 저장한 내 아이디'),
      ...ids.slice(0, 3).map((id) => ilink(app.link({ name: 'home', id }) + '#find', { class: 's2-oldnote-id' }, id))) : null);
}

// ---- 아이디로 몬스터 찾기 ----
function findSection(app, startId, note = null) {
  const input = h('input', { type: 'search', name: 'id', class: 's2-input', placeholder: '아이디 예: 밤톨 또는 밤톨#먼치', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', enterkeyhint: 'search', maxlength: '20', 'aria-label': '아이디' });
  const out = h('div', { class: 's2-find-out', 'aria-live': 'polite' });
  let job = 0;
  async function run(raw) {
    const q = cleanId(raw);
    if (!ID_QUERY.test(q)) { out.replaceChildren(errorBox('아이디를 한글 1~6자로 적어 주세요. 예: 밤톨 또는 밤톨#먼치')); return; }
    // 주소에 아이디를 남긴다(공유·새로고침해도 같은 결과) — 다른 쿼리는 그대로
    try { const u = new URL(location.href); u.searchParams.set('id', q); u.hash = 'find'; history.replaceState(null, '', u.pathname + u.search + u.hash); } catch { /* 무시 */ }
    const my = ++job;
    out.replaceChildren(loading('찾는 중…'));
    try {
      const [r, ctx] = await Promise.all([kiugiApi.search(q), monsterCtx(app.base)]);
      if (my !== job) return;
      const people = (Array.isArray(r.results) ? r.results : []).filter((p) => p && typeof p.id === 'string' && Array.isArray(p.monsters));
      if (!people.length) { out.replaceChildren(lines(h('p', { class: 'empty' }, (r.results?.length ? '이 아이디는 아직 시즌 2 기록이 없어요. 방송에서 !산책 으로 첫 몬스터를 만나 보세요.' : EMPTY_FIND)))); return; }
      out.replaceChildren(...[lines(h('p', { class: 's2-find-count' }, people.length > 1 ? `${people.length}명을 찾았어요. 아이디 뒤 이름이 방송마다 달라요.` : '찾았어요.')),
        h('div', { class: 's2-people' }, ...people.map((p) => personCard(app, ctx, p))), r.more ? lines(h('p', { class: 'note' }, '더 있어요. 전체 아이디(예: 밤톨#먼치)로 찾으면 한 명만 나와요.')) : null].filter(Boolean));
    } catch (e) {
      if (my === job) out.replaceChildren(errorBox(e.message || '찾지 못했어요.', () => run(q)));
    }
  }
  const form = h('form', { class: 's2-find-form', role: 'search', onsubmit: (e) => { e.preventDefault(); run(input.value); } },
    h('span', { class: 's2-input-wrap' }, icon('search', { size: 18 }), input),
    h('button', { type: 'submit', class: 'btn btn-accent' }, '찾기'));
  if (startId) { input.value = startId; queueMicrotask(() => run(startId)); }
  return h('section', { id: 'find', class: 's2-find', 'aria-labelledby': 's2-find-h' }, note,
    secHead('아이디로 몬스터 찾기', '방송에서 !아이디 로 만든 아이디를 넣으면 그 청취자의 몬스터가 나와요.', null, { id: 's2-find-h' }),
    form, out);
}
export function personCard(app, ctx, p) {
  const list = sortMonsters(p.monsters, p.lead), lead = list.find((m) => m.lead) || null, rest = list.filter((m) => m !== lead);
  const dex = ilink(app.link({ name: 'dex', id: p.id }), { class: 'btn btn-line btn-sm' }, icon('book', { size: 16 }), '도감에서 보기');
  const head = h('div', { class: 's2-person-head' },
    h('div', null, h('p', { class: 's2-person-id' }, p.id), h('p', { class: 's2-person-dj' }, dots(`${p.djName || p.id.split('#')[1] || ''} 방송에서 키워요 · 몬스터 ${list.length}마리`))), dex);
  if (!list.length) return h('article', { class: 's2-person' }, head, lines(h('p', { class: 'note' }, NO_MONSTER)));
  const leadBox = lead ? h('div', { class: 's2-lead' },
    monsterArtEl(ctx, lead.sp, lead.stage, { size: 'l', alt: stageName(ctx, lead.sp, lead.stage) }),
    h('div', { class: 's2-lead-text' },
      h('span', { class: 's2-badge' }, '대표 몬스터'),
      h('p', { class: 's2-mon-name' }, stageName(ctx, lead.sp, lead.stage)),
      h('p', { class: 's2-mon-stat' }, statLine(lead)),
      h('p', { class: 's2-chips' }, typeChip(lead.sp.split('_')[0]), rareChip(ctx, lead.sp)), soonNote(ctx, lead.sp, lead.stage))) : lines(h('p', { class: 'note' }, '대표 몬스터를 아직 정하지 않았어요. 방송에서 !대표 이름 으로 정해요.'));
  return h('article', { class: 's2-person' }, head, leadBox,
    rest.length ? h('ul', { class: 's2-mon-list', 'aria-label': '그 밖의 몬스터' }, ...rest.map((m) => h('li', { class: 's2-mon-row' },
      monsterArtEl(ctx, m.sp, m.stage, { size: 's' }),
      h('span', { class: 's2-mon-row-text' }, h('b', null, stageName(ctx, m.sp, m.stage)), h('small', null, statLine(m))),
      typeChip(m.sp.split('_')[0])))) : null);
}

// ---- 땅을 넓히는 법 ----
function howSection(app) {
  // 줄바꿈(2026-11-23): 카드 글은 문장마다 새 줄 · 명령 설명은 「·」 뒤와 괄호 앞에서만 줄이 바뀐다(괄호 안 덧말은 한 묶음)
  const card = (ic, title, ...texts) => h('li', { class: 's2-how-card' }, h('span', { class: 's2-how-ic', 'aria-hidden': 'true' }, icon(ic, { size: 20 })), h('h3', null, title), ...texts.map((t) => lines(h('p', null, t))));
  const cmd = (c, t) => { const i = t.indexOf(' ('), say = i < 0 ? t : t.slice(0, i), more = i < 0 ? '' : t.slice(i + 1); return h('li', null, h('code', { class: 'kg-cmd' }, c), h('span', null, dots(say), more ? [' ', ph(more)] : null)); };
  return h('section', { class: 's2-how', 'aria-labelledby': 's2-how-h' },
    secHead('땅은 이렇게 넓혀요', '보스 토벌과 영지전은 방송 중에 일어나요. 자동 영지전은 방송을 쉬는 방송도 상대가 될 수 있어요.', ilink(app.link({ name: 'dex' }), { class: 'btn btn-line btn-sm' }, icon('book', { size: 16 }), '몬스터 도감'), { id: 's2-how-h' }),
    h('ol', { class: 's2-how-list' },
      card('flag', '보스 토벌', '방송을 시작하고 30분 뒤부터 30분마다 보스가 나와요(2시간 방송이면 3번).', '대표 몬스터로 참전해 이기면 숲의 일부가 우리 땅, 지면 땅이 줄어요(하루 첫 실패만). 사람이 적으면 버프를 받아요. 아무도 못 싸운 보스는 그냥 지나가요. 그날 첫 승리는 땅이 4배, 둘째는 2배예요.'),
      card('swords', '영지전', '다른 방송과 냥을 걸고 겨뤄요(가위바위보 · 하나빼기 · 몬스터 대전).', '이기면 진 방송 땅의 10%(+판돈 1만 냥마다 5%, 최대 25%)가 우리 식민지가 돼요.', '방송 중에는 1시간마다 우리 방 대표팀 5마리가 다른 방 대표팀과 저절로 겨뤄요(자동 영지전). 이기면 식민지가 생기고, 져도 땅을 잃지 않아요.'),
      card('map', '식민지와 독립', '식민지는 이긴 DJ 색 빗금으로 칠해요. 지도에서 빗금을 누르면 누구 식민지인지 보여요.', '진 DJ가 나중에 그 DJ를 이기면 식민지를 모두 되찾아요. 기지 1%는 식민지가 되지 않아요.'),
      // 새 땅(2026-12-04 사용자 "12월 7일 -> 14일 -> 21일에 마지막으로 한번씩 대륙이 추가되게") — 날짜는 docs/s2/land-grid.json growAt 과 같게(tests/s2-map.test.mjs 가 확인)
      card('sparkle', '새 땅', '12월 7일 · 14일 · 21일 0시에 이어진 땅과 섬이 새로 생겨요. 21일이 마지막이에요.', '새 땅은 숲이라 보스를 이겨 넓혀 갈 수 있어요. 새로 참가하는 방송의 기지는 새 땅에 먼저 생겨요.'),
      card('trophy', '1등 상', '12월 31일에 땅이 가장 넓은 DJ에게 먼치킨 한 달 무료 이용권과 상금 486스푼을 드려요.')),
    h('div', { class: 's2-cmds' },
      h('h3', null, '청취자는 방송 채팅에서'),
      h('ul', null,
        cmd('!산책', '몬스터 만나기 · 경험치 · 냥 줍기 · 승부 (10분에 한 번)'),
        cmd('!산책 불', '불 몬스터를 자주 만나는 길로'),
        cmd('!산책 1', '데려가기 · 싸운다 · 1번 길 (만남 · 승부 · 갈림길에서 1분 안에)'),
        cmd('!산책 2', '지나가기 · 도망간다 · 2번 길 (1분 안에)'),
        cmd('!훈련 500', '냥 500으로 대표 몬스터 경험치 500 · !훈련 불 500 처럼 골라도 돼요 (언제든)'),
        cmd('!대표 이름', '보스·영지전에 나갈 몬스터 정하기'),
        cmd('!몬스터', '내 몬스터 보기'),
        cmd('!참전', '보스가 나오면 1분 안에 함께 싸우기'),
        cmd('!냥', '가진 냥 보기'),
        cmd('!아이디 밤톨', '키우기.com 아이디 만들기 (여기서 내 몬스터를 찾을 때 써요)'))),
    h('p', { class: 's2-ring-line', 'aria-label': '속성 상성: 물이 불에, 불이 풀에, 풀이 땅에, 땅이 전기에, 전기가 바람에, 바람이 물에 강해요' },
      ...RING.flatMap((t, i) => [h('span', { class: `mon-type t-${t}` }, `${TYPE[t].emoji} ${TYPE[t].name}`), h('span', { class: 's2-ring-arrow', 'aria-hidden': 'true' }, '›')]),
      h('span', { class: `mon-type t-${RING[0]}` }, `${TYPE[RING[0]].emoji} ${TYPE[RING[0]].name}`)));
}
