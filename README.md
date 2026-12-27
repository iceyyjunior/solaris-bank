# Solaris Bank

Solaris Bank is a static, multi-page website. The current local auth migration replaces browser-side Neon Auth and Data API calls with a same-origin Better Auth API. Signup collects the requested profile fields, verifies email, requires a separate email OTP after the first password sign-in, and saves the profile only after a server-confirmed session exists. Later password sign-ins must also complete the OTP challenge before a session is issued.

## Local checks

Install the pinned server dependencies and run the local checks:

```sh
npm install
npm run check
```

The static files can be served for layout review with a local HTTP server, but authentication and profile APIs require the Vercel Node.js function runtime and server environment variables. Do not use plain `python3 -m http.server` to test sign-in or profile saves.

## Auth and account data architecture

- `api/index.mjs` is the same-origin auth/profile function. Auth routes are allowlisted; passwordless login, social login, TOTP, backup-code and MFA-management routes are not exposed. Trusted-device options are forced off.
- Better Auth uses the existing Neon Auth PostgreSQL schema and email/password credentials. The login page only accepts the server's mandatory OTP challenge and fails closed if a password login returns a session without requiring OTP.
- Signup first verifies the email address, then signs in with the new password and completes a separate MFA email-code challenge. Profile fields are submitted only after the OTP has established an authenticated session.
- `public.account_profiles` stores full name, date of birth, home address, tax ID and phone number. The API encrypts tax IDs with AES-256-GCM before storage and decrypts them only for the authenticated owner. A transaction-local user ID, a restricted runtime database role, and forced row-level security scope profile access.
- Dashboard profile reads and updates go through `/api/profile`; the browser does not use Neon Data API credentials or store profile fields in browser storage. Tax ID is masked until the user selects **Show**.

## Cutover requirements — not completed

The migration SQL in `db/migrations/20261227_auth_mfa_boundary.sql` is a draft and has **not** been applied. Do not use the current production database for compatibility tests. Create an isolated Neon test branch, verify Better Auth can authenticate an existing password hash without reading or logging it, and confirm user IDs and account records remain compatible before proposing a production migration. If hash compatibility fails, stop and agree on an account-recovery plan rather than resetting passwords silently.

Before deploying, provision and review a least-privilege database runtime credential, Better Auth secret, profile encryption key and verified email sender; configure environment variables and test all routes on the isolated branch. Email sending currently has a Resend adapter. A verified sending domain requires DNS setup. No production DB migration, DNS changes, provider setup, Vercel environment changes, commit, push or deployment are part of this local work.

Vercel's Hobby plan is limited by its terms to personal or non-commercial use. A commercial Solaris production deployment may require a paid plan; do not treat it as cost-free without confirming the project's plan and intended use.

## Interface scope

Transfer, P2P, savings-goal and cheque interfaces remain UI-only. They do not call money-movement backends. The light/dark theme choice is stored in browser local storage and shared across pages.
