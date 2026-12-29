# Solaris Bank

Solaris Bank is a multi-page banking interface with Neon Auth and a real ledger-based money system.

## Auth

Authentication uses Neon Managed Better Auth (email/password + email verification code at sign-up). The client talks to `/api/neon-auth`, which is proxied to Neon Auth.

Trusted origins already in use include `https://solarisenergygroups.com` and `https://www.solarisenergygroups.com`.

## Money / ledger system

Balances are **not** a single field updated in app code.

Architecture:

1. **Request tables** — `deposits`, `withdrawals`, `transfers`, `investments` (status workflow only)
2. **Ledger buckets** — `ledger_accounts` per user: `available`, `reserved`, `allocated`
3. **Single write path** — Postgres function `apply_ledger_entry` (SECURITY DEFINER)

### Core functions

- `ensure_user_ledger_accounts(user_id, currency)`
- `apply_ledger_entry(...)` — only way balances change (idempotent, debit checks, writes `ledger_entries`)
- `create_bank_transfer(...)` — reserves funds (`available` → `reserved`)
- `execute_p2p_transfer(...)` — moves `available` between two users

### API

Authenticated endpoint: `/api/money?action=...`

| Action | Method | Effect |
|--------|--------|--------|
| `balances` | GET | Ensure buckets + return balances |
| `bank_transfer` | POST | Create transfer + reserve funds |
| `p2p_transfer` | POST | Instant ledger move to recipient email |
| `request_deposit` | POST | Create deposit row (no credit until admin approval) |
| `request_withdrawal` | POST | Create withdrawal + reserve funds |

Requires `DATABASE_URL` (or `POSTGRES_URL` / `NEON_DATABASE_URL`) on Vercel.

### Rules

1. Never `UPDATE balances SET balance = balance + x` from the client
2. All money movement goes through `apply_ledger_entry`
3. Always use an `idempotency_key`
4. Always link `reference_type` + `reference_id` to the request row

## Run locally

```sh
npm install
python3 -m http.server 8000
```

API routes that need the database must run on Vercel (or another host with the Neon connection string).

## References

- [Neon Managed Better Auth](https://neon.com/docs/auth/overview)
- [Neon JavaScript SDK](https://neon.com/docs/reference/javascript-sdk)
- [Neon serverless driver](https://neon.com/docs/serverless/serverless-driver)
