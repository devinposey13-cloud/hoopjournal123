DO $migration$
DECLARE
 definition text := pg_get_functiondef('public.hj_courtside(text,jsonb)'::regprocedure);
 anchor text := $anchor$   if not found then raise exception 'Revision conflict'; end if;
   return result;$anchor$;
 replacement text := $replacement$   if not found then raise exception 'Revision conflict'; end if;
   -- Removing a team also removes its sharing metadata, in the same owner-only
   -- revision-checked transaction. A stale save cannot revoke any access.
   delete from hj_courtside.grants g where g.coach=actor
     and not exists(select 1 from jsonb_array_elements(doc->'teams') t where t->>'id'=g.team);
   delete from hj_courtside.invites i where i.coach=actor
     and not exists(select 1 from jsonb_array_elements(doc->'teams') t where t->>'id'=i.team);
   delete from hj_courtside.join_codes j where j.coach=actor
     and not exists(select 1 from jsonb_array_elements(doc->'teams') t where t->>'id'=j.team);
   delete from hj_courtside.join_requests r where r.coach=actor
     and not exists(select 1 from jsonb_array_elements(doc->'teams') t where t->>'id'=r.team);
   return result;$replacement$;
BEGIN
 if position(anchor in definition)=0 then raise exception 'Courtside save definition changed; inspect before migrating'; end if;
 EXECUTE replace(definition, anchor, replacement);
END;
$migration$;