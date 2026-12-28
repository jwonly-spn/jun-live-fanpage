// 경품 추첨 없이 모든 방의 확정된 드래곤볼을 한 판에 보여 줘요.
import { h } from '../lib/dom.js';

const format = n => n.toLocaleString('ko-KR');
const palette = ['#49efce','#ffa249','#75c5ff','#fd7596','#bd93ff','#ffda61','#9edc62','#ec8bff','#77efff','#ff7053'];

export function pinball() {
  const canvas = h('canvas', { 'aria-hidden': 'true' });
  const select = h('select', { 'aria-label': 'DJ별 드래곤볼 강조' });
  const enlarge = h('button', { type: 'button', class: 's3-enlarge', 'aria-haspopup': 'dialog' }, '크게 보기');
  const control = h('div', { class: 's3-selector', hidden: true }, select, enlarge);
  const cinema = h('dialog', { class: 's3-cinema', 'aria-label': '핀볼 룰렛 크게 보기' });
  const desktop = matchMedia('(min-width:940px)');
  const returnPoint = document.createComment('핀볼판 위치');
  function restore() {
    if (cinema.open || !cinema.firstElementChild) return;
    returnPoint.replaceWith(cinema.firstElementChild);
    enlarge.textContent = '크게 보기';
    if (enlarge.isConnected && !control.hidden) enlarge.focus({ preventScroll:true });
  }
  function close() {
    if (cinema.open) cinema.close();
    restore();
  }
  cinema.addEventListener('close', restore);
  desktop.addEventListener('change', close);
  enlarge.addEventListener('click', () => {
    if (cinema.open) return close();
    const arcade = control.closest('.s3-arcade');
    arcade.before(returnPoint);
    cinema.append(arcade);
    enlarge.textContent = '닫기';
    cinema.showModal();
    enlarge.focus({ preventScroll:true });
  });
  const note = h('p', { class: 's3-pin-note', role: 'status' });
  const cabinet = h('div', { class: 's3-machine', hidden: true }, canvas, note);
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const colors = new Map();
  const placement = new Map();
  let rooms = [], frame = 0, lastKey, previous, hit = [], scene, start;
  const observer = new ResizeObserver(() => paint(false));
  observer.observe(canvas);
  const redraw = () => { lastKey = null; paint(false); };
  motion.addEventListener('change', redraw);
  function highlight() {
    if (!scene) return;
    const focus = rooms.find(r => r.id === select.value);
    note.textContent = focus ? focus.name + ' · 드래곤볼 ' + format(focus.balls) + '개'
      : !scene.total ? '첫 드래곤볼을 기다리고 있어요'
      : scene.scaled ? '구슬을 줄여 표시했어요. DJ별 수량은 목록에서 확인해요'
      : '구슬을 누르면 같은 DJ의 구슬이 빛나요';
    scene.highlight(focus);
    cancelAnimationFrame(frame);
    tick(performance.now());
  }
  function tick(time) {
    const active = scene.draw(time - start);
    hit = scene.hit;
    if (active) frame = requestAnimationFrame(tick);
  }
  select.addEventListener('change', highlight);
  canvas.addEventListener('click', e => {
    const box = canvas.getBoundingClientRect();
    const x = e.clientX - box.left, y = e.clientY - box.top;
    let closest, distance = Infinity;
    for (const dot of hit) {
      const d = Math.hypot(dot.x - x, dot.y - y);
      if (d < distance && d <= Math.max(dot.r + 3, 15)) { distance = d; closest = dot; }
    }
    select.value = closest && select.value !== closest.id ? closest.id : '';
    highlight();
  });
  function paint(animate) {
    const width = canvas.clientWidth;
    if (!width || !rooms.length) return;
    const key = JSON.stringify([width, canvas.clientHeight, rooms]);
    if (lastKey === key) return;
    lastKey = key;
    cancelAnimationFrame(frame);
    const current = new Map(rooms.map(r => [r.id, Math.max(0, r.balls)]));
    const total = Array.from(current.values()).reduce((a,b) => a+b, 0);
    scene = prepare(canvas, rooms, total, placement, previous, animate && !motion.matches);
    previous = current;
    start = performance.now();
    highlight();
  }
  return { cabinet, control, cinema,
    update(all) {
      const seen = new Map();
      const batch = all.map(({ name, balls }) => {
        const index = seen.get(name) || 0;
        seen.set(name, index + 1);
        const id = JSON.stringify([name, index]);
        if (!colors.has(id)) colors.set(id, palette[colors.size % palette.length]);
        return { id, name, balls, color:colors.get(id) };
      });
      if (JSON.stringify(rooms) === JSON.stringify(batch)) return;
      rooms = batch;
      const selected = select.value;
      const options = [...rooms].sort((a,b) => a.name.localeCompare(b.name,'ko'));
      select.replaceChildren(h('option', { value:'' }, '모든 DJ'),
        ...options.map(r => h('option', { value:r.id }, r.name + ' · ' + format(r.balls) + '개')));
      select.value = rooms.some(r => r.id === selected) ? selected : '';
      cabinet.hidden = control.hidden = !rooms.length;
      if (!rooms.length) {
        close();
        cancelAnimationFrame(frame);
        lastKey = null;
        previous = undefined;
        scene = null;
        placement.clear();
        hit = [];
      } else paint(true);
    },
    destroy() {
      desktop.removeEventListener('change', close);
      close();
      observer.disconnect();
      motion.removeEventListener('change', redraw);
      cancelAnimationFrame(frame);
    },
  };
}

function circle(ctx, x, y, r, fill) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
}

function shade(gradient, ...stops) {
  stops.forEach((color, i) => gradient.addColorStop(i / (stops.length - 1), color));
  return gradient;
}

function pearl(c, x, y, r, color) {
  circle(c, x, y + 1.2, r, '#041729');
  const g = c.createRadialGradient(x - r * .3, y - r * .38, 0, x, y, r);
  circle(c, x, y, r, shade(g, '#ffffff', color, color, '#203554', color));
  circle(c, x - r * .34, y - r * .43, r * .2, '#fff');
  circle(c, x + r * .32, y + r * .59, r * .11, '#fff9');
}

function bumper(c, x, y, r, tint) {
  c.save();
  c.translate(x, y);
  c.shadowColor = tint;
  c.shadowBlur = 12;
  circle(c, 0, 0, r, '#ffc75b');
  c.shadowBlur = 0;
  circle(c, 0, 0, r, shade(c.createLinearGradient(0,-r,0,r), '#fffaac','#d59536','#7f4321','#ffdb8b'));
  circle(c, 0, 0, r * .82, '#091b32');
  circle(c, 0, 0, r * .68, tint);
  circle(c, 0, 0, r * .56, '#0b3944');
  for (let i = 0; i < 8; i++) {
    c.rotate(Math.PI / 4);
    c.fillStyle = i % 2 ? '#ffe399' : '#fff4ce';
    c.beginPath();
    c.ellipse(0, r * .28, r * .08, r * .19, 0, 0, Math.PI * 2);
    c.fill();
  }
  circle(c, 0, 0, r * .13, tint);
  c.restore();
}

// 화면에서 섞는 순서는 추첨에 사용하지 않아요.
function scatter(index) {
  const x = Math.sin(index * 89.311 + 13.4) * 653.17;
  return x - Math.floor(x);
}

// 넓은 판은 둥근 금속 레일과 나전 무늬를 판 자체에 그려요.
function brass(c, x1, y1, x2, y2) {
  return shade(c.createLinearGradient(x1,y1,x2,y2),'#935428','#f3c377','#fff2b1','#d69d4f','#79421e');
}

function blossom(c, x, y, r, hue) {
  c.save();
  c.translate(x, y);
  const halo = c.createRadialGradient(0,0,r*.86,0,0,r*1.78);
  circle(c,0,0,r*1.78,shade(halo,hue+'88',hue+'21',hue+'00'));
  circle(c,0,4,r+1,'#031420');
  circle(c,0,0,r,brass(c,-r,-r,r,r));
  circle(c,0,0,r*.91,'#071b29');
  circle(c,0,0,r*.82,hue);
  circle(c,0,0,r*.76,'#0b2735');
  for (let i=0;i<12;i++) {
    c.rotate(Math.PI/6);
    circle(c,0,r*.87,r*.028,'#ffe9b3');
    c.beginPath();
    c.moveTo(0,r*.12);
    c.quadraticCurveTo(-r*.19,r*.43,0,r*(i%2?.68:.55));
    c.quadraticCurveTo(r*.19,r*.43,0,r*.12);
    c.fillStyle = i%2 ? shade(c.createLinearGradient(0,0,0,r*.65),hue,'#fffff1',hue) : '#eac285';
    c.fill();
  }
  circle(c,0,0,r*.28,'#edc170');
  pearl(c,0,0,r*.217,hue);
  c.restore();
}

function cabinetArt(c, w, h, floor, unit) {
  c.save();
  // 먹빛 산 능선과 물결을 구슬 너머에 두고, 양쪽 장식을 마주 보게 놓아요.
  for (let i=0;i<3;i++) {
    c.beginPath();
    for (let x=0;x<=w+5;x+=5) {
      const u = x/w;
      const v = Math.abs(u-.5)*2;
      const y = floor * (.98+i*.14 - .47*v + .08*Math.cos(25*u+i*2) + .05*Math.sin(u*61+i*3) + .024*scatter(x+i));
      c.lineTo(x,y);
    }
    c.strokeStyle = ['#75ddc943','#80bcab52','#ffdc8b60'][i];
    c.lineWidth=1.3;
    c.stroke();
    c.lineTo(w,h); c.lineTo(0,h);
    c.fillStyle=['#236c7266','#113a52ad','#081f34'][i];
    c.fill();
  }
  for (let i=0;i<100;i++) {
    const x = scatter(i+345)*w, y = scatter(i+78)*floor;
    circle(c,x,y,scatter(i)*1.35+.35,i%3?'#fff5bf80':'#fff0c240');
  }
  for (const flip of [false,true]) {
    c.save();
    if (flip) { c.translate(w,0); c.scale(-1,1); }
    c.scale(unit,unit);
    const bottom=floor/unit;
    const line = (path, color, width) => {
      c.strokeStyle=color; c.lineWidth=width; c.stroke(path);
    };
    const band = new Path2D('M-8 174 C48 154 6 58 158 -12');
    c.lineCap='round';
    line(band,'#05131e',29);
    line(band,brass(c,0,0,122,120),23);
    line(band,'#593524',13);
    line(band,'#0b5052',10);
    line(band,'#86f2d6',3);
    const inner = new Path2D('M6 204 C89 155 32 95 189 -4');
    line(inner,'#efcd82',2);
    line(new Path2D('M9 92 Q22 53 62 11'),'#fddea3',2);
    blossom(c,35,36,22,'#ffb175');
    const paddle = new Path2D();
    paddle.moveTo(41,bottom-100);
    paddle.quadraticCurveTo(77,bottom-49,149,bottom-33);
    line(paddle,'#061623',21);
    line(paddle,brass(c,56,bottom-36,127,bottom-103),18);
    line(paddle,'#693223',9);
    line(paddle,'#ed8056',6);
    line(paddle,'#ffe9a7',2);
    blossom(c,42,bottom-98,21,'#ffac78');
    for (let i=0;i<3;i++) {
      const arrow=new Path2D('M0 -6L7 0L0 6');
      c.save();
      c.translate(97+i*16,bottom-97+i*7); c.rotate(.39);
      line(arrow,i===0?'#ffc371':'#e9b979aa',2.5);
      c.restore();
    }
    c.restore();
  }
  c.restore();
}

// 떨어지는 구슬이 먼저 쌓인 구슬에 닿는 높이를 찾고, 옆으로 굴러갈 수 있는 자리를 골라요.
function settle(count,w,h,depth,maxR) {
  if (!count || count>3200) return null;
  const startR = Math.min(maxR,Math.sqrt((w-12)*depth/(4*count)));
  for (let r=startR;r>=2;r*=.955) {
    const dots=[], columns = Array.from({length:Math.ceil(w/(2*r))+1},()=>[]);
    let top = h;
    for (let n=0;n<count;n++) {
      const size = r*(.93+scatter(n+7)*.13);
      const left = size+4, span = w-left*2;
      const aim = left+span*scatter(n+97);
      let chosen;
      for (let i=0;i<29;i++) {
        const x=Math.max(left,Math.min(w-left,aim+(i-14)*r*.46));
        const col=Math.floor(x/(2*r));
        let y=h-size-4;
        for (let k=Math.max(0,col-2);k<=Math.min(columns.length-1,col+2);k++) {
          for (const dot of columns[k]) {
            const d=(size+dot.r)**2 - (x-dot.x)**2;
            if (d>0) y=Math.min(y,dot.y-Math.sqrt(d));
          }
        }
        const score=y-Math.abs(x-aim)*.15;
        if (!chosen || score>chosen.score) chosen={x,y,r:size,col,score};
      }
      columns[chosen.col].push(chosen);
      dots.push(chosen);
      top=Math.min(top,chosen.y-size);
      if (top < h-depth) break;
    }
    if (top>=h-depth && dots.length===count) return dots;
  }
  return null;
}

function prepare(canvas, rooms, total, placement, previous, animate) {
  const w = canvas.clientWidth, height = canvas.clientHeight;
  const dpr = Math.min(devicePixelRatio || 1, 2);
  const base = document.createElement('canvas');
  canvas.width = base.width = Math.round(w * dpr);
  canvas.height = base.height = Math.round(height * dpr);
  const ctx = canvas.getContext('2d'), c = base.getContext('2d');
  c.scale(dpr, dpr);
  const desktop = matchMedia('(min-width:940px)').matches;
  const mobile = w < 520;
  const floor = desktop ? height*.51 : mobile ? 134 : 167;
  const unit = Math.min(w/900,floor/258);
  const rows = desktop ? (floor > 214 ? 6 : 5) : 4;
  const dx = w / (Math.max(5, Math.floor(w / (desktop ? 84*unit : mobile ? 49 : 73))) * 2);
  const pad = desktop ? floor*.12 : 22;
  const gap = (floor-pad)/rows, peg = desktop ? 6*unit : mobile ? 3.4 : 4.8;
  const dy = row => pad + gap * row;
  const pins = [];
  if (desktop) {
    cabinetArt(c,w,height,floor,unit);
    const accent = (fraction,row,size,color) => pins.push({x:w*fraction,y:dy(row),r:size*unit,color});
    accent(.5,(rows-1)*.43,43,'#ffbe68');
    for (const side of [.219,.781]) accent(side,1,31,'#60efd4');
    for (const side of [.347,.653]) accent(side,(rows-1)*.8,24,'#ff92a0');
  } else {
    const metal = shade(c.createLinearGradient(0,0,0,height),'#fee098','#95612c','#eab568','#95612c');
    function rail(x, y, endX, endY, size) {
      c.lineCap = 'round';
      for (const [offset, stroke, weight] of [[2,'#041524',size+4],[0,metal,size],[-1,'#ffefab',size*.32]]) {
        c.beginPath();
        c.moveTo(x,y+offset);
        c.lineTo(endX,endY+offset);
        c.lineWidth = weight;
        c.strokeStyle = stroke;
        c.stroke();
      }
    }
    const glow = c.createRadialGradient(w/2,height,0,w/2,height,w*.6);
    c.fillStyle = shade(glow,'#2cc3a125','#47c2b526','#04364b00');
    c.fillRect(0,0,w,height);
    const bumpers = mobile ? [w/2] : [w*.23,w/2,w*.77];
    bumpers.forEach((x,i) => pins.push({x,y:dy(1),r:mobile?17:23,color:i===1||mobile?'#f78b70':'#52e8d2'}));
    for (const side of [1,-1]) {
      const edge = side === 1 ? 0 : w;
      const inset = Math.min(w*.087,84);
      rail(edge+side*6,11,edge+side*inset,dy(1)-9,8);
      rail(edge+side*6,dy(2),edge+side*inset,dy(3)+8,8);
      bumper(c,edge+side*dx*.8,dy(1)+10,mobile?12:17,'#ffd46e');
    }
  }
  const field = [];
  for (let row=0;row<rows;row++) {
    const y=dy(row);
    const gutter=desktop ? [164,124,97,106,143,166][row+(rows===5 && row>=3?1:0)]*unit : dx*1.7;
    for (let col=2+(row%2);col*dx<w-gutter;col+=2) {
      const x=col*dx;
      if (x<gutter || pins.some(b => Math.hypot(x-b.x,y-b.y)<b.r+(desktop?20*unit:8))) continue;
      field.push({x,y,r:peg});
      pearl(c,x,y,peg,'#ffd180');
    }
  }
  for (const p of pins) {
    (desktop ? blossom : bumper)(c,p.x,p.y,p.r,p.color);
    field.push(p);
  }
  const depth = height-floor;
  // 한 픽셀보다 작은 구슬까지 필요한 경우에는 화면 해상도 안에서 방별 비율을 유지해요.
  const limit = Math.floor((w-10)*depth / 5);
  const ratio = Math.min(1,limit/Math.max(1,total));
  const marbles = [];
  rooms.forEach((room,i) => {
    const count = Math.max(0, room.balls);
    const visible = Math.min(count, Math.max(1, Math.round(count * ratio)));
    const added = previous ? Math.max(0, count - (previous.get(room.id) || 0)) : 0;
    for (let n=0; n<visible; n++) {
      const key = room.id + ':' + n;
      marbles.push({room, key, order:placement.get(key) ?? limit + scatter(i*17033+n), fresh:n>=visible-added});
    }
  });
  marbles.sort((a,b) => a.order-b.order);
  placement.clear();
  marbles.forEach((marble,i) => placement.set(marble.key,i));
  const totalDrawn = marbles.length;
  let radius = mobile ? 9 : 13, cols;
  do {
    cols = Math.max(1, Math.floor((w-9)/(radius*2)-.5));
    if (Math.ceil(totalDrawn/cols)*radius*1.76+2*radius <= depth || radius<=1) break;
    radius -= .25;
  } while (true);
  const falling = [], hit = [];
  const stagger = (i,row) => (i-Math.floor(cols/2)+(row%2-.5)*.5)*radius*2;
  const positions = Array.from({length:cols},(_,i)=>i).sort((a,b)=>Math.abs(a-cols/2)-Math.abs(b-cols/2));
  const settled = desktop ? settle(totalDrawn,w,height,depth,Math.min(25,20*unit)) : null;
  const resting = [];
  marbles.forEach(({room,fresh}, j) => {
    const row = Math.floor(j/cols);
    const x = w/2 + stagger(positions[j%cols],row) + (cols%2 ? 0 : radius);
    const y = height - (row*1.76+1)*radius - 3;
    const end = {...(settled?.[j] || {x,y,r:radius}),id:room.id,color:room.color};

    const drop = animate && (previous ? fresh : j>=totalDrawn-12) && falling.length<24;
    if (!drop) { resting.push(end); return; }
    const center = Math.min(Math.floor(w/dx)-3,Math.max(3,Math.round(end.x/dx)));
    const path = [{x:center*dx,y:-end.r-1}];
    for (let k=0;k<rows;k++) {
      const offset = (center+k)%2 ? (scatter(j*rows+k)<.5 ? -1:1) : 0;
      const px = (center+offset)*dx;
      const contact = field.find(p => Math.hypot(px-p.x,dy(k)-p.y)<p.r+end.r);
      if (contact && contact.y-contact.r-end.r>path.at(-1).y+3) {
        path.push({x:contact.x,y:contact.y-contact.r-end.r});
      }
    }
    path.push({x:end.x,y:floor-end.r},end);
    falling.push({path,end,delay:falling.length*108});
  });
  let focus;
  function drawBall(context, dot) {
    const selected = focus && focus.id === dot.id;
    if (focus && !selected) context.globalAlpha=.18;
    if (selected && dot.r>3) circle(context,dot.x,dot.y,dot.r,'#fff8b0');
    pearl(context,dot.x,dot.y,Math.max(.8,dot.r-(selected ? 1.3 : .3)),dot.color);
    context.globalAlpha=1;
  }
  const board = document.createElement('canvas');
  board.width = base.width;
  board.height = base.height;
  const still = board.getContext('2d');
  return { hit, total, scaled:totalDrawn !== total, highlight(room) {
    focus = room;
    still.setTransform(1,0,0,1,0,0);
    still.clearRect(0,0,board.width,board.height);
    still.drawImage(base,0,0);
    still.scale(dpr,dpr);
    resting.forEach(dot=>drawBall(still,dot));
    hit.length = 0;
    for (const dot of resting) hit.push(dot);
  }, draw(elapsed) {
    hit.length = resting.length;
    ctx.setTransform(1,0,0,1,0,0);
    ctx.clearRect(0,0,canvas.width,canvas.height);
    ctx.drawImage(board,0,0);
    ctx.scale(dpr,dpr);
    let more = false;
    for (const {path,end,delay} of falling) {
      const t = (elapsed-delay)/198;
      if (t<0) { more=true; continue; }
      const k = Math.min(path.length-2,Math.floor(t)), u = Math.min(1,t-k);
      const a=path[k], b=path[k+1], x=a.x+(b.x-a.x)*u;
      const arc = k===0 || k===path.length-2 ? b.y-a.y : Math.min(64,gap*1.9);
      const y=a.y+(b.y-a.y)*u-arc*u*(1-u);
      if (u<1) {
        ctx.shadowBlur=14; ctx.shadowColor=end.color;
        more=true;
      }
      const dot = {...end,x,y};
      hit.push(dot);
      drawBall(ctx,dot);
      ctx.shadowBlur=0;
    }
    return more;
  }};
}
