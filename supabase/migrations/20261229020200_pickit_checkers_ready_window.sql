alter table public.checkers_scheduled_games
  add column if not exists creator_ready boolean not null default false,
  add column if not exists opponent_ready boolean not null default false,
  add column if not exists ready_deadline_at timestamptz;

create or replace function public.pickit_checkers_ready(p_user_id uuid,p_game_id uuid)
returns public.checkers_scheduled_games language plpgsql security definer set search_path = ''
as $function$
declare v_game public.checkers_scheduled_games%rowtype; v_now timestamptz := now();
begin
  select * into v_game from public.checkers_scheduled_games where id=p_game_id for update;
  if not found then raise exception 'Scheduled game not found.'; end if;
  if v_game.status <> 'scheduled' then raise exception 'This game is not waiting for readiness.'; end if;
  if p_user_id not in (v_game.creator_id,v_game.opponent_id) then raise exception 'You are not a player in this game.'; end if;
  if v_game.opponent_id is null then raise exception 'Waiting for an opponent.'; end if;
  if v_now < v_game.scheduled_at then raise exception 'It is not time to ready up yet.'; end if;
  if v_game.ready_deadline_at is not null and v_now > v_game.ready_deadline_at then
    update public.checkers_scheduled_games set status='cancelled',updated_at=v_now where id=p_game_id returning * into v_game;
    return v_game;
  end if;
  if p_user_id=v_game.creator_id then v_game.creator_ready:=true; else v_game.opponent_ready:=true; end if;
  if v_game.creator_ready and v_game.opponent_ready then
    update public.checkers_scheduled_games set creator_ready=v_game.creator_ready,opponent_ready=v_game.opponent_ready,status='active',started_at=v_now,turn_expires_at=v_now+interval '10 seconds',updated_at=v_now where id=p_game_id returning * into v_game;
  else
    update public.checkers_scheduled_games set creator_ready=v_game.creator_ready,opponent_ready=v_game.opponent_ready,updated_at=v_now where id=p_game_id returning * into v_game;
  end if;
  return v_game;
end;
$function$;
revoke all on function public.pickit_checkers_ready(uuid,uuid) from public,anon,authenticated;
grant execute on function public.pickit_checkers_ready(uuid,uuid) to service_role;
