-- LiftLog schema. Every table is prefixed wk_, so this can go into an existing personal Supabase
-- project (e.g. your household-spending one) without colliding with anything.
-- Paste the whole file into Supabase → SQL Editor → Run. Safe to run more than once.

-- 1) Whole-app backup: one row per user, holding the full app state as JSON.
create table if not exists public.wk_state (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  data       jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.wk_state enable row level security;
drop policy if exists "wk_state own" on public.wk_state;
create policy "wk_state own" on public.wk_state
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- 2) Private token the iOS Shortcut uses to identify you (the Shortcut can't sign in).
create table if not exists public.wk_tokens (
  user_id uuid primary key references auth.users(id) on delete cascade,
  token   text not null unique
);
alter table public.wk_tokens enable row level security;
drop policy if exists "wk_tokens own" on public.wk_tokens;
create policy "wk_tokens own" on public.wk_tokens
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- 3) Inbox the Shortcut drops Apple Watch calories into; the app picks them up and marks them consumed.
create table if not exists public.wk_energy (
  id          bigserial primary key,
  user_id     uuid not null references auth.users(id) on delete cascade,
  active_kcal numeric not null,
  minutes     numeric,
  consumed    boolean not null default false,
  created_at  timestamptz not null default now()
);
alter table public.wk_energy enable row level security;
drop policy if exists "wk_energy own" on public.wk_energy;
create policy "wk_energy own" on public.wk_energy
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- 4) The only thing the Shortcut can call. It runs with owner rights, checks the token,
--    and can do nothing except insert one calorie row for that token's user.
create or replace function public.wk_import_energy(p_token text, p_kcal numeric, p_minutes numeric default null)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare v_uid uuid;
begin
  select user_id into v_uid from public.wk_tokens where token = p_token;
  if v_uid is null then
    raise exception 'invalid token';
  end if;
  if p_kcal is null or p_kcal < 0 or p_kcal > 5000 then
    raise exception 'kcal out of range';
  end if;
  insert into public.wk_energy (user_id, active_kcal, minutes) values (v_uid, p_kcal, p_minutes);
  return json_build_object('ok', true, 'kcal', p_kcal);
end;
$$;
revoke all on function public.wk_import_energy(text, numeric, numeric) from public;
grant execute on function public.wk_import_energy(text, numeric, numeric) to anon, authenticated;
