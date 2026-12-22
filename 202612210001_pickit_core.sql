-- PickIt core schema. Apply in Supabase SQL Editor to the existing PickIt project.
create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text unique,
  phone text,
  status text not null default 'pending' check (status in ('pending','active','suspended','rejected')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.admin_users (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.challenges (
  id uuid primary key default gen_random_uuid(),
  creator_id uuid not null references auth.users(id),
  code text not null unique check (code ~ '^[A-Z]{6}$'),
  title text not null check (char_length(title) between 3 and 80),
  description text not null default '',
  stake numeric(10,2) not null check (stake in (1,5,10,20,30,50)),
  status text not null default 'open' check (status in ('open','pending_review','active','completed','cancelled','disputed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.picks (
  id uuid primary key default gen_random_uuid(),
  challenge_id uuid not null references public.challenges(id) on delete cascade,
  user_id uuid not null references auth.users(id),
  side text not null check (side in ('black','yellow')),
  status text not null default 'pending' check (status in ('pending','accepted','rejected','withdrawn')),
  created_at timestamptz not null default now(),
  unique(challenge_id,user_id)
);

create table if not exists public.wallet_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id),
  kind text not null check (kind in ('deposit','withdrawal','refund','adjustment','payout','fee')),
  amount numeric(12,2) not null check (amount > 0),
  status text not null default 'pending' check (status in ('pending','processing','succeeded','failed','rejected','reversed')),
  reference text unique,
  provider text,
  provider_reference text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.payment_events (
  id uuid primary key default gen_random_uuid(),
  provider text not null,
  provider_event_id text,
  event_type text not null,
  status text not null default 'received',
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  unique(provider,provider_event_id)
);

create table if not exists public.admin_audit_log (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references auth.users(id),
  action text not null,
  target_type text,
  target_id text,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists challenges_status_created_idx on public.challenges(status,created_at desc);
create index if not exists challenges_creator_idx on public.challenges(creator_id);
create index if not exists picks_user_idx on public.picks(user_id);
create index if not exists picks_challenge_idx on public.picks(challenge_id);
create index if not exists wallet_user_created_idx on public.wallet_transactions(user_id,created_at desc);
create index if not exists payment_events_created_idx on public.payment_events(created_at desc);

-- Create a profile automatically. User metadata is only copied as profile data, never used for authorization.
create or replace function public.handle_new_pickit_user()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.profiles(id,username,phone,status)
  values(new.id, nullif(new.raw_user_meta_data->>'username',''), nullif(new.raw_user_meta_data->>'phone',''), 'pending')
  on conflict(id) do nothing;
  return new;
end;
$$;
drop trigger if exists on_pickit_auth_user_created on auth.users;
create trigger on_pickit_auth_user_created after insert on auth.users
for each row execute function public.handle_new_pickit_user();

alter table public.profiles enable row level security;
alter table public.admin_users enable row level security;
alter table public.challenges enable row level security;
alter table public.picks enable row level security;
alter table public.wallet_transactions enable row level security;
alter table public.payment_events enable row level security;
alter table public.admin_audit_log enable row level security;

drop policy if exists "profiles select own" on public.profiles;
create policy "profiles select own" on public.profiles for select to authenticated using ((select auth.uid())=id);
drop policy if exists "profiles update own safe fields" on public.profiles;
create policy "profiles update own safe fields" on public.profiles for update to authenticated using ((select auth.uid())=id) with check ((select auth.uid())=id);
-- Users cannot insert profiles, set status, or access admin membership. Server service-role handles trusted operations.
drop policy if exists "admin users no client access" on public.admin_users;
create policy "admin users no client access" on public.admin_users for select to authenticated using (false);

drop policy if exists "challenges public read" on public.challenges;
create policy "challenges public read" on public.challenges for select to authenticated using (true);
drop policy if exists "challenges no client insert" on public.challenges;
create policy "challenges no client insert" on public.challenges for insert to authenticated with check (false);
drop policy if exists "challenges no client update" on public.challenges;
create policy "challenges no client update" on public.challenges for update to authenticated using (false) with check (false);
drop policy if exists "challenges no client delete" on public.challenges;
create policy "challenges no client delete" on public.challenges for delete to authenticated using (false);

drop policy if exists "picks read own" on public.picks;
create policy "picks read own" on public.picks for select to authenticated using ((select auth.uid())=user_id);
drop policy if exists "picks no client insert" on public.picks;
create policy "picks no client insert" on public.picks for insert to authenticated with check (false);
drop policy if exists "picks no client update" on public.picks;
create policy "picks no client update" on public.picks for update to authenticated using (false) with check (false);

drop policy if exists "wallet read own" on public.wallet_transactions;
create policy "wallet read own" on public.wallet_transactions for select to authenticated using ((select auth.uid())=user_id);
drop policy if exists "wallet no client write" on public.wallet_transactions;
create policy "wallet no client write" on public.wallet_transactions for all to authenticated using (false) with check (false);

drop policy if exists "payment events no client access" on public.payment_events;
create policy "payment events no client access" on public.payment_events for all to authenticated using (false) with check (false);
drop policy if exists "audit no client access" on public.admin_audit_log;
create policy "audit no client access" on public.admin_audit_log for all to authenticated using (false) with check (false);

grant select on public.challenges to authenticated;
grant select on public.profiles to authenticated;
grant update(username,phone) on public.profiles to authenticated;
grant select on public.picks to authenticated;
grant select on public.wallet_transactions to authenticated;

-- Admin bootstrap: after creating your first Supabase Auth user, run:
-- insert into public.admin_users(user_id) values ('YOUR_AUTH_USER_UUID');
-- Never expose service_role key in browser code.
