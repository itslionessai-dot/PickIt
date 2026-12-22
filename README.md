# PickIt — Clan Tech

A Next.js + Supabase application foundation for PickIt.

## Project structure
- `src/app` — Next.js pages and API routes
- `src/components` — shared UI components
- `src/lib` — Supabase clients and access helpers
- `supabase/migrations` — database schema and RLS
- `docs` — provider and administrator setup

## Deploy
1. Import this project into GitHub or Vercel while preserving this folder structure.
2. Create a Vercel project from the repository.
3. Add the values from `.env.example` to Vercel Environment Variables.
4. Review `supabase/migrations/202612210001_pickit_core.sql` against your existing Supabase schema before applying it. Do not blindly rerun it on a project with existing tables.
5. Configure Supabase Auth. The current UI uses a phone-number-derived email alias and password for compatibility; it is not SMS OTP.
6. Create your account, copy its Supabase Auth UUID, and add it to `public.admin_users` using the private SQL instruction in `docs/ADMIN-INSPECTION.md`.
7. Deploy and test all account, challenge and admin paths.

## Run locally
```bash
npm install
npm run dev
```

## Important
- Service-role and Payonify secrets must remain server-side.
- Challenge picks are pending records. No funds are debited or transferred.
- Payonify live charges, payouts and webhook processing are disabled until the exact merchant contract is verified and implemented.
- Draft legal pages require review before public launch.
- A national ID text field is not proof of age or identity.
- This package is not a certification of legal compliance, security or regulatory approval.
