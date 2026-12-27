import { getAuth, getPool } from './auth.mjs';
import { decryptTaxId, encryptTaxId } from './profile-crypto.mjs';

const PROFILE_COLUMNS = 'full_name,date_of_birth,home_address,tax_id,phone_number';

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store, private',
      vary: 'Origin',
    },
  });
}

function allowedOrigins() {
  return new Set([
    'https://solarisenergygroups.com',
    'https://www.solarisenergygroups.com',
    ...((process.env.AUTH_TRUSTED_ORIGINS || '').split(',').map((value) => value.trim()).filter(Boolean)),
    ...(process.env.NODE_ENV !== 'production' ? ['http://localhost:8888', 'http://127.0.0.1:8888'] : []),
  ]);
}

function requestIsSameOrigin(request) {
  const origin = request.headers.get('origin');
  const fetchSite = request.headers.get('sec-fetch-site');
  if (fetchSite === 'cross-site') return false;
  if (!origin) return request.method === 'GET';
  return allowedOrigins().has(origin);
}

function validateProfile(input) {
  const data = {
    full_name: typeof input?.full_name === 'string' ? input.full_name.trim() : '',
    date_of_birth: typeof input?.date_of_birth === 'string' ? input.date_of_birth.trim() : '',
    home_address: typeof input?.home_address === 'string' ? input.home_address.trim() : '',
    tax_id: typeof input?.tax_id === 'string' ? input.tax_id.trim() : '',
    phone_number: typeof input?.phone_number === 'string' ? input.phone_number.trim() : '',
  };
  if (data.full_name.length < 1 || data.full_name.length > 100) throw new TypeError('Enter a full name up to 100 characters.');
  if (!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(data.date_of_birth)) throw new TypeError('Enter a valid date of birth.');
  const parsedDate = new Date(`${data.date_of_birth}T00:00:00Z`);
  if (Number.isNaN(parsedDate.valueOf()) || parsedDate.toISOString().slice(0, 10) !== data.date_of_birth) {
    throw new TypeError('Enter a valid date of birth.');
  }
  if (data.date_of_birth > new Date().toISOString().slice(0, 10)) throw new TypeError('Date of birth cannot be in the future.');
  if (data.home_address.length < 1 || data.home_address.length > 500) throw new TypeError('Enter a home address up to 500 characters.');
  if (data.tax_id.length < 1 || data.tax_id.length > 64) throw new TypeError('Enter a tax ID up to 64 characters.');
  if (data.phone_number.length < 1 || data.phone_number.length > 32) throw new TypeError('Enter a phone number up to 32 characters.');
  return data;
}

async function sessionFor(request) {
  const session = await getAuth().api.getSession({ headers: request.headers });
  if (!session?.user?.id) return null;
  return session;
}

async function withUserTransaction(pool, userId, operation) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query("SELECT set_config('solaris.authenticated_user_id', $1, true)", [String(userId)]);
    const result = await operation(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

export async function handleProfile(request) {
  if (!['GET', 'POST', 'PUT'].includes(request.method)) {
    return json({ error: 'Method not allowed.' }, 405);
  }
  if (!requestIsSameOrigin(request)) return json({ error: 'Request origin is not allowed.' }, 403);

  try {
    const session = await sessionFor(request);
    if (!session) return json({ error: 'Sign in and complete email verification to continue.' }, 401);
    const pool = getPool();

    if (request.method === 'GET') {
      const row = await withUserTransaction(pool, session.user.id, async (client) => {
        const result = await client.query(
          `SELECT ${PROFILE_COLUMNS} FROM public.account_profiles WHERE user_id = $1 LIMIT 1`,
          [String(session.user.id)],
        );
        return result.rows[0] || null;
      });
      if (!row) return json({ profile: null });
      return json({ profile: { ...row, tax_id: decryptTaxId(row.tax_id) } });
    }

    const declaredLength = Number(request.headers.get('content-length') || '0');
    if (declaredLength > 10_000) return json({ error: 'Account details are too large.' }, 413);
    if (!request.headers.get('content-type')?.toLowerCase().startsWith('application/json')) {
      return json({ error: 'A JSON request is required.' }, 415);
    }
    let input;
    try {
      input = await request.json();
    } catch {
      return json({ error: 'The account details could not be read.' }, 400);
    }
    let profile;
    try {
      profile = validateProfile(input);
    } catch (error) {
      return json({ error: error.message }, 400);
    }

    const taxId = encryptTaxId(profile.tax_id);
    const saved = await withUserTransaction(pool, session.user.id, async (client) => {
      const result = await client.query(`
        INSERT INTO public.account_profiles
          (user_id, full_name, date_of_birth, home_address, tax_id, phone_number, updated_at)
        VALUES ($1, $2, $3::date, $4, $5, $6, now())
        ON CONFLICT (user_id) DO UPDATE SET
          full_name = EXCLUDED.full_name,
          date_of_birth = EXCLUDED.date_of_birth,
          home_address = EXCLUDED.home_address,
          tax_id = EXCLUDED.tax_id,
          phone_number = EXCLUDED.phone_number,
          updated_at = now()
        RETURNING ${PROFILE_COLUMNS}
      `, [String(session.user.id), profile.full_name, profile.date_of_birth, profile.home_address, taxId, profile.phone_number]);
      return result.rows[0];
    });
    return json({ profile: { ...saved, tax_id: profile.tax_id } });
  } catch {
    return json({ error: 'Account details could not be loaded or saved. Please try again.' }, 503);
  }
}
