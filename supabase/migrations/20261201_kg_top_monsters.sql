-- 키우기.com 몬스터 순위(2026-12-01): 메인에 보이는 시즌 2 페이지(승인된 기기)의 몬스터를 레벨 높은 순으로 30마리.
-- 밖으로 나가는 것은 아이디 찾기(kiugi search)가 이미 보여 주는 것과 같다: 아이디 · 몬스터(sp·stage·lv) · 대표인지.
-- 사이트는 GET /rest/v1/rpc/kg_top_monsters?apikey=… 로 읽는다(함수 호출 수를 쓰지 않는다).
create or replace function public.kg_top_monsters()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(r order by (r->>'lv')::int desc, (r->>'stage')::int desc, r->>'id'), '[]'::jsonb)
  from (
    select jsonb_build_object('id', pe->>'id', 'sp', m->>'sp', 'stage', (m->>'stage')::int, 'lv', (m->>'lv')::int, 'lead', coalesce((pe->>'lead') = (m->>'sp'), false)) r
    from kg_pages p
    join junlive_devices d on d.id = p.device_id and d.state = 'approved' and d.review is not true
    cross join lateral jsonb_array_elements(case when jsonb_typeof(p.people) = 'array' then p.people else '[]'::jsonb end) pe
    cross join lateral jsonb_array_elements(case when jsonb_typeof(pe->'monsters') = 'array' then pe->'monsters' else '[]'::jsonb end) m
    where p.main and p.updated is not null and p.season is not null
      and pe->>'id' ~ '^[가-힣]{1,6}#[가-힣A-Za-z0-9]{1,8}$'
      and m->>'sp' ~ '^[a-z]{1,12}_[0-9]{2}$'
      and jsonb_typeof(m->'lv') = 'number' and jsonb_typeof(m->'stage') = 'number'
    order by (m->>'lv')::int desc, (m->>'stage')::int desc, pe->>'id'
    limit 30
  ) t;
$$;
revoke all on function public.kg_top_monsters() from public;
grant execute on function public.kg_top_monsters() to anon, authenticated;
