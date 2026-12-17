-- Disposable PostgreSQL ONLY: mock.sql, Courtside migrations in order, then
-- the deleted-team access cleanup migration, then this file with ON_ERROR_STOP.
-- Never run this fixture against the app's database.
do $$ begin
  if exists(select 1 from information_schema.columns where table_schema='auth'
    and table_name='users' and column_name='encrypted_password') then
    raise exception 'Refusing to run against real authentication tables';
  end if;
end $$;

insert into auth.users(id,email,email_confirmed_at) values
 ('90000000-0000-0000-0000-000000000001','delete-coach@example.test',now()),
 ('90000000-0000-0000-0000-000000000002','other-coach@example.test',now()),
 ('90000000-0000-0000-0000-000000000003','viewer@example.test',now());
insert into hj_courtside.coaches(id,revision,book) values
 ('90000000-0000-0000-0000-000000000001',1,
  '{"active":"a","teams":[{"id":"a","name":"Falcons","season":"2026–27","players":[]},{"id":"b","name":"Falcons","season":"2027–28","players":[]}],"games":[{"id":"g","tid":"a","date":"2026-12-17","opp":"Bears","op":0,"done":true,"players":[],"events":[]}]}'::jsonb),
 ('90000000-0000-0000-0000-000000000002',1,
  '{"teams":[{"id":"a","name":"Other Falcons","season":"2026–27","players":[]}],"games":[]}'::jsonb);
insert into hj_courtside.grants(coach,team,email)
 select c.id,t->>'id','viewer@example.test' from hj_courtside.coaches c,
 jsonb_array_elements(c.book->'teams') t;
insert into hj_courtside.join_codes(coach,team,code)
 select coach,team,upper(substr(md5(coach::text||team),1,16)) from hj_courtside.grants;
insert into hj_courtside.join_requests(coach,team,requester,email)
 select coach,team,'90000000-0000-0000-0000-000000000003','viewer@example.test' from hj_courtside.grants;
insert into hj_courtside.invites(coach,team,email,token_hash,expires_at)
 select coach,team,email,sha256(convert_to(coach::text||team,'UTF8')),now()+interval '7 days'
 from hj_courtside.grants;

set role authenticated;
do $$
declare
 answer jsonb;
 next_book jsonb := '{"active":"b","teams":[{"id":"b","name":"Falcons","season":"2027–28","players":[]}],"games":[]}'::jsonb;
begin
 perform set_config('request.jwt.claim.sub','90000000-0000-0000-0000-000000000001',false);
 begin
   perform public.hj_courtside('save',jsonb_build_object('version',0,'book',next_book));
   raise exception 'stale deletion accepted';
 exception when others then if sqlerrm <> 'Revision conflict' then raise; end if; end;
 answer := public.hj_courtside('read');
 assert jsonb_array_length(answer->'grants')=2, 'stale deletion changed grants';
 assert jsonb_array_length(answer->'invites')=2, 'stale deletion changed invitations';
 assert jsonb_array_length(answer->'pending')=2, 'stale deletion changed requests';
 assert answer#>>'{codes,a}' is not null, 'stale deletion changed codes';
 assert public.hj_courtside('save',jsonb_build_object('version',1,'book',next_book))='2'::jsonb;
 answer := public.hj_courtside('read');
 assert answer#>>'{owner,book,teams,0,id}'='b', 'wrong team retained';
 assert answer#>'{owner,book,games}'='[]'::jsonb, 'deleted games retained';
 assert jsonb_array_length(answer->'grants')=1, 'remaining team grant removed';
 assert answer#>>'{grants,0,team}'='b', 'deleted team grant retained';
 assert jsonb_array_length(answer->'invites')=1, 'remaining team invitation removed';
 assert answer#>>'{invites,0,team}'='b', 'deleted team invitation retained';
 assert jsonb_array_length(answer->'pending')=1, 'remaining team request removed';
 assert answer#>>'{pending,0,team}'='b', 'deleted team request retained';
 assert answer#>>'{codes,a}' is null and answer#>>'{codes,b}' is not null, 'wrong code removed';
 perform set_config('request.jwt.claim.sub','90000000-0000-0000-0000-000000000002',false);
 answer := public.hj_courtside('read');
 assert jsonb_array_length(answer->'grants')=1 and answer#>>'{grants,0,team}'='a', 'other coach affected';
 assert jsonb_array_length(answer->'invites')=1, 'other coach invitations affected';
 assert jsonb_array_length(answer->'pending')=1, 'other coach requests affected';
 assert answer#>>'{codes,a}' is not null, 'other coach code affected';
 perform set_config('request.jwt.claim.sub','90000000-0000-0000-0000-000000000001',false);
 assert public.hj_courtside('save','{"version":2,"book":{"active":null,"teams":[],"games":[]}}')='3'::jsonb;
 answer := public.hj_courtside('read');
 assert answer->'grants'='[]'::jsonb and answer->'invites'='[]'::jsonb
   and answer->'pending'='[]'::jsonb and answer->'codes'='{}'::jsonb,
   'last-team deletion left sharing access';
 perform set_config('request.jwt.claim.sub','90000000-0000-0000-0000-000000000003',false);
 answer := public.hj_courtside('read');
 assert jsonb_array_length(answer->'feeds')=1, 'viewer still sees deleted teams';
 assert answer#>>'{feeds,0,book,teams,0,name}'='Other Falcons', 'viewer lost other coach access';
end $$;
reset role;