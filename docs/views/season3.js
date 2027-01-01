// 예고 탭은 게임 자료와 분리해요. 단서는 원하는 사람만 한 장씩 읽어요.
import { pinball } from './season3-pinball.js';
import { siteNow } from '../lib/clock.js';
import { kiugiApi } from '../api.js';
import { h, icon } from '../lib/dom.js';
import { BRAND, nightTop, siteFoot } from './common.js';

const clues = [
  ['첫인사', '우리 방 채팅창에 새해 인사를 건넬 때,', '맨 앞에 느낌표 하나를 잊지 마세요.'],
  ['내일의 몫', '내일도 같은 방에 들러 보세요.', '함께 인사할수록 우리 방에 복이 쌓여요.'],
  ['뜻밖의 손님', '우리 방에 낯선 손님이 찾아온다면?', '다음 방으로 보낼지는 다 같이 정해요.'],
];

export function renderSeason3(root, app) {
  const start = Date.parse('2027-01-01T00:00:00+09:00');
  if (siteNow() >= start) return renderBoard(root, app);
  let timer;
  function leave() {
    clearTimeout(timer);
    document.removeEventListener('visibilitychange', check);
  }
  function check() {
    clearTimeout(timer);
    if (siteNow() >= start) { leave(); renderBoard(root, app); return; }
    timer = setTimeout(check, Math.max(1, Math.min(30000, start - siteNow())));
  }
  app.onLeave = leave;
  document.addEventListener('visibilitychange', check);
  timer = setTimeout(check, Math.max(1, Math.min(3000, start - siteNow())));
  document.title = '시즌3 예고 · ' + BRAND;
  let page = 0;
  const button = (name, text, action) =>
    h('button', { type: 'button', class: 's3-' + name, onclick: action }, text);
  const clue = h('div', { class: 's3-clue', 'aria-live': 'polite', 'aria-atomic': 'true' });
  const next = button('next', '다음 단서', () => reveal(page + 1));
  const prev = button('prev', '이전 단서', () => reveal(page - 1));
  const close = button('close', '덮기', hide);
  const details = h('section', { class: 's3-details', id: 's3-clues', hidden: true, 'aria-label': '시즌3 단서' },
    clue, h('div', { class: 's3-controls' }, prev, close, next));
  const open = button('open', '단서 엿보기', () => {
    intro.hidden = true;
    details.hidden = false;
    reveal(0);
  });
  open.setAttribute('aria-controls', details.id);
  const intro = h('div', { class: 's3-intro' },
    h('p', null, '이 함을 여는 첫마디는 뭘까요?'), open);

  function reveal(index) {
    page = index;
    const [title, first, second] = clues[index];
    clue.replaceChildren(
      h('h2', null, (index + 1) + ' / ' + clues.length + '　' + title),
      h('p', null, first, h('br'), second));
    prev.disabled = index === 0;
    next.disabled = index === clues.length - 1;
    if (next.disabled) close.focus({ preventScroll: true });
    if (prev.disabled) next.focus({ preventScroll: true });
  }
  function hide() {
    details.hidden = true;
    intro.hidden = false;
    open.focus({ preventScroll: true });
  }
  details.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') hide();
  });
  const main = h('main', { id: 'main', tabindex: '-1', class: 's3-invite' },
    h('div', { class: 's3-print' },
      h('div', { class: 's3-corners', 'aria-hidden': 'true' }, h('i'), h('i'), h('i'), h('i')),
      h('p', { class: 's3-edition' }, '키우기 시즌 3'),
      h('h1', null, '새해 첫 복을 찾아서'),
      h('time', { datetime: '2027-01-01' }, '2027년 1월 1일 시작'),
      h('div', { class: 's3-art' },
        h('img', { src: app.base + 's3/najeon.webp', width: '1260', height: '750',
          alt: '자개 학 한 쌍과 붉은 매듭으로 장식한 닫힌 나전함' }),
        h('span', { class: 's3-shimmer', 'aria-hidden': 'true' })),
      h('div', { class: 's3-story' }, intro, details)));
  root.replaceChildren(...nightTop(app), main, siteFoot(app));
}

const amount = n => n.toLocaleString('ko-KR');

// 같은 순위에 여러 방이 있으면 한 단을 함께 써요.
function podiumStep(group) {
  const { rank, balls } = group[0];
  return h('li', { class: 's3-prize', 'data-place': rank },
    h('div', { class: 's3-podium-top' },
      rank === 1 && h('div', { class: 's3-crown', 'aria-hidden': 'true' }),
      h('h3', null, h('span', { class: 's3-sr' }, (group.length > 1 ? '공동 ' : '') + rank + '위 '),
        group.map(r => h('span', { class: 's3-winner' }, r.name))),
      h('p', { class: 's3-won' }, h('span', { class: 's3-sr' }, '드래곤볼 '),
        h('strong', null, amount(balls)), '개')),
    h('div', { class: 's3-step', 'aria-hidden': 'true' },
      h('span', null, rank), group.length > 1 && h('small', null, '공동 ' + rank + '위')));
}

function roomCard({ name, balls, rank }) {
  const tone = balls > 0 ? ['jade', 'blue', 'peach', 'violet', 'rose', 'amber'][(rank - 1) % 6] : 'ash';
  return h('li', { class: 's3-card s3-' + tone },
    h('div', { class: 's3-card-main' },
      h('h3', null, h('span', { class: 's3-rank', 'data-rank': rank }, amount(rank) + '위'), name),
      h('p', { class: 's3-count' }, '드래곤볼', h('strong', null, amount(balls)), '개')));
}

// 소원은 최신순이에요. 새로 들어온 글이 읽던 카드를 밀지 않도록 등록 순번을 기억해요.
function wishBook() {
  const size = 6;
  let wishes = [], shown = [], page = 0, current = -1, browsing = false;
  const total = h('span', { class: 's3-wish-count' });
  const sheet = h('ol', { class: 's3-wish-sheet' });
  const status = h('p', { role: 'status' });
  const prev = h('button', { type: 'button', onclick: () => turn(page - 1) }, icon('chevron-left'), '이전');
  const next = h('button', { type: 'button', onclick: () => turn(page + 1) }, '다음', icon('chevron-right'));
  const pager = h('div', { class: 's3-wish-pages' }, prev, status, next);
  const newer = h('button', { type: 'button', class: 's3-wish-new', hidden: true, onclick: showLatest }, '새 소원 보기');
  const book = h('dialog', { class: 's3-guide s3-book', 'aria-labelledby': 's3-wish-heading' },
    h('header', null, h('h2', { id: 's3-wish-heading' }, '올해의 소원'), newer,
      h('button', { type: 'button', 'aria-label': '닫기', onclick: () => book.close() }, icon('close'))),
    sheet, pager);
  function card(wish, index) {
    return h('li', { class: 's3-wish-note' },
      h('span', { class: 's3-wish-label' }, amount(index + 1) + '번째 소원'),
      h('p', { class: 's3-wish-line', dir: 'auto' }, wish.text),
      (wish.nickname || wish.room) && h('div', { class: 's3-wish-by' },
        wish.nickname && h('strong', null, icon('user', { size: 15 }), h('bdi', null, wish.nickname)),
        wish.room && h('span', null, 'DJ 방 · ', h('bdi', null, wish.room))));
  }
  function showLatest() {
    shown = wishes;
    newer.hidden = true;
    turn(0);
  }
  function turn(index) {
    const pages = Math.ceil(shown.length / size);
    page = Math.max(0, Math.min(index, pages - 1));
    const end = shown.length - page * size;
    sheet.replaceChildren(...shown.slice(Math.max(0, end - size), end).reverse().map((w, i) => card(w, end - i - 1)));
    prev.disabled = !page;
    next.disabled = page + 1 >= pages;
    pager.hidden = pages < 2;
    status.textContent = (page + 1) + ' / ' + pages;
    book.scrollTop = 0;
  }
  const open = h('button', { type: 'button', class: 's3-wish-all', 'aria-haspopup': 'dialog', disabled: true,
    onclick: () => { showLatest(); book.showModal(); } }, icon('book', { size: 17 }), '소원 모아보기', total);
  const invite = h('div', { class: 's3-wish-invite' },
    h('p', null, '방송 채팅에 ', h('b', null, '!소원 부자되게 해주세요')),
    h('p', null, '시즌에 한 번 · 소원을 남긴 방에서 일반 복주머니 5개'),
    h('p', null, '소원과 닉네임, DJ 방 이름이 공개돼요. 2월 1일 0시에 모두 지워요.'));
  const track = h('ul', { class: 's3-wish-track', 'aria-live': 'polite', 'aria-atomic': 'true' });
  const jump = h('button', { type: 'button', class: 's3-wish-jump', hidden: true,
    onclick: () => { current = wishes.length - 1; browsing = false; jump.hidden = true; paint(); right.focus(); } }, '새 소원 보기');
  function arrow(key, direction, name) {
    return h('button', { type: 'button', class: 's3-wish-arrow', 'aria-label': name, disabled: true,
      onclick: () => move(direction) }, icon('chevron-' + key, { size: 24 }));
  }
  const left = arrow('left', -1, '이전 소원'), right = arrow('right', 1, '다음 소원');
  const row = h('div', { class: 's3-wish-row', role: 'group', 'aria-label': '소원 넘기기' }, left, track, right);
  const section = h('section', { class: 's3-wishes', 'aria-labelledby': 's3-wish-title' },
    h('h2', { id: 's3-wish-title' }, '2027년 올해의 소원'),
    row, h('div', { class: 's3-wish-options' }, open, jump), invite);
  function paint(direction = 0) {
    const n = wishes.length;
    const animate = direction && !matchMedia('(prefers-reduced-motion: reduce)').matches;
    const old = new Map();
    if (animate) {
      for (const item of track.children) {
        old.set(item.dataset.index, getComputedStyle(item).transform);
      }
    }
    // 가운데 소원부터 읽고, 남은 글이 하나뿐이면 한쪽에만 보여요.
    const spots = n > 2 ? [0, -1, 1] : n === 2 ? [0, 1] : [0];
    track.replaceChildren(...spots.map(spot => {
      const index = (current - spot + n) % n;
      const item = card(wishes[index], index);
      item.dataset.index = index;
      item.dataset.spot = spot;
      if (spot) item.setAttribute('aria-hidden', 'true');
      return item;
    }));
    if (!animate) return;
    for (const item of track.children) {
      const initial = old.get(item.dataset.index);
      const spot = Number(item.dataset.spot);
      // 맨 끝에서 반대편으로 돌아오는 카드는 가운데를 가로지르지 않아요.
      const enter = !initial || (spot === direction && n > 2);
      item.animate(enter ? [{ opacity: 0 }, { opacity: 1 }] :
        [{ transform: initial }, { transform: getComputedStyle(item).transform }],
        { duration: 300, easing: 'cubic-bezier(.22,.72,.32,1)' });
    }
  }
  function move(direction) {
    if (wishes.length < 2) return;
    browsing = true;
    current = (current - direction + wishes.length) % wishes.length;
    if (current === wishes.length - 1) jump.hidden = true;
    paint(direction);
  }
  row.addEventListener('keydown', event => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    move(event.key === 'ArrowLeft' ? -1 : 1);
  });
  let start;
  track.addEventListener('pointerdown', e => {
    if (!e.isPrimary || e.button !== 0 || wishes.length < 2) return;
    const spot = Number(e.target.closest('[data-spot]')?.dataset.spot);
    start = { id: e.pointerId, x: e.clientX, y: e.clientY, spot };
    track.setPointerCapture(e.pointerId);
  });
  track.addEventListener('lostpointercapture', () => { start = null; });
  track.addEventListener('pointerup', e => {
    if (start?.id !== e.pointerId) return;
    const { spot } = start;
    const dx = e.clientX - start.x, dy = e.clientY - start.y;
    start = null;
    if (Math.abs(dx) > Math.max(32, Math.abs(dy) * 1.3)) move(dx < 0 ? 1 : -1);
    else if (spot && Math.hypot(dx, dy) < 10) move(spot);
  });
  function update(board, ended) {
    invite.hidden = ended;
    // 이전 형식에는 작성자 정보가 없어요.
    const list = Array.isArray(board?.wishes) ? board.wishes.map(w => typeof w === 'string' ? { text: w } : w)
      .filter(w => typeof w?.text === 'string') : [];
    const count = list.length;
    const unchanged = (w, i) => w.text === list[i]?.text && w.nickname === list[i]?.nickname && w.room === list[i]?.room;
    if (count && wishes.length === count && wishes.every(unchanged)) return;
    const keep = browsing && count > wishes.length && wishes.every(unchanged);
    wishes = list;
    if (!keep) { current = count - 1; browsing = false; }
    jump.hidden = !keep;
    left.disabled = right.disabled = count < 2;
    open.disabled = !count;
    total.textContent = amount(count) + '개';
    if (count) paint();
    else track.replaceChildren(h('li', { class: 's3-wish-note' },
      !board ? '소원을 불러오고 있어요.' : siteNow() >= Date.parse('2027-02-01T00:00:00+09:00') ? '시즌이 끝나 소원을 모두 지웠어요.' : ended ? '남겨진 소원이 없어요.' : '첫 소원을 기다리고 있어요.'));
    if (book.open) {
      if (!count) book.close();
      else if (count > shown.length && shown.every(unchanged)) newer.hidden = false;
      else showLatest();
    }
  }
  return { section, book, update };
}

function howToPlay() {
  const guide = h('dialog', { class: 's3-guide', 'aria-labelledby': 's3-guide-title' },
    h('header', null, h('h2', { id: 's3-guide-title' }, '시즌 3 참여 방법'),
      h('button', { type: 'button', 'aria-label': '닫기', onclick: () => guide.close() }, icon('close'))),
    h('h3', null, '우리 방 참가하기'),
    h('p', null, 'DJ가 채팅에 ', h('b', null, '!시즌3참가'), '를 한 번 입력해요.',
      h('br'), '참가하면 키우기 이름이 순위에 공개돼요.'),
    h('h3', null, '세배하고 복주머니 열기'),
    h('p', null, '채팅에 ', h('b', null, '!세배'), '를 입력하고 ', h('b', null, '!복주머니'), '로 세뱃돈을 받아요.',
      h('br'), '5분에 한 번, 하루 50번까지 세배할 수 있어요.'),
    h('h3', null, '올해의 소원 남기기'),
    h('p', null, '채팅에 ', h('b', null, '!소원 부자되게 해주세요'), '처럼 적어요.',
      h('br'), '시즌에 한 번, 소원을 남긴 방에서 일반 복주머니 5개를 받아요.',
      h('br'), '홈페이지에 소원과 닉네임, DJ 방 이름이 공개돼요.'),
    h('h3', null, '드래곤볼 모으기'),
    h('p', null, '세뱃돈 100만 원으로 ', h('b', null, '!황금구매'), '를 해요.',
      h('br'), h('b', null, '!황금복주머니'), '를 열면 우리 방에 드래곤볼이 나올 수 있어요.'),
    h('h3', null, '방송 30분마다 폭탄 돌리기'),
    h('p', null, h('b', null, '!고'), '로 폭탄을 넘기거나 ', h('b', null, '!스톱'), '으로 멈춰요.',
      h('br'), '멈추면 각자 기준액의 10%를 잃어요.',
      h('br'), '터지면 각자 기준액의 20%를 잃고 방의 드래곤볼도 1개 줄어요.'),
    h('p', null, '기준액은 투표 시작 때 가진 세뱃돈에 황금 복주머니 한 개당 100만 원을 더한 금액이에요.',
      h('br'), '기준액이 0원 이하면 차감하지 않아요.',
      h('br'), '차감 후 세뱃돈은 마이너스가 될 수 있어요.'),
    h('p', null, '매일 다섯 번째 폭탄부터는 ', h('b', null, '!고'), ' 성공 확률이 50%예요.',
      h('br'), '성공할 때마다 1개씩 쌓이고 ', h('b', null, '!스톱'), '하면 쌓인 드래곤볼을 모두 받아요.',
      h('br'), '터지면 쌓아 둔 드래곤볼도 전부 사라져요.'),
    h('h3', null, '1월 31일 저녁 추첨'),
    h('p', null, '아직 받지 않은 드래곤볼은 순위에 포함되지 않아요.',
      h('br'), '마감 후 최종 수량이 0개 이하인 방은 추첨에서 빠져요.'));
  return guide;
}

function renderBoard(root, app) {
  document.title = '드래곤볼 모으기 · 시즌3 · ' + BRAND;
  const info = h('p', { class: 's3-report', role: 'status' }, '참가한 방을 확인하고 있어요.');
  const result = h('p', { class: 's3-report', role: 'status' });
  const stage = h('ol', { class: 's3-podium', hidden: true, 'aria-label': '드래곤볼 시상대' });
  const cards = h('ul', { class: 's3-cards', 'aria-label': 'DJ별 드래곤볼 보유 수량' });
  const count = h('span', { class: 's3-total' });
  const state = h('span', { class: 's3-state' });
  const input = h('input', { type: 'search', placeholder: 'DJ 이름 검색', 'aria-label': 'DJ 이름으로 찾기' });
  const order = h('select', { 'aria-label': 'DJ 방 정렬' },
    h('option', { value: 'rank' }, '순위순'), h('option', { value: 'name' }, '이름순'));
  const guide = howToPlay();
  const machine = pinball();
  const wishes = wishBook();
  const collected = h('span', { class: 's3-total' });
  const panel = h('main', { id: 'main', class: 's3-season', tabindex: '-1' },
    h('div', { class: 's3-banner' },
      h('div', { class: 's3-wrap' },
        h('div', { class: 's3-heading' },
          h('p', { class: 's3-kicker' }, '키우기 시즌 3'),
          h('h1', null, '드래곤볼 모으기'),
          h('p', { class: 's3-date' }, '2027년 1월 1일 시작', h('i'), '1월 31일 0시 마감'),
          h('button', { class: 's3-help', type: 'button', onclick: () => guide.showModal(), 'aria-haspopup': 'dialog' },
            icon('book', { size: 18 }), '참여 방법', icon('chevron-right', { size: 16 }))),
        h('img', { class: 's3-chest', src: app.base + 's3/najeon.webp', width: '1260', height: '750',
          alt: '달빛 아래 자개 학 한 쌍이 새겨진 나전함' }))),
    h('section', { class: 's3-wrap s3-how', 'aria-labelledby': 's3-how-title' },
      h('div', { class: 's3-how-box' },
        h('h2', { id: 's3-how-title' }, '하는 법'),
        h('ol', null, ...[
          ['how-bow.svg', '!세배', '세배해요'],
          ['how-pouch.svg', '!복주머니', '복주머니를 열어요'],
          ['how-gold.svg', '!황금구매', '황금 복주머니를 사요'],
          ['pearl.svg', '!황금복주머니', '열어서 드래곤볼을 찾아요'],
        ].map(([art, cmd, say]) => h('li', null,
          h('img', { src: app.base + 's3/' + art, alt: '', width: '58', height: '50' }),
          h('div', null, h('code', null, cmd), h('p', null, say))))),
        h('p', { class: 's3-how-note' }, '모은 세뱃돈은 ', h('b', null, '!아이템'), '으로 봐요.', h('br', { class: 'br-s' }),
          '세뱃돈 100만 원이면 황금 복주머니를 살 수 있어요.'))),
    h('section', { class: 's3-wrap s3-arcade', 'aria-labelledby': 's3-game-title' },
      h('div', { class: 's3-tools' },
        h('div', { class: 's3-summary' }, h('h2', { id: 's3-game-title' }, '핀볼 룰렛', collected), state,
          h('p', { class: 's3-first' }, h('b', null, '1등'), '먼치킨 PRO 이용권 1달 + 300스푼')),
        machine.control),
      info, machine.cabinet),
    h('section', { class: 's3-wrap s3-lobby', 'aria-labelledby': 's3-title' },
      h('div', { class: 's3-tools' },
        h('div', { class: 's3-summary' },
          h('h2', { id: 's3-title' }, 'DJ 방 순위', count)),
        h('div', { class: 's3-find' }, h('label', null, icon('search'), input), order)),
      result, stage, cards, wishes.section),
    guide, machine.cinema, wishes.book);
  root.replaceChildren(...nightTop(app), panel, siteFoot(app));

  let lastStage;
  let board = null, failed = false, left = false, timer, busy = false;
  function render() {
    const query = input.value.trim().toLowerCase();
    const all = board?.rooms || [];
    collected.textContent = board ? '총 ' + amount(all.reduce((sum, r) => sum + Math.max(0, r.balls), 0)) + '개' : '';
    let rank = 0;
    // 공동 순위는 검색·정렬하기 전에 정해요.
    const rooms = all.map((r, i) => {
      if (!i || all[i - 1].balls !== r.balls) rank = i + 1;
      return { ...r, rank };
    }).filter(r => r.name.toLowerCase().includes(query));
    if (order.value === 'name') rooms.sort((a, b) => a.name.localeCompare(b.name, 'ko'));
    const ended = siteNow() >= Date.parse('2027-01-31T00:00:00+09:00');
    count.textContent = board ? amount(rooms.length) + '개 방' : '';
    state.textContent = failed ? '갱신 지연' : !board ? '' : board.final ? '최종 순위' : ended ? '마지막 판정 중' : '실시간';
    state.classList.toggle('active', !!board && !failed && !ended && !board.final);
    info.textContent = !board ? (failed ? '현황을 불러오지 못해 다시 시도하고 있어요.' : '참가한 방을 확인하고 있어요.')
      : !all.length ? '아직 참가한 방이 없어요.'
      : failed ? '마지막으로 확인한 수량을 보여 드려요.' : '';
    result.textContent = all.length && !rooms.length ? '일치하는 방이 없어요.' : '';
    // 검색 결과와 이름순은 같은 크기의 카드로 읽어요.
    const showStage = !query && order.value === 'rank' && rooms.some(r => r.balls > 0);
    stage.hidden = !showStage;
    const onStage = r => showStage && r.balls > 0 && r.rank <= 3;
    const leaders = showStage ? [1, 2, 3].map(rank => rooms.filter(r => onStage(r) && r.rank === rank)).filter(g => g.length) : [];
    // 수량만 바뀌면 왕관이나 단상의 등장 효과를 다시 시작하지 않아요.
    const key = JSON.stringify(leaders.map(group => group.map(r => [r.rank, r.name])));
    if (lastStage !== key) {
      stage.replaceChildren(...leaders.map(podiumStep));
      lastStage = key;
    } else {
      leaders.forEach(([r], i) => {
        const step = stage.children[i];
        step.querySelector('.s3-won strong').textContent = amount(r.balls);
      });
    }
    cards.replaceChildren(...rooms.filter(r => !onStage(r)).map(roomCard));
  }
  async function refresh() {
    if (left || busy || document.hidden || board?.final) return;
    if (siteNow() < Date.parse('2027-01-01T00:00:00+09:00')) {
      app.onLeave();
      renderSeason3(root, app);
      return;
    }
    clearTimeout(timer);
    busy = true;
    try {
      const next = await kiugiApi.season3();
      if (!Array.isArray(next.rooms) || !next.rooms.every(r => typeof r?.name === 'string' &&
          Number.isSafeInteger(r.balls) && r.slots === Math.max(0, r.balls))) throw Error();
      board = next;
      failed = false;
    } catch { failed = true; }
    busy = false;
    if (!left) {
      render();
      wishes.update(board, board?.final || siteNow() >= Date.parse('2027-01-31T00:00:00+09:00'));
      if (board && !failed) machine.update(board.rooms);
      if (!board?.final) timer = setTimeout(refresh, 10000);
    }
  }
  input.addEventListener('input', render);
  order.addEventListener('change', render);
  document.addEventListener('visibilitychange', refresh);
  app.onLeave = () => {
    left = true;
    clearTimeout(timer);
    machine.destroy();
    document.removeEventListener('visibilitychange', refresh);
  };
  void refresh();
}
