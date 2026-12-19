-- =====================================================================
--  PATCH 004 - save the RANK TIER of every match
--  (supabase/patch-004-rank-tier.sql)
--  Run ONCE in Supabase: SQL Editor -> New query -> paste -> Run.
--  (Already included in setup.sql for new projects.) Safe to run again.
--
--  Why: in Rank mode the suggestions now use ONLY matches of the same
--  rank (an Epic draft learns from Epic matches only). For that the
--  online database has to remember the tier: 'epic', 'legend', 'mythic'
--  (empty for Tournament / Custom matches).
--  Matches uploaded before this patch have no tier, so they are not
--  used in Rank mode (they still count in Tournament / Custom mode).
-- =====================================================================

alter table public.public_matches add column if not exists tier text
  check (tier is null or tier in ('epic', 'legend', 'mythic'));
alter table public.team_matches add column if not exists tier text
  check (tier is null or tier in ('epic', 'legend', 'mythic'));

-- Everyone may read the tier of public matches (device stays hidden)
grant select (id, played_on, mode, tier, blue, red, winner, duration_min, blue_kills, red_kills, created_at)
  on public.public_matches to anon, authenticated;

-- Only accept known tier names; anything else is saved as empty
create or replace function public._tier(m jsonb) returns text
language sql immutable set search_path = public as $$
  select case when m ->> 'mode' = 'rank' and m ->> 'tier' in ('epic', 'legend', 'mythic') then m ->> 'tier' end;
$$;

revoke execute on function public._tier(jsonb) from public, anon, authenticated;

create or replace function public.add_public_match(m jsonb, device text) returns boolean
language plpgsql security definer set search_path = public as $$
declare fp text;
begin
  perform public._check_match(m);
  if char_length(coalesce(device, '')) not between 8 and 64 then raise exception 'Bad device id'; end if;
  if (select count(*) from public.public_matches p
      where p.device = add_public_match.device and p.created_at > now() - interval '1 day') >= 30 then
    raise exception 'Daily limit reached (30 matches per device per day)';
  end if;

  fp := md5((m ->> 'date') || (m -> 'blue' -> 'picks')::text || (m -> 'red' -> 'picks')::text || (m ->> 'winner'));
  insert into public.public_matches (id, played_on, mode, tier, blue, red, winner, duration_min, blue_kills, red_kills, device, fingerprint)
  values (m ->> 'id', (m ->> 'date')::date, left(m ->> 'mode', 20), public._tier(m), m -> 'blue', m -> 'red', m ->> 'winner',
          nullif(m ->> 'durationMin', '')::numeric, nullif(m ->> 'blueKills', '')::int, nullif(m ->> 'redKills', '')::int,
          device, fp)
  on conflict do nothing;

  -- Clean-up now and then: keep about 8 patches (~270 days)
  if random() < 0.05 then
    delete from public.public_matches where played_on < current_date - 270;
  end if;
  return true;
end $$;

create or replace function public.team_add_match(code text, m jsonb) returns boolean
language plpgsql security definer set search_path = public as $$
declare h text := public._code_hash(code);
begin
  if not exists (select 1 from public.teams where code_hash = h) then raise exception 'No team with this code'; end if;
  perform public._check_match(m);
  if (select count(*) from public.team_matches t where t.code_hash = h and t.created_at > now() - interval '1 day') >= 200 then
    raise exception 'Daily limit reached (200 matches per team per day)';
  end if;
  insert into public.team_matches (id, code_hash, played_on, mode, tier, blue, red, winner, our_side, duration_min, blue_kills, red_kills, notes)
  values (m ->> 'id', h, (m ->> 'date')::date, left(m ->> 'mode', 20), public._tier(m), m -> 'blue', m -> 'red', m ->> 'winner',
          nullif(m ->> 'ourSide', ''), nullif(m ->> 'durationMin', '')::numeric, nullif(m ->> 'blueKills', '')::int,
          nullif(m ->> 'redKills', '')::int, left(m ->> 'notes', 300))
  on conflict (id) do nothing;
  if random() < 0.05 then
    delete from public.team_matches where played_on < current_date - 270;
  end if;
  return true;
end $$;

create or replace function public.team_list_matches(code text, since date) returns setof jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', id, 'date', played_on, 'mode', mode, 'tier', tier, 'blue', blue, 'red', red, 'winner', winner,
    'ourSide', our_side, 'durationMin', duration_min, 'blueKills', blue_kills, 'redKills', red_kills, 'notes', notes)
  from public.team_matches
  where code_hash = public._code_hash(code) and played_on >= since
  order by played_on desc
  limit 5000;
$$;

notify pgrst, 'reload schema';

select 'Patch 004 installed: matches now remember their rank tier' as result;
