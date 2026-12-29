alter table public.checkers_scheduled_games
  add column if not exists title text not null default 'Scheduled Checkers Match',
  add column if not exists turn_capture_piece jsonb,
  add column if not exists turn_captured jsonb not null default '[]'::jsonb;
