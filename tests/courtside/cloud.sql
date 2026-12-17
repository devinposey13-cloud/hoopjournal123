-- Disposable database ONLY. Run after the mock auth schema and migration.
insert into auth.users(id,email,email_confirmed_at) values
 ('10000000-0000-0000-0000-000000000001','coach@example.test',now()),
 ('10000000-0000-0000-0000-000000000002','parent@example.test',now()),
 ('10000000-0000-0000-0000-000000000003','other@example.test',now()),
 ('10000000-0000-0000-0000-000000000004','pending@example.test',null);
insert into public.player_settings values ('20000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000002');
insert into hj_courtside.coaches(id) values ('10000000-0000-0000-0000-000000000001');
set role authenticated;
do $$
declare
 coach uuid := '10000000-0000-0000-0000-000000000001';
 family uuid := '10000000-0000-0000-0000-000000000002';
 answer jsonb;
 invitation text;
 book jsonb := '{"teams":[{"id":"a","name":"Falcons","players":[{"id":"p","name":"Taylor"},{"id":"b","name":"Teammate"}]},{"id":"b","name":"Hidden"}],
 "games":[{"id":"g","tid":"a","done":true,"notes":"secret","players":[{"id":"p"},{"id":"b"}],"events":[{"p":"p","k":"AST"},{"p":"b","k":"STL"}]},{"id":"live","tid":"a","done":false},{"id":"hidden","tid":"b","done":true}]}'::jsonb;
begin
 perform set_config('request.jwt.claim.sub',coach::text,false);
 answer:=public.hj_courtside('save',jsonb_build_object('version',0,'book',book));
 assert answer='1'::jsonb;
 begin
  perform public.hj_courtside('save',jsonb_build_object('version',0,'book',book));
  raise exception 'stale write accepted';
 exception when others then if sqlerrm <> 'Revision conflict' then raise;end if;end;
 perform public.hj_courtside('grant','{"team":"a","email":"Parent@example.test"}');
 perform set_config('request.jwt.claim.sub',family::text,false);
 answer:=public.hj_courtside('read');
 assert jsonb_array_length(answer->'feeds')=1;
 assert jsonb_array_length(answer#>'{feeds,0,book,games}')=1;
 assert answer::text !~ 'secret|Hidden|live|hidden|example.test';
 assert answer#>>'{feeds,0,book,teams,0,name}'='Falcons';
 begin
  perform public.hj_courtside('grant','{"team":"a","email":"other@example.test"}');
  raise exception 'self-grant accepted';
 exception when others then if sqlerrm <> 'Coach access required' then raise;end if;end;
 begin
  perform public.hj_courtside('save','{}');
  raise exception 'viewer write accepted';
 exception when others then if sqlerrm <> 'Invalid or oversized scorebook' then raise;end if;end;
 -- A viewer may start a scorebook of their own; it never touches the coach's.
 assert public.hj_courtside('read')->'owner'='null'::jsonb;
 perform set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000003',false);
 assert public.hj_courtside('read')->'feeds'='[]'::jsonb;
 perform set_config('request.jwt.claim.sub',coach::text,false);
 perform public.hj_courtside('grant','{"team":"a","email":"parent@example.test","athlete":"p"}');
 perform set_config('request.jwt.claim.sub',family::text,false);
 answer:=public.hj_courtside('read');
 assert answer::text !~ 'Teammate|STL';
 invitation:=answer#>>'{feeds,0,id}';
 perform public.hj_courtside('link',jsonb_build_object('id',invitation,'profile','20000000-0000-0000-0000-000000000002'));
 assert public.hj_courtside('linked','{"profile":"20000000-0000-0000-0000-000000000002"}')::text like '%AST%';
 perform set_config('request.jwt.claim.sub',coach::text,false);
 perform public.hj_courtside('save',jsonb_build_object('version',1,'book',jsonb_set(book,'{games,0,done}','false')));
 perform set_config('request.jwt.claim.sub',family::text,false);
 assert public.hj_courtside('read')#>'{feeds,0,book,games}'='[]'::jsonb;
 perform set_config('request.jwt.claim.sub',coach::text,false);
 perform public.hj_courtside('save',jsonb_build_object('version',2,'book',jsonb_set(book,'{games,0,events,0,k}','"BLK"')));
 perform set_config('request.jwt.claim.sub',family::text,false);
 assert public.hj_courtside('read')::text like '%BLK%';
 perform set_config('request.jwt.claim.sub',coach::text,false);
 perform public.hj_courtside('revoke',jsonb_build_object('id',invitation));
 perform set_config('request.jwt.claim.sub',family::text,false);
 assert public.hj_courtside('read')->'feeds'='[]'::jsonb;
 perform set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000004',false);
 begin
  perform public.hj_courtside('read');
  raise exception 'Unconfirmed user accepted';
 exception when others then if sqlerrm <> 'Verified account required' then raise;end if;end;
end $$;
