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
function drop(g,room='a',wait=0,risk=10){
  g.rooms[room].bombLeft=wait;
  g.bombs.push({id:++g.serial,arrived:g.at,room,risk,first:risk===10});
  tick(g,g.at);
}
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
test('방별 30분, 새 폭탄 고 성공 때 10·35·60·70%와 스톱 초기화',()=>{
  const g=setup();
  tick(g,START+DAY);
  assert.equal(g.serial,0);
  const from=g.at;
  live(g,'a');
  for(const [i,risk] of [10,35,60,70,50,50].entries()){
    const at=from+(i+1)*30*M;
    tick(g,at-1);assert.equal(current(g,'a'),null);
    tick(g,at);live(g,'a');
    assert.equal(current(g,'a').risk,risk);
    chat(g,i===4?'!스톱':'!고');chat(g,i===4?'!스톱':'!고');
    advance(g,at+2*M,high);
    assert.equal(current(g,'a'),null);
  }
  assert.equal(g.serial,6);
  assert.equal(g.rooms.a.freshWins,1);
  assert.equal(g.bombs.length,5);
  assert.ok(g.bombs.every(b=>!b.first&&b.risk===15));
});
test('5번째부터 방마다 성공할 때 한 개씩 쌓고 스톱으로 딱 한 번 받음 · 스톱은 방 구슬 1개만 잃고 세뱃돈은 그대로',()=>{
  const g=setup();live(g,'a');
  chat(g,'!아이템');const r=g.rooms.a,w=r.people.u;
  r.balls=10;
  for(let i=1;i<=7;i++){
    tick(g,START+i*30*M);live(g,'a');
    const v=current(g,'a');
    assert.equal(v.round,i);
    assert.equal(v.risk,[10,35,60,70,50,50,50][i-1]);
    assert.equal(v.saved,Math.max(0,i-5));
    if(i===5)w.money=1000000;
    if(i===7)assert.match(chat(g,'!키우기').text,/받을 구슬은 2개/);
    chat(g,'!고');chat(g,i===7?'!스톱':'!고');
    advance(g,g.at+2*M,i<=4?high:mid);
    assert.equal(r.savedBalls,i<5||i===7?0:i-4);
    assert.equal(r.balls,i===7?11:10);
    assert.equal(standings(g).rooms[0].slots,i===7?11:10);
  }
  assert.equal(r.results.at(-1).claimed,2);
  assert.equal(r.results.at(-1).saved,0);
  assert.equal(w.money,1000000);
  assert.equal(g.rooms.b.bombsToday,0);
  tick(g,START+240*M);chat(g,'!스톱');tick(g,g.at+2*M);
  assert.equal(r.balls,10);assert.equal(w.money,1000000);
  assert.equal(r.results.at(-1).claimed,0);
});
test('세 번째 고가 터지면 쌓은 두 개 전부 소멸, 방 구슬 10→8, 세뱃돈은 그대로',()=>{
  const g=setup();live(g,'a');
  const r=g.rooms.a;r.balls=10;r.bombsToday=4;
  chat(g,'!아이템');chat(g,'!아이템',mid,'a','away');
  r.people.u.money=1000000;r.people.away.money=500000;
  for(let i=1;i<=3;i++){
    tick(g,START+i*30*M);
    assert.equal(current(g,'a').risk,50);
    chat(g,'!고');advance(g,g.at+2*M,i===3?()=>.499999:mid);
  }
  assert.equal(r.savedBalls,0);assert.equal(r.balls,8);
  assert.equal(r.results.at(-1).lost,2);
  assert.equal(r.people.u.money,1000000);
  assert.equal(r.people.away.money,500000);
  tick(g,START+120*M);chat(g,'!스톱');tick(g,g.at+2*M);
  assert.equal(r.balls,7);assert.equal(r.results.at(-1).claimed,0);
});
test('받은 폭탄도 오늘 다섯 번째면 50%, 다음 방으로는 원래 15→25% 순서가 이어짐',()=>{
  const g=setup();live(g,'a');g.rooms.a.bombsToday=4;
  drop(g,'a',0,15);
  assert.equal(current(g,'a').risk,50);
  chat(g,'!고');tick(g,g.at+2*M+1000);
  assert.equal(g.rooms.a.savedBalls,1);
  assert.equal(g.bombs[0].risk,25);
  live(g,'a',g.at);live(g,'b');tick(g,g.at+30*M);
  assert.equal(current(g,'b').risk,25);
  assert.equal(current(g,'b').round,1);
  assert.equal(current(g,'b').saved,0);
});
test('투표 중 자정과 앱 재접속에도 판정은 한 번, 다음 날 1회부터 다시 계산',()=>{
  const g=setup();tick(g,START+DAY-M);live(g,'a');
  const r=g.rooms.a;r.bombsToday=4;drop(g);
  chat(g,'!고');tick(g,START+DAY);live(g,'a');
  assert.equal(current(g,'a').round,5);
  tick(g,START+DAY+M);
  assert.equal(r.savedBalls,1);
  assert.equal(g.bombs[0].risk,15);
  tick(g,START+DAY+29*M);
  assert.equal(current(g,'a').round,1);
  assert.equal(current(g,'a').risk,35);
  chat(g,'!스톱');tick(g,g.at+2*M);
  assert.equal(r.balls,0);assert.equal(r.savedBalls,0);
});
test('보정 70%에서 폭발하면 즉시 구슬 차감, 다음 새 폭탄 10%',()=>{
  const g=setup();live(g,'a');g.rooms.a.freshWins=3;
  tick(g,START+30*M);chat(g,'!고');advance(g,g.at+2*M,()=>.69999);
  assert.equal(g.rooms.a.balls,-2);
  tick(g,START+60*M);assert.equal(current(g,'a').risk,10);
});
test('같은 폭탄이 넘어갈 때 두 번째는 15%, 다음은 10%포인트씩 최대 70%',()=>{
  const g=setup();
  g.rooms.a.freshWins=3;g.rooms.b.freshWins=2;
  let id='a';
  for(const [i,risk] of [70,15,25,35,45,55,65,70,70].entries()){
    if(i===8)tick(g,START+DAY);
    live(g,id);
    advance(g,g.at+g.rooms[id].bombLeft,high);
    const v=current(g,id);
    assert.equal(v.id,1);assert.equal(v.risk,risk);
    chat(g,'!고',mid,id);advance(g,g.at+2*M,()=>.70);
    live(g,id,g.at);
    advance(g,g.at+1000,high);
    id=id==='a'?'b':'a';
  }
  assert.equal(g.rooms.b.freshWins,2);
  assert.equal(g.rooms.a.freshWins,3);
  assert.equal(g.serial,1);
});
test('오프라인 누적 10+20분, 중복 표, 종료 뒤 동점과 DJ 최종 선택, 대기 폭탄은 다음 30분에 투표',()=>{
  const g=setup();drop(g,'a',30*M);drop(g,'a',30*M);
  live(g,'a',START+10*M);tick(g,START+60*M);live(g,'a');
  tick(g,START+80*M-1);assert.equal(current(g,'a'),null);
  tick(g,g.at+1);chat(g,'!고');chat(g,'!고');chat(g,'!스톱',mid,'a','dj',true);
  assert.equal(current(g,'a').go,1);assert.equal(current(g,'a').stop,1);
  tick(g,g.at+2*M);assert.ok(current(g,'a').tie);chat(g,'!고');
  assert.ok(current(g,'a').tie);chat(g,'!고',mid,'a','dj',true);
  assert.equal(current(g,'a'),null);
  tick(g,g.at+1000);assert.equal(g.bombs[0].room,'b');assert.equal(g.bombs[0].risk,15);
  tick(g,START+110*M-1);assert.equal(current(g,'a'),null);
  tick(g,g.at+1);assert.equal(current(g,'a').id,2);assert.equal(current(g,'a').go,0);
  live(g,'a',g.at);tick(g,START+112*M+10000);assert.equal(g.bombs.length,1);
});
test('24시간 미투표는 피해 없이 확률을 유지해 재배정, 복귀하면 다시 후보',()=>{
  const g=setup();drop(g,'a',30*M,35);
  tick(g,START+DAY);assert.equal(g.bombs[0].room,'b');assert.equal(g.bombs[0].risk,35);
  assert.ok(g.rooms.a.excluded);live(g,'a');assert.ok(!g.rooms.a.excluded);
});
test('투표 시작 기준액, 미접속자 음수와 구슬 차감, 종료 직후 남은 수',()=>{
  const g=setup();live(g,'a');live(g,'b');
  chat(g,'!아이템');const w=g.rooms.a.people.u;w.gold=[START+DAY,START+DAY];
  drop(g,'a',0,100);drop(g,'b');
  chat(g,'!황금복주머니',high);chat(g,'!고',mid,'a','dj',true);tick(g,START+2*M);
  assert.equal(w.money,0);assert.equal(g.rooms.a.balls,-2);
  assert.match(g.rooms.b.notices.join(' '),/남은 폭탄은 1개/);
  tick(g,g.at+10000);assert.equal(g.bombs.length,0);
  assert.equal(g.rooms.a.balls,-2);
});
test('마감 직전 이동은 사라지고 이미 시작한 투표는 끝까지, 양수만 추첨',()=>{
  const g=setup();tick(g,END-2*M-500);live(g,'a',END+DAY);live(g,'b',END+DAY);
  drop(g);chat(g,'!고');tick(g,END-1000);drop(g,'b');
  g.rooms.b.balls=-1;g.rooms.a.balls=4;
  tick(g,END);assert.equal(g.bombs.length,1);assert.throws(()=>draw(g,zero));
  assert.match(chat(g,'!세배').text,/끝났/);tick(g,END+3*M);
  assert.deepEqual(standings(g).rooms.map(r=>r.slots),[4,0]);assert.equal(draw(g,high),'먼치');
  assert.equal(draw(g,()=>{throw Error('재추첨');}),'먼치');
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

test('여러 방이 동시에 해도 서로 막지 않고, 한 청취자가 두 방에서 동시에 세배하면 한 번만',pg,async()=>{
  const w=await rooms(8);
  try{
    const devs=['1','2','3','4','5','6','7','8'];
    const all=await Promise.all(devs.flatMap(dev=>Array.from({length:6},(_,i)=>w.say(dev,'!세배',START+1000,{user:100*dev+i}))));
    assert.ok(all.every(r=>/1\/50회/.test(r.answer.text)));
    assert.equal((await w.rows('select count(*)::int as n from public.kg_s3_wallet'))[0].n,48);
    const same=await Promise.all(['1','2'].map(dev=>w.say(dev,'!세배',START+2000,{user:9999})));
    assert.equal(same.filter(r=>/1\/50회/.test(r.answer.text)).length,1);
    assert.equal(same.filter(r=>/초 뒤/.test(r.answer.text)).length,1);
    const wish=await Promise.all(['3','4'].map(dev=>w.say(dev,'!소원 건강',START+2000,{user:9999})));
    assert.equal(wish.filter(r=>/5개/.test(r.answer.text)).length,1);
    await assert.rejects(serve(w.store,'새방',{event:EVENT(99999),user:7,text:'!시즌3참가',dj:true,name:'먼치1'},START+3000,mid),/이미 참가한 이름/);
  }finally{await w.db.close()}
});

test('폭탄이 다른 방으로 넘어가 판정되고, 결과와 피해가 방별 저장에서도 같음',pg,async()=>{
  const w=await rooms(2);
  try{
    await w.say('1','!세배',START+1000,{user:1,rand:zero});
    await w.db.exec("update public.kg_s3_wallet set money=1000000");
    await w.say('2','!세배',START+1000,{user:2,rand:zero});
    await w.db.exec("update public.kg_s3_wallet set money=1000000");
    let first=null;const notes={1:[],2:[]},results={1:[],2:[]};
    const see=(d,r,t)=>{notes[d].push(...r.notices);results[d].push(...r.results);if(r.vote&&!first)first={d,...r.vote,t};};
    await onAir(w,['1'],START,START+30*M+10000,mid,see);
    assert.equal(first.d,'1');assert.equal(first.risk,10);assert.equal(first.round,1);
    const t=START+31*M;
    await w.say('1','!고',t,{user:1});
    // 투표 중 방송이 끝나도(더 묻지 않아도) 2분 뒤 받은 표로 판정하고 다른 방으로 보낸다
    await sweep(w.store,START+33*M,high);
    let bomb=(await w.rows('select b.*,r.name from public.kg_s3_bomb b join public.kg_s3_room r on r.id=b.room'))[0];
    assert.equal(bomb.name,'먼치2');assert.equal(bomb.risk,15);assert.equal(bomb.vote,null);
    assert.equal((await w.rows('select money::int as m from public.kg_s3_wallet w join public.kg_s3_room r on r.id=w.room where r.name=$1',['먼치1']))[0].m,1000000);
    await onAir(w,['2'],START+40*M,START+70*M+20000,mid,see);
    assert.equal((await w.rows('select vote from public.kg_s3_bomb'))[0].vote.risk,15);
    await w.say('2','!고',START+71*M,{user:2});
    await onAir(w,['1','2'],START+71*M+1000,START+73*M,zero,see);
    assert.equal(results[2].at(-1).kind,1);
    assert.match(notes[2].join(' '),/20%/);assert.match(notes[1].join(' '),/먼치2 방에서 고를 골라 폭탄이 터졌어요\.\n남은 폭탄은 0개/);
    const after=await w.rows('select r.name,r.balls,w.money::int as money from public.kg_s3_wallet w join public.kg_s3_room r on r.id=w.room order by r.name');
    assert.deepEqual(after,[{name:'먼치1',balls:0,money:1000000},{name:'먼치2',balls:-1,money:800000}]);
  }finally{await w.db.close()}
});

test('터질지는 한 번만 뽑음: 지갑을 다시 읽어도 확률이 바뀌지 않음',pg,async()=>{
  const w=await rooms(2);
  try{
    await w.say('1','!세배',START+1000,{user:1,rand:zero});
    await onAir(w,['1'],START,START+30*M+10000);
    await w.say('1','!고',START+31*M,{user:1});
    let draws=0;
    await w.pulse('1',START+31*M+25000);await w.pulse('1',START+31*M+50000);
    await w.pulse('1',START+32*M+10000,()=>{draws++;return 0;});
    assert.equal(draws,1);
    assert.equal((await w.rows('select balls from public.kg_s3_room where name=$1',['먼치1']))[0].balls,-1);
  }finally{await w.db.close()}
});

test('방송이 모두 꺼져도 마감과 마지막 판정이 끝나고, 운영자 조정·미리보기·추첨은 한 번만',pg,async()=>{
  const w=await rooms(3,END-3*60*M);
  try{
    const from=END-3*60*M;
    await w.say('1','!세배',from+1000,{user:1,rand:zero});
    await onAir(w,['1'],from,from+30*M+10000);
    await w.say('1','!고',from+31*M,{user:1});
    await sweep(w.store,from+33*M,high);
    // 마감 5초 전까지 방송하고 끔: 대기 폭탄이 있는 채로 마감
    await onAir(w,['2'],END-5*M,END-5000);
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
  live(g,'a');drop(g);chat(g,'!고');advance(g,g.at+2*M,zero);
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
