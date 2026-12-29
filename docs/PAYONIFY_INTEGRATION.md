# Payonify integration contract

## Environment

- `PAYONIFY_BASE_URL=https://api.payonify.com/v1`
- `PAYONIFY_PK` — project publishable key; server-side only in this integration
- `PAYONIFY_SK` — project secret key; server-side only
- `PAYONIFY_WEBHOOK_SECRET` — webhook signing secret (`whsec_...`)
- `PAYONIFY_ENABLED=false` until the end-to-end test passes
- `SUPABASE_SERVICE_ROLE_KEY` — server-side only

Use test keys (`pk_test_...`, `sk_test_...`) first. Never commit credentials or place them in `NEXT_PUBLIC_*` variables.

## Deposit lifecycle

1. An authenticated user requests a USD deposit.
2. The server creates a pending `wallet_transactions` row with provider `payonify` and a unique PickIt reference.
3. The server creates a Payonify charge using `POST /v1/charges`, Basic authentication (`pk:sk`), an `Idempotency-Key`, USD cents, source `web`, and the customer's mobile-money number.
4. The UI shows a waiting state while the customer approves the EcoCash prompt.
5. The server verifies `Payonify-Signature` on the raw webhook body and validates event ID, charge ID, PickIt metadata, currency and amount.
6. The server credits the wallet only through a database transaction/RPC that locks the pending deposit, validates its amount and provider reference, and prevents duplicate crediting.
7. An authenticated status endpoint retrieves `GET /v1/charges/{id}` to reconcile a pending payment if the webhook is delayed.

A redirect or client-side success message is never proof of payment.

## Webhook verification

Payonify sends `Payonify-Signature: t=<nanoseconds>, v1=<hex>`. Verify HMAC-SHA256 over the exact string `<t>.<raw request body>`, using the webhook secret. Keep the timestamp as a string for signing and enforce a five-minute tolerance. Store event IDs and handle duplicate delivery idempotently.

Handle `charge.succeeded` and `charge.failed`. Only `charge.succeeded` with a matching paid charge may credit a wallet.

## Test flow

Use Payonify test keys and its documented EcoCash test numbers:
- `771111111` — success in about 8 seconds
- `771111112` — delayed success
- `771111113` — failure
- `771111114` — timeout / no callback

Verify the pending transaction, provider event, final transaction status and exact wallet balance change. Repeat a webhook to confirm it cannot credit twice.

## Withdrawals

Keep withdrawals manual. Payonify's Payouts API requires separate B2C approval; do not call it unless that approval is confirmed. Keep real-money game entry fees and payouts disabled during this payment integration.
