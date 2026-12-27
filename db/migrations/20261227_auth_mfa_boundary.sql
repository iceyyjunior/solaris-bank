-- Apply only after the Better Auth compatibility test passes on an isolated Neon branch.
-- This migration does not change user IDs or password hashes. It invalidates existing sessions,
-- requires OTP for every password sign-in, and removes direct Neon Data API access to profiles.

ALTER TABLE neon_auth."user"
  ADD COLUMN IF NOT EXISTS "twoFactorEnabled" boolean NOT NULL DEFAULT true;
ALTER TABLE neon_auth."user"
  ALTER COLUMN "twoFactorEnabled" SET DEFAULT true;

-- Existing accounts are enrolled in email OTP MFA without changing their password records.
UPDATE neon_auth."user" SET "twoFactorEnabled" = true WHERE "twoFactorEnabled" IS DISTINCT FROM true;

-- Plugin schema for OTP-only 2FA. OTP challenges themselves are stored in verification.
CREATE TABLE IF NOT EXISTS neon_auth."twoFactor" (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  secret text NOT NULL,
  "backupCodes" text NOT NULL,
  "userId" uuid NOT NULL REFERENCES neon_auth."user"(id) ON DELETE CASCADE,
  verified boolean DEFAULT true,
  "failedVerificationCount" integer DEFAULT 0,
  "lockedUntil" timestamptz
);
CREATE INDEX IF NOT EXISTS "twoFactor_secret_idx" ON neon_auth."twoFactor" (secret);
CREATE INDEX IF NOT EXISTS "twoFactor_userId_idx" ON neon_auth."twoFactor" ("userId");

-- Persist auth rate limits across serverless instances.
CREATE TABLE IF NOT EXISTS neon_auth."rateLimit" (
  key text PRIMARY KEY,
  count integer NOT NULL,
  "lastRequest" bigint NOT NULL
);

-- Ensure no account can turn off the MFA flag through another auth endpoint.
CREATE OR REPLACE FUNCTION neon_auth.keep_email_otp_mfa_enabled()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW."twoFactorEnabled" := true;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS keep_email_otp_mfa_enabled ON neon_auth."user";
CREATE TRIGGER keep_email_otp_mfa_enabled
  BEFORE INSERT OR UPDATE ON neon_auth."user"
  FOR EACH ROW EXECUTE FUNCTION neon_auth.keep_email_otp_mfa_enabled();

-- A dedicated, non-owner, non-BYPASSRLS runtime role must be provisioned securely before launch.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'solaris_auth_runtime') THEN
    CREATE ROLE solaris_auth_runtime NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
  END IF;
END;
$$;
ALTER ROLE solaris_auth_runtime NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
GRANT CONNECT ON DATABASE solaris_bank TO solaris_auth_runtime;
GRANT USAGE ON SCHEMA neon_auth, public TO solaris_auth_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA neon_auth TO solaris_auth_runtime;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA neon_auth TO solaris_auth_runtime;
ALTER DEFAULT PRIVILEGES FOR ROLE solaris_bank_owner IN SCHEMA neon_auth
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO solaris_auth_runtime;
ALTER DEFAULT PRIVILEGES FOR ROLE solaris_bank_owner IN SCHEMA neon_auth
  GRANT USAGE, SELECT ON SEQUENCES TO solaris_auth_runtime;

-- Existing table constraints expected short plaintext tax IDs; AES-GCM envelopes are longer.
-- The API encrypts tax_id before INSERT/UPDATE and decrypts it only after authenticating the owner.
ALTER TABLE public.account_profiles DROP CONSTRAINT IF EXISTS account_profiles_tax_id_check;

-- Forced RLS applies even to the table owner. Access is permitted only inside a transaction
-- where the server has set this value from a verified Better Auth session.
ALTER TABLE public.account_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.account_profiles FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS account_profiles_select_own ON public.account_profiles;
DROP POLICY IF EXISTS account_profiles_insert_own ON public.account_profiles;
DROP POLICY IF EXISTS account_profiles_update_own ON public.account_profiles;
DROP POLICY IF EXISTS account_profiles_server_session_scope ON public.account_profiles;
CREATE POLICY account_profiles_server_session_scope
  ON public.account_profiles FOR ALL TO PUBLIC
  USING (user_id = current_setting('solaris.authenticated_user_id', true))
  WITH CHECK (user_id = current_setting('solaris.authenticated_user_id', true));
REVOKE ALL ON TABLE public.account_profiles FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.account_profiles TO solaris_auth_runtime;

-- A new Better Auth server will not accept old Neon session cookies; revoke stored legacy sessions too.
DELETE FROM neon_auth.session;
