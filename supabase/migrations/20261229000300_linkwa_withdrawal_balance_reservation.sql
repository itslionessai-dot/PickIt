create or replace function public.pickit_linkwa_request_withdrawal(
  p_user_id uuid, p_amount numeric, p_mobile_number text
) returns jsonb
language plpgsql security definer set search_path = ''
as $function$
declare v_status text; v_balance numeric(14,2); v_id uuid; v_reference text;
  v_external_user_id text; v_external_wallet_id text;
begin
  if p_amount is null or p_amount < 1 or p_amount > 500 or round(p_amount,2) <> p_amount then raise exception 'Withdrawal amount must be between $1.00 and $500.00.'; end if;
  if p_mobile_number is null or p_mobile_number !~ '^263(77|78|71|73|74|75|79)[0-9]{7}$' then raise exception 'Enter a valid Zimbabwe mobile number in international format.'; end if;
  select status,wallet_balance into v_status,v_balance from public.profiles where id=p_user_id for update;
  if not found or v_status <> 'active' then raise exception 'Account is not active.'; end if;
  select external_user_id,external_wallet_id into v_external_user_id,v_external_wallet_id from public.linkwa_wallet_links where user_id=p_user_id and status='active';
  if v_external_user_id is null or v_external_wallet_id is null then raise exception 'Link your Linkwa wallet before requesting a withdrawal.'; end if;
  v_balance:=coalesce(v_balance,0);
  if v_balance < p_amount then raise exception 'Insufficient available balance.'; end if;
  v_reference:='LKW-WD-'||replace(gen_random_uuid()::text,'-','');
  update public.profiles set wallet_balance=v_balance-p_amount,updated_at=now() where id=p_user_id;
  insert into public.wallet_transactions(user_id,kind,amount,status,reference,provider,metadata)
  values(p_user_id,'withdrawal',p_amount,'pending',v_reference,'linkwa',jsonb_build_object('destination_phone',p_mobile_number,'external_user_id',v_external_user_id,'external_wallet_id',v_external_wallet_id,'payout_state','awaiting_admin_approval'))
  returning id into v_id;
  return jsonb_build_object('id',v_id,'reference',v_reference,'reserved_amount',p_amount,'available_balance_after_reservation',v_balance-p_amount);
end;
$function$;

create or replace function public.pickit_linkwa_release_withdrawal(
  p_transaction_id uuid,p_reason text,p_details jsonb default '{}'::jsonb
) returns jsonb
language plpgsql security definer set search_path = ''
as $function$
declare v_tx public.wallet_transactions%rowtype; v_balance numeric(14,2);
begin
  select * into v_tx from public.wallet_transactions where id=p_transaction_id and provider='linkwa' and kind='withdrawal' for update;
  if not found then raise exception 'Linkwa withdrawal was not found.'; end if;
  if v_tx.status='failed' then select wallet_balance into v_balance from public.profiles where id=v_tx.user_id; return jsonb_build_object('released',false,'duplicate',true,'wallet_balance',coalesce(v_balance,0)); end if;
  if v_tx.status not in ('pending','processing') then raise exception 'Only pending or processing withdrawals can be released.'; end if;
  update public.profiles set wallet_balance=coalesce(wallet_balance,0)+v_tx.amount,updated_at=now() where id=v_tx.user_id returning wallet_balance into v_balance;
  update public.wallet_transactions set status='failed',metadata=metadata||coalesce(p_details,'{}'::jsonb)||jsonb_build_object('payout_state','rejected_by_provider','release_reason',left(coalesce(p_reason,'Provider rejected payout.'),240),'released_at',now()),updated_at=now() where id=p_transaction_id;
  return jsonb_build_object('released',true,'duplicate',false,'wallet_balance',v_balance);
end;
$function$;
revoke all on function public.pickit_linkwa_request_withdrawal(uuid,numeric,text) from public,anon,authenticated;
revoke all on function public.pickit_linkwa_release_withdrawal(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.pickit_linkwa_request_withdrawal(uuid,numeric,text) to service_role;
grant execute on function public.pickit_linkwa_release_withdrawal(uuid,text,jsonb) to service_role;
