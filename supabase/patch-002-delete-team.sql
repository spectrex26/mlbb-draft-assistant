-- =====================================================================
--  PATCH 002 - delete a team created by mistake  (supabase/patch-002-delete-team.sql)
--  Run ONCE in Supabase: SQL Editor -> New query -> paste -> Run.
--  (Already included in setup.sql for new projects.)
--
--  delete_team(code) removes a team ONLY if it has no matches yet.
--  A team with matches is never deleted online, so one member can't wipe
--  the whole team's training data.
-- =====================================================================

create or replace function public.delete_team(code text) returns text
language plpgsql security definer set search_path = public as $$
declare h text := public._code_hash(code);
begin
  if not exists (select 1 from public.teams where code_hash = h) then return 'not_found'; end if;
  if exists (select 1 from public.team_matches where code_hash = h) then return 'has_matches'; end if;
  delete from public.teams where code_hash = h;
  return 'deleted';
end $$;

revoke execute on function public.delete_team(text) from public;
grant execute on function public.delete_team(text) to anon, authenticated;

-- Clean up the two empty test teams made while testing the website
delete from public.teams t
where t.code_hash in (public._code_hash('TM-TEST-ONLY-Z9'), public._code_hash('TM-C56V-XZD4-GX'))
  and not exists (select 1 from public.team_matches m where m.code_hash = t.code_hash);

notify pgrst, 'reload schema';

select 'Patch 002 installed: teams created by mistake can now be deleted' as result;

