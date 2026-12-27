async function requestJson(path, { method = 'POST', body } = {}) {
  const headers = new Headers({ accept: 'application/json' });
  const options = {
    method,
    credentials: 'same-origin',
    cache: 'no-store',
    headers,
  };
  if (!['GET', 'HEAD'].includes(method)) {
    headers.set('content-type', 'application/json');
    options.body = JSON.stringify(body ?? {});
  }

  const response = await fetch(path, options);
  const text = await response.text();
  let data = null;
  if (text) {
    try { data = JSON.parse(text); } catch { data = null; }
  }
  if (!response.ok) {
    const message = data?.message || data?.error?.message || data?.error || 'The request could not be completed. Please try again.';
    throw new Error(typeof message === 'string' ? message : 'The request could not be completed. Please try again.');
  }
  return data;
}

function authCall(route, body) {
  return requestJson(`/api/auth/${route}`, { method: route === 'get-session' ? 'GET' : 'POST', body })
    .then((data) => ({ data, error: null }))
    .catch((error) => ({ data: null, error }));
}

export const authClient = {
  signUp: {
    email: (body) => authCall('sign-up/email', body),
  },
  signIn: {
    email: (body) => authCall('sign-in/email', body),
  },
  getSession: () => authCall('get-session'),
  signOut: () => authCall('sign-out', {}),
  emailOtp: {
    sendVerificationOtp: (body) => authCall('email-otp/send-verification-otp', body),
    verifyEmail: (body) => authCall('email-otp/verify-email', body),
  },
  twoFactor: {
    sendOtp: () => authCall('two-factor/send-otp', {}),
    verifyOtp: (body) => authCall('two-factor/verify-otp', body),
  },
};

export const profileApi = {
  async get() {
    try {
      return { data: await requestJson('/api/profile', { method: 'GET' }), error: null };
    } catch (error) {
      return { data: null, error };
    }
  },
  async upsert(profile) {
    try {
      return { data: await requestJson('/api/profile', { method: 'POST', body: profile }), error: null };
    } catch (error) {
      return { data: null, error };
    }
  },
};
