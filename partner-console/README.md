# MedGuard Partner Console

Invite-only operations surface for reviewed warnings, verified response points,
limited care handoffs, and private community-report review.

The browser receives only the Supabase project URL and public publishable key.
Every command is re-authorized by the `partner-pathway` Edge Function using the
verified user, active organization membership, role, and AAL2 MFA status.

## Local setup

1. Copy `.env.example` to `.env.local` and add the public Supabase values.
2. Start local Supabase. Local TOTP enrollment depends on the enabled
   `[auth.mfa.totp]` settings in `supabase/config.toml`, so restart the stack
   after changing them.
3. Run `npm install` and `npm run dev`, then open `http://127.0.0.1:4322`.
4. Create a user in Supabase Auth, enroll MFA in the console, and add an active
   row to `pathway_organization_members` through an approved administrator
   process. There is deliberately no public sign-up.

For deployment, set the Vercel project root to `partner-console/`. Connect
`partners.medguardng.me` only after the partner access and incident procedures
are approved.
