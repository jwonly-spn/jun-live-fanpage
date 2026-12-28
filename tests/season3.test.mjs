import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import {operate} from '../supabase/functions/kiugi/season3-service.ts';
import { world, signed, body } from './kiugi-world.mjs';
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
test('한국 자정과 방 이동 뒤에도 5분 경계를 지키고 첫 회 황금은 없음',()=>{
  const g=setup();
  tick(g,START+DAY-M);
  chat(g,'!세배',zero);
  assert.deepEqual(g.rooms.a.people.u.gold,[]);
  tick(g,START+DAY+4*M-1);
  assert.match(chat(g,'!세배',zero,'b').text,/1초/);
  tick(g,g.at+1);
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
test('묶음도 구슬마다 다시 계산, 50개 차이가 49개로 줄 때 30%에서 25%',()=>{
  const g=setup();chat(g,'!아이템');g.rooms.b.balls=50;
  const w=g.rooms.a.people.u; w.gold=[START+1,START+1];
  assert.equal(chat(g,'!황금복주머니',()=>0.27).found,1);
  assert.match(chat(g,'!키우기').text,/1개/);
  assert.equal(g.rooms.a.balls,1);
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
test('5번째부터 방마다 성공할 때 한 개씩 쌓고 스톱으로 딱 한 번 받음',()=>{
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
    assert.equal(r.balls,i===7?12:10);
    assert.equal(standings(g).rooms[0].slots,i===7?12:10);
  }
  assert.equal(r.results.at(-1).claimed,2);
  assert.equal(r.results.at(-1).saved,0);
  assert.equal(w.money,900000);
  assert.equal(g.rooms.b.bombsToday,0);
  tick(g,START+240*M);chat(g,'!스톱');tick(g,g.at+2*M);
  assert.equal(r.balls,12);assert.equal(w.money,810000);
  assert.equal(r.results.at(-1).claimed,0);
});
test('세 번째 고가 터지면 쌓은 두 개 전부 소멸, 방 구슬 10→9, 방 전체 20% 차감',()=>{
  const g=setup();live(g,'a');
  const r=g.rooms.a;r.balls=10;r.bombsToday=4;
  chat(g,'!아이템');chat(g,'!아이템',mid,'a','away');
  r.people.u.money=1000000;r.people.away.money=500000;
  for(let i=1;i<=3;i++){
    tick(g,START+i*30*M);
    assert.equal(current(g,'a').risk,50);
    chat(g,'!고');advance(g,g.at+2*M,i===3?()=>.499999:mid);
  }
  assert.equal(r.savedBalls,0);assert.equal(r.balls,9);
  assert.equal(r.results.at(-1).lost,2);
  assert.equal(r.people.u.money,800000);
  assert.equal(r.people.away.money,400000);
  tick(g,START+120*M);chat(g,'!스톱');tick(g,g.at+2*M);
  assert.equal(r.balls,9);assert.equal(r.results.at(-1).claimed,0);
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
  assert.equal(r.balls,1);assert.equal(r.savedBalls,0);
});
test('보정 70%에서 폭발하면 즉시 구슬 차감, 다음 새 폭탄 10%',()=>{
  const g=setup();live(g,'a');g.rooms.a.freshWins=3;
  tick(g,START+30*M);chat(g,'!고');advance(g,g.at+2*M,()=>.69999);
  assert.equal(g.rooms.a.balls,-1);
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
  assert.equal(w.money,-400000);assert.equal(g.rooms.a.balls,-1);
  assert.match(g.rooms.b.notices.join(' '),/남은 폭탄은 1개/);
  tick(g,g.at+10000);assert.equal(g.bombs.length,0);
  assert.equal(g.rooms.a.balls,-1);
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

test('가상 PostgreSQL과 서명 요청 · 두 앱 동시 수신 및 재시도, 공개 현황에 지갑 없음',{skip:!process.env.PGLITE_ENTRY},async()=>{
  const {PGlite}=await import(pathToFileURL(process.env.PGLITE_ENTRY).href);
  const db=new PGlite();
  try{
    await db.exec('create role anon;create role authenticated;create role service_role bypassrls;');
    await db.exec(readFileSync(new URL('../supabase/migrations/20261228_kg_s3.sql',import.meta.url),'utf8'));
    await db.exec('set role anon');
    await assert.rejects(db.query('select * from public.kg_s3'),/permission denied/);
    await db.exec('set role service_role;');
    const one=async(q,params=[])=>(await db.query(q,params)).rows[0].val;
    const w=world({now:START-1}),a=w.approve(),b=w.approve();
    for(const k of [a,b])w.store.members.set(k.id,{member:'same-member',program:'bot'});
    Object.assign(w.store,{
      s3Read:r=>one('select public.kg_s3_read($1) as val',[r]),
      s3Write:(v,r,g,board)=>one('select public.kg_s3_write($1,$2,$3,$4) as val',[v,r,JSON.stringify(g),JSON.stringify(board)]),
      s3Board:()=>one('select board as val from public.kg_s3'),
    });
    const send=(k,text,ev,dj=false,delivery)=>w.post(signed(k,{event:ev.repeat(64),name:dj?'먼치':'가짜방',nickname:'달빛먼치',text,dj,user:dj?7:10,delivery},{at:w.clock.now,action:'season3'})).then(body);
    assert.equal((await w.get('season3')).status,404);
    assert.equal((await send(a,'!시즌3참가','a',true)).status,409);w.clock.now++;
    assert.equal((await send(a,'!시즌3참가','b')).status,400);
    assert.equal((await send(a,'!시즌3참가','c',true)).status,200);
    const pair=await Promise.all([send(a,'!세배','d'),send(b,'!세배','d')]);
    assert.equal(pair.filter(r=>r.json.duplicate).length,1);assert.equal(pair.filter(r=>r.json.answer).length,1);
    w.clock.now+=5*M;
    assert.deepEqual((await send(b,'!세배','d')).json,{duplicate:true});
    const balance=async()=>Object.values(Object.values((await w.store.s3Read(null)).state.rooms)[0].people)[0];
    const bags=(await balance()).bags;
    const opened=await Promise.all([send(a,'!복주머니 1','e'),send(b,'!복주머니 1','e')]);
    assert.equal(opened.filter(r=>r.json.duplicate).length,1);assert.equal((await balance()).bags,bags-1);
    assert.deepEqual((await body(await w.get('season3'))).json,{final:false,wishes:[],rooms:[{name:'먼치',balls:0,slots:0}]});
    const delivery=crypto.randomUUID();
    const lost=await send(a,'!세배','f',false,delivery);
    assert.ok(lost.json.answer);
    assert.deepEqual((await send(a,'!세배','f',false,delivery)).json,lost.json);
    assert.deepEqual((await send(b,'!세배','f',false,delivery)).json,{duplicate:true});
    assert.deepEqual((await send(a,'!세배','f',false,crypto.randomUUID())).json,{duplicate:true});
    const before=(await balance()).bags;
    const wishes=await Promise.all([send(a,'!소원 부자되게 해주세요','1'),send(b,'!소원 두 번째','2')]);
    assert.equal(wishes.filter(r=>r.json.answer.text.includes('5개')).length,1);
    assert.equal(wishes.filter(r=>r.json.answer.text.includes('이미')).length,1);
    assert.equal((await balance()).bags,before+5);
    const posted=(await body(await w.get('season3'))).json.wishes;
    assert.equal(posted.length,1);assert.ok(['부자되게 해주세요','두 번째'].includes(posted[0].text));
    assert.deepEqual(posted[0],{text:posted[0].text,nickname:'달빛먼치',room:'먼치'});
    const ending=await operate(w.store,END,'tick',mid);
    assert.ok(ending.board.final);assert.ok((await w.store.s3Board()).final);
    assert.equal(ending.winner,undefined);
  }finally{await db.close()}
});
