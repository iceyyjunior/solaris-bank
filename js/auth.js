import { createAuthClient } from 'https://esm.sh/@neon/neon-js@0.10.4/auth';

// The Neon Auth URL is a public client endpoint, not a secret. Keep private
// database credentials and API keys out of all browser files.
export const authClient = createAuthClient(
  'https://ep-falling-hill-bgl4y8md.neonauth.c-9.eu-central-1.aws.neon.tech/solaris_bank/auth'
);
