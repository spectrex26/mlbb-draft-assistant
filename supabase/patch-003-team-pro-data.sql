-- =====================================================================
--  PATCH 003 - one shared "use pro player data?" answer per team
--  (supabase/patch-003-team-pro-data.sql)
--  Run ONCE in Supabase: SQL Editor -> New query -> paste -> Run.
--  (Already included in setup.sql for new projects.) Safe to run again.
--
--  teams.use_pro : true  = suggestions use pro games + the team's matches
--                  false = ONLY the team's own training / scrim matches
--  Any member who has the team code can read or change it, the same way
--  any member can add matches.
-- =====================================================================

alter table public.teams add column if not exists use_pro boolean not null default true;

-- The team's shared settings, or null if no such team
create or replace function public.team_settings(code text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('name', name, 'usePro', use_pro)
  from public.teams where code_hash = public._code_hash(code);
$$;

-- Change the team's answer (true = pro + team matches, false = team matches only)
create or replace function public.team_set_use_pro(code text, use_pro boolean) returns boolean
language sql security definer set search_path = public as $$
  update public.teams set use_pro = coalesce(team_set_use_pro.use_pro, true)
  where code_hash = public._code_hash(code)
  returning true;
$$;

revoke execute on function public.team_settings(text) from public;
revoke execute on function public.team_set_use_pro(text, boolean) from public;
grant execute on function public.team_settings(text)               to anon, authenticated;
grant execute on function public.team_set_use_pro(text, boolean)   to anon, authenticated;

notify pgrst, 'reload schema';

select 'Patch 003 installed: each team now shares one answer for using pro player data' as result;
