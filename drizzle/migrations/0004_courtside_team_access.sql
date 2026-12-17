-- Courtside team access: self-serve teams, private join codes, join requests
-- and single-use invitations. Additive and safe to rerun.
-- Nothing here widens who can read a scorebook: every path still ends in a row
-- in hj_courtside.grants, which only ever exposes finalized, filtered stats.
create table if not exists hj_courtside.join_codes (
  coach uuid not null references hj_courtside.coaches(id) on delete cascade,
  team text not null,
  code text not null,
  created_at timestamptz not null default now(),
  primary key (coach, team)
);
create unique index if not exists join_codes_code_key on hj_courtside.join_codes(code);

create table if not exists hj_courtside.join_requests (
  id uuid primary key default gen_random_uuid(),
  coach uuid not null references hj_courtside.coaches(id) on delete cascade,
  team text not null,
  requester uuid not null,
  email text not null,
  status text not null default 'pending' check (status in ('pending','approved','declined')),
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  unique (coach, team, requester)
);
create index if not exists join_requests_requester_idx on hj_courtside.join_requests(requester);

-- Only a digest of the invitation link is stored; the link itself is shown once.
create table if not exists hj_courtside.invites (
  id uuid primary key default gen_random_uuid(),
  coach uuid not null references hj_courtside.coaches(id) on delete cascade,
  team text not null,
  email text not null,
  athlete text,
  token_hash bytea not null unique,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  used_at timestamptz,
  revoked_at timestamptz
);
create index if not exists invites_team_idx on hj_courtside.invites(coach, team);

alter table hj_courtside.join_codes enable row level security;
alter table hj_courtside.join_requests enable row level security;
alter table hj_courtside.invites enable row level security;
revoke all on hj_courtside.join_codes, hj_courtside.join_requests, hj_courtside.invites from public, anon, authenticated;

create or replace function public.hj_courtside(action text, arg jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
 actor uuid := auth.uid();
 address text;
 result jsonb;
 doc jsonb;
 target text := arg->>'team';
 recipient text := lower(trim(arg->>'email'));
 player text := nullif(arg->>'athlete','');
 secret text;
 entry jsonb;
 host uuid;
 ask hj_courtside.join_requests;
 ticket hj_courtside.invites;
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
       where g.email=address),'[]'),
     -- Manager-only: scoped to teams in the caller's own scorebook.
     'codes',coalesce((select jsonb_object_agg(j.team,j.code) from hj_courtside.join_codes j where j.coach=actor),'{}'),
     'pending',coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'team',r.team,'email',r.email) order by r.created_at)
        from hj_courtside.join_requests r where r.coach=actor and r.status='pending'),'[]'),
     'invites',coalesce((select jsonb_agg(jsonb_build_object('id',i.id,'team',i.team,'email',i.email,
        'athlete',i.athlete,'expires',i.expires_at) order by i.created_at)
        from hj_courtside.invites i where i.coach=actor and i.used_at is null
          and i.revoked_at is null and i.expires_at>now()),'[]'),
     -- The caller's own requests: team name and season only, never roster or stats.
     'requests',coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'status',r.status,
        'name',x.t->>'name','season',x.t->>'season') order by r.created_at)
        from hj_courtside.join_requests r join hj_courtside.coaches c on c.id=r.coach
        cross join lateral (select e as t from jsonb_array_elements(c.book->'teams') e
          where e->>'id'=r.team limit 1) x
        where r.requester=actor and r.status<>'approved'),'[]')
   ) into result;
   return result;
 elsif action='link' then
   update hj_courtside.grants set profile=(arg->>'profile')::uuid
     where id=(arg->>'id')::uuid and email=address and athlete is not null
     and (arg->>'profile' is null or exists (select 1 from public.player_settings
       where user_id=actor and id=(arg->>'profile')::uuid));
   if not found then raise exception 'Profile or invitation unavailable'; end if;
   return 'true';
 elsif action='join' then
   -- A code only ever opens a pending request. It reveals the team name, nothing else.
   secret:=upper(regexp_replace(coalesce(arg->>'code',''),'[^A-Za-z0-9]','','g'));
   select j.coach,j.team into host,target from hj_courtside.join_codes j
     where j.code=secret and length(secret)=16;
   if host is not null then
     select e into entry from hj_courtside.coaches c, jsonb_array_elements(c.book->'teams') e
       where c.id=host and e->>'id'=target limit 1;
   end if;
   if entry is null then raise exception 'Join code not recognised'; end if;
   if host=actor then raise exception 'You already manage this team'; end if;
   if exists(select 1 from hj_courtside.grants g where g.coach=host and g.team=target and g.email=address)
     then raise exception 'You already have access to this team'; end if;
   if not exists(select 1 from hj_courtside.join_requests r where r.coach=host and r.team=target and r.requester=actor) then
     if (select count(*) from hj_courtside.join_requests r where r.requester=actor and r.status='pending')>=10
       then raise exception 'Too many open requests'; end if;
     if (select count(*) from hj_courtside.join_requests r where r.coach=host and r.team=target and r.status='pending')>=100
       then raise exception 'Team is not taking requests'; end if;
     insert into hj_courtside.join_requests(coach,team,requester,email) values(host,target,actor,address)
       on conflict(coach,team,requester) do nothing;
   end if;
   return jsonb_build_object('name',entry->>'name','season',entry->>'season','status',
     (select r.status from hj_courtside.join_requests r where r.coach=host and r.team=target and r.requester=actor));
 elsif action='withdraw' then
   delete from hj_courtside.join_requests r where r.id=(arg->>'id')::uuid and r.requester=actor and r.status='pending';
   return 'true';
 elsif action='accept' then
   -- Single use, expiring, revocable and bound to the invited verified email.
   -- Every failure gives the same answer so a link cannot be probed.
   secret:=coalesce(arg->>'token','');
   select * into ticket from hj_courtside.invites i
     where i.token_hash=sha256(convert_to(secret,'UTF8')) for update;
   if not found or length(secret)<>64 or ticket.used_at is not null or ticket.revoked_at is not null
     or ticket.expires_at<=now() or ticket.email<>address or ticket.coach=actor
   then raise exception 'Invitation unavailable'; end if;
   select e into entry from hj_courtside.coaches c, jsonb_array_elements(c.book->'teams') e
     where c.id=ticket.coach and e->>'id'=ticket.team and (ticket.athlete is null
       or exists(select 1 from jsonb_array_elements(e->'players') p where p->>'id'=ticket.athlete)) limit 1;
   if entry is null then raise exception 'Invitation unavailable'; end if;
   insert into hj_courtside.grants as g(coach,team,email,athlete)
     values(ticket.coach,ticket.team,ticket.email,ticket.athlete)
     on conflict(coach,team,email) do update set athlete=excluded.athlete,
       profile=case when g.athlete is not distinct from excluded.athlete then g.profile end;
   update hj_courtside.invites i set used_at=now() where i.id=ticket.id;
   update hj_courtside.join_requests r set status='approved',decided_at=now()
     where r.coach=ticket.coach and r.team=ticket.team and r.requester=actor and r.status='pending';
   return jsonb_build_object('name',entry->>'name','season',entry->>'season');
 end if;
 -- Everything below acts on the caller's own scorebook only. Saving a first
 -- valid scorebook creates it; that makes the caller the owner of the teams in
 -- it and of nothing else.
 if action='save' then
   insert into hj_courtside.coaches(id) values(actor) on conflict do nothing;
 end if;
 select book into doc from hj_courtside.coaches where id=actor for update;
 if not found then raise exception 'Coach access required'; end if;
 if action='save' then
   doc:=arg->'book';
   if jsonb_typeof(doc->'teams') is distinct from 'array'
     or jsonb_typeof(doc->'games') is distinct from 'array'
     or octet_length(doc::text)>12000000
     or exists(select 1 from jsonb_array_elements(doc->'teams') t where t->>'sample'='true')
     or jsonb_array_length(doc->'teams')>50
     or (select count(distinct t->>'id') from jsonb_array_elements(doc->'teams') t)<>jsonb_array_length(doc->'teams')
     or exists(select 1 from jsonb_array_elements(doc->'teams') t
        where coalesce(t->>'id','') !~ '^[a-zA-Z0-9_.-]{1,100}$' or length(t->>'name')>200
          or case when jsonb_typeof(t->'players')='array' then jsonb_array_length(t->'players')>100 else false end)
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
   delete from hj_courtside.grants g where g.coach=actor and g.id=(arg->>'id')::uuid
     returning g.team,g.email into target,recipient;
   -- Removing a viewer lets them ask again later; it never restores access by itself.
   if found then
     delete from hj_courtside.join_requests r where r.coach=actor and r.team=target
       and r.email=recipient and r.status='approved';
   end if;
 elsif action='code' then
   if not exists(select 1 from jsonb_array_elements(doc->'teams') t where t->>'id'=target)
     then raise exception 'Team unavailable'; end if;
   if arg->>'mode'='off' then
     delete from hj_courtside.join_codes j where j.coach=actor and j.team=target;
     return 'null'::jsonb;
   end if;
   secret:=upper(substr(md5(gen_random_uuid()::text||gen_random_uuid()::text),1,16));
   insert into hj_courtside.join_codes as j(coach,team,code) values(actor,target,secret)
     on conflict(coach,team) do update set code=excluded.code,created_at=now();
   return to_jsonb(secret);
 elsif action='decide' then
   select * into ask from hj_courtside.join_requests r
     where r.id=(arg->>'id')::uuid and r.coach=actor and r.status='pending' for update;
   if not found then raise exception 'Request unavailable'; end if;
   if coalesce((arg->>'approve')::boolean,false) then
     select lower(u.email) into recipient from auth.users u where u.id=ask.requester
       and u.email_confirmed_at is not null and not coalesce(u.is_anonymous,false);
     if recipient is null or not exists(select 1 from jsonb_array_elements(doc->'teams') t where t->>'id'=ask.team)
       then raise exception 'Request unavailable'; end if;
     -- Approval is read-only access to the whole team's finalized stats.
     insert into hj_courtside.grants(coach,team,email) values(actor,ask.team,recipient)
       on conflict(coach,team,email) do nothing;
     update hj_courtside.join_requests r set status='approved',decided_at=now(),email=recipient where r.id=ask.id;
   else
     update hj_courtside.join_requests r set status='declined',decided_at=now() where r.id=ask.id;
   end if;
 elsif action='invite' then
   if recipient is null or recipient=address or length(recipient)>254
     or recipient !~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$'
     or not exists(select 1 from jsonb_array_elements(doc->'teams') t where t->>'id'=target
        and (player is null or exists(select 1 from jsonb_array_elements(t->'players') p where p->>'id'=player)))
     then raise exception 'Check team, athlete and email'; end if;
   -- One open invitation per email and team: a new one turns the old one off.
   update hj_courtside.invites i set revoked_at=now() where i.coach=actor and i.team=target
     and i.email=recipient and i.used_at is null and i.revoked_at is null;
   if (select count(*) from hj_courtside.invites i where i.coach=actor and i.team=target
       and i.used_at is null and i.revoked_at is null and i.expires_at>now())>=50
     then raise exception 'Too many open invitations'; end if;
   secret:=replace(gen_random_uuid()::text||gen_random_uuid()::text,'-','');
   insert into hj_courtside.invites(coach,team,email,athlete,token_hash,expires_at)
     values(actor,target,recipient,player,sha256(convert_to(secret,'UTF8')),now()+interval '7 days');
   return jsonb_build_object('token',secret,'expires',now()+interval '7 days');
 elsif action='uninvite' then
   update hj_courtside.invites i set revoked_at=now() where i.id=(arg->>'id')::uuid
     and i.coach=actor and i.used_at is null and i.revoked_at is null;
 else raise exception 'Unknown action';
 end if;
 return 'true';
end $$;
revoke all on function public.hj_courtside(text,jsonb) from public,anon;
grant execute on function public.hj_courtside(text,jsonb) to authenticated;
