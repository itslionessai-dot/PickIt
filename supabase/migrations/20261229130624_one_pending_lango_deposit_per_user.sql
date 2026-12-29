create unique index if not exists wallet_transactions_one_pending_lango_deposit_per_user_uidx
on public.wallet_transactions (user_id)
where provider = 'lango' and kind = 'deposit' and status = 'pending';
