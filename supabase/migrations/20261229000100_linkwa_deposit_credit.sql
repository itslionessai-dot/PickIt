create unique index if not exists wallet_transactions_linkwa_provider_reference_uidx
on public.wallet_transactions (provider_reference)
where provider = 'linkwa' and provider_reference is not null;

create or replace function public.pickit_linkwa_credit_deposit(
  p_transaction_id uuid,
  p_provider_reference text,
  p_paid_amount numeric,
  p_verification jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_tx public.wallet_transactions%rowtype;
  v_balance numeric(14,2);
  v_profile_status text;
begin
  if p_transaction_id is null
     or p_provider_reference is null
     or length(trim(p_provider_reference)) = 0
     or p_paid_amount is null
     or p_paid_amount <= 0 then
    raise exception 'Invalid Linkwa payment verification details.';
  end if;

  select *
    into v_tx
    from public.wallet_transactions
   where id = p_transaction_id
   for update;

  if not found then
    raise exception 'PickIt deposit transaction was not found.';
  end if;

  if v_tx.provider <> 'linkwa' or v_tx.kind <> 'deposit' then
    raise exception 'Transaction is not a Linkwa deposit.';
  end if;

  if round(v_tx.amount, 2) <> round(p_paid_amount, 2) then
    raise exception 'Verified payment amount does not match the deposit.';
  end if;

  if v_tx.status = 'succeeded' then
    if v_tx.provider_reference = p_provider_reference then
      select wallet_balance into v_balance
        from public.profiles where id = v_tx.user_id;
      return jsonb_build_object(
        'credited', false,
        'duplicate', true,
        'wallet_balance', coalesce(v_balance, 0)
      );
    end if;
    raise exception 'Transaction was already completed with a different provider reference.';
  end if;

  if v_tx.status <> 'pending' then
    raise exception 'Only pending Linkwa deposits can be credited.';
  end if;

  if v_tx.provider_reference is not null
     and v_tx.provider_reference <> p_provider_reference then
    raise exception 'This PickIt deposit is already associated with another payment reference.';
  end if;

  select status into v_profile_status
    from public.profiles
   where id = v_tx.user_id
   for update;

  if not found or v_profile_status <> 'active' then
    raise exception 'The PickIt account is not active.';
  end if;

  update public.profiles
     set wallet_balance = wallet_balance + round(p_paid_amount, 2),
         updated_at = now()
   where id = v_tx.user_id
   returning wallet_balance into v_balance;

  update public.wallet_transactions
     set status = 'succeeded',
         provider_reference = p_provider_reference,
         metadata = metadata || coalesce(p_verification, '{}'::jsonb)
                    || jsonb_build_object(
                         'verified_by', coalesce(p_verification->>'verified_by', 'linkwa_status_api'),
                         'verified_at', now()
                       ),
         updated_at = now()
   where id = p_transaction_id;

  insert into public.payment_events
    (provider, provider_event_id, event_type, status, payload)
  values
    ('linkwa', 'status:' || p_provider_reference, 'payment.status_verified', 'PAID',
     coalesce(p_verification, '{}'::jsonb))
  on conflict (provider, provider_event_id) do nothing;

  return jsonb_build_object(
    'credited', true,
    'duplicate', false,
    'wallet_balance', v_balance
  );
end;
$function$;

revoke all on function public.pickit_linkwa_credit_deposit(uuid, text, numeric, jsonb)
  from public, anon, authenticated;
grant execute on function public.pickit_linkwa_credit_deposit(uuid, text, numeric, jsonb)
  to service_role;
