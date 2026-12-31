create unique index if not exists wallet_transactions_contipay_provider_reference_uidx on public.wallet_transactions(provider_reference) where provider='contipay' and provider_reference is not null;
create or replace function public.pickit_contipay_credit_deposit(p_transaction_id uuid,p_provider_reference text,p_paid_amount numeric,p_event_id text,p_verification jsonb default '{}'::jsonb) returns jsonb language plpgsql security definer set search_path='' as $function$
declare v_tx public.wallet_transactions%rowtype; v_balance numeric(14,2); v_profile_status text;
begin
 if p_transaction_id is null or nullif(trim(p_provider_reference),'') is null or p_paid_amount is null or p_paid_amount<=0 or nullif(trim(p_event_id),'') is null then raise exception 'Invalid ContiPay verification details.'; end if;
 perform pg_advisory_xact_lock(hashtext('pickit-contipay-event:'||p_event_id));
 select * into v_tx from public.wallet_transactions where id=p_transaction_id for update;
 if not found then raise exception 'PickIt deposit not found.'; end if;
 if v_tx.provider<>'contipay' or v_tx.kind<>'deposit' then raise exception 'Not a ContiPay deposit.'; end if;
 if round(v_tx.amount,2)<>round(p_paid_amount,2) then raise exception 'Payment amount mismatch.'; end if;
 if v_tx.status='succeeded' then if v_tx.provider_reference=p_provider_reference then select wallet_balance into v_balance from public.profiles where id=v_tx.user_id; return jsonb_build_object('credited',false,'duplicate',true,'wallet_balance',coalesce(v_balance,0)); end if; raise exception 'Deposit already completed with another reference.'; end if;
 if v_tx.status<>'pending' then raise exception 'Only pending deposits can be credited.'; end if;
 if v_tx.provider_reference is not null and v_tx.provider_reference<>p_provider_reference then raise exception 'Deposit linked to another ContiPay transaction.'; end if;
 if exists(select 1 from public.payment_events where provider='contipay' and provider_event_id=p_event_id) then raise exception 'ContiPay event already applied.'; end if;
 select status into v_profile_status from public.profiles where id=v_tx.user_id for update; if not found or v_profile_status not in ('active','pending') then raise exception 'Account is not eligible.'; end if;
 update public.profiles set wallet_balance=coalesce(wallet_balance,0)+round(p_paid_amount,2),updated_at=now() where id=v_tx.user_id returning wallet_balance into v_balance;
 update public.wallet_transactions set status='succeeded',provider_reference=p_provider_reference,metadata=coalesce(metadata,'{}'::jsonb)||coalesce(p_verification,'{}'::jsonb)||jsonb_build_object('verified_by','contipay_status_api','verified_at',now()),updated_at=now() where id=p_transaction_id;
 insert into public.payment_events(provider,provider_event_id,event_type,status,payload) values('contipay',p_event_id,'payment.succeeded','completed',coalesce(p_verification,'{}'::jsonb));
 return jsonb_build_object('credited',true,'duplicate',false,'wallet_balance',v_balance);
end;$function$;
revoke all on function public.pickit_contipay_credit_deposit(uuid,text,numeric,text,jsonb) from public,anon,authenticated; grant execute on function public.pickit_contipay_credit_deposit(uuid,text,numeric,text,jsonb) to service_role;
