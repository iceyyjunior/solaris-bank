const AUTH_ORIGIN = 'https://ep-falling-hill-bgl4y8md.neonauth.c-9.eu-central-1.aws.neon.tech';
const AUTH_BASE_PATH = '/solaris_bank/auth';
const ALLOWED_METHODS = new Set(['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']);
const FORWARDED_HEADERS = [
  'accept',
  'authorization',
  'content-type',
  'cookie',
  'origin',
  'user-agent',
  'x-neon-client-info',
  'x-requested-with',
];

export default {
  async fetch(request) {
    if (!ALLOWED_METHODS.has(request.method)) {
      return new Response('Method not allowed', {
        status: 405,
        headers: { allow: [...ALLOWED_METHODS].join(', '), 'cache-control': 'no-store' },
      });
    }

    const requestUrl = new URL(request.url);
    const authPath = requestUrl.searchParams.get('__neon_path') || '';
    if (!/^[a-zA-Z0-9/_-]+$/.test(authPath) || authPath.includes('..')) {
      return new Response('Not found', { status: 404, headers: { 'cache-control': 'no-store' } });
    }

    const upstreamUrl = new URL(`${AUTH_BASE_PATH}/${authPath}`.replace(/\/{2,}/g, '/'), AUTH_ORIGIN);
    requestUrl.searchParams.delete('__neon_path');
    upstreamUrl.search = requestUrl.searchParams.toString();

    const headers = new Headers();
    for (const name of FORWARDED_HEADERS) {
      const value = request.headers.get(name);
      if (value) headers.set(name, value);
    }

    try {
      const body = ['GET', 'HEAD'].includes(request.method) ? undefined : await request.arrayBuffer();
      const upstreamResponse = await fetch(upstreamUrl, {
        method: request.method,
        headers,
        body,
        cache: 'no-store',
        redirect: 'manual',
      });
      return upstreamResponse;
    } catch {
      return new Response('Authentication service is temporarily unavailable. Please try again.', {
        status: 502,
        headers: { 'cache-control': 'no-store', 'content-type': 'text/plain; charset=utf-8' },
      });
    }
  },
};
