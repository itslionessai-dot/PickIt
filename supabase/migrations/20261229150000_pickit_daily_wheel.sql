create table if not exists public.pickit_daily_wheel_spins (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  reward numeric(12,2) not null check (reward >= 0),
  first_trial boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists pickit_daily_wheel_user_created_idx
  on public.pickit_daily_wheel_spins(user_id, created_at desc);
alter table public.pickit_daily_wheel_spins enable row level security;
drop policy if exists "players can read their wheel spins" on public.pickit_daily_wheel_spins;
create policy "players can read their wheel spins" on public.pickit_daily_wheel_spins
  for select to authenticated using (auth.uid() = user_id);

create or replace function public.pickit_spin_daily_wheel(p_user_id uuid)
returns jsonb language plpgsql security definer set search_path = ''
as $function$
declare
  v_profile public.profiles%rowtype;
  v_last timestamptz;
  v_first boolean;
  v_reward numeric(12,2);
  v_balance numeric(14,2);
  v_wait integer;
begin
  if auth.uid() is not null and auth.uid() <> p_user_id then
    raise exception 'You can only spin your own wheel.';
  end if;
  select * into v_profile from public.profiles where id=p_user_id for update;
  if not found then raise exception 'PickIt profile not found.'; end if;
  if v_profile.status <> 'active' then raise exception 'Your account must be active to spin.'; end if;

  select created_at into v_last from public.pickit_daily_wheel_spins
   where user_id=p_user_id order by created_at desc limit 1;
  if v_last is not null and v_last > now() - interval '24 hours' then
    v_wait := greatest(1, ceil(extract(epoch from (v_last + interval '24 hours' - now())))::integer);
    return jsonb_build_object('ok',false,'cooldown_seconds',v_wait,'next_spin_at',v_last + interval '24 hours',
      'balance',coalesce(v_profile.demo_balance,0));
  end if;

  v_first := v_last is null;
  if v_first then
    -- The first trial for every account is guaranteed to receive a positive prize.
    v_reward := (array[5,10,20])[1 + floor(random()*3)::integer]::numeric;
  else
    v_reward := (array[0,0,1,2,3,5,10,20])[1 + floor(random()*8)::integer]::numeric;
  end if;

  update public.profiles set demo_balance=coalesce(demo_balance,0)+v_reward, updated_at=now()
   where id=p_user_id returning demo_balance into v_balance;
  insert into public.pickit_daily_wheel_spins(user_id,reward,first_trial)
   values(p_user_id,v_reward,v_first);
  return jsonb_build_object('ok',true,'reward',v_reward,'first_trial',v_first,
    'balance',v_balance,'next_spin_at',now()+interval '24 hours');
end;
$function$;
revoke all on function public.pickit_spin_daily_wheel(uuid) from public, anon, authenticated;
grant execute on function public.pickit_spin_daily_wheel(uuid) to service_role;