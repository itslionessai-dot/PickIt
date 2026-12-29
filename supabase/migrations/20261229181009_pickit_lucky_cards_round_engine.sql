create table if not exists public.pickit_lucky_card_rounds (
  id uuid primary key default gen_random_uuid(),
  round_number bigint not null unique,
  phase text not null default 'betting' check (phase in ('betting','ready','drawing','result','completed')),
  phase_ends_at timestamptz not null default (now() + interval '10 seconds'),
  red_pool numeric(14,2) not null default 0 check (red_pool >= 0),
  black_pool numeric(14,2) not null default 0 check (black_pool >= 0),
  winning_side text check (winning_side in ('red','black')),
  card_rank text,
  card_suit text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  completed_at timestamptz
);
create unique index if not exists pickit_lucky_card_one_open_round
  on public.pickit_lucky_card_rounds ((phase <> 'completed')) where phase <> 'completed';

create table if not exists public.pickit_lucky_card_bets (
  id uuid primary key default gen_random_uuid(),
  round_id uuid not null references public.pickit_lucky_card_rounds(id) on delete restrict,
  user_id uuid not null references auth.users(id) on delete restrict,
  side text not null check (side in ('red','black')),
  stake numeric(14,2) not null check (stake >= 1 and stake <= 10),
  payout numeric(14,2) not null default 0 check (payout >= 0),
  result text not null default 'pending' check (result in ('pending','won','lost','refunded')),
  created_at timestamptz not null default now(),
  unique(round_id,user_id)
);
create index if not exists pickit_lucky_card_bets_round_idx on public.pickit_lucky_card_bets(round_id,created_at);
alter table public.pickit_lucky_card_rounds enable row level security;
alter table public.pickit_lucky_card_bets enable row level security;
drop policy if exists "Authenticated players can read lucky card rounds" on public.pickit_lucky_card_rounds;
create policy "Authenticated players can read lucky card rounds" on public.pickit_lucky_card_rounds for select to authenticated using (true);
drop policy if exists "Authenticated players can read lucky card bets" on public.pickit_lucky_card_bets;
create policy "Authenticated players can read lucky card bets" on public.pickit_lucky_card_bets for select to authenticated using (true);

create or replace function public.pickit_lucky_cards_current()
returns jsonb language plpgsql security definer set search_path = ''
as $function$
declare
  v_round public.pickit_lucky_card_rounds%rowtype;
  v_rank text; v_suit text; v_side text; v_losing numeric(14,2); v_winning numeric(14,2);
  v_share numeric(14,2); v_payout numeric(14,2); v_bet record; v_next bigint;
begin
  perform pg_advisory_xact_lock(hashtext('pickit-lucky-cards-round'));
  select * into v_round from public.pickit_lucky_card_rounds where phase <> 'completed' order by round_number desc limit 1 for update;
  if not found then
    select coalesce(max(round_number),0)+1 into v_next from public.pickit_lucky_card_rounds;
    insert into public.pickit_lucky_card_rounds(round_number,phase,phase_ends_at) values(v_next,'betting',now()+interval '10 seconds') returning * into v_round;
  end if;
  while v_round.phase_ends_at <= now() loop
    if v_round.phase = 'betting' then
      update public.pickit_lucky_card_rounds set phase='ready',phase_ends_at=now()+interval '3 seconds',updated_at=now() where id=v_round.id returning * into v_round;
    elsif v_round.phase = 'ready' then
      update public.pickit_lucky_card_rounds set phase='drawing',phase_ends_at=now()+interval '8 seconds',updated_at=now() where id=v_round.id returning * into v_round;
    elsif v_round.phase = 'drawing' then
      v_rank := (array['A','2','3','4','5','6','7','8','9','10','J','Q','K'])[1+floor(random()*13)::int];
      v_suit := (array['hearts','diamonds','clubs','spades'])[1+floor(random()*4)::int];
      v_side := case when v_suit in ('hearts','diamonds') then 'red' else 'black' end;
      update public.pickit_lucky_card_rounds set phase='result',phase_ends_at=now()+interval '4 seconds',
        winning_side=case when red_pool=0 or black_pool=0 then null else v_side end,
        card_rank=v_rank,card_suit=v_suit,updated_at=now() where id=v_round.id returning * into v_round;
    elsif v_round.phase = 'result' then
      if v_round.red_pool=0 or v_round.black_pool=0 then
        for v_bet in select * from public.pickit_lucky_card_bets where round_id=v_round.id for update loop
          update public.profiles set wallet_balance=wallet_balance+v_bet.stake,updated_at=now() where id=v_bet.user_id;
          update public.pickit_lucky_card_bets set result='refunded',payout=v_bet.stake where id=v_bet.id;
          insert into public.wallet_transactions(user_id,kind,amount,status,reference,provider,metadata)
            values(v_bet.user_id,'refund',v_bet.stake,'succeeded','LCR-'||v_round.round_number||'-'||replace(v_bet.user_id::text,'-',''),
              'pickit-lucky-cards',jsonb_build_object('round',v_round.round_number,'reason','one_sided_pool'));
        end loop;
      else
        v_winning := case when v_round.winning_side='red' then v_round.red_pool else v_round.black_pool end;
        v_losing := case when v_round.winning_side='red' then v_round.black_pool else v_round.red_pool end;
        for v_bet in select * from public.pickit_lucky_card_bets where round_id=v_round.id for update loop
          if v_bet.side=v_round.winning_side then
            v_share := floor((v_losing*0.95*v_bet.stake/v_winning)*100)/100;
            v_payout := v_bet.stake+v_share;
            update public.profiles set wallet_balance=wallet_balance+v_payout,updated_at=now() where id=v_bet.user_id;
            update public.pickit_lucky_card_bets set result='won',payout=v_payout where id=v_bet.id;
            insert into public.wallet_transactions(user_id,kind,amount,status,reference,provider,metadata)
              values(v_bet.user_id,'payout',v_payout,'succeeded','LCP-'||v_round.round_number||'-'||replace(v_bet.user_id::text,'-',''),
                'pickit-lucky-cards',jsonb_build_object('round',v_round.round_number,'stake',v_bet.stake,'share',v_share));
          else update public.pickit_lucky_card_bets set result='lost',payout=0 where id=v_bet.id;
          end if;
        end loop;
        insert into public.wallet_transactions(user_id,kind,amount,status,reference,provider,metadata)
          values(null,'fee',greatest(0.01,v_losing*0.05),'succeeded','LCF-'||v_round.round_number,'pickit-lucky-cards',
            jsonb_build_object('round',v_round.round_number,'fee_rate',0.05,'losing_pool',v_losing));
      end if;
      update public.pickit_lucky_card_rounds set phase='completed',completed_at=now(),updated_at=now() where id=v_round.id returning * into v_round;
      select coalesce(max(round_number),0)+1 into v_next from public.pickit_lucky_card_rounds;
      insert into public.pickit_lucky_card_rounds(round_number,phase,phase_ends_at) values(v_next,'betting',now()+interval '10 seconds') returning * into v_round;
    else exit;
    end if;
  end loop;
  return to_jsonb(v_round);
end;
$function$;

create or replace function public.pickit_lucky_cards_place_bet(p_user_id uuid,p_side text,p_stake numeric)
returns jsonb language plpgsql security definer set search_path = ''
as $function$
declare v_round public.pickit_lucky_card_rounds%rowtype; v_balance numeric(14,2);
begin
  if p_side not in ('red','black') then raise exception 'Choose red or black.'; end if;
  if p_stake<1 or p_stake>10 or round(p_stake,2)<>p_stake then raise exception 'Stake must be between $1 and $10.'; end if;
  perform public.pickit_lucky_cards_current();
  select * into v_round from public.pickit_lucky_card_rounds where phase='betting' order by round_number desc limit 1 for update;
  if not found or v_round.phase_ends_at<=now() then raise exception 'Betting is closed for this round.'; end if;
  update public.profiles set wallet_balance=wallet_balance-p_stake,updated_at=now()
    where id=p_user_id and wallet_balance>=p_stake returning wallet_balance into v_balance;
  if not found then raise exception 'Insufficient wallet balance.'; end if;
  insert into public.pickit_lucky_card_bets(round_id,user_id,side,stake) values(v_round.id,p_user_id,p_side,p_stake);
  update public.pickit_lucky_card_rounds set red_pool=red_pool+case when p_side='red' then p_stake else 0 end,
    black_pool=black_pool+case when p_side='black' then p_stake else 0 end,updated_at=now()
    where id=v_round.id returning * into v_round;
  insert into public.wallet_transactions(user_id,kind,amount,status,reference,provider,metadata)
    values(p_user_id,'adjustment',p_stake,'succeeded','LCB-'||v_round.round_number||'-'||replace(p_user_id::text,'-',''),
      'pickit-lucky-cards',jsonb_build_object('direction','debit','side',p_side,'round',v_round.round_number));
  return jsonb_build_object('ok',true,'balance',v_balance,'round_id',v_round.id,'round_number',v_round.round_number);
exception when unique_violation then raise exception 'You have already placed a bet in this round.';
end;
$function$;
revoke all on function public.pickit_lucky_cards_current() from public,anon,authenticated;
revoke all on function public.pickit_lucky_cards_place_bet(uuid,text,numeric) from public,anon,authenticated;
grant execute on function public.pickit_lucky_cards_current() to service_role;
grant execute on function public.pickit_lucky_cards_place_bet(uuid,text,numeric) to service_role;
