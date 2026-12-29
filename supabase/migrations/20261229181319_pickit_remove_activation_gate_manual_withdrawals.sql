create or replace function public.pickit_manual_request_withdrawal(
  p_user_id uuid,
  p_amount numeric,
  p_destination_method text,
  p_destination_number text
) returns jsonb
language plpgsql security definer set search_path = ''
as $function$
declare v_balance numeric(14,2); v_id uuid; v_reference text;
begin
  if p_amount is null or p_amount < 1 or p_amount > 500 or round(p_amount,2) <> p_amount then
    raise exception 'Withdrawal amount must be between $1.00 and $500.00.';
  end if;
  if p_destination_method not in ('EcoCash','OneMoney','InnBucks','SmileCash','Bank transfer','Other') then
    raise exception 'Choose a supported withdrawal destination.';
  end if;
  if p_destination_number is null or length(trim(p_destination_number)) < 5 or length(trim(p_destination_number)) > 80 then
    raise exception 'Enter valid payout destination details.';
  end if;
  select coalesce(wallet_balance,0) into v_balance from public.profiles where id=p_user_id for update;
  if not found then raise exception 'PickIt profile not found.'; end if;
  if v_balance < p_amount then raise exception 'Insufficient available balance.'; end if;
  v_reference := 'PIT-WD-' || upper(substr(replace(gen_random_uuid()::text,'-',''),1,12));
  update public.profiles set wallet_balance=v_balance-p_amount,updated_at=now() where id=p_user_id;
  insert into public.wallet_transactions(user_id,kind,amount,status,reference,provider,metadata)
    values(p_user_id,'withdrawal',p_amount,'pending',v_reference,'manual',
      jsonb_build_object('destination_method',p_destination_method,'destination_number',trim(p_destination_number),'payout_state','awaiting_manual_payment'))
    returning id into v_id;
  return jsonb_build_object('id',v_id,'reference',v_reference,'reserved_amount',p_amount,
    'available_balance_after_reservation',v_balance-p_amount);
end;
$function$;
revoke all on function public.pickit_manual_request_withdrawal(uuid,numeric,text,text) from public,anon,authenticated;
grant execute on function public.pickit_manual_request_withdrawal(uuid,numeric,text,text) to service_role;
