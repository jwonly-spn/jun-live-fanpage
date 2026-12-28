-- 아직 적용 전. 키우기 시즌3(드래곤볼 모으기). 기존 시즌 표와 별개다.
-- 방마다 한 줄씩 나눠 저장한다: 여러 방이 동시에 방송해도 서로 기다리지 않는다.
-- 방 줄의 version 이 같을 때만 저장하고(kg_s3_write), 같은 채팅은 영수증으로 한 번만 받는다.
create table public.kg_s3_meta (
  singleton boolean primary key default true check(singleton),
  tick bigint not null default 0,
  winner text,
  drawn jsonb,
  drawn_at bigint
);
insert into public.kg_s3_meta(singleton) values (true);
create table public.kg_s3_receipt (
  receipt text primary key check(receipt ~ '^[0-9a-f]{64}$')
);
create table public.kg_s3_room (
  id text primary key check(id ~ '^[0-9a-f]{64}$'),
  version bigint not null default 1,
  name text not null,
  balls integer not null default 0,
  at bigint not null,
  until bigint not null default 0,
  excluded boolean not null default false,
  state jsonb not null,
  basis jsonb
);
create unique index kg_s3_room_name on public.kg_s3_room (lower(name));
create table public.kg_s3_wallet (
  room text not null references public.kg_s3_room(id),
  user_id text not null,
  day integer not null,
  bags integer not null check(bags >= 0),
  gold jsonb not null default '[]',
  money bigint not null,
  primary key (room, user_id)
);
create table public.kg_s3_user (
  user_id text primary key,
  version bigint not null default 1,
  bow jsonb,
  wished boolean not null default false
);
-- room 이 비어 있으면 다른 방으로 가는 중(보낸 방 from_room 이 맡는다)
create table public.kg_s3_bomb (
  id bigint primary key,
  room text,
  from_room text,
  risk integer not null,
  first boolean not null,
  arrived bigint not null,
  vote jsonb,
  check (room is not null or from_room is not null)
);
create index kg_s3_bomb_owner on public.kg_s3_bomb ((coalesce(room, from_room)));
create table public.kg_s3_notice (
  id bigint generated always as identity primary key,
  room text not null,
  text text not null
);
create index kg_s3_notice_room on public.kg_s3_notice (room, id);
create table public.kg_s3_wish (
  id bigint generated always as identity primary key,
  text text not null,
  nickname text not null,
  room text not null,
  at bigint not null
);
-- 운영자가 구슬 수를 고친 기록(지우지 않는다)
create table public.kg_s3_adjust (
  id bigint generated always as identity primary key,
  room text not null,
  before integer not null,
  after integer not null,
  note text not null,
  at bigint not null
);

do $$ declare t text; begin
  foreach t in array array['meta','receipt','room','wallet','user','bomb','notice','wish','adjust'] loop
    execute format('alter table public.kg_s3_%s enable row level security', t);
    execute format('revoke all on public.kg_s3_%s from public, anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.kg_s3_%s to service_role', t);
  end loop;
end $$;

-- 한 요청에 필요한 것만 한 번에 읽는다. p_full: 투표를 열거나 끝낼 때만 그 방 지갑을 모두 읽는다.
create function public.kg_s3_read(p_receipt text, p_room text, p_user text, p_full boolean) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'duplicate', exists(select 1 from public.kg_s3_receipt where receipt = p_receipt),
    'room', (select to_jsonb(r) - 'basis' || case when p_full then jsonb_build_object('basis', r.basis) else '{}' end
      from public.kg_s3_room r where r.id = p_room),
    'rooms', coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',name,'balls',balls,'until',until,'excluded',excluded) order by id)
      from public.kg_s3_room), '[]'),
    'wallets', coalesce((select jsonb_agg(to_jsonb(w) - 'room') from public.kg_s3_wallet w
      where w.room = p_room and (p_full or w.user_id = p_user)), '[]'),
    'user', (select to_jsonb(u) from public.kg_s3_user u where u.user_id = p_user),
    'bombs', coalesce((select jsonb_agg(to_jsonb(b) order by b.id) from public.kg_s3_bomb b), '[]'),
    'notices', coalesce((select jsonb_agg(jsonb_build_object('id',n.id,'text',n.text) order by n.id)
      from public.kg_s3_notice n where n.room = p_room), '[]'))
$$;

-- 방 · 청취자 줄이 읽은 그대로일 때만 전부 저장하고, 하나라도 어긋나면 전부 되돌린다.
create function public.kg_s3_write(p jsonb) returns text
language plpgsql security invoker set search_path = '' as $$
declare r jsonb := nullif(p->'room', 'null'::jsonb); u jsonb := nullif(p->'user', 'null'::jsonb); w text;
begin
  if r is not null and (r->>'version')::bigint > 0 then
    update public.kg_s3_room set version = version + 1, balls = (r->>'balls')::integer, at = (r->>'at')::bigint,
      until = (r->>'until')::bigint, excluded = (r->>'excluded')::boolean, state = r->'state',
      basis = case when r ? 'basis' then nullif(r->'basis', 'null'::jsonb) else basis end
      where id = r->>'id' and version = (r->>'version')::bigint;
    if not found then raise exception using errcode = 'KS301'; end if;
  elsif r is not null then
    insert into public.kg_s3_room(id, name, balls, at, until, excluded, state)
      values (r->>'id', r->>'name', (r->>'balls')::integer, (r->>'at')::bigint, (r->>'until')::bigint, (r->>'excluded')::boolean, r->'state');
  end if;
  if p->>'receipt' is not null then
    insert into public.kg_s3_receipt(receipt) values (p->>'receipt');
  end if;
  if u is not null and (u->>'version')::bigint > 0 then
    update public.kg_s3_user set version = version + 1, bow = nullif(u->'bow', 'null'::jsonb), wished = (u->>'wished')::boolean
      where user_id = u->>'id' and version = (u->>'version')::bigint;
    if not found then raise exception using errcode = 'KS301'; end if;
  elsif u is not null then
    insert into public.kg_s3_user(user_id, bow, wished) values (u->>'id', nullif(u->'bow', 'null'::jsonb), (u->>'wished')::boolean);
  end if;
  insert into public.kg_s3_wallet(room, user_id, day, bags, gold, money)
    select r->>'id', x->>'id', (x->>'day')::integer, (x->>'bags')::integer, x->'gold', (x->>'money')::bigint
      from jsonb_array_elements(coalesce(p->'wallets', '[]')) x
    on conflict (room, user_id) do update set day = excluded.day, bags = excluded.bags, gold = excluded.gold, money = excluded.money;
  delete from public.kg_s3_bomb where id in (select x::bigint from jsonb_array_elements_text(coalesce(p->'gone', '[]')) x);
  insert into public.kg_s3_bomb(id, room, from_room, risk, first, arrived, vote)
    select (x->>'id')::bigint, x->>'room', x->>'from', (x->>'risk')::integer, (x->>'first')::boolean, (x->>'arrived')::bigint, nullif(x->'vote', 'null'::jsonb)
      from jsonb_array_elements(coalesce(p->'bombs', '[]')) x
    on conflict (id) do update set room = excluded.room, from_room = excluded.from_room, risk = excluded.risk,
      first = excluded.first, arrived = excluded.arrived, vote = excluded.vote;
  delete from public.kg_s3_notice where id in (select x::bigint from jsonb_array_elements_text(coalesce(p->'seen', '[]')) x);
  insert into public.kg_s3_notice(room, text)
    select x->>'room', x->>'text' from jsonb_array_elements(coalesce(p->'news', '[]')) x;
  insert into public.kg_s3_wish(text, nickname, room, at)
    select x->>'text', x->>'nickname', x->>'room', (r->>'at')::bigint from jsonb_array_elements(coalesce(p->'wishes', '[]')) x;
  return 'ok';
exception
  when sqlstate 'KS301' then return 'retry';
  when unique_violation then
    get stacked diagnostics w = constraint_name;
    return case w when 'kg_s3_receipt_pkey' then 'duplicate' when 'kg_s3_room_name' then 'name' else 'retry' end;
end $$;

-- 소원 글과 닉네임을 지우는 때: 31일 저녁 발표가 끝난 2월 1일 0시(한국 시각). 12/28 지원 님 "지워"
create function public.kg_s3_wipe_at() returns bigint language sql immutable security invoker set search_path = '' as $$ select 1801407600000::bigint $$;

-- 홈페이지가 보는 것: 방 이름 · 구슬 수 · 소원만. 지갑과 식별자는 없다.
-- 밀린 방(마감 전 방송 시간을 아직 계산하지 않은 방)이나 남은 폭탄이 있으면 최종이 아니다.
create function public.kg_s3_board(p_now bigint, p_end bigint) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'final', p_now >= p_end and not exists(select 1 from public.kg_s3_bomb)
      and not exists(select 1 from public.kg_s3_room where at < least(until, p_end)),
    'wishes', coalesce((select jsonb_agg(jsonb_build_object('text',text,'nickname',nickname,'room',room) order by id) from public.kg_s3_wish where p_now < public.kg_s3_wipe_at()), '[]'),
    'rooms', coalesce((select jsonb_agg(jsonb_build_object('name',name,'balls',balls,'slots',greatest(0,balls)) order by balls desc, name) from public.kg_s3_room), '[]'))
$$;

-- 방송이 꺼져 있어도 시간이 되면 대신 진행해 줄 방(투표 마감 · 이동 중 · 24시간 지난 폭탄 · 마감 뒤 남은 폭탄 · 밀린 방송 시간)
create function public.kg_s3_due(p_now bigint, p_end bigint) returns setof text
language sql stable security invoker set search_path = '' as $$
  select coalesce(room, from_room) from public.kg_s3_bomb
    where p_now >= p_end or (vote is not null and (vote->>'end')::bigint <= p_now)
      or (room is null and arrived <= p_now) or (vote is null and room is not null and arrived + 86400000 <= p_now)
  union select id from public.kg_s3_room where at < until and until <= p_now
$$;
create function public.kg_s3_claim(p_now bigint) returns boolean
language plpgsql volatile security invoker set search_path = '' as $$
begin
  update public.kg_s3_meta set tick = p_now where singleton and tick <= p_now - 15000;
  if not found then return false; end if;
  if p_now >= public.kg_s3_wipe_at() then delete from public.kg_s3_wish; end if;
  return true;
end $$;

-- 운영자 화면
create function public.kg_s3_admin() returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'winner', m.winner, 'drawnAt', m.drawn_at,
    'bombs', (select count(*) from public.kg_s3_bomb),
    'wishes', (select count(*) from public.kg_s3_wish),
    'rooms', coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'name',r.name,'balls',r.balls,'saved',coalesce((r.state->>'savedBalls')::integer,0),
      'until',r.until,'people',(select count(*) from public.kg_s3_wallet w where w.room = r.id)) order by r.balls desc, r.name) from public.kg_s3_room r), '[]'),
    'adjusts', coalesce((select jsonb_agg(x) from (select r.name, a.before, a.after, a.note, a.at from public.kg_s3_adjust a
      join public.kg_s3_room r on r.id = a.room order by a.id desc limit 30) x), '[]'))
  from public.kg_s3_meta m where m.singleton
$$;
-- 본 수량 그대로일 때만 고친다. 추첨한 뒤에는 고치지 않는다.
create function public.kg_s3_set_balls(p_room text, p_before integer, p_after integer, p_note text, p_now bigint) returns text
language plpgsql security invoker set search_path = '' as $$
begin
  perform 1 from public.kg_s3_meta where singleton and winner is null for update;
  if not found then return 'drawn'; end if;
  update public.kg_s3_room set balls = p_after, version = version + 1 where id = p_room and balls = p_before;
  if not found then return 'changed'; end if;
  insert into public.kg_s3_adjust(room, before, after, note, at) values (p_room, p_before, p_after, p_note, p_now);
  return 'ok';
end $$;
-- 추첨은 한 번뿐이다. 추첨에 쓴 순위가 지금과 같을 때만 저장한다.
create function public.kg_s3_draw(p_winner text, p_rooms jsonb, p_now bigint, p_end bigint) returns text
language plpgsql security invoker set search_path = '' as $$
declare b jsonb;
begin
  perform 1 from public.kg_s3_meta where singleton and winner is null for update;
  if not found then return 'drawn'; end if;
  b := public.kg_s3_board(p_now, p_end);
  if not (b->>'final')::boolean or b->'rooms' <> p_rooms then return 'changed'; end if;
  update public.kg_s3_meta set winner = p_winner, drawn = p_rooms, drawn_at = p_now where singleton;
  return 'ok';
end $$;

do $$ declare f text; begin
  for f in select oid::regprocedure::text from pg_proc where pronamespace = 'public'::regnamespace and proname like 'kg\_s3\_%' loop
    execute 'revoke all on function ' || f || ' from public, anon, authenticated';
    execute 'grant execute on function ' || f || ' to service_role';
  end loop;
end $$;
