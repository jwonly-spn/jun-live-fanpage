// 예고 탭은 게임 자료와 분리해요. 단서는 원하는 사람만 한 장씩 읽어요.
import { siteNow } from '../lib/clock.js';
import { kiugiApi } from '../api.js';
import { h } from '../lib/dom.js';
import { BRAND, nightTop, siteFoot, ilink } from './common.js';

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
      h('div', { class: 's3-story' }, intro, details),
      ilink(app.link({ name: 'home' }), { class: 's3-return' }, '시즌2 지도로 돌아가기')));
  root.replaceChildren(...nightTop(app), main, siteFoot(app));
}

function renderBoard(root, app) {
  document.title = '시즌3 현황 · ' + BRAND;
  const info = h('p', { class:'s3-report', role:'status' }, '참가한 방을 확인하고 있어요.');
  const rows = h('tbody');
  const table = h('table', {hidden:true, 'aria-label':'DJ별 드래곤볼과 추첨 칸'},
    h('thead',null,h('tr',null,...['DJ 방','드래곤볼','룰렛'].map(x=>h('th',{scope:'col'},x)))), rows);
  const input = h('input', {type:'search',placeholder:'DJ 이름으로 찾기','aria-label':'DJ 이름으로 찾기'});
  const panel = h('main',{id:'main',class:'s3-invite',tabindex:'-1'},
    h('section',{class:'s3-print s3-board'},
      h('p',{class:'s3-edition'},'키우기 시즌 3'),
      h('h1',null,'새해와 세뱃돈'),
      h('img',{src:app.base+'s3/najeon.webp',width:'300',height:'179',alt:'학 한 쌍이 새겨진 나전함'}),
      h('p',{class:'s3-rules'},'1월 31일 0시 마감 · 당일 저녁 발표'),
      h('p',{class:'s3-how'},'드래곤볼 한 개가 룰렛 한 칸이에요. 0개 이하인 방은 추첨에서 빠져요.'),
      input,info,table,ilink(app.link({name:'home'}),{class:'s3-return'},'시즌2 지도 보기')));
  root.replaceChildren(...nightTop(app), panel, siteFoot(app));
  let board=null,failed=false,left=false,timer,busy=false;
  function render(){
    const query=input.value.trim().toLowerCase();
    const rooms=(board?.rooms||[]).filter(r=>r.name.toLowerCase().includes(query));
    const span=board?.final?'최종 수량':siteNow()>=Date.parse('2027-01-31T00:00:00+09:00')?'마지막 판정 중':'현재 수량';
    info.textContent=failed ? (board?'새로 불러오지 못해 직전 수량을 보여 드려요.':'현황을 불러오지 못했어요. 잠시 뒤에 다시 확인해요.')
      : !board?'참가한 방을 확인하고 있어요.':rooms.length?span+' · '+rooms.length+'개 방':query?'일치하는 방이 없어요.':'아직 참가한 방이 없어요.';
    rows.replaceChildren(...rooms.map(r=>h('tr',null,h('th',{scope:'row'},r.name),
      h('td',null,r.balls.toLocaleString('ko-KR')+'개'),h('td',null,r.slots.toLocaleString('ko-KR')+'칸'))));
    table.hidden=!rooms.length;
  }
  async function refresh(){
    if(left||busy||document.hidden||board?.final)return;
    if(siteNow()<Date.parse('2027-01-01T00:00:00+09:00')){app.onLeave();renderSeason3(root,app);return;}
    clearTimeout(timer);busy=true;
    try{
      const next=await kiugiApi.season3();
      if(!Array.isArray(next.rooms)||!next.rooms.every(r=>typeof r?.name==='string'&&Number.isSafeInteger(r.balls)&&r.slots===Math.max(0,r.balls)))throw Error();
      board=next;failed=false;
    }catch{failed=true;}
    busy=false;
    if(!left){render();if(!board?.final)timer=setTimeout(refresh,10000);}
  }
  input.addEventListener('input',render);
  document.addEventListener('visibilitychange',refresh);
  app.onLeave=()=>{left=true;clearTimeout(timer);document.removeEventListener('visibilitychange',refresh);};
  void refresh();
}
