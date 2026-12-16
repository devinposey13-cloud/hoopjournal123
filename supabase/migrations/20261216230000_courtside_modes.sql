-- Isolate scorebooks from self-recorded games, XP and legacy parent tokens.
create schema hj_courtside;
revoke all on schema hj_courtside from public, anon, authenticated;
create table hj_courtside.coaches (
  id uuid primary key references auth.users(id) on delete cascade,
  revision bigint not null default 0,
  book jsonb not null default '{"teams":[],"games":[]}'::jsonb
);
create table hj_courtside.grants (
  id uuid primary key default gen_random_uuid(),
  coach uuid not null references hj_courtside.coaches(id) on delete cascade,
  team text not null,
  email text not null,
  athlete text,
  profile uuid references public.player_settings(id) on delete set null,
  unique(coach,team,email)
);
alter table hj_courtside.coaches enable row level security;
alter table hj_courtside.grants enable row level security;

-- Only whitelisted fields leave the coach account. Never send private notes,
-- recipient addresses, photos or opponent rosters to a viewer.
create function hj_courtside.players(roster jsonb, athlete text) returns jsonb
language sql immutable set search_path = '' as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',p->>'id','name',p->>'name','num',p->>'num')),'[]')
 from jsonb_array_elements(roster) p where athlete is null or p->>'id'=athlete
$$;

create function hj_courtside.filtered(book jsonb, team text, athlete text) returns jsonb
language sql stable set search_path = '' as $$
 select jsonb_build_object(
   'teams',jsonb_build_array(jsonb_build_object('id',team,'name',t->>'name',
     'season',t->>'season','theme',t->>'theme',
     'players',hj_courtside.players(t->'players',athlete))),
   'games',coalesce((select jsonb_agg(jsonb_build_object(
     'id',g->>'id','tid',team,'done',true,'date',g->>'date','opp',g->>'opp',
     'op',g->'op','players',hj_courtside.players(g->'players',athlete),
     'events',coalesce((select jsonb_agg(jsonb_build_object(
       'k',e->>'k','p',e->>'p','q',e->'q','x',e->'x','y',e->'y','v',e->'v','m',e->'m'))
       from jsonb_array_elements(g->'events') e
       where e->>'k' in ('shot','FT+','FT-','OREB','DREB','AST','STL','BLK','TO','PF')
         and (athlete is null or e->>'p'=athlete)),'[]')))
     from jsonb_array_elements(book->'games') g where g->>'tid'=team
       and g->'done'='true'::jsonb and (athlete is null or
         exists(select 1 from jsonb_array_elements(g->'players') r where r->>'id'=athlete))),'[]'))
 from jsonb_array_elements(book->'teams') t where t->>'id'=team
   and (athlete is null or exists(select 1 from jsonb_array_elements(t->'players') r where r->>'id'=athlete))
$$;

create function public.hj_courtside(action text, arg jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
 actor uuid := auth.uid();
 address text;
 result jsonb;
 doc jsonb;
 target text := arg->>'team';
 recipient text := lower(trim(arg->>'email'));
 player text := nullif(arg->>'athlete','');
begin
 select lower(email) into address from auth.users where id=actor
   and email_confirmed_at is not null and not coalesce(is_anonymous,false);
 if address is null then raise exception 'Verified account required'; end if;
 if exists(select 1 from public.blocked_users where user_id=actor and is_active)
    or (exists(select 1 from public.feature_flags where flag_key='user_approval_mode' and is_enabled and flag_value='manual')
        and not exists(select 1 from public.player_settings where user_id=actor and is_approved))
 then raise exception 'Account unavailable'; end if;
 if action='linked' then
   select coalesce(jsonb_agg(jsonb_build_object('id',g.id,'profile',g.profile,
      'athlete',g.athlete,'book',hj_courtside.filtered(c.book,g.team,g.athlete))),'[]')
   into result from hj_courtside.grants g join hj_courtside.coaches c on c.id=g.coach
   join public.player_settings p on p.id=g.profile and p.user_id=actor
   where g.email=address and g.profile=(arg->>'profile')::uuid and g.athlete is not null;
   return result;
 elsif action='read' then
   select jsonb_build_object(
     'owner',(select jsonb_build_object('version',revision,'book',book) from hj_courtside.coaches where id=actor),
     'grants',coalesce((select jsonb_agg(jsonb_build_object('id',id,'team',team,'email',email,'athlete',athlete))
        from hj_courtside.grants where coach=actor),'[]'),
     'feeds',coalesce((select jsonb_agg(jsonb_build_object('id',g.id,'profile',g.profile,
       'athlete',g.athlete,'book',hj_courtside.filtered(c.book,g.team,g.athlete)) order by g.id)
       from hj_courtside.grants g join hj_courtside.coaches c on c.id=g.coach
       where g.email=address),'[]')
   ) into result;
   return result;
 elsif action='link' then
   update hj_courtside.grants set profile=(arg->>'profile')::uuid
     where id=(arg->>'id')::uuid and email=address and athlete is not null
     and (arg->>'profile' is null or exists (select 1 from public.player_settings
       where user_id=actor and id=(arg->>'profile')::uuid));
   if not found then raise exception 'Profile or invitation unavailable'; end if;
   return 'true';
 end if;
 select book into doc from hj_courtside.coaches where id=actor for update;
 if not found then raise exception 'Coach access required'; end if;
 if action='save' then
   doc:=arg->'book';
   if jsonb_typeof(doc->'teams') is distinct from 'array'
     or jsonb_typeof(doc->'games') is distinct from 'array'
     or octet_length(doc::text)>12000000
     or exists(select 1 from jsonb_array_elements(doc->'teams') t where t->>'sample'='true')
   then raise exception 'Invalid or oversized scorebook'; end if;
   update hj_courtside.coaches set book=doc, revision=revision+1
     where id=actor and revision=(arg->>'version')::bigint returning revision into result;
   if not found then raise exception 'Revision conflict'; end if;
   return result;
 elsif action='grant' then
   if recipient is null or recipient !~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$'
     or not exists(select 1 from jsonb_array_elements(doc->'teams') t where t->>'id'=target
        and (player is null or exists(select 1 from jsonb_array_elements(t->'players') p where p->>'id'=player)))
     then raise exception 'Check team, athlete and email'; end if;
   insert into hj_courtside.grants(coach,team,email,athlete) values(actor,target,recipient,player)
     on conflict(coach,team,email) do update set athlete=excluded.athlete,profile=null;
 elsif action='revoke' then
   delete from hj_courtside.grants where coach=actor and id=(arg->>'id')::uuid;
 else raise exception 'Unknown action';
 end if;
 return 'true';
end $$;
revoke all on function public.hj_courtside(text,jsonb) from public,anon;
grant execute on function public.hj_courtside(text,jsonb) to authenticated;
