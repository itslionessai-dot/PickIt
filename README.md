# PickIt — Clan Tech

PickIt is a Zimbabwe-focused peer-to-peer challenge and games platform developed by Clan Tech.

## Repository layout

- `app/` — Next.js App Router pages, UI and API routes
- `lib/` — shared server/client utilities
- `supabase/migrations/` — database migration source files
- `public/` — static assets

## Local development

Use Node.js 20.9 or newer.

```bash
npm install
npm run dev
```

Open http://localhost:3000.

## Production hosting

The production site is hosted on Netlify and uses the repository root as its base directory.

- Build command: `npm run build`
- Publish directory: `.next`
- Netlify Next.js runtime plugin: `@netlify/plugin-nextjs`

## Environment variables

Copy the names from `.env.example` into Netlify's server environment. Provider keys, the Supabase service-role key and bootstrap secrets must never be committed to GitHub or exposed with a `NEXT_PUBLIC_` prefix.

ContiPay's `CONTIPAY_API_KEY`, `CONTIPAY_API_SECRET`, and `CONTIPAY_MERCHANT_ID` must be configured as server-side Netlify variables for Functions/Runtime. The sandbox endpoint is `https://api-uat.contipay.net`.

## Current payment behaviour

- Wallet deposits use ContiPay's documented direct EcoCash push API.
- PickIt sends the customer's MSISDN to ContiPay; it never collects an EcoCash PIN.
- The wallet is credited only after the ContiPay webhook independently verified against the authenticated status API or an authenticated status check independently retrieves a final `completed` or `settled` payment.
- `unknown`, `unresolved` and awaiting-customer statuses remain pending.
- ContiPay deposits and real-money features remain disabled until the merchant credentials and webhook secret are configured and tested.
- Withdrawals are submitted as pending manual requests. Funds remain reserved until authorised staff complete or reject the request.

## Database caution

The live Supabase project contains earlier migrations that are not all present in this repository's current migration folder. Do not reset the production database or replay a partial migration history. Reconcile the migration source before using this repository to provision a fresh database.
