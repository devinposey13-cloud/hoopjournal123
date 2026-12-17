create or replace function public.hj_valid_shot_chart(chart jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select case
    when chart is null then true
    when jsonb_typeof(chart) <> 'array' then false
    when jsonb_array_length(chart) > 300 then false
    else not exists (
      select 1 from jsonb_array_elements(chart) e
      where not coalesce((
        case when jsonb_typeof(e) <> 'object' then false
        else jsonb_typeof(e->'x') = 'number' and (e->>'x')::numeric between 0 and 1
          and jsonb_typeof(e->'y') = 'number' and (e->>'y')::numeric between 0 and 1
          and jsonb_typeof(e->'made') = 'boolean'
          and jsonb_typeof(e->'pts') = 'number' and (e->>'pts') in ('2', '3')
          and jsonb_typeof(e->'half') = 'number' and (e->>'half') in ('1', '2')
          and jsonb_typeof(e->'id') = 'string' and length(e->>'id') between 1 and 40
        end), false)
    ) and (
      select count(distinct e->>'id') from jsonb_array_elements(chart) e
    ) = jsonb_array_length(chart)
  end
$$;

alter table public.games add column if not exists shot_chart jsonb;

alter table public.games
  add constraint games_shot_chart_valid check (public.hj_valid_shot_chart(shot_chart));