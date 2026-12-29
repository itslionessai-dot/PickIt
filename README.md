# PickIt — Clan Tech

PickIt is a challenge platform being developed by Clan Tech.

## Repository layout

The Next.js App Router application is located directly at the repository root:
- `app/` — pages, global styles and API routes
- `public/` — static assets
- `package.json` — application scripts and dependencies
- `.env.example` — environment variable names only

## Local development

Use Node.js 20.9 or newer.

```bash
npm install
npm run dev
```

Open http://localhost:3000.

## Vercel

Import this repository with the project Root Directory set to `./` (repository root). Build command: `npm run build`.

## Environment variables

Copy the names from `.env.example` into Vercel Environment Variables. Never commit service-role keys, provider secrets or bootstrap secrets.

## Current stage and safety

- This commit establishes the website foundation; it is not the completed platform.
- Manual withdrawal requests and finance completion controls are being added. Linkwa deposits remain disabled until the verified provider checkout/callback flow is implemented.
- Real-money features must remain disabled until required legal, regulatory and payment-provider approvals are confirmed.
- Do not apply database migrations blindly to the existing Supabase project. Review and reconcile them first.
- A national ID text field is not proof of age or identity.
