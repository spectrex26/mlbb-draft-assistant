-- =====================================================================
--  MLBB DRAFT ASSISTANT - DATABASE SETUP  (supabase/setup.sql)
-- ---------------------------------------------------------------------
--  Run ONCE in Supabase: Dashboard -> SQL Editor -> New query -> paste
--  everything -> Run. Safe to run again (it replaces the functions).
--
--  What it creates
--   1. public_matches : matches logged by everyone in Solo / public mode.
--                       Anyone can READ. Adding only through
--                       add_public_match() which checks the data and
--                       limits each device to 30 matches per day.
--   2. teams          : team name + a HASH of the team code (the real code
--                       is never stored).
--   3. team_matches   : private training matches. Nobody can read or write
--                       this table directly; only through the team_*()
--                       functions, which need the correct team code.
--   4. Clean-up       : matches older than ~270 days (about 8 patches) are
--                       deleted automatically while new matches are added.
--                       The website itself only uses the latest 5 patches.
--
--  Security model: the website uses the PUBLISHABLE key, which is public.
--  Row Level Security is ON for every table, and the anon role gets only
--  what is granted below.
-- =====================================================================

create extension if not exists pgcrypto with schema extensions;

-- ---------- 1. Tables ----------
create table if not exists public.public_matches (
  id           text primary key check (char_length(id) between 6 and 64),
  played_on    date not null,
  mode         text check (char_length(mode) <= 20),
  tier         text check (tier is null or tier in ('epic', 'legend', 'mythic')),   -- rank tier (patch-004)
  blue         jsonb not null,          -- { "picks": [ {"heroId": 1, "lane": "Jungle"} x5 ], "bans": [ids] }
  red          jsonb not null,
  winner       text not null check (winner in ('blue', 'red')),
  duration_min numeric check (duration_min is null or duration_min between 1 and 60),
  blue_kills   int check (blue_kills is null or blue_kills between 0 and 150),
  red_kills    int check (red_kills is null or red_kills between 0 and 150),
  device       text not null check (char_length(device) between 8 and 64),
  fingerprint  text not null unique,    -- same draft + result can't be added twice
  created_at   timestamptz not null default now()
);

create table if not exists public.teams (
  code_hash  text primary key,
  name       text not null check (char_length(name) between 1 and 30),
  use_pro    boolean not null default true,   -- false = suggestions use ONLY the team's own matches
  created_at timestamptz not null default now()
);
alter table public.teams add column if not exists use_pro boolean not null default true;

create table if not exists public.team_matches (
  id           text primary key check (char_length(id) between 6 and 64),
  code_hash    text not null references public.teams(code_hash) on delete cascade,
  played_on    date not null,
  mode         text check (char_length(mode) <= 20),
  tier         text check (tier is null or tier in ('epic', 'legend', 'mythic')),   -- rank tier (patch-004)
  blue         jsonb not null,
  red          jsonb not null,
  winner       text not null check (winner in ('blue', 'red')),
  our_side     text check (our_side in ('blue', 'red')),
  duration_min numeric check (duration_min is null or duration_min between 1 and 60),
  blue_kills   int check (blue_kills is null or blue_kills between 0 and 150),
  red_kills    int check (red_kills is null or red_kills between 0 and 150),
  notes        text check (char_length(notes) <= 300),
  created_at   timestamptz not null default now()
);
create index if not exists team_matches_team_date on public.team_matches (code_hash, played_on);
create index if not exists public_matches_date on public.public_matches (played_on);
create index if not exists public_matches_device on public.public_matches (device, created_at);

-- ---------- 2. Row Level Security ----------
alter table public.public_matches enable row level security;
alter table public.teams          enable row level security;
alter table public.team_matches   enable row level security;

-- Everyone may read public matches (but not the device column, see grant below)
drop policy if exists "anyone can read public matches" on public.public_matches;
create policy "anyone can read public matches" on public.public_matches
  for select to anon, authenticated using (true);

-- Column-level grant: the device id is NOT readable
revoke all on public.public_matches from anon, authenticated;
grant select (id, played_on, mode, tier, blue, red, winner, duration_min, blue_kills, red_kills, created_at)
  on public.public_matches to anon, authenticated;

-- teams / team_matches: no policies and no grants -> only reachable through the functions below
revoke all on public.teams        from anon, authenticated;
revoke all on public.team_matches from anon, authenticated;

-- ---------- 3. Helpers ----------
-- A side must have exactly 5 picks with hero ids 1-300
create or replace function public._valid_side(s jsonb) returns boolean
language sql immutable set search_path = public as $$
  select jsonb_typeof(s) = 'object'
     and jsonb_typeof(s -> 'picks') = 'array'
     and jsonb_array_length(s -> 'picks') = 5
     and not exists (
       select 1 from jsonb_array_elements(s -> 'picks') p
       where coalesce(p ->> 'heroId', '') !~ '^[0-9]{1,3}$'
          or (p ->> 'heroId')::int not between 1 and 300
     );
$$;

-- Rank tier of a match: only known names, and only for Rank mode (patch-004)
create or replace function public._tier(m jsonb) returns text
language sql immutable set search_path = public as $$
  select case when m ->> 'mode' = 'rank' and m ->> 'tier' in ('epic', 'legend', 'mythic') then m ->> 'tier' end;
$$;

create or replace function public._code_hash(code text) returns text
language sql immutable set search_path = public, extensions as $$
  select encode(extensions.digest(upper(trim(code)), 'sha256'), 'hex');
$$;

create or replace function public._check_match(m jsonb) returns void
language plpgsql set search_path = public as $$
begin
  if not public._valid_side(m -> 'blue') or not public._valid_side(m -> 'red') then
    raise exception 'Each team needs exactly 5 valid picks';
  end if;
  if coalesce(m ->> 'winner', '') not in ('blue', 'red') then
    raise exception 'Winner must be blue or red';
  end if;
  if (m ->> 'date')::date not between current_date - 400 and current_date + 1 then
    raise exception 'Match date out of range';
  end if;
end $$;

-- ---------- 4. Public matches ----------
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

-- ---------- 5. Teams ----------
create or replace function public.create_team(code text, team_name text) returns text
language plpgsql security definer set search_path = public as $$
begin
  if upper(coalesce(code, '')) !~ '^TM-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{2}$' then raise exception 'Bad team code'; end if;
  insert into public.teams (code_hash, name) values (public._code_hash(code), left(coalesce(nullif(trim(team_name), ''), 'Team'), 30))
  on conflict (code_hash) do nothing;
  return (select name from public.teams where code_hash = public._code_hash(code));
end $$;

-- Team name for a code, or null if no such team (used to JOIN a team)
create or replace function public.team_info(code text) returns text
language sql stable security definer set search_path = public as $$
  select name from public.teams where code_hash = public._code_hash(code);
$$;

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

create or replace function public.team_delete_match(code text, match_id text) returns boolean
language sql security definer set search_path = public as $$
  delete from public.team_matches where code_hash = public._code_hash(code) and id = match_id returning true;
$$;

-- Delete a team created by mistake: ONLY if it has no matches yet
-- (a team with data is never deleted online, so one member can't wipe it)
create or replace function public.delete_team(code text) returns text
language plpgsql security definer set search_path = public as $$
declare h text := public._code_hash(code);
begin
  if not exists (select 1 from public.teams where code_hash = h) then return 'not_found'; end if;
  if exists (select 1 from public.team_matches where code_hash = h) then return 'has_matches'; end if;
  delete from public.teams where code_hash = h;
  return 'deleted';
end $$;

-- Shared "use pro player data?" answer of a team (see patch-003)
create or replace function public.team_settings(code text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('name', name, 'usePro', use_pro)
  from public.teams where code_hash = public._code_hash(code);
$$;

create or replace function public.team_set_use_pro(code text, use_pro boolean) returns boolean
language sql security definer set search_path = public as $$
  update public.teams set use_pro = coalesce(team_set_use_pro.use_pro, true)
  where code_hash = public._code_hash(code)
  returning true;
$$;

-- ---------- 6. Who may call what ----------
revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function public.add_public_match(jsonb, text)        to anon, authenticated;
grant execute on function public.create_team(text, text)              to anon, authenticated;
grant execute on function public.team_info(text)                      to anon, authenticated;
grant execute on function public.team_add_match(text, jsonb)          to anon, authenticated;
grant execute on function public.team_list_matches(text, date)        to anon, authenticated;
grant execute on function public.team_delete_match(text, text)        to anon, authenticated;
grant execute on function public.delete_team(text)                    to anon, authenticated;
grant execute on function public.team_settings(text)                  to anon, authenticated;
grant execute on function public.team_set_use_pro(text, boolean)      to anon, authenticated;

-- Tell the Data API to reload so the new tables/functions are visible
notify pgrst, 'reload schema';

select 'MLBB Draft Assistant database is ready' as result;
