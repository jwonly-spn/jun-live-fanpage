import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import {season3 as serve, tick as sweep, admin} from '../supabase/functions/kiugi/season3-service.ts';
import { world, signed, body } from './kiugi-world.mjs';
import { realDb } from './season3-db.mjs';
import { START, DAY, END, fresh, register, play, advance, current, presence, standings, draw } from '../supabase/functions/kiugi/season3.ts';

const zero=()=>0, high=()=>0.9999, mid=()=>0.5, M=60000;
function setup(){
  const g=fresh();
  register(g,'a','먼치');register(g,'b','먼치둘');
  return g;
}
const chat=(g,text,rand=mid,id='a',user='u',dj=false,nickname='달빛먼치')=>play(g,id,{text,user,dj,nickname},rand);
const tick=(g,t)=>advance(g,t,mid);
const live=(g,id,until=END)=>presence(g,id,until,mid);
test('소원은 계정마다 시즌에 한 번, 남긴 방에만 일반 복주머니 5개',()=>{
  const g=setup();
  for(const text of ['!소원','!소원   ','!소원 \u200bㅤ⠀','!소원 \u202eabc']){
    assert.match(chat(g,text).text,/예\)/);
  }
  chat(g,'!소원 DJ',mid,'a','u',true);
  assert.deepEqual(standings(g).wishes,[]);
  chat(g,'!세배',zero);
  const w=g.rooms.a.people.u,before=w.bags;
  assert.match(chat(g,'!소원 부자되게 해주세요').text,/5개/);
  assert.equal(w.bags,before+5);assert.equal(w.gold.length,0);assert.equal(g.bows.u.count,1);
  tick(g,START+DAY);
  assert.match(chat(g,'!소원 다시',mid,'b').text,/이미/);
  assert.equal(g.rooms.b.people.u,undefined);
  chat(g,'!소원 <꿈> & 건강!',mid,'b','u2',false,'  눈꽃먼치\u202e ');
  assert.equal(g.rooms.b.people.u2.bags,5);
  tick(g,END);
  assert.match(chat(g,'!소원 마감',mid,'b','u3').text,/끝났/);
  assert.deepEqual(standings(g).wishes,[
    {text:'부자되게 해주세요',nickname:'달빛먼치',room:'먼치'},
    {text:'<꿈> & 건강!',nickname:'눈꽃먼치',room:'먼치둘'}
  ]);
});
test('세배는 기다림 없이 바로 이어지고, 한국 자정에 새로 세며 첫 회 황금은 없음',()=>{
  const g=setup();
  tick(g,START+DAY-M);
  chat(g,'!세배',zero);
  assert.deepEqual(g.rooms.a.people.u.gold,[]);
  assert.match(chat(g,'!세배',mid).text,/2\/50/);
  tick(g,START+DAY);
  chat(g,'!세배',zero,'b');
  assert.equal(g.bows.u.count,1);
  assert.equal(g.rooms.b.people.u.gold.length,0);
});
for(const hit of ['없음','마지막','두번째'])test('50번째까지 황금 중복 방지 · 당첨 '+hit,()=>{
  const g=setup();
  for(let i=1;i<=50;i++){
    tick(g,START+(i-1)*5*M);
    chat(g,'!세배',hit==='마지막'&&i===50||hit==='두번째'&&i===2?zero:mid,i===50?'b':'a');
    if(i===2&&hit==='두번째')chat(g,'!황금복주머니');
  }
  assert.equal(g.rooms.b.people.u.gold.length,hit==='두번째'?0:1);
  tick(g,g.at+5*M);
  assert.match(chat(g,'!세배').text,/50회/);
  assert.equal(g.bows.u.count,50);
});
test('수동 구매와 개봉, 부족하거나 잘못 쓴 수량은 그대로, 일반은 이틀 뒤 81개',()=>{
  const g=setup(); chat(g,'!세배',high);
  const w=g.rooms.a.people.u;
  assert.equal(w.bags,5);
  for(const n of ['0','-1','2.5','3 3','6','1e3','9007199254740992']) chat(g,'!복주머니 '+n);
  assert.equal(w.bags,5);
  chat(g,'!복주머니 3',high);assert.equal(w.money,3000000);assert.equal(w.bags,2);
  chat(g,'!황금구매 4');assert.equal(w.money,3000000);
  chat(g,'!황금구매');tick(g,START+M);chat(g,'!황금구매 2');
  assert.equal(w.money,0);assert.equal(w.gold.length,3);
  chat(g,'!황금복주머니 1');assert.deepEqual(w.gold,[START+DAY+M,START+DAY+M]);
  w.bags=100;w.money=3100000;
  tick(g,START+DAY);chat(g,'!아이템');assert.equal(w.gold.length,2);
  tick(g,g.at+M);chat(g,'!아이템');assert.equal(w.gold.length,0);
  tick(g,START+2*DAY);chat(g,'!아이템');chat(g,'!아이템');
  assert.equal(w.bags,81);assert.equal(w.money,3100000);
});
test('묶음도 구슬마다 다시 계산, 40개 차이가 39개로 줄 때 30%에서 25%',()=>{
  const g=setup();chat(g,'!아이템');g.rooms.b.balls=40;
  const w=g.rooms.a.people.u; w.gold=[START+1,START+1];
  assert.equal(chat(g,'!황금복주머니',()=>0.27).found,1);
  assert.match(chat(g,'!키우기').text,/1개/);
  assert.equal(g.rooms.a.balls,1);
});
test('1등 방과 차이가 없으면 황금 한 개에 드래곤볼 10%',()=>{
  const g=setup();chat(g,'!아이템');
  const w=g.rooms.a.people.u; w.gold=[START+1];
  assert.equal(chat(g,'!황금복주머니',()=>0.0999).found,1);
  w.gold=[START+1];g.rooms.b.balls=1;
  assert.equal(chat(g,'!황금복주머니',()=>0.1).found,0);
});
// a 방에 폭탄이 막 떨어진 때
function bombed(balls=10,until=END){
  const g=setup();live(g,'a',until);g.rooms.a.balls=balls;tick(g,g.at+30*M);
  assert.equal(current(g,'a').risk,10);
  return g;
}
const go=(g,rand=high)=>{chat(g,'!고');advance(g,current(g,'a').until,rand);};
test('고 할 때마다 10→20→…→100%, 첫 투표 2분·다음부터 1분, 새 폭탄은 다시 10%',()=>{
  const g=bombed(),r=g.rooms.a,ids=new Set();
  for(let i=1;i<=10;i++){
    const v=current(g,'a');
    assert.deepEqual([v.risk,v.round,v.saved,v.until-g.at],[i*10,1,i-1,i===1?2*M:M]);
    ids.add(v.id);
    chat(g,'!고');tick(g,v.until-1);assert.equal(current(g,'a').id,v.id);
    advance(g,v.until,()=>i<10?i/10:.9999);
    assert.equal(r.results.at(-1).id,v.id);assert.equal(r.results.at(-1).kind,i<10?0:1);
  }
  assert.equal(ids.size,10,'고마다 번호가 달라 결과가 겹치지 않는다');
  assert.equal(current(g,'a'),null);assert.equal(r.bombsToday,1);assert.equal(r.balls,8);
  tick(g,START+60*M-1);assert.equal(current(g,'a'),null);tick(g,START+60*M);
  assert.deepEqual([current(g,'a').risk,current(g,'a').round,r.savedBalls],[10,2,0]);
  chat(g,'!고');advance(g,g.at+2*M,()=>.0999);assert.equal(r.results.at(-1).kind,1);
});
test('고는 1개씩 쌓고 스톱은 쌓은 만큼 딱 한 번 받는다, 첫 스톱은 그대로',()=>{
  const g=bombed(),r=g.rooms.a;
  go(g);go(g);
  assert.equal(r.balls,10,'받기 전에는 방 구슬이 아니다');assert.equal(r.savedBalls,2);
  assert.match(chat(g,'!키우기').text,/받을 구슬은 2개/);
  assert.equal(r.notices.at(-1),'고 성공!\n드래곤볼 2개가 쌓였어요.\n한 번 더 !고 하면 터질 확률은 30%예요.\n!스톱 하면 2개를 받아요.');
  const id=current(g,'a').id;
  chat(g,'!스톱');tick(g,current(g,'a').until);
  assert.equal(r.balls,12);assert.equal(r.savedBalls,0);assert.equal(g.bombs.length,0);
  assert.deepEqual(r.results.at(-1),{id,kind:2,risk:30,round:1,saved:0,claimed:2,lost:0});
  assert.equal(r.notices.at(-1),'스톱!\n쌓아 둔 드래곤볼 2개를 받았어요.');
  tick(g,START+60*M);
  assert.equal(r.notices.at(-1),'폭탄이 떨어졌어요!\n2분 안에 !고 또는 !스톱으로 투표해요.\n!고 하면 드래곤볼이 1개 쌓여요.\n터질 확률은 10%예요.');
  chat(g,'!스톱');tick(g,g.at+2*M);
  assert.equal(r.balls,12);assert.equal(r.results.at(-1).claimed,0);assert.doesNotMatch(r.notices.at(-1),/0개|받았/);
});
test('터지면 쌓은 것 전부와 방 구슬 2개, 0 밑으로는 안 내려가고 마이너스 방은 그대로',()=>{
  for(const [balls,after] of [[10,8],[2,0],[1,0],[0,0],[-4,-4]])for(const k of [0,2]){
    const g=bombed(balls),r=g.rooms.a;chat(g,'!아이템');r.people.u.money=1000000;
    for(let i=0;i<k;i++)go(g);
    go(g,zero);
    assert.equal(r.balls,after);assert.equal(r.savedBalls,0);assert.equal(g.bombs.length,0);
    assert.deepEqual([r.results.at(-1).kind,r.results.at(-1).lost,r.results.at(-1).claimed],[1,k,0]);
    const drop=balls-after,lost=[k&&`쌓아 둔 드래곤볼 ${k}개`,drop&&`방 드래곤볼 ${drop}개`].filter(Boolean).join('와 ');
    assert.equal(r.notices.at(-1),'펑!\n폭탄이 터졌어요.'+(lost?`\n${lost}를 잃었어요.`:''));
    assert.equal(r.people.u.money,1000000,'세뱃돈은 줄지 않는다');
  }
});
test('표가 하나도 없으면 DJ를 기다리지 않고 바로 스톱, 쌓은 것은 받는다',()=>{
  for(const k of [0,2]){
    const g=bombed(3),r=g.rooms.a;for(let i=0;i<k;i++)go(g);
    tick(g,current(g,'a').until);
    assert.equal(current(g,'a'),null);assert.equal(g.bombs.length,0);assert.equal(r.balls,3+k);
    assert.equal(r.results.at(-1).kind,2);assert.doesNotMatch(r.notices.join(' '),/동점/);
  }
});
test('동점이면 DJ가 10초 안에 고르고, 안 고르면 스톱 · 같은 사람은 마지막 표 하나',()=>{
  for(const pick of ['!고','!스톱',null]){
    const g=bombed(),r=g.rooms.a;go(g);
    chat(g,'!스톱');chat(g,'!고');chat(g,'!고');chat(g,'!스톱',mid,'a','dj',true);
    assert.deepEqual([current(g,'a').go,current(g,'a').stop],[1,1]);
    tick(g,current(g,'a').until);
    const v=current(g,'a');assert.ok(v.tie);assert.equal(v.until,g.at+10000);
    assert.match(chat(g,'!고').text,/DJ의 결정/);
    if(pick)chat(g,pick,high,'a','dj',true);else tick(g,v.until);
    if(pick==='!고')assert.deepEqual([current(g,'a').risk,current(g,'a').tie,r.savedBalls],[30,false,2]);
    else {assert.equal(current(g,'a'),null);assert.equal(r.balls,11);}
  }
});
test('폭탄은 그 방에서만: 다른 방은 구슬·알림·폭탄이 하나도 바뀌지 않는다',()=>{
  const g=setup();live(g,'b',START+M);tick(g,START+M);g.rooms.b.balls=5;
  const before=JSON.stringify(g.rooms.b);
  live(g,'a');
  for(const end of ['!스톱','!고',null]){
    tick(g,g.at+g.rooms.a.bombLeft);go(g);go(g);
    if(end)chat(g,end);advance(g,current(g,'a').until,zero);
    assert.equal(g.bombs.length,0);
  }
  assert.equal(g.rooms.a.results.length,9);
  assert.equal(JSON.stringify(g.rooms.b),before);
  assert.doesNotMatch(g.rooms.a.notices.join(' '),/남은 폭탄|넘/);
  // 두 방이 함께 방송해도 저마다 자기 폭탄 하나씩
  const two=setup();live(two,'a');live(two,'b');tick(two,START+30*M);
  assert.deepEqual(two.bombs.map(b=>b.room),['a','b']);
  chat(two,'!고');const b=JSON.stringify(two.rooms.b),vote=JSON.stringify(current(two,'b'));
  chat(two,'!고',mid,'a','u2');assert.equal(JSON.stringify(two.rooms.b),b);assert.equal(JSON.stringify(current(two,'b')),vote);
  advance(two,START+32*M,zero);
  assert.equal(two.rooms.b.balls,0);assert.equal(two.rooms.b.results.at(-1).kind,2);assert.doesNotMatch(two.rooms.b.notices.join(' '),/펑|먼치 /);
});
test('방송 30분마다 한 번: 방송이 없던 시간은 빼고, 아무도 투표하지 않아도 몰리거나 빠지지 않는다',()=>{
  const g=setup(),r=g.rooms.a;
  live(g,'a',START+10*M);tick(g,START+60*M);assert.equal(r.bombLeft,20*M);
  live(g,'a');tick(g,START+80*M-1);assert.equal(g.serial,0);tick(g,START+80*M);assert.ok(current(g,'a'));
  const h=setup();live(h,'a');tick(h,START+DAY-1);
  assert.equal(h.serial,47);assert.equal(h.rooms.a.bombsToday,47);assert.equal(h.rooms.a.balls,0);
});
test('고가 이어지는 동안에도 30분은 흐르고, 시간이 되어도 겹쳐 열지 않고 끝난 뒤 하나만',()=>{
  const g=bombed(),r=g.rooms.a;
  for(let i=0;i<9;i++)go(g);
  assert.equal(g.at,START+40*M);assert.equal(r.bombLeft,20*M);
  tick(g,g.at+M);assert.equal(r.balls,19);tick(g,START+60*M);assert.equal(r.bombsToday,2);
  // 투표 중에 시간이 먼저 다 된 경우
  r.bombLeft=30000;go(g);
  assert.equal(r.bombLeft,0);assert.equal(g.bombs.length,1);assert.equal(r.bombsToday,2);assert.equal(current(g,'a').risk,20);
  chat(g,'!스톱');tick(g,current(g,'a').until);
  assert.equal(g.bombs.length,1);assert.deepEqual([current(g,'a').risk,r.bombsToday,r.bombLeft],[10,3,30*M]);
  tick(g,g.at+30*M-1);assert.equal(r.bombsToday,3);assert.equal(g.bombs.length,0);
  tick(g,g.at+1);assert.equal(r.bombsToday,4);
});
test('투표 중 자정이 지나도 판정은 한 번, 오늘 횟수는 다음 날 1번부터',()=>{
  const g=setup(),r=g.rooms.a;tick(g,START+DAY-31*M);live(g,'a');tick(g,START+DAY-M);
  chat(g,'!고');advance(g,START+DAY+M,high);assert.equal(r.savedBalls,1);assert.equal(current(g,'a').round,1);
  live(g,'a');tick(g,START+DAY+2*M);assert.equal(r.balls,1);assert.equal(r.results.length,2);
  assert.equal(r.bombDay,0);tick(g,START+DAY+29*M);assert.deepEqual([r.bombDay,r.bombsToday],[1,1]);
});
test('옛 대기 폭탄과 이동 중 폭탄은 열지 않고 없애고, 진행 중이던 옛 투표는 새 규칙으로 끝난다',()=>{
  const old=()=>{
    const g=setup(),r=g.rooms.a;Object.assign(r,{freshWins:2,excluded:false,balls:-3,bombsToday:5,savedBalls:1});
    const row={first:true,arrived:START};
    g.bombs=[{id:1,room:'a',risk:50,...row,vote:{round:5,risk:50,end:START+M,votes:{u:true},basis:{u:0},tie:false}},
      {id:2,room:'a',risk:15,...row},{id:3,room:'',from:'a',risk:25,...row},{id:4,room:'b',risk:15,...row}];
    g.serial=4;return g;
  };
  const g=old(),r=g.rooms.a;live(g,'a');
  assert.deepEqual(g.bombs.map(b=>b.id),[1]);
  advance(g,START+M,high);
  assert.deepEqual([current(g,'a').risk,current(g,'a').saved,current(g,'a').round],[60,2,5]);
  chat(g,'!스톱');tick(g,g.at+M);assert.equal(r.balls,-1);assert.equal(g.bombs.length,0);
  // 서버처럼 방 하나만 진행하면 다른 방 폭탄은 그 방 차례까지 그대로 둔다
  const one=old();one.only='a';tick(one,START+1);assert.deepEqual(one.bombs.map(b=>b.id),[1,4]);
  const off=old();advance(off,START+DAY,zero);assert.equal(off.rooms.a.balls,-3);assert.equal(off.bombs.length,0);
  const end=old();advance(end,END+DAY,high);assert.equal(end.bombs.length,0);assert.equal(end.rooms.a.balls,-1);
  // 옛날에 쌓아 두고 아직 받지 않은 구슬은 다음 폭탄에서 이어진다
  const kept=setup(),k=kept.rooms.a;k.savedBalls=2;live(kept,'a');tick(kept,START+30*M);
  assert.match(k.notices.at(-1),/\n이미 쌓인 드래곤볼은 2개예요\.$/);
  tick(kept,kept.at+2*M);assert.equal(k.balls,2);assert.equal(k.savedBalls,0);
});
test('방송이 꺼지면 고가 성공해도 바로 받고 끝, 시즌 끝에도 멈추지 않고 정리',()=>{
  const g=bombed(10,START+31*M);chat(g,'!고');advance(g,START+40*M,high);
  assert.equal(g.bombs.length,0);assert.equal(g.rooms.a.balls,11);assert.equal(g.rooms.a.savedBalls,0);
  const boom=bombed(10,START+31*M);chat(boom,'!고');advance(boom,START+40*M,zero);assert.equal(boom.rooms.a.balls,8);
  // 마감 1분 전에 떨어진 폭탄: 마감 뒤 한 번 판정하고 받고 끝난다
  const e=setup();tick(e,END-31*M);live(e,'a',END+DAY);tick(e,END-M);
  assert.equal(current(e,'a').risk,10);
  tick(e,END);assert.match(chat(e,'!세배').text,/끝났/);assert.equal(standings(e).final,false);assert.throws(()=>draw(e,zero));
  chat(e,'!고');advance(e,END+DAY,high);
  assert.equal(e.bombs.length,0);assert.equal(e.rooms.a.balls,1);assert.equal(e.rooms.a.bombsToday,1);
  assert.equal(e.rooms.a.notices.at(-1),'고 성공!\n쌓아 둔 드래곤볼 1개를 받았어요.');
  assert.deepEqual([e.rooms.a.results.at(-1).kind,e.rooms.a.results.at(-1).claimed],[0,1]);
  e.rooms.b.balls=-1;assert.deepEqual(standings(e).rooms.map(r=>r.slots),[1,0]);
  assert.equal(draw(e,high),'먼치');assert.equal(draw(e,()=>{throw Error('재추첨');}),'먼치');
  const empty=setup();tick(empty,END);assert.equal(draw(empty,zero),null);
});

const EVENT=n=>n.toString(16).padStart(64,'0');
const pg={skip:!process.env.PGLITE_ENTRY};
// 기기 이름이 곧 회원인 작은 세계
async function rooms(n,at=START){
  const d=await realDb();
  Object.assign(d.store,{memberDevices:async([device])=>[{device,member:device}],ipSalt:async()=>'salt'});
  let ev=1;
  const say=(dev,text,t,{user=10,dj=false,rand=mid,delivery}={})=>serve(d.store,dev,{event:EVENT(ev++),user,text,dj,nickname:'달빛먼치',...(dj?{name:'먼치'+dev}:{}),...(delivery?{delivery}:{})},t,rand);
  const pulse=(dev,t,rand=mid)=>serve(d.store,dev,{},t,rand);
  for(let i=1;i<=n;i++)await say(String(i),'!시즌3참가',at,{dj:true,user:7});
  return {...d,say,pulse};
}
// 방송 중: 25초마다 확인하며 from~to 진행
async function onAir(w,devs,from,to,rand=mid,see=()=>{}){
  for(let t=from;t<=to;t+=25000)for(const d of devs)see(d,await w.pulse(d,t,rand),t);
}

test('가상 PostgreSQL과 서명 요청 · 두 앱 동시 수신 및 재시도, 공개 현황에 지갑 없음',pg,async()=>{
  const d=await realDb();
  try{
    const w=world({now:START-1}),a=w.approve(),b=w.approve();
    for(const k of [a,b])w.store.members.set(k.id,{member:'same-member',program:'bot'});
    Object.assign(w.store,d.store);
    const send=(k,text,ev,dj=false,delivery)=>w.post(signed(k,{event:ev.repeat(64),name:dj?'먼치':'가짜방',nickname:'달빛먼치',text,dj,user:dj?7:10,delivery},{at:w.clock.now,action:'season3'})).then(body);
    assert.equal((await w.get('season3')).status,404);
    assert.equal((await send(a,'!시즌3참가','a',true)).status,409);w.clock.now++;
    assert.equal((await send(a,'!시즌3참가','b')).status,400);
    // 참가 전 명령도 두 앱에 한 번만 답한다
    const early=await Promise.all([send(a,'!세배','9'),send(b,'!세배','9')]);
    assert.equal(early.filter(r=>r.json.duplicate).length,1);assert.equal(early.filter(r=>r.json.answer).length,1);
    assert.equal((await send(a,'!시즌3참가','c',true)).status,200);
    const pair=await Promise.all([send(a,'!세배','d'),send(b,'!세배','d')]);
    assert.equal(pair.filter(r=>r.json.duplicate).length,1);assert.equal(pair.filter(r=>r.json.answer).length,1);
    w.clock.now+=5*M;
    assert.deepEqual((await send(b,'!세배','d')).json,{duplicate:true});
    const bagsNow=async()=>(await d.rows('select bags from public.kg_s3_wallet'))[0].bags;
    const bags=await bagsNow();
    const opened=await Promise.all([send(a,'!복주머니 1','e'),send(b,'!복주머니 1','e')]);
    assert.equal(opened.filter(r=>r.json.duplicate).length,1);assert.equal(await bagsNow(),bags-1);
    w.clock.now+=3000;
    assert.deepEqual((await body(await w.get('season3'))).json,{final:false,wishes:[],rooms:[{name:'먼치',balls:0,slots:0}]});
    const delivery=crypto.randomUUID();
    const lost=await send(a,'!세배','f',false,delivery);
    assert.ok(lost.json.answer);
    assert.deepEqual((await send(a,'!세배','f',false,delivery)).json,lost.json);
    assert.deepEqual((await send(b,'!세배','f',false,delivery)).json,{duplicate:true});
    assert.deepEqual((await send(a,'!세배','f',false,crypto.randomUUID())).json,{duplicate:true});
    const before=await bagsNow();
    const wishes=await Promise.all([send(a,'!소원 부자되게 해주세요','1'),send(b,'!소원 두 번째','2')]);
    assert.equal(wishes.filter(r=>r.json.answer.text.includes('5개')).length,1);
    assert.equal(wishes.filter(r=>r.json.answer.text.includes('이미')).length,1);
    assert.equal(await bagsNow(),before+5);
    w.clock.now+=3000;
    const posted=(await body(await w.get('season3'))).json.wishes;
    assert.equal(posted.length,1);
    assert.deepEqual(posted[0],{text:posted[0].text,nickname:'달빛먼치',room:'먼치'});
    // 운영자: 키가 없거나 틀리면 아무것도 보여 주지 않는다
    w.store.adminHash=async()=>createHash('sha256').update('k'.repeat(40)).digest('hex');
    const ask=(key,b)=>w.handle(new Request('https://x.supabase.co/functions/v1/kiugi/season3-admin',{method:'POST',headers:{'x-junlive-admin':key},body:JSON.stringify(b)})).then(body);
    assert.equal((await ask('',{action:'view'})).status,403);
    assert.equal((await ask('x'.repeat(40),{action:'view'})).status,403);
    const seen=await ask('k'.repeat(40),{action:'view'});
    assert.equal(seen.status,200);assert.equal(seen.json.rooms[0].people,1);
  }finally{await d.db.close()}
});

test('여러 방이 동시에 해도 서로 막지 않고, 한 청취자가 두 방에서 동시에 세배하면 횟수를 차례로 센다',pg,async()=>{
  const w=await rooms(8);
  try{
    const devs=['1','2','3','4','5','6','7','8'];
    const all=await Promise.all(devs.flatMap(dev=>Array.from({length:6},(_,i)=>w.say(dev,'!세배',START+1000,{user:100*dev+i}))));
    assert.ok(all.every(r=>/1\/50회/.test(r.answer.text)));
    assert.equal((await w.rows('select count(*)::int as n from public.kg_s3_wallet'))[0].n,48);
    const same=await Promise.all(['1','2'].map(dev=>w.say(dev,'!세배',START+2000,{user:9999})));
    assert.deepEqual(same.map(r=>r.answer.text.match(/(\d+)\/50회/)[1]).sort(),['1','2']);
    const wish=await Promise.all(['3','4'].map(dev=>w.say(dev,'!소원 건강',START+2000,{user:9999})));
    assert.equal(wish.filter(r=>/5개/.test(r.answer.text)).length,1);
    await assert.rejects(serve(w.store,'새방',{event:EVENT(99999),user:7,text:'!시즌3참가',dj:true,name:'먼치1'},START+3000,mid),/이미 참가한 이름/);
  }finally{await w.db.close()}
});

test('폭탄 고스톱이 저장을 거쳐도 그 방에서만 이어지고, 다른 방 줄은 그대로',pg,async()=>{
  const w=await rooms(2);
  try{
    const room=async n=>(await w.rows('select * from public.kg_s3_room where name=$1',['먼치'+n]))[0];
    await w.db.exec("update public.kg_s3_room set balls=5");
    const other=JSON.stringify(await room(2)),notes=[],results=[];let last;
    const see=(d,r)=>{last=r;notes.push(...r.notices);results.push(...r.results);};
    await onAir(w,['1'],START,START+30*M+20000,mid,see);
    assert.equal(last.solo,true);assert.equal(last.bombs,1);assert.deepEqual([last.vote.risk,last.vote.round,last.vote.saved],[10,1,0]);
    assert.equal((await w.say('1','!고',last.at+1000,{user:5})).vote.go,1);
    await onAir(w,['1'],last.at+20000,last.vote.until+20000,high,see);
    assert.deepEqual([last.vote.risk,last.vote.saved,last.saved,last.balls,last.wait],[20,1,1,5,1000]);
    await w.say('1','!고',last.at+1000,{user:1});
    await onAir(w,['1'],last.at+20000,last.vote.until+20000,high,see);
    await w.say('1','!스톱',last.at+1000,{user:1});
    await onAir(w,['1'],last.at+20000,last.vote.until+20000,high,see);
    assert.deepEqual([last.vote,last.saved,last.balls,last.bombs],[null,0,7,1]);
    assert.ok(last.left>20*M);assert.equal(last.wait,10000);
    assert.deepEqual(results.map(r=>[r.kind,r.risk,r.saved,r.claimed]),[[0,10,1,0],[0,20,2,0],[2,30,0,2]]);
    assert.equal(new Set(results.map(r=>r.id)).size,3);assert.ok(results.every(r=>Number.isSafeInteger(r.id)));
    assert.equal(notes.length,4);
    assert.deepEqual(await w.rows('select * from public.kg_s3_bomb'),[]);assert.deepEqual(await w.rows('select * from public.kg_s3_notice'),[]);
    assert.equal(JSON.stringify(await room(2)),other);
  }finally{await w.db.close()}
});

test('배포 전 저장된 줄: 대기·이동 중 폭탄은 사라지고 진행 중 투표는 새 규칙으로 끝난다',pg,async()=>{
  const w=await rooms(3);
  try{
    const ids=Object.fromEntries((await w.rows('select id,name from public.kg_s3_room')).map(r=>[r.name.at(-1),r.id]));
    await w.db.exec("update public.kg_s3_room set balls=-4, basis='{\"u\":1}', state=jsonb_set(state #- '{play,savedBalls}','{play,freshWins}','3')");
    const bomb=(id,room,from,vote)=>w.db.query('insert into public.kg_s3_bomb(id,room,from_room,risk,first,arrived,vote) values($1,$2,$3,15,false,$4,$5)',[id,room,from,START,vote]);
    await bomb(1,ids[1],ids[2],{round:2,risk:35,end:START+60000,votes:{x:true},tie:false});
    await bomb(2,ids[1],ids[3],null);await bomb(3,null,ids[2],null);await bomb(4,ids[3],null,null);
    const r=await w.pulse('1',START+30000);
    assert.deepEqual([r.vote.risk,r.vote.go,r.balls,r.saved],[35,1,-4,0]);
    const left=async()=>(await w.rows('select id from public.kg_s3_bomb order by id')).map(b=>Number(b.id));
    assert.deepEqual(await left(),[1,3,4]);
    await sweep(w.store,START+61000,zero);assert.deepEqual(await left(),[],'보낸 방·받은 방이 물어 오지 않아도 밀린 방송 시간을 진행할 때 없어진다');
    assert.equal((await w.pulse('3',START+70000)).vote,null);
    assert.deepEqual((await w.rows('select balls from public.kg_s3_room')).map(r=>r.balls),[-4,-4,-4]);
  }finally{await w.db.close()}
});

test('터질지는 한 번만 뽑고, 방송이 꺼지면 고 성공분을 바로 받는다',pg,async()=>{
  const w=await rooms(2);
  try{
    await onAir(w,['1','2'],START,START+30*M+20000);
    for(const dev of ['1','2'])await w.say(dev,'!고',START+31*M,{user:Number(dev)});
    let draws=0;
    await w.pulse('1',START+31*M+25000);await w.pulse('1',START+31*M+50000);
    await w.pulse('1',START+32*M+10000,()=>{draws++;return .5;});
    assert.equal(draws,1);
    // 2번 방은 더 묻지 않았다
    await sweep(w.store,START+32*M+20000,high);
    const rows=await w.rows('select balls,state from public.kg_s3_room order by name');
    assert.deepEqual(rows.map(r=>[r.balls,r.state.savedBalls]),[[0,1],[1,0]]);
    assert.equal((await w.rows('select id from public.kg_s3_bomb')).length,1);
  }finally{await w.db.close()}
});

test('방송이 모두 꺼져도 마감과 마지막 판정이 끝나고, 운영자 조정·미리보기·추첨은 한 번만',pg,async()=>{
  const w=await rooms(3,END-3*60*M);
  try{
    const from=END-3*60*M;
    await w.say('1','!세배',from+1000,{user:1,rand:zero});
    await onAir(w,['1'],from,from+30*M+10000);
    await w.say('1','!스톱',from+31*M,{user:1});
    await sweep(w.store,from+33*M,high);
    // 마감 1분 전에 폭탄이 떨어지고 5초 전에 방송을 끔: 투표 중인 채로 마감
    await onAir(w,['2'],END-31*M,END-5000);
    assert.equal((await w.store.s3Board(END+1000,END)).final,false);
    const ask=(b,t,rand=zero)=>admin(w.store,b,t,rand);
    let v=await ask({action:'view'},END+1000);
    assert.equal(v.final,false);assert.equal(v.bombs,1);
    await assert.rejects(ask({action:'draw'},END+1000),/마지막 폭탄 판정/);
    v=await ask({action:'view'},END+3*M);
    assert.equal(v.final,true);assert.equal(v.bombs,0);
    await assert.rejects(ask({action:'draw'},END+3*M),/구슬이 1개 이상/);
    const [a,b]=v.rooms;
    await assert.rejects(ask({action:'adjust',room:a.id,before:a.balls,after:3,note:' '},END+4*M),/까닭/);
    await ask({action:'adjust',room:a.id,before:a.balls,after:3,note:'누락 보정'},END+4*M);
    await assert.rejects(ask({action:'adjust',room:a.id,before:a.balls,after:4,note:'옛 화면'},END+4*M),/바뀌었어요/);
    v=await ask({action:'adjust',room:b.id,before:b.balls,after:1,note:'누락 보정'},END+4*M);
    assert.equal(v.adjusts.length,2);
    const pre=await ask({action:'preview'},END+5*M,high);
    assert.equal(pre.preview,true);assert.equal(pre.winner,b.name);
    assert.equal((await w.store.s3Admin()).winner,null);
    const two=await Promise.allSettled([ask({action:'draw'},END+6*M),ask({action:'draw'},END+6*M,high)]);
    assert.equal(two.filter(r=>r.status==='fulfilled').length,1);
    const won=two.find(r=>r.status==='fulfilled').value.winner;
    assert.equal((await w.store.s3Admin()).winner,won);
    await assert.rejects(ask({action:'draw'},END+7*M),new RegExp('이미 추첨했어요. 우승은 '+won));
    await assert.rejects(ask({action:'adjust',room:a.id,before:3,after:9,note:'늦음'},END+7*M),/추첨이 끝나서/);
    await sweep(w.store,END+DAY,high,true);
    assert.equal((await w.store.s3Admin()).winner,won);
  }finally{await w.db.close()}
});

test('앱 홈 순위: 키우기.com과 같이 구슬 수가 같으면 같은 순위, 바로 위 순위까지 모자란 구슬',async()=>{
  const {place}=await import('../supabase/functions/kiugi/season3-service.ts');
  const rooms=[['a',17],['b',17],['c',15],['me',99],['d',12],['e',-3]].map(([id,balls])=>({id,balls}));
  assert.deepEqual(place(rooms,'me',12),{rank:4,up:{rank:3,balls:3}});
  assert.deepEqual(place(rooms,'me',15),{rank:3,up:{rank:1,balls:2}});
  assert.deepEqual(place(rooms,'me',17),{rank:1,up:null});
  assert.deepEqual(place(rooms,'me',-4),{rank:6,up:{rank:5,balls:1}});
  assert.deepEqual(place([],'me',0),{rank:1,up:null});
});

test('소원 글과 닉네임은 2월 1일 0시에 지우고 다른 기록은 그대로',pg,async()=>{
  const {realDb}=await import('./season3-db.mjs');
  const {db,store,rows}=await realDb(),wipe=Date.parse('2027-02-01T00:00:00+09:00'),end=Date.parse('2027-01-31T00:00:00+09:00');
  const id='a'.repeat(64);
  await db.query("insert into public.kg_s3_room(id,name,balls,at,state) values($1,'먼치',7,0,'{}')",[id]);
  await db.query("insert into public.kg_s3_wallet(room,user_id,day,bags,money) values($1,'u',1,5,300)",[id]);
  await db.query("insert into public.kg_s3_user(user_id,wished) values('u',true)");
  await db.query("insert into public.kg_s3_adjust(room,before,after,note,at) values($1,6,7,'시험',0)",[id]);
  await db.query("insert into public.kg_s3_wish(text,nickname,room,at) values('부자되게 해주세요','눈꽃먼치','먼치',0)");
  const others=async()=>JSON.stringify(await Promise.all(['room','wallet','user','adjust','bomb','notice','receipt'].map(t=>rows('select * from public.kg_s3_'+t))));
  const before=await others(),wishes=async()=>(await rows('select * from public.kg_s3_wish')).length;
  assert.equal(await store.s3Claim(wipe-20000),true);
  assert.equal(await wishes(),1,'0시 전에는 남아 있어요');
  assert.equal((await store.s3Board(wipe-1,end)).wishes.length,1);
  assert.deepEqual((await store.s3Board(wipe,end)).wishes,[],'0시부터 화면에 없어요');
  assert.equal(await store.s3Claim(wipe),true);
  assert.equal(await wishes(),0);
  assert.equal(await others(),before);
  assert.equal((await store.s3Board(wipe,end)).rooms[0].balls,7);
});

test('청취자별 가진 것: 자기 방 것만 물은 차례로 읽고, 아무것도 저장하지 않는다',pg,async()=>{
  const d=await realDb();
  Object.assign(d.store,{memberDevices:async l=>l.map(device=>({device,member:'회원-'+device})),ipSalt:async()=>'소금'});
  let ev=1;const say=(dev,text,t,{user=10,dj=false}={})=>serve(d.store,dev,{event:(ev++).toString(16).padStart(64,'0'),user,text,dj,...(dj?{name:'먼치'+dev}:{})},t,high);
  const ask=(dev,users,t)=>serve(d.store,dev,{users},t,high);
  assert.deepEqual(await ask('1',[10],START),{joined:false});
  await say('1','!시즌3참가',START,{dj:true});await say('2','!시즌3참가',START,{dj:true});
  await say('1','!세배',START+1000);await say('1','!복주머니 3',START+2000);await say('1','!황금구매 1',START+3000);
  const dump=async()=>JSON.stringify([await d.rows('select * from kg_s3_room order by id'),await d.rows('select * from kg_s3_wallet'),await d.rows('select * from kg_s3_receipt'),await d.rows('select * from kg_s3_user')]);
  const before=await dump();
  assert.deepEqual(await ask('1',[99,10],START+4000),{joined:true,wallets:[null,[2,1,2000000,0]]});
  assert.deepEqual((await ask('2',[10],START+4000)).wallets,[null],'다른 방 것은 보이지 않는다');
  // 하루 지난 황금은 사라지고, 끝난 뒤에는 마지막 날 수에서 멈춘다
  assert.equal((await ask('1',[10],START+DAY+3000)).wallets[0][1],0);
  assert.deepEqual((await ask('1',[10],END+DAY-1)).wallets,(await ask('1',[10],END-1)).wallets);
  assert.equal(await dump(),before);
  for(const users of [[],'10',null,[0],[-1],[1.5],['10'],Array(151).fill(10)])await assert.rejects(ask('1',users,START+4000),e=>e.status===400);
  await assert.rejects(serve({...d.store,memberDevices:async()=>[]},'1',{users:[10]},START+4000,high),/회원 연결/);
});

test('청취자마다 모은 드래곤볼: !아이템에 나오고, 방 구슬이 줄거나 다른 사람이 찾아도 그대로',()=>{
  const g=setup();chat(g,'!아이템');chat(g,'!아이템',mid,'a','v');
  const r=g.rooms.a,gold=(user,n)=>{r.people[user].gold=Array(n).fill(g.at+DAY);};
  assert.match(chat(g,'!아이템').text,/\n내가 모은 드래곤볼 0개\n/);
  gold('u',3);chat(g,'!황금복주머니 2',zero);chat(g,'!황금복주머니',high);
  gold('v',1);chat(g,'!황금복주머니',zero,'a','v');
  gold('u',1);chat(g,'!황금복주머니',zero);
  assert.equal(r.balls,4);
  assert.match(chat(g,'!아이템').text,/드래곤볼 3개\n/);assert.match(chat(g,'!아이템',mid,'a','v').text,/드래곤볼 1개\n/);
  assert.match(chat(g,'!아이템',mid,'b').text,/드래곤볼 0개\n/,'방마다 따로 센다');
  live(g,'a');tick(g,g.at+30*M);chat(g,'!고');advance(g,g.at+2*M,zero);
  assert.equal(r.balls,2);assert.match(chat(g,'!아이템').text,/드래곤볼 3개\n/);
});

test('모은 드래곤볼은 저장했다 읽어도 남고, 같은 채팅이 두 번 와도 한 번만 센다',pg,async()=>{
  const d=await realDb();
  Object.assign(d.store,{memberDevices:async l=>l.map(device=>({device,member:'회원-'+device})),ipSalt:async()=>'소금'});
  const id=n=>n.toString(16).padStart(64,'0');
  const say=(n,text,t,rand=high,dj=false)=>serve(d.store,'1',{event:id(n),user:10,text,dj,...(dj?{name:'먼치'}:{})},t,rand);
  await say(1,'!시즌3참가',START,high,true);await say(2,'!세배',START+1000);await say(3,'!복주머니',START+2000);await say(4,'!황금구매 2',START+3000);
  assert.equal((await say(5,'!황금복주머니',START+4000,zero)).answer.found,2);
  assert.equal((await say(5,'!황금복주머니',START+4500,zero)).duplicate,true);
  assert.match((await say(6,'!아이템',START+5000)).answer.text,/드래곤볼 2개\n/);
  await serve(d.store,'1',{},START+6000,high);
  assert.equal((await serve(d.store,'1',{users:[10]},START+7000,high)).wallets[0][3],2);
  // 이 수가 없던 때 저장한 방도 0개로 읽는다
  await d.rows("update kg_s3_room set state = state #- '{play,finds}' returning id");
  assert.equal((await serve(d.store,'1',{users:[10]},START+8000,high)).wallets[0][3],0);
});

// 2027-01-01 지원 님 "줄바꿈 하랬지": 채팅 답은 한 줄에 한 가지예요. 새 글을 더해도 여기서 걸려요.
// (throw v.fail 은 운영자 화면과 기록에만 나오는 글이라 빼요.)
test('채팅 답과 알림은 한 줄에 한 문장이다',async()=>{
  for(const f of ['season3.ts','season3-service.ts']){
    const src=readFileSync(new URL('../supabase/functions/kiugi/'+f,import.meta.url),'utf8').split(/\r?\n/).filter(l=>!/^\s*\/\//.test(l)&&!/throw v\.fail/.test(l)&&/[가-힣]/.test(l)).join('\n');
    assert.deepEqual(src.match(/[^\n]*[가-힣%}][.!?] +[^\s}:?)=&|][^\n]*/g)||[],[],f);
  }
});

test('세배 → 복주머니 → 아이템 → 황금구매 답 끝에 다음 명령을 알려 주고, 다른 답에는 붙이지 않는다',()=>{
  const g=setup(),last=t=>chat(g,t).text.split('\n').at(-1);
  assert.equal(last('!세배'),'이제 !복주머니를 쳐 보세요.');
  assert.equal(last('!복주머니'),'!아이템으로 얼마 있는지 볼 수 있어요.');
  assert.match(chat(g,'!아이템').text,/\n100만 원이 있으면 !황금구매로 황금 복주머니를 살 수 있어요\.$/);
  g.rooms.a.people.u.money=2000000;
  assert.equal(last('!황금구매 2'),'!황금복주머니로 열 수 있어요.');
  // 살 돈이나 열 것이 없는 답 · 오늘 다 한 답 · 황금 결과 · 키우기는 그대로다
  assert.equal(chat(g,'!황금구매').text,'세뱃돈이 부족해요.\n황금 한 개에 100만 원이에요.');
  assert.match(last('!복주머니'),/지금 열 수 있는 일반 복주머니는 0개예요\.$/);
  g.bows.u.count=50;
  assert.equal(chat(g,'!세배').text,'오늘 세배 50회를 모두 마쳤어요.');
  assert.equal(last('!황금복주머니'),'이번에는 드래곤볼이 없어요.');
  assert.equal(last('!키우기'),'다른 방 현황은 키우기.com에서 볼 수 있어요.');
});
