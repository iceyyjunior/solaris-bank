-- One account-details row per authenticated Neon user.
-- Ownership is derived from the verified Neon Auth JWT; callers cannot choose another user_id.
CREATE TABLE public.account_profiles (
  user_id text PRIMARY KEY NOT NULL DEFAULT auth.user_id(),
  full_name text NOT NULL CHECK (char_length(full_name) BETWEEN 1 AND 100),
  date_of_birth date NOT NULL,
  home_address text NOT NULL CHECK (char_length(home_address) BETWEEN 1 AND 500),
  tax_id text NOT NULL CHECK (char_length(tax_id) BETWEEN 1 AND 64),
  phone_number text NOT NULL CHECK (char_length(phone_number) BETWEEN 1 AND 32),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.account_profiles ENABLE ROW LEVEL SECURITY;

CREATE POLICY account_profiles_select_own
  ON public.account_profiles FOR SELECT TO authenticated
  USING (user_id = auth.user_id());

CREATE POLICY account_profiles_insert_own
  ON public.account_profiles FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.user_id());

CREATE POLICY account_profiles_update_own
  ON public.account_profiles FOR UPDATE TO authenticated
  USING (user_id = auth.user_id())
  WITH CHECK (user_id = auth.user_id());

GRANT USAGE ON SCHEMA public TO authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.account_profiles TO authenticated;
