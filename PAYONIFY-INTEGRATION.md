# Payonify integration status

PickIt includes a server-side integration boundary, but **live payment processing is intentionally locked** until the merchant's current Payonify charge and webhook documentation is available and verified.

## Environment variables
Set these as server-side environment variables in your hosting provider:
- `PAYONIFY_PUBLISHABLE_KEY`
- `PAYONIFY_SECRET_KEY`
- `PAYONIFY_WEBHOOK_SECRET`
- `PAYONIFY_API_BASE_URL=https://api.payonify.com/v1`

Do not prefix secrets with `NEXT_PUBLIC_`. Do not commit keys to GitHub or paste them into chat.

## What is already represented
- Wallet transaction and provider event tables.
- Admin audit table.
- A payment status endpoint.
- A webhook endpoint that fails closed rather than trusting an unverified event.
- No browser-side wallet balance writes.

## What must be completed from the official merchant documentation
1. Exact charge creation request and response schema.
2. Exact webhook signature header, signing algorithm, raw-body canonicalization and timestamp/replay rules.
3. Event identifiers and the authoritative successful-payment event.
4. Idempotent processing: unique provider event ID, payment reference, state transition checks and duplicate-event handling.
5. Reconciliation and refund/reversal rules.
6. Test and production environment differences.

Payouts require the business's own mobile-money account and provider approval. Never mark a withdrawal as paid before the EcoCash payout has actually succeeded. Keep a pending withdrawal reserved, release it if rejected, and record every admin action in the audit log.

## Current state
No charge or payout is sent. The webhook responds HTTP 503. This is intentional and safer than guessing a provider contract.
