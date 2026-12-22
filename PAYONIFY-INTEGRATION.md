# Payonify integration status

PickIt includes a server-side integration boundary, but live payment processing is intentionally locked until the merchant's current Payonify charge and webhook documentation is available and verified.

## Environment variables
- `PAYONIFY_PUBLISHABLE_KEY`
- `PAYONIFY_SECRET_KEY`
- `PAYONIFY_WEBHOOK_SECRET`
- `PAYONIFY_API_BASE_URL=https://api.payonify.com/v1`

Do not prefix secrets with `NEXT_PUBLIC_`. Do not commit keys to GitHub or paste them into chat.

## Current implementation
- Wallet transaction and provider event tables.
- Admin audit table.
- Payment status endpoint.
- Webhook endpoint that fails closed rather than trusting an unverified event.
- No browser-side wallet balance writes.

## Required before live payments
1. Exact charge creation request and response schema.
2. Exact webhook signature header, signing algorithm, raw-body canonicalization and timestamp/replay rules.
3. Event identifiers and authoritative successful-payment event.
4. Idempotent processing, duplicate-event checks and state transitions.
5. Reconciliation and refund/reversal rules.
6. Test and production environment differences.

Payouts require the business's own mobile-money account and provider approval. Never mark a withdrawal paid before the EcoCash payout has actually succeeded. Keep pending withdrawals reserved, release if rejected, and audit every admin action.

No charge or payout is sent by this source. The webhook responds HTTP 503 intentionally.
