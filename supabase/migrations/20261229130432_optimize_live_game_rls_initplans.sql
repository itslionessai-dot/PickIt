drop policy if exists "players can read their arm wrestling matches" on public.arm_wrestling_matches;
create policy "players can read their arm wrestling matches"
on public.arm_wrestling_matches
for select
to authenticated
using (
  (select auth.uid()) = player_one_id
  or (select auth.uid()) = player_two_id
);

drop policy if exists "players can read their scheduled checkers games" on public.checkers_scheduled_games;
create policy "players can read their scheduled checkers games"
on public.checkers_scheduled_games
for select
to authenticated
using (
  (select auth.uid()) = creator_id
  or (select auth.uid()) = opponent_id
  or status = any (array['open'::text, 'scheduled'::text])
);
