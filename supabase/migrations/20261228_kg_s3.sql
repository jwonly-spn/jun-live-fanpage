-- 아직 적용 전. 운영자만 daily_count를 바꾼다. 기존 시즌 표와 별개다.
create table public.kg_s3 (
  singleton boolean primary key default true check(singleton),
  version bigint not null default 0,
  daily_count smallint not null default 3 check(daily_count between 0 and 8),
  state jsonb,
  board jsonb not null default '{"final":false,"rooms":[]}'
);
insert into public.kg_s3(singleton) values (true);
create table public.kg_s3_receipt (
  receipt text primary key check(receipt ~ '^[0-9a-f]{64}$')
);
alter table public.kg_s3 enable row level security;
alter table public.kg_s3_receipt enable row level security;
revoke all on public.kg_s3, public.kg_s3_receipt from public, anon, authenticated;
grant select, update on public.kg_s3 to service_role;
grant select, insert on public.kg_s3_receipt to service_role;

create function public.kg_s3_config_changed() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.version := old.version + 1;
  return new;
end $$;
create trigger kg_s3_version before update of daily_count on public.kg_s3
for each row execute function public.kg_s3_config_changed();

create function public.kg_s3_read(p_receipt text) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select case when exists(select 1 from public.kg_s3_receipt where receipt=p_receipt)
    then jsonb_build_object('duplicate',true)
    else jsonb_build_object('version',version,'state',state,'count',daily_count) end
  from public.kg_s3 where singleton
$$;
-- 같은 버전을 읽은 두 요청 중 하나만 저장한다. 영수증과 게임 상태는 같이 확정한다.
create function public.kg_s3_write(p_version bigint,p_receipt text,p_state jsonb,p_board jsonb)
returns text language plpgsql security invoker set search_path = '' as $$
begin
  perform 1 from public.kg_s3 where singleton and version=p_version for update;
  if not found then return 'retry'; end if;
  if p_receipt is not null then
    insert into public.kg_s3_receipt(receipt) values(p_receipt) on conflict do nothing;
    if not found then return 'duplicate'; end if;
  end if;
  update public.kg_s3 set state=p_state,board=p_board,version=version+1 where singleton;
  return 'ok';
end $$;
revoke all on function public.kg_s3_config_changed(), public.kg_s3_read(text), public.kg_s3_write(bigint,text,jsonb,jsonb) from public, anon, authenticated;
grant execute on function public.kg_s3_read(text), public.kg_s3_write(bigint,text,jsonb,jsonb) to service_role;
