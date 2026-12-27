# Solaris Bank

Solaris Bank is a static, multi-page banking interface with Neon Auth for email/password accounts and email one-time-code verification. Authentication uses Neon's public browser SDK endpoint; private database credentials are not included in client-side code.

## Run locally

Serve this folder over HTTP (ES modules do not work reliably from `file://` URLs):

```sh
python3 -m http.server 8000
```

Open `http://localhost:8000`. For Neon Auth to accept requests, add the exact origin used for testing to the Auth project's trusted origins. Existing hosted origins are `https://solarisenergygroups.com` and `https://www.solarisenergygroups.com`.

## Neon Auth settings

The client is configured in `js/auth.js` with the existing Solaris Auth endpoint. In Neon Console → Settings → Better Auth, enable email/password sign-up and sign-in, require email verification at sign-up, and choose **Verification code** as the verification method. The signup form calls `signUp.email()`, verifies the sent code with `emailOtp.verifyEmail()`, and sign-in uses `signIn.email()` only. Resending a verification code uses the email-verification OTP purpose; no social or passwordless sign-in providers are added.

## Interface scope

Transfer, person-to-person payment, savings-goal, and cheque pages are user interfaces only. Their forms provide local feedback and do not send financial instructions, persist goals, upload files, or move funds. The displayed account balance is static interface content, not a live account balance. The light/dark selection is stored in browser local storage and shared across all pages.

## References

- [Neon Managed Better Auth](https://neon.com/docs/auth/overview)
- [Neon JavaScript SDK](https://neon.com/docs/reference/javascript-sdk)
- [Neon email verification](https://neon.com/docs/auth/guides/email-verification)
- [Neon Email OTP guide](https://neon.com/docs/auth/guides/plugins/email-otp)
