# PickIt Operations

## Production services

- Website: https://www.pickit.co.zw
- Netlify project: `pickit-11qs`
- Supabase project: `PickIt`
- Repository: `itslionessai-dot/PickIt`
- Support: betitforever@gmail.com

## Netlify environment variables

Configure these under Netlify → Project configuration → Environment variables. Ensure server secrets are available to Functions/Runtime in the Production context.

| Variable | Purpose |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Public browser/server client key |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-only Supabase admin access; secret |
| `FOUNDER_ADMIN_BOOTSTRAP_SECRET` | One-time first-founder setup secret; only needed if no founder exists |
| `CONTIPAY_MODE` | `https://api.ContiPay.co.zw` |
| `CONTIPAY_API_KEY` | ContiPay secret API key; server-only secret |
| `CONTIPAY_API_SECRET` | ContiPay webhook signing secret; server-only secret |
| `CONTIPAY_ENABLED` | Keep `false` until the ContiPay integration is tested |
| `REAL_MONEY_FEATURES_ENABLED` | Keep `false` until real-money processing is intentionally enabled |

Important: `CONTIPAY_API_KEY` and `CONTIPAY_API_SECRET` must exist in Netlify's runtime environment. Storing them only as Supabase secrets does not make them available to Next.js routes running on Netlify. Never prefix these secrets with `NEXT_PUBLIC_` and never commit their values.

## ContiPay EcoCash deposit flow

Webhook URL to register in ContiPay:

`https://www.pickit.co.zw/api/webhooks/contipay`

The PickIt wallet uses the documented ContiPay direct-charge API, not an undocumented browser popup SDK:

1. PickIt loads the available USD payment methods and confirms EcoCash is active.
2. The server creates a pending wallet transaction with a unique PickIt reference.
3. The server calls `POST /v1/payments` with amount in cents, `currency: USD`, `method: ecocash`, the customer's Zimbabwe MSISDN in international format, and an `Idempotency-Key`.
4. ContiPay pushes an EcoCash approval prompt to the customer's phone. PickIt never collects the customer's EcoCash PIN.
5. The ContiPay webhook signature is checked using HMAC-SHA256 over `{timestamp}.{raw_body}`, with a 300-second timestamp tolerance and constant-time comparison.
6. PickIt independently retrieves `GET /v1/payments/{id}` and checks payment ID, reference, amount, currency and final status.
7. Only `completed` or `settled` payments are credited through the atomic `pickit_ContiPay_credit_deposit` database function. Duplicate events do not credit twice.
8. `unknown`, `unresolved` and awaiting-customer states stay pending. Failed/expired payments are marked failed; they are never credited.

The payment-return page is informational only; returning to the site is not proof of payment. The wallet's status check independently verifies with ContiPay before crediting.

### Safe activation order

1. Add the ContiPay sandbox secret key and webhook signing secret to Netlify.
2. Register the webhook URL with ContiPay.
3. Keep both feature flags false while verifying method discovery, EcoCash push, webhook signature, duplicate delivery, failed payment and status polling in sandbox.
4. Only after successful tests and receipt of the live credentials, set `CONTIPAY_ENABLED=true` and `REAL_MONEY_FEATURES_ENABLED=true` in Production, then trigger a new deploy.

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
