const ALLOWED_AUTH_PATHS = new Set([
  'sign-up/email',
  'sign-in/email',
  'get-session',
  'sign-out',
  'email-otp/send-verification-otp',
  'email-otp/verify-email',
  'two-factor/send-otp',
  'two-factor/verify-otp',
]);

function canonicalPath(path) {
  return String(path || '').split('/').filter(Boolean).join('/');
}

export function isAllowedAuthPath(path) {
  return ALLOWED_AUTH_PATHS.has(canonicalPath(path));
}

export function sanitizeAuthBody(path, body) {
  const route = canonicalPath(path);
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new TypeError('A JSON object is required.');
  }

  if (route === 'sign-up/email') {
    return { name: body.name, email: body.email, password: body.password };
  }
  if (route === 'sign-in/email') {
    return { email: body.email, password: body.password, rememberMe: body.rememberMe === true };
  }
  if (route === 'sign-out') return {};
  if (route === 'email-otp/send-verification-otp') {
    if (body.type !== 'email-verification') throw new TypeError('Only email verification codes are available here.');
    return { email: body.email, type: 'email-verification' };
  }
  if (route === 'email-otp/verify-email') {
    return { email: body.email, otp: body.otp };
  }
  if (route === 'two-factor/send-otp') {
    return { trustDevice: false };
  }
  if (route === 'two-factor/verify-otp') {
    return { code: body.code, trustDevice: false };
  }

  throw new TypeError('This authentication operation is not available.');
}
