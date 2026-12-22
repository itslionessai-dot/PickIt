# PickIt — Clan Tech

A Next.js + Supabase application foundation for PickIt.

## Included
- Responsive branded website.
- Supabase Auth sign-up/login.
- Profile bootstrap and pending account status.
- Challenge create/list and join-pick workflows.
- Black / yellow card choice and six-letter challenge codes.
- Wallet transaction history UI and ledger schema.
- Admin inspection dashboard with pending account records and payment-event audit.
- Community rules, how-to-play, privacy, terms, responsible-play and contact pages.
- Payonify server-side configuration boundary and fail-closed webhook endpoint.
- Supabase SQL migration with RLS policies and indexes.

## Deploy
1. Upload this entire folder to a GitHub repository or import the ZIP into a supported deployment workflow.
2. Create a Vercel project from the repository.
3. Add `.env.example` values to Vercel Environment Variables.
4. In Supabase SQL Editor, run `supabase/migrations/202612210001_pickit_core.sql`.
5. In Supabase Auth settings, configure the chosen authentication method. The current UI uses a phone-number-derived email alias and password for compatibility; this is **not** SMS OTP. For a production phone-first experience, configure Supabase phone auth or implement a verified phone identity flow before public use.
6. Create an account, copy its Supabase Auth UUID, and add it to `public.admin_users` using the SQL shown in `docs/ADMIN-INSPECTION.md`.
7. Deploy and test account, challenge and admin paths.

## Environment
Copy `.env.example` to `.env.local` for local development. Keep service role and Payonify keys server-side only.

## Run locally
```bash
npm install
npm run dev
```

## Important implementation notes
- The app requires Supabase configuration and the included SQL migration.
- The challenge create/join endpoints use server-side service-role access after validating the current Supabase user and profile status.
- A participant pick is stored as pending. No funds are debited or transferred.
- Wallet transaction records are read-only to users. Do not add client-side balance updates.
- Payonify live charge and webhook processing are deliberately disabled until the exact current merchant contract is supplied and verified. Adding keys alone does not enable payments.
- Draft legal pages must be reviewed and formally adopted by the operator before launch.
- A national ID text field is not identity or age verification.
- This package does not certify legal compliance, security, or regulatory approval.

## Project structure
- `src/app` — pages and API routes
- `src/components` — shared UI
- `src/lib` — Supabase and access helpers
- `supabase/migrations` — database schema and RLS
- `docs` — provider and administrator setup
