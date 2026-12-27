import { createAuthClient } from 'https://esm.sh/@neon/neon-js@0.10.4/auth';

// Keep auth requests first-party so Safari and embedded browsers can retain
// the session cookie. Vercel proxies this path to the Neon Auth endpoint.
// The Neon Auth endpoint is public client configuration, not a secret.
export const authClient = createAuthClient(
  `${window.location.origin}/api/neon-auth`
);
