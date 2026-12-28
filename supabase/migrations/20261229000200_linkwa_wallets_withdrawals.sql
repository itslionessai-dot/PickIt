create table if not exists public.linkwa_wallet_links (
  user_id uuid primary key references auth.users(id) on delete cascade,
  external_user_id text not null unique,
  external_wallet_id text not null unique,
  phone_number text not null,
  status text not null default 'active' check (status in ('pending','active','failed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.linkwa_wallet_links enable row level security;
revoke all on public.linkwa_wallet_links from anon, authenticated;
grant all on public.linkwa_wallet_links to service_role;

create or replace function public.pickit_linkwa_request_withdrawal(
  p_user_id uuid,
  p_amount numeric,
  p_mobile_number text
) returns jsonb
language plpgsql security definer set search_path = ''
as $function$
declare
  v_status text;
  v_balance numeric(14,2);
  v_id uuid;
  v_reference text;
  v_external_user_id text;
  v_external_wallet_id text;
begin
  if p_amount is null or p_amount < 1 or p_amount > 500 or round(p_amount,2) <> p_amount then
    raise exception 'Withdrawal amount must be between $1.00 and $500.00.';
  end if;
  if p_mobile_number is null or p_mobile_number !~ '^263(77|78|71|73|74|75|79)[0-9]{7}$' then
    raise exception 'Enter a valid Zimbabwe mobile number in international format.';
  end if;
  select status into v_status from public.profiles where id=p_user_id for update;
  if not found or v_status <> 'active' then raise exception 'Account is not active.'; end if;
  select external_user_id, external_wallet_id into v_external_user_id, v_external_wallet_id
    from public.linkwa_wallet_links where user_id=p_user_id and status='active';
  if v_external_user_id is null or v_external_wallet_id is null then
    raise exception 'Link your Linkwa wallet before requesting a withdrawal.';
  end if;
  select coalesce(sum(case
    when status='succeeded' and kind in ('deposit','refund','adjustment') then amount
    when status='succeeded' and kind in ('withdrawal','payout','fee') then -amount
    when status in ('pending','processing') and kind='withdrawal' then -amount
    else 0 end),0)
    into v_balance from public.wallet_transactions where user_id=p_user_id;
  if v_balance < p_amount then raise exception 'Insufficient available balance.'; end if;
  v_reference := 'LKW-WD-' || replace(gen_random_uuid()::text,'-','');
  insert into public.wallet_transactions(user_id,kind,amount,status,reference,provider,metadata)
  values(p_user_id,'withdrawal',p_amount,'pending',v_reference,'linkwa',
    jsonb_build_object('destination_phone',p_mobile_number,'external_user_id',v_external_user_id,
      'external_wallet_id',v_external_wallet_id,'payout_state','awaiting_admin_approval'))
  returning id into v_id;
  return jsonb_build_object('id',v_id,'reference',v_reference,'reserved_amount',p_amount,
    'available_balance_after_reservation',v_balance-p_amount);
end;
$function$;
revoke all on function public.pickit_linkwa_request_withdrawal(uuid,numeric,text) from public, anon, authenticated;
grant execute on function public.pickit_linkwa_request_withdrawal(uuid,numeric,text) to service_role;
