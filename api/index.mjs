import { assertRuntimeRole, getAuth, getPool } from './lib/auth.mjs';
import { isAllowedAuthPath, sanitizeAuthBody } from './lib/auth-route-policy.mjs';
import { handleProfile } from './lib/profile-api.mjs';

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store, private',
    },
  });
}

function noStore(response) {
  const headers = new Headers(response.headers);
  headers.set('cache-control', 'no-store, private');
  headers.set('pragma', 'no-cache');
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

async function readFilteredBody(request, routePath) {
  let parsed;
  try {
    parsed = await request.json();
  } catch {
    throw new TypeError('A valid JSON request body is required.');
  }
  return JSON.stringify(sanitizeAuthBody(routePath, parsed));
}

async function handleAuth(request, url) {
  const routePath = url.searchParams.get('__auth_path') || '';
  if (!/^[a-z0-9/-]*$/.test(routePath) || routePath.includes('..') || !isAllowedAuthPath(routePath)) {
    return json({ message: 'Not found.' }, 404);
  }

  let body;
  if (!['GET', 'HEAD'].includes(request.method)) {
    try {
      body = await readFilteredBody(request, routePath);
    } catch (error) {
      return json({ message: error.message }, 400);
    }
  } else if (['sign-up/email', 'sign-in/email', 'email-otp/send-verification-otp', 'email-otp/verify-email', 'two-factor/send-otp', 'two-factor/verify-otp'].includes(routePath)) {
    return json({ message: 'Method not allowed.' }, 405);
  }

  const headers = new Headers(request.headers);
  headers.delete('content-length');
  headers.delete('host');
  if (body !== undefined) headers.set('content-type', 'application/json');

  const target = new URL(`/api/auth/${routePath}`, url.origin);
  for (const [key, value] of url.searchParams) {
    if (!key.startsWith('__')) target.searchParams.append(key, value);
  }
  const forwarded = new Request(target, {
    method: request.method,
    headers,
    body,
    redirect: 'manual',
  });
  return noStore(await getAuth().handler(forwarded));
}

export default {
  async fetch(request) {
    const url = new URL(request.url);
    const route = url.searchParams.get('__route');
    if (!['auth', 'profile'].includes(route)) return json({ error: 'Not found.' }, 404);

    try {
      await assertRuntimeRole();
      if (route === 'profile') return noStore(await handleProfile(request));
      return await handleAuth(request, url);
    } catch {
      // Intentionally do not expose database, provider, or cryptographic details.
      return json({ error: 'Authentication services are not ready. Please try again later.' }, 503);
    }
  },
};
