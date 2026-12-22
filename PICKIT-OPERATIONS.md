# PickIt Operations & First Launch

## Required production configuration

Set these in Vercel → Project → Settings → Environment Variables (Production):

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
- `SUPABASE_SERVICE_ROLE_KEY` — copy the server-only secret key from Supabase → Project Settings → API Keys. Never add a `NEXT_PUBLIC_` prefix and never commit it to GitHub.
- `FOUNDER_ADMIN_BOOTSTRAP_SECRET` — already created in Vercel for the first founder bootstrap.

The Supabase service role variable is required by server-side admin, banner, support and challenge endpoints. Without it those endpoints cannot run.

## Phone + PIN sign-in

In Supabase → Authentication → Sign In / Providers → Phone:
1. Enable Phone authentication.
2. If the product is to operate without SMS codes, turn off phone confirmation. If phone confirmation remains enabled, configure a real SMS provider and complete the code confirmation flow.
3. Keep password authentication enabled. PickIt stores no readable PIN in its own tables; Supabase Auth handles credentials.
4. The application validates Econet 077/078 ranges in the browser and again in the database profile trigger.

A six-digit numeric PIN is convenient but weaker than a longer password. Supabase Auth's throttling is important; do not disable abuse protection.

## Founder setup

1. Create your PickIt account with your own Econet number.
2. Open `https://www.pickit.co.zw/admin`.
3. Enter the founder bootstrap secret created for the project.
4. The first administrator is granted the Founder role. The founder can then approve their own player profile and grant Super Admin, Finance, Support or Moderator roles to other registered players.

The bootstrap endpoint refuses to initialize if an administrator already exists.

## Banner manager

In `/admin` → Banners:
- Create up to four banners total.
- Choose an uploaded image (JPG, PNG or WebP, up to 5 MB) or a text banner.
- For image artwork, 2560 × 1440 px (16:9) is recommended; PickIt crops and scales responsively.
- Select green or blue background for text banners.
- Set Zimbabwe local start and end times.
- Add an optional HTTPS click-through URL. Leave it blank for a non-clickable banner.
- Active banners scroll above sign-in, registration and the signed-in dashboard.

## Current operating safeguards

- New player profiles are pending until an administrator approves them.
- New challenges are submitted for review. An administrator can approve or cancel them.
- A challenge can have only one opponent request in the pending/accepted state.
- Support tickets and admin actions are recorded for review.
- The wallet/payment admin area is read-only. Payonify checkout, deposits, withdrawals and real-money settlement are not activated by this release. Keep `PAYONIFY_ENABLED=false` and `REAL_MONEY_FEATURES_ENABLED=false` until applicable gaming authorization and Payonify merchant/payout approvals are verified.

## Support

Email: betitforever@gmail.com  
Phone: 0711325702

The Terms and Privacy pages are operational drafts and require Zimbabwe-specific legal review before commercial real-money launch.
