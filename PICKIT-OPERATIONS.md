# PickIt Operations

## Production services

- Website: https://www.pickit.co.zw
- Netlify project: `pickit-11qs`
- Supabase project: `PickIt`
- Repository: `itslionessai-dot/PickIt`
- Support: betitforever@gmail.com

## Netlify environment variables

Configure these under Netlify → Project configuration → Environment variables. Server secrets must be available to Functions/Runtime.

| Variable | Purpose |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Public Supabase key |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-only Supabase admin key; secret |
| `FOUNDER_ADMIN_BOOTSTRAP_SECRET` | One-time founder setup secret |
| `CONTIPAY_API_KEY` | ContiPay API key; server-only secret |
| `CONTIPAY_API_SECRET` | ContiPay API secret; server-only secret |
| `CONTIPAY_MERCHANT_ID` | ContiPay merchant ID |
| `CONTIPAY_MODE` | Set to `dev` for sandbox (UAT) |
| `CONTIPAY_ENABLED` | Keep `false` until sandbox tests pass |
| `REAL_MONEY_FEATURES_ENABLED` | Keep `false` during sandbox testing |

ContiPay sandbox API: `https://api-uat.contipay.net`. Live API: `https://api.contipay.net`. Never put credentials in GitHub or any `NEXT_PUBLIC_` variable.

## ContiPay EcoCash deposit flow

Webhook URL to register with ContiPay: `https://www.pickit.co.zw/api/webhooks/contipay`.

1. PickIt creates a pending wallet transaction with a unique merchant reference before calling ContiPay.
2. The server submits the EcoCash acquire request to `POST /acquire/payment` using HTTP Basic authentication and the sandbox API.
3. ContiPay sends a webhook notification. The notification alone never credits the wallet.
4. PickIt independently queries `GET /acquire/payment?merchantRef=...&merchantId=...` using the merchant credentials.
5. A wallet credit requires a final paid/confirmed status and matching merchant ID, merchant reference, amount, USD currency and EcoCash provider code.
6. Pending, queued, approved and submitted states remain pending. Failed, refunded and unrecognised states never credit.
7. The database credit function is atomic and idempotent, preventing duplicate wallet credits.

This integration is payments-only. Withdrawals remain manual; no disbursement endpoint or payout key is used. Keep `CONTIPAY_MODE=dev`, `CONTIPAY_ENABLED=false` and `REAL_MONEY_FEATURES_ENABLED=false` until credentials, the migration, webhook and end-to-end sandbox payments have been verified.

## Registration and sign-in

PickIt registration uses a Zimbabwe Econet number and a six-digit PIN. It does not send SMS OTP or email verification.

Supabase Auth must have the Email provider enabled with Confirm email turned off. PickIt maps the normalized phone number to an internal email-shaped identity; players do not enter or need an email address. Account recovery and phone-number disputes go through PickIt support/admin review.

## Administrator access

Administrator membership is stored in `admin_users`, not inferred from a player-editable profile field. The first founder is created once through the one-time bootstrap form. The founder can grant or revoke approved staff roles. The dashboard and admin route check the active membership.

## Wallet and withdrawals

- Deposit status is provider-confirmed. A return URL or browser message cannot credit the wallet.
- Manual withdrawals reserve the requested wallet amount when submitted.
- Founder, Super Admin or Finance staff may mark a withdrawal paid only after the external transfer has actually been sent.
- Rejecting a pending withdrawal releases the reserved funds.
- Admin funding and payment actions are recorded in the audit log.

## Games

- Online checkers is backed by Supabase rows and server routes.
- Scheduled matches have a five-minute ready-up window once the scheduled time is reached.
- Each active turn has a ten-second deadline enforced by server-side game state.
- Arm wrestling matches are persisted and moves are handled through server-side database functions.

## Database migration caution

The live Supabase project has applied migrations that are not all represented in the current GitHub migration folder. Do not run `supabase db reset` or blindly replay migrations against production. Reconcile the complete migration history before provisioning a fresh project or making schema changes.
