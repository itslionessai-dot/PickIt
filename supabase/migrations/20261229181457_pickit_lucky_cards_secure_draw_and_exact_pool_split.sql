create or replace function public.pickit_lucky_cards_current()
returns jsonb language plpgsql security definer set search_path = ''
as $function$
declare
  v_round public.pickit_lucky_card_rounds%rowtype;
  v_rank text; v_suit text; v_side text; v_card integer; v_random_byte integer;
  v_losing numeric(14,2); v_winning numeric(14,2); v_share numeric(14,2);
  v_payout numeric(14,2); v_target_share numeric(14,2); v_distributed numeric(14,2);
  v_residual numeric(14,2); v_rounding_user uuid; v_bet record; v_next bigint;
begin
  perform pg_advisory_xact_lock(hashtext('pickit-lucky-cards-round'));
  select * into v_round from public.pickit_lucky_card_rounds
    where phase <> 'completed' order by round_number desc limit 1 for update;
  if not found then
    select coalesce(max(round_number),0)+1 into v_next from public.pickit_lucky_card_rounds;
    insert into public.pickit_lucky_card_rounds(round_number,phase,phase_ends_at)
      values(v_next,'betting',now()+interval '10 seconds') returning * into v_round;
  end if;
  while v_round.phase_ends_at <= now() loop
    if v_round.phase='betting' then
      update public.pickit_lucky_card_rounds set phase='ready',phase_ends_at=now()+interval '3 seconds',updated_at=now()
        where id=v_round.id returning * into v_round;
    elsif v_round.phase='ready' then
      update public.pickit_lucky_card_rounds set phase='drawing',phase_ends_at=now()+interval '8 seconds',updated_at=now()
        where id=v_round.id returning * into v_round;
    elsif v_round.phase='drawing' then
      loop
        v_random_byte := get_byte(extensions.gen_random_bytes(1),0);
        exit when v_random_byte < 208;
      end loop;
      v_card := v_random_byte % 52;
      v_rank := (array['A','2','3','4','5','6','7','8','9','10','J','Q','K'])[(v_card % 13)+1];
      v_suit := (array['hearts','diamonds','clubs','spades'])[(v_card / 13)+1];
      v_side := case when v_suit in ('hearts','diamonds') then 'red' else 'black' end;
      update public.pickit_lucky_card_rounds set phase='result',phase_ends_at=now()+interval '4 seconds',
        winning_side=case when red_pool=0 or black_pool=0 then null else v_side end,
        card_rank=v_rank,card_suit=v_suit,updated_at=now()
        where id=v_round.id returning * into v_round;
    elsif v_round.phase='result' then
      if v_round.red_pool=0 or v_round.black_pool=0 then
        for v_bet in select * from public.pickit_lucky_card_bets where round_id=v_round.id for update loop
          update public.profiles set wallet_balance=wallet_balance+v_bet.stake,updated_at=now() where id=v_bet.user_id;
          update public.pickit_lucky_card_bets set result='refunded',payout=v_bet.stake where id=v_bet.id;
          insert into public.wallet_transactions(user_id,kind,amount,status,reference,provider,metadata)
            values(v_bet.user_id,'refund',v_bet.stake,'succeeded',
              'LCR-'||v_round.round_number||'-'||replace(v_bet.user_id::text,'-',''),
              'pickit-lucky-cards',jsonb_build_object('round',v_round.round_number,'reason','one_sided_pool'));
        end loop;
      else
        v_winning := case when v_round.winning_side='red' then v_round.red_pool else v_round.black_pool end;
        v_losing := case when v_round.winning_side='red' then v_round.black_pool else v_round.red_pool end;
        v_target_share := round(v_losing*0.95,2);
        select coalesce(sum(floor((v_losing*0.95*stake/v_winning)*100)/100),0)
          into v_distributed from public.pickit_lucky_card_bets
          where round_id=v_round.id and side=v_round.winning_side;
        select user_id into v_rounding_user from public.pickit_lucky_card_bets
          where round_id=v_round.id and side=v_round.winning_side
          order by stake desc,created_at asc limit 1;
        v_residual := v_target_share-v_distributed;
        for v_bet in select * from public.pickit_lucky_card_bets where round_id=v_round.id for update loop
          if v_bet.side=v_round.winning_side then
            v_share := floor((v_losing*0.95*v_bet.stake/v_winning)*100)/100;
            if v_bet.user_id=v_rounding_user then v_share := v_share+v_residual; end if;
            v_payout := v_bet.stake+v_share;
            update public.profiles set wallet_balance=wallet_balance+v_payout,updated_at=now() where id=v_bet.user_id;
            update public.pickit_lucky_card_bets set result='won',payout=v_payout where id=v_bet.id;
            insert into public.wallet_transactions(user_id,kind,amount,status,reference,provider,metadata)
              values(v_bet.user_id,'payout',v_payout,'succeeded',
                'LCP-'||v_round.round_number||'-'||replace(v_bet.user_id::text,'-',''),
                'pickit-lucky-cards',jsonb_build_object('round',v_round.round_number,'stake',v_bet.stake,'share',v_share));
          else
            update public.pickit_lucky_card_bets set result='lost',payout=0 where id=v_bet.id;
          end if;
        end loop;
        insert into public.wallet_transactions(user_id,kind,amount,status,reference,provider,metadata)
          values(null,'fee',round(v_losing-v_target_share,2),'succeeded',
            'LCF-'||v_round.round_number,'pickit-lucky-cards',
            jsonb_build_object('round',v_round.round_number,'fee_rate',0.05,'losing_pool',v_losing));
      end if;
      update public.pickit_lucky_card_rounds set phase='completed',completed_at=now(),updated_at=now()
        where id=v_round.id returning * into v_round;
      select coalesce(max(round_number),0)+1 into v_next from public.pickit_lucky_card_rounds;
      insert into public.pickit_lucky_card_rounds(round_number,phase,phase_ends_at)
        values(v_next,'betting',now()+interval '10 seconds') returning * into v_round;
    else exit;
    end if;
  end loop;
  return to_jsonb(v_round);
end;
$function$;
revoke all on function public.pickit_lucky_cards_current() from public,anon,authenticated;
grant execute on function public.pickit_lucky_cards_current() to service_role;
