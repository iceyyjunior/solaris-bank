const GET_ACTIONS = new Set([
  'balances',
  'profile',
  'history',
  'savings_goals',
  'admin_queue',
  'admin_users',
  'admin_user_detail',
]);

export async function moneyApi(action, options = {}) {
  const method = options.method || (GET_ACTIONS.has(action) ? 'GET' : 'POST');
  let url = `/api/money?action=${encodeURIComponent(action)}`;
  if (method === 'GET' && options.query) {
    for (const [key, value] of Object.entries(options.query)) {
      if (value != null && value !== '') {
        url += `&${encodeURIComponent(key)}=${encodeURIComponent(value)}`;
      }
    }
  }
  const init = {
    method,
    credentials: 'include',
    headers: {},
    cache: 'no-store',
  };
  if (method === 'POST') {
    init.headers['content-type'] = 'application/json';
    init.body = JSON.stringify(options.body || {});
  }
  const response = await fetch(url, init);
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data.error || 'Request failed');
    error.status = response.status;
    error.data = data;
    throw error;
  }
  return data;
}

export function formatUsd(value) {
  const amount = Number(value || 0);
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
  }).format(amount);
}
