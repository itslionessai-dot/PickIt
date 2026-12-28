# PickIt Operations & First Launch

## Required production configuration

Set these in Vercel → Project → Settings → Environment Variables (Production):

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
- `SUPABASE_SERVICE_ROLE_KEY` — REQUIRED. Add the server-only secret key from Supabase → Project Settings → API Keys. It is currently missing from the Vercel project. Never add a `NEXT_PUBLIC_` prefix and never commit it to GitHub.
- `FOUNDER_ADMIN_BOOTSTRAP_SECRET` — REQUIRED. The Vercel variable currently exists but its value is blank. Set a strong random secret (at least 32 characters) before founder bootstrap.

The Supabase service role variable is required by server-side admin, banner, support and challenge endpoints. Without it those endpoints cannot run.

## Econet number + PIN sign-in (no SMS or email delivery)

PickIt presents a phone-number-and-PIN form. Internally, it maps the normalized Econet number to a private email-shaped Supabase Auth identity at `@phone.pickit.co.zw`. Players do not enter an email address, and PickIt does not send SMS or email codes.

In Supabase → Authentication → Sign In / Providers:
1. Enable the **Email** provider.
2. Turn **Confirm email** OFF so signup returns a session without sending an email.
3. Keep password sign-in enabled. Do not enable the Phone provider or configure an SMS gateway for this flow.
4. The signup request stores the real normalized Econet number in auth user metadata; the database profile trigger validates the 077/078 range and creates the pending player profile.
5. Keep Supabase Auth rate limits and abuse protection enabled.

Account recovery and phone-number ownership disputes must be handled by PickIt support/admin review. A six-digit numeric PIN is convenient but weaker than a longer password; never store PINs in application tables.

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


## Linkwa integration (production setup)

The PickIt Linkwa integration is being added on the `linkwa-integration` branch. The production API base URL is:

`https://linkwa.co.zw/api/v1/third-party`

Set these server-only Vercel Production variables before enabling deposits:

- `LINKWA_BASE_URL` — production Third-Party API base URL.
- `LINKWA_API_KEY` — production Bearer token; never expose it to browser code or commit it.
- `LINKWA_ENABLED=true` — enables Linkwa checkout creation.
- `REAL_MONEY_FEATURES_ENABLED=true` — enables live-money wallet functionality only after the full flow has been verified.
- `SUPABASE_SERVICE_ROLE_KEY` — required by the server-side wallet integration; ensure its value is populated.

The integration creates a pending PickIt deposit, sends the player to Linkwa checkout, then verifies the payment against Linkwa's status endpoint before crediting the wallet. The database credit operation is atomic and idempotent. Do not enable either feature flag until the production API key is installed and the checkout/return flow has been tested.

The Linkwa webhook is not yet configured in PickIt. Obtain Linkwa's exact webhook event payload and signature header/verification instructions before registering a production webhook URL. Until then, payment confirmation uses the authenticated return flow and Linkwa's server-side status endpoint.
