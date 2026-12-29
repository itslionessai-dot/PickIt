create index if not exists pickit_lucky_card_bets_user_idx on public.pickit_lucky_card_bets(user_id,created_at desc);
create index if not exists checkers_scheduled_opponent_idx on public.checkers_scheduled_games(opponent_id,status);
create index if not exists checkers_scheduled_winner_idx on public.checkers_scheduled_games(winner_id);
