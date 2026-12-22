# PickIt admin and inspection guide

## First administrator
1. Create your own account using `/signup`.
2. In Supabase Dashboard → Authentication → Users, copy your account UUID.
3. In SQL Editor, run `insert into public.admin_users(user_id) values ('YOUR-UUID');`.
4. Log in again and open `/admin`.

## Current admin panel
- Total profiles and challenges.
- Pending account review records.
- Payment event audit records (real provider events only; none are fabricated).

## Security boundaries
- Admin membership is held in `admin_users`, not user-editable profile metadata.
- The service-role key is server-only.
- Client-side wallet writes are denied by RLS.
- Payment webhook is fail-closed.
- Admin approval/rejection endpoints and a full audit workflow still need to be implemented before public operations.

## Inspection mode limitations
This is an executable platform foundation, not a completed regulated wagering operation. Real-money deposits, holds, stakes, settlement and withdrawals are disabled. The admin interface is not a substitute for a full compliance case-management system or independent penetration test.
