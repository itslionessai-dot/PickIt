create table if not exists public.arm_wrestling_matches (
  id uuid primary key default gen_random_uuid(),
  player_one_id uuid not null references auth.users(id) on delete restrict,
  player_two_id uuid references auth.users(id) on delete restrict,
  status text not null default 'waiting' check (status in ('waiting','active','completed','cancelled')),
  player_one_power numeric(5,2) not null default 50 check (player_one_power between 0 and 100),
  player_two_power numeric(5,2) not null default 50 check (player_two_power between 0 and 100),
  winner_id uuid references auth.users(id) on delete restrict,
  player_one_last_pull timestamptz,
  player_two_last_pull timestamptz,
  created_at timestamptz not null default now(),
  started_at timestamptz,
  updated_at timestamptz not null default now(),
  completed_at timestamptz,
  constraint arm_wrestling_distinct_players check (player_two_id is null or player_two_id <> player_one_id)
);
create index if not exists arm_wrestling_waiting_idx on public.arm_wrestling_matches(created_at) where status='waiting';
create index if not exists arm_wrestling_players_idx on public.arm_wrestling_matches(player_one_id,player_two_id,status);

create table if not exists public.checkers_scheduled_games (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  creator_id uuid not null references auth.users(id) on delete restrict,
  opponent_id uuid references auth.users(id) on delete restrict,
  scheduled_at timestamptz not null,
  status text not null default 'open' check (status in ('open','scheduled','active','completed','cancelled')),
  board jsonb not null,
  current_turn text not null default 'red' check (current_turn in ('red','black')),
  turn_expires_at timestamptz,
  winner_id uuid references auth.users(id) on delete restrict,
  turn_number integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  started_at timestamptz,
  completed_at timestamptz,
  constraint checkers_scheduled_distinct_players check (opponent_id is null or opponent_id <> creator_id)
);
create index if not exists checkers_scheduled_open_idx on public.checkers_scheduled_games(scheduled_at) where status in ('open','scheduled','active');
create index if not exists checkers_scheduled_players_idx on public.checkers_scheduled_games(creator_id,opponent_id,status);

alter table public.arm_wrestling_matches enable row level security;
alter table public.checkers_scheduled_games enable row level security;
drop policy if exists "players can read their arm wrestling matches" on public.arm_wrestling_matches;
create policy "players can read their arm wrestling matches" on public.arm_wrestling_matches for select to authenticated using (auth.uid() = player_one_id or auth.uid() = player_two_id);
drop policy if exists "players can read their scheduled checkers games" on public.checkers_scheduled_games;
create policy "players can read their scheduled checkers games" on public.checkers_scheduled_games for select to authenticated using (auth.uid() = creator_id or auth.uid() = opponent_id or status in ('open','scheduled'));

create or replace function public.pickit_arm_wrestling_queue(p_user_id uuid)
returns public.arm_wrestling_matches language plpgsql security definer set search_path = ''
as $function$
declare v_match public.arm_wrestling_matches%rowtype; v_profile_status text;
begin
  select status into v_profile_status from public.profiles where id=p_user_id;
  if v_profile_status is distinct from 'active' then raise exception 'Your PickIt account must be active to play.'; end if;
  perform pg_advisory_xact_lock(hashtext('pickit-arm-wrestling-queue'));
  select * into v_match from public.arm_wrestling_matches where status in ('waiting','active') and (player_one_id=p_user_id or player_two_id=p_user_id) order by created_at desc limit 1 for update;
  if found then return v_match; end if;
  select * into v_match from public.arm_wrestling_matches where status='waiting' and player_two_id is null and player_one_id<>p_user_id order by created_at asc limit 1 for update skip locked;
  if found then
    update public.arm_wrestling_matches set player_two_id=p_user_id,status='active',started_at=now(),updated_at=now() where id=v_match.id returning * into v_match;
    return v_match;
  end if;
  insert into public.arm_wrestling_matches(player_one_id,status) values(p_user_id,'waiting') returning * into v_match;
  return v_match;
end;
$function$;

create or replace function public.pickit_arm_wrestling_pull(p_user_id uuid,p_match_id uuid)
returns public.arm_wrestling_matches language plpgsql security definer set search_path = ''
as $function$
declare v_match public.arm_wrestling_matches%rowtype; v_power numeric(5,2); v_last timestamptz; v_winner uuid;
begin
  select * into v_match from public.arm_wrestling_matches where id=p_match_id for update;
  if not found or v_match.status <> 'active' then raise exception 'This arm-wrestling match is not active.'; end if;
  if p_user_id=v_match.player_one_id then v_last:=v_match.player_one_last_pull; v_power:=least(100,v_match.player_one_power+5+floor(random()*4));
  elsif p_user_id=v_match.player_two_id then v_last:=v_match.player_two_last_pull; v_power:=least(100,v_match.player_two_power+5+floor(random()*4));
  else raise exception 'You are not a player in this match.'; end if;
  if v_last is not null and v_last > now()-interval '180 milliseconds' then raise exception 'Too many pulls. Try again.'; end if;
  if v_power>=100 then v_winner:=p_user_id; end if;
  if p_user_id=v_match.player_one_id then
    update public.arm_wrestling_matches set player_one_power=v_power,player_one_last_pull=now(),winner_id=v_winner,status=case when v_winner is null then 'active' else 'completed' end,updated_at=now(),completed_at=case when v_winner is null then null else now() end where id=p_match_id returning * into v_match;
  else
    update public.arm_wrestling_matches set player_two_power=v_power,player_two_last_pull=now(),winner_id=v_winner,status=case when v_winner is null then 'active' else 'completed' end,updated_at=now(),completed_at=case when v_winner is null then null else now() end where id=p_match_id returning * into v_match;
  end if;
  return v_match;
end;
$function$;
revoke all on function public.pickit_arm_wrestling_queue(uuid) from public,anon,authenticated;
revoke all on function public.pickit_arm_wrestling_pull(uuid,uuid) from public,anon,authenticated;
grant execute on function public.pickit_arm_wrestling_queue(uuid) to service_role;
grant execute on function public.pickit_arm_wrestling_pull(uuid,uuid) to service_role;
do $publication$
begin
  if exists(select 1 from pg_publication where pubname='supabase_realtime') then
    if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='arm_wrestling_matches') then alter publication supabase_realtime add table public.arm_wrestling_matches; end if;
    if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='checkers_scheduled_games') then alter publication supabase_realtime add table public.checkers_scheduled_games; end if;
  end if;
end;
$publication$;
