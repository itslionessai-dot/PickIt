# PickIt — Clan Tech

PickIt is a Zimbabwe-focused player challenge platform being rebuilt by Clan Tech.

## Repository layout

The Next.js App Router application is located at the repository root:
- `app/` — pages, global styles and API routes
- `public/` — static assets
- `supabase/` — database migrations and Supabase configuration
- `.env.example` — required environment variable names

## Local development

Use Node.js 20.9 or newer.

```bash
npm install
npm run dev
```

Open http://localhost:3000.

## Deployment

The fresh Vercel project is `pickit-rebuild`. Root directory: repository root. Build command: `npm run build`.

## Payments

Payonify is the intended deposit provider. The integration must use server-side API credentials, verified signed webhooks, provider-status reconciliation, and idempotent wallet crediting. Never credit a wallet from a browser redirect alone.

Manual withdrawals remain in place. Payonify's automated Payouts API requires separate B2C approval. Real-money game wagering remains disabled while deposits are being tested.

See `docs/PAYONIFY_INTEGRATION.md` for the implementation contract.

## Security and data

- Keep Supabase service-role and Payonify secret credentials out of client code and Git.
- Keep the existing Supabase project and reconcile migrations before applying changes.
- Do not enable game wagering or automated payouts as part of deposit testing.
- Test with Payonify test credentials before switching to live credentials.
