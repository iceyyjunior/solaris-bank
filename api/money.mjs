import { neon } from '@neondatabase/serverless';

const sql = neon(process.env.DATABASE_URL || process.env.POSTGRES_URL || process.env.NEON_DATABASE_URL || '');

function json(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
    },
  });
}

async function getSessionUser(request) {
  const cookie = request.headers.get('cookie') || '';
  if (!cookie) return null;
  const origin = new URL(request.url).origin;
  const sessionUrl = `${origin}/api/neon-auth/get-session`;
  try {
    const res = await fetch(sessionUrl, {
      method: 'GET',
      headers: { cookie, accept: 'application/json' },
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const data = await res.json();
    const user = data?.user || data?.data?.user || data?.session?.user;
    if (!user?.id) return null;
    const id = String(user.id);
    let role = user.role || null;
    try {
      const roles = await sql`SELECT role FROM neon_auth."user" WHERE id = ${id}::uuid LIMIT 1`;
      if (roles[0]?.role) role = roles[0].role;
    } catch {}
    return { id, email: user.email || null, name: user.name || null, role };
  } catch {
    return null;
  }
}

function requireAdmin(user) {
  return user?.role === 'admin';
}

async function ensureDb() {
  if (!process.env.DATABASE_URL && !process.env.POSTGRES_URL && !process.env.NEON_DATABASE_URL) {
    throw new Error('DATABASE_URL is not configured on this deployment');
  }
}

async function getAccountNumber(userId) {
  const rows = await sql`SELECT public.ensure_bank_account(${userId}) AS account_number`;
  return rows[0]?.account_number || null;
}

async function getFreezeStatus(userId) {
  const rows = await sql`
    SELECT frozen, freeze_reason, frozen_at, frozen_by, updated_at
    FROM public.account_status WHERE user_id = ${userId} LIMIT 1`;
  if (!rows[0]) return { frozen: false, freeze_reason: null, frozen_at: null, frozen_by: null };
  return {
    frozen: Boolean(rows[0].frozen),
    freeze_reason: rows[0].freeze_reason || null,
    frozen_at: rows[0].frozen_at || null,
    frozen_by: rows[0].frozen_by || null,
  };
}

async function assertNotFrozen(userId) {
  const status = await getFreezeStatus(userId);
  if (status.frozen) {
    const err = new Error(status.freeze_reason || 'Account restricted.');
    err.code = 'ACCOUNT_FROZEN';
    err.status = status;
    throw err;
  }
  return status;
}

export default {
  async fetch(request) {
    if (request.method === 'OPTIONS') {
      return new Response(null, {
        status: 204,
        headers: {
          'access-control-allow-methods': 'GET, POST, OPTIONS',
          'access-control-allow-headers': 'content-type',
          'access-control-allow-credentials': 'true',
        },
      });
    }

    try {
      await ensureDb();
    } catch (error) {
      return json(503, { error: error.message });
    }

    const user = await getSessionUser(request);
    if (!user) return json(401, { error: 'Sign in required' });

    const url = new URL(request.url);
    const action = url.searchParams.get('action') || 'balances';

    try {
      if (request.method === 'GET' && action === 'balances') {
        await sql`SELECT public.ensure_user_ledger_accounts(${user.id}, 'USD')`;
        const accountNumber = await getAccountNumber(user.id);
        const freeze = await getFreezeStatus(user.id);
        const rows = await sql`
          SELECT account_type, currency, balance::text AS balance
          FROM public.ledger_accounts WHERE user_id = ${user.id} ORDER BY account_type`;
        const balances = { available: '0.00', reserved: '0.00', allocated: '0.00', currency: 'USD' };
        for (const row of rows) {
          balances[row.account_type] = Number(row.balance).toFixed(2);
          balances.currency = row.currency;
        }
        return json(200, { user, balances, account_number: accountNumber, account_status: freeze });
      }

      if (request.method === 'GET' && action === 'profile') {
        const accountNumber = await getAccountNumber(user.id);
        const freeze = await getFreezeStatus(user.id);
        const rows = await sql`SELECT * FROM public.account_profiles WHERE user_id = ${user.id} LIMIT 1`;
        return json(200, { profile: rows[0] || null, account_number: accountNumber, account_status: freeze });
      }

      if (request.method === 'GET' && action === 'history') {
        const rows = await sql`
          SELECT id, account_type, entry_type, amount::text AS amount, direction, description, created_at
          FROM public.ledger_entries WHERE user_id = ${user.id}
          ORDER BY created_at DESC LIMIT 50`;
        return json(200, { entries: rows });
      }

      if (request.method === 'GET' && action === 'savings_goals') {
        const rows = await sql`
          SELECT id, goal_name, target_amount::text AS target_amount, current_amount::text AS current_amount, target_date, created_at
          FROM public.savings_goals WHERE user_id = ${user.id} ORDER BY created_at DESC`;
        return json(200, { goals: rows });
      }

      if (request.method === 'GET' && action === 'admin_queue') {
        if (!requireAdmin(user)) return json(403, { error: 'Admin access required' });
        const deposits = await sql`
          SELECT d.id, d.user_id, d.amount::text AS amount, d.currency, d.status, d.reference, d.notes, d.created_at,
                 u.email AS user_email, u.name AS user_name, b.account_number
          FROM public.deposits d
          LEFT JOIN neon_auth."user" u ON u.id::text = d.user_id
          LEFT JOIN public.bank_accounts b ON b.user_id = d.user_id
          WHERE d.status IN ('pending_review', 'awaiting_payment')
          ORDER BY d.created_at ASC LIMIT 50`;
        const transfers = await sql`
          SELECT t.id, t.from_user_id, t.amount::text AS amount, t.currency, t.transfer_type, t.status,
                 t.recipient_name, t.recipient_account, t.recipient_bank, t.created_at,
                 u.email AS user_email, u.name AS user_name
          FROM public.transfers t
          LEFT JOIN neon_auth."user" u ON u.id::text = t.from_user_id
          WHERE t.status = 'reserved' AND t.transfer_type = 'bank'
          ORDER BY t.created_at ASC LIMIT 50`;
        const withdrawals = await sql`
          SELECT w.id, w.user_id, w.amount::text AS amount, w.currency, w.status, w.notes, w.created_at,
                 u.email AS user_email, u.name AS user_name
          FROM public.withdrawals w
          LEFT JOIN neon_auth."user" u ON u.id::text = w.user_id
          WHERE w.status = 'pending_review'
          ORDER BY w.created_at ASC LIMIT 50`;
        return json(200, { deposits, transfers, withdrawals });
      }

      if (request.method === 'GET' && action === 'admin_users') {
        if (!requireAdmin(user)) return json(403, { error: 'Admin access required' });
        const q = String(url.searchParams.get('q') || '').trim().toLowerCase();
        const rows = await sql`
          SELECT
            u.id::text AS id,
            u.email,
            u.name,
            u.role,
            u."emailVerified" AS email_verified,
            u."createdAt" AS created_at,
            b.account_number,
            p.full_name,
            p.phone_number,
            COALESCE(s.frozen, false) AS frozen,
            s.freeze_reason,
            COALESCE(avail.balance, 0)::text AS available,
            COALESCE(res.balance, 0)::text AS reserved,
            COALESCE(alloc.balance, 0)::text AS allocated
          FROM neon_auth."user" u
          LEFT JOIN public.bank_accounts b ON b.user_id = u.id::text
          LEFT JOIN public.account_profiles p ON p.user_id = u.id::text
          LEFT JOIN public.account_status s ON s.user_id = u.id::text
          LEFT JOIN public.ledger_accounts avail
            ON avail.user_id = u.id::text AND avail.account_type = 'available' AND avail.currency = 'USD'
          LEFT JOIN public.ledger_accounts res
            ON res.user_id = u.id::text AND res.account_type = 'reserved' AND res.currency = 'USD'
          LEFT JOIN public.ledger_accounts alloc
            ON alloc.user_id = u.id::text AND alloc.account_type = 'allocated' AND alloc.currency = 'USD'
          WHERE (
            ${q} = ''
            OR lower(coalesce(u.email, '')) LIKE ${'%' + q + '%'}
            OR lower(coalesce(u.name, '')) LIKE ${'%' + q + '%'}
            OR lower(coalesce(p.full_name, '')) LIKE ${'%' + q + '%'}
            OR coalesce(b.account_number, '') LIKE ${'%' + q + '%'}
            OR lower(coalesce(p.phone_number, '')) LIKE ${'%' + q + '%'}
          )
          ORDER BY u."createdAt" DESC NULLS LAST
          LIMIT 100`;
        return json(200, { users: rows, total: rows.length });
      }

      if (request.method === 'GET' && action === 'admin_user_detail') {
        if (!requireAdmin(user)) return json(403, { error: 'Admin access required' });
        const userId = String(url.searchParams.get('user_id') || '').trim();
        if (!userId) return json(400, { error: 'user_id required' });

        const users = await sql`
          SELECT id::text AS id, email, name, role, "emailVerified" AS email_verified, "createdAt" AS created_at
          FROM neon_auth."user" WHERE id = ${userId}::uuid LIMIT 1`;
        if (!users[0]) return json(404, { error: 'User not found' });

        const accountNumber = await getAccountNumber(userId);
        const freeze = await getFreezeStatus(userId);
        await sql`SELECT public.ensure_user_ledger_accounts(${userId}, 'USD')`;

        const balancesRows = await sql`
          SELECT account_type, balance::text AS balance, currency
          FROM public.ledger_accounts WHERE user_id = ${userId} ORDER BY account_type`;
        const balances = { available: '0.00', reserved: '0.00', allocated: '0.00', currency: 'USD' };
        for (const row of balancesRows) {
          balances[row.account_type] = Number(row.balance).toFixed(2);
          balances.currency = row.currency;
        }

        const profiles = await sql`SELECT * FROM public.account_profiles WHERE user_id = ${userId} LIMIT 1`;
        const deposits = await sql`
          SELECT id, amount::text AS amount, currency, status, reference, notes, created_at
          FROM public.deposits WHERE user_id = ${userId} ORDER BY created_at DESC LIMIT 20`;
        const transfers = await sql`
          SELECT id, amount::text AS amount, currency, transfer_type, status, recipient_name, recipient_account, recipient_bank, created_at
          FROM public.transfers WHERE from_user_id = ${userId} ORDER BY created_at DESC LIMIT 20`;
        const withdrawals = await sql`
          SELECT id, amount::text AS amount, currency, status, notes, created_at
          FROM public.withdrawals WHERE user_id = ${userId} ORDER BY created_at DESC LIMIT 20`;
        const entries = await sql`
          SELECT id, account_type, entry_type, amount::text AS amount, direction, description, created_at
          FROM public.ledger_entries WHERE user_id = ${userId}
          ORDER BY created_at DESC LIMIT 30`;
        const goals = await sql`
          SELECT id, goal_name, target_amount::text AS target_amount, current_amount::text AS current_amount, target_date
          FROM public.savings_goals WHERE user_id = ${userId} ORDER BY created_at DESC LIMIT 10`;
        const investments = await sql`
          SELECT id, product_name, amount::text AS amount, status, created_at
          FROM public.investments WHERE user_id = ${userId} ORDER BY created_at DESC LIMIT 10`;

        return json(200, {
          user: users[0],
          account_number: accountNumber,
          account_status: freeze,
          balances,
          profile: profiles[0] || null,
          deposits,
          transfers,
          withdrawals,
          ledger_entries: entries,
          savings_goals: goals,
          investments,
        });
      }

      if (request.method !== 'POST') return json(405, { error: 'Method not allowed' });

      const body = await request.json().catch(() => ({}));
      const amount = Number(body.amount);
      const currency = (body.currency || 'USD').toUpperCase();
      const idempotencyKey = body.idempotency_key || crypto.randomUUID();

      if (action === 'admin_freeze_user') {
        if (!requireAdmin(user)) return json(403, { error: 'Admin access required' });
        const targetId = String(body.user_id || '').trim();
        if (!targetId) return json(400, { error: 'user_id required' });
        if (targetId === user.id) return json(400, { error: 'You cannot freeze your own account' });
        const rawReason = body.reason == null ? '' : String(body.reason).trim();
        const reason = rawReason ? rawReason.slice(0, 300) : 'Account restricted';
        const exists = await sql`SELECT id::text AS id FROM neon_auth."user" WHERE id = ${targetId}::uuid LIMIT 1`;
        if (!exists[0]) return json(404, { error: 'User not found' });
        await sql`
          INSERT INTO public.account_status (user_id, frozen, freeze_reason, frozen_at, frozen_by, updated_at)
          VALUES (${targetId}, true, ${reason}, now(), ${user.id}, now())
          ON CONFLICT (user_id) DO UPDATE SET
            frozen = true,
            freeze_reason = EXCLUDED.freeze_reason,
            frozen_at = now(),
            frozen_by = EXCLUDED.frozen_by,
            updated_at = now()`;
        const status = await getFreezeStatus(targetId);
        return json(200, { success: true, account_status: status });
      }

      if (action === 'admin_unfreeze_user') {
        if (!requireAdmin(user)) return json(403, { error: 'Admin access required' });
        const targetId = String(body.user_id || '').trim();
        if (!targetId) return json(400, { error: 'user_id required' });
        await sql`
          INSERT INTO public.account_status (user_id, frozen, freeze_reason, frozen_at, frozen_by, updated_at)
          VALUES (${targetId}, false, null, null, null, now())
          ON CONFLICT (user_id) DO UPDATE SET
            frozen = false,
            freeze_reason = null,
            frozen_at = null,
            frozen_by = null,
            updated_at = now()`;
        const status = await getFreezeStatus(targetId);
        return json(200, { success: true, account_status: status });
      }

      if (action === 'save_profile') {
        const fullName = String(body.full_name || '').trim();
        const dob = String(body.date_of_birth || '').trim();
        const address = String(body.home_address || '').trim();
        const taxId = String(body.tax_id || '').trim();
        const phone = String(body.phone_number || '').trim();
        if (!fullName || !dob || !address || !taxId || !phone) {
          return json(400, { error: 'All profile fields are required' });
        }
        const rows = await sql`
          INSERT INTO public.account_profiles (user_id, full_name, date_of_birth, home_address, tax_id, phone_number, updated_at)
          VALUES (${user.id}, ${fullName}, ${dob}::date, ${address}, ${taxId}, ${phone}, now())
          ON CONFLICT (user_id) DO UPDATE SET
            full_name = EXCLUDED.full_name,
            date_of_birth = EXCLUDED.date_of_birth,
            home_address = EXCLUDED.home_address,
            tax_id = EXCLUDED.tax_id,
            phone_number = EXCLUDED.phone_number,
            updated_at = now()
          RETURNING *`;
        const accountNumber = await getAccountNumber(user.id);
        return json(200, { success: true, profile: rows[0], account_number: accountNumber });
      }

      const moneyActions = new Set([
        'bank_transfer', 'p2p_transfer', 'request_deposit', 'request_withdrawal',
        'create_savings_goal', 'allocate_investment',
      ]);
      if (moneyActions.has(action)) {
        try {
          await assertNotFrozen(user.id);
        } catch (freezeErr) {
          return json(403, {
            error: freezeErr.message,
            code: 'ACCOUNT_FROZEN',
            account_status: freezeErr.status || { frozen: true },
          });
        }
      }

      if (action === 'bank_transfer') {
        if (!Number.isFinite(amount) || amount <= 0) return json(400, { error: 'Enter a valid amount' });
        const rows = await sql`
          SELECT success, transfer_id, message FROM public.create_bank_transfer(
            ${user.id}, ${amount}, ${currency},
            ${body.recipient_name || null}, ${body.recipient_account || null}, ${body.recipient_bank || null},
            ${body.narration || null}, ${idempotencyKey})`;
        const result = rows[0];
        if (!result?.success) return json(400, { error: result?.message || 'Transfer failed', transfer_id: result?.transfer_id || null });
        return json(200, { success: true, transfer_id: result.transfer_id, message: result.message, status: 'reserved' });
      }

      if (action === 'p2p_transfer') {
        if (!Number.isFinite(amount) || amount <= 0) return json(400, { error: 'Enter a valid amount' });
        const recipient = String(body.recipient || '').trim().toLowerCase();
        if (!recipient) return json(400, { error: 'Recipient email is required' });
        const recipients = await sql`SELECT id::text AS id, email, name FROM neon_auth."user" WHERE lower(email) = ${recipient} LIMIT 1`;
        const toUser = recipients[0];
        if (!toUser) return json(404, { error: 'No Solaris account found for that email' });
        if (toUser.id === user.id) return json(400, { error: 'You cannot send money to yourself' });
        const rows = await sql`
          SELECT success, transfer_id, message FROM public.execute_p2p_transfer(
            ${user.id}, ${toUser.id}, ${amount}, ${currency}, ${body.note || body.narration || null}, ${idempotencyKey})`;
        const result = rows[0];
        if (!result?.success) return json(400, { error: result?.message || 'Payment failed', transfer_id: result?.transfer_id || null });
        return json(200, { success: true, transfer_id: result.transfer_id, message: result.message, recipient: { email: toUser.email, name: toUser.name } });
      }

      if (action === 'request_deposit') {
        if (!Number.isFinite(amount) || amount <= 0) return json(400, { error: 'Enter a valid amount' });
        const accountNumber = await getAccountNumber(user.id);
        const reference = String(body.reference || '').trim() || `ACC-${accountNumber}`;
        const notes = String(body.notes || '').trim() || null;
        const rows = await sql`
          INSERT INTO public.deposits (user_id, amount, currency, status, reference, notes)
          VALUES (${user.id}, ${amount}, ${currency}, 'pending_review', ${reference}, ${notes})
          RETURNING id, status, amount::text AS amount, currency, reference, created_at`;
        return json(200, { success: true, deposit: rows[0], account_number: accountNumber });
      }

      if (action === 'request_withdrawal') {
        if (!Number.isFinite(amount) || amount <= 0) return json(400, { error: 'Enter a valid amount' });
        const insertRows = await sql`
          INSERT INTO public.withdrawals (user_id, amount, currency, status, payout_details, notes)
          VALUES (${user.id}, ${amount}, ${currency}, 'pending_review', ${JSON.stringify(body.payout_details || {})}::jsonb, ${body.notes || null})
          RETURNING id`;
        const withdrawalId = insertRows[0]?.id;
        if (!withdrawalId) return json(500, { error: 'Could not create withdrawal request' });
        const debit = await sql`
          SELECT success, message, new_balance::text AS new_balance FROM public.apply_ledger_entry(
            ${user.id}, 'available', 'withdrawal_reserve', ${amount}, ${currency}, 'debit', 'withdrawal',
            ${withdrawalId}::uuid, ${'Withdrawal reserve'}, ${user.id}, ${idempotencyKey + '-available-debit'})`;
        if (!debit[0]?.success) {
          await sql`UPDATE public.withdrawals SET status = 'cancelled', updated_at = now() WHERE id = ${withdrawalId}::uuid`;
          return json(400, { error: debit[0]?.message || 'insufficient funds' });
        }
        const credit = await sql`
          SELECT success, message FROM public.apply_ledger_entry(
            ${user.id}, 'reserved', 'withdrawal_reserve', ${amount}, ${currency}, 'credit', 'withdrawal',
            ${withdrawalId}::uuid, ${'Withdrawal reserve'}, ${user.id}, ${idempotencyKey + '-reserved-credit'})`;
        if (!credit[0]?.success) {
          await sql`SELECT public.apply_ledger_entry(${user.id}, 'available', 'withdrawal_release', ${amount}, ${currency}, 'credit', 'withdrawal', ${withdrawalId}::uuid, ${'Withdrawal reserve rollback'}, ${'system'}, ${idempotencyKey + '-rollback'})`;
          await sql`UPDATE public.withdrawals SET status = 'cancelled', updated_at = now() WHERE id = ${withdrawalId}::uuid`;
          return json(400, { error: credit[0]?.message || 'Could not reserve funds' });
        }
        return json(200, { success: true, withdrawal_id: withdrawalId, status: 'pending_review', available_balance: debit[0].new_balance });
      }

      if (action === 'create_savings_goal') {
        if (!Number.isFinite(Number(body.target_amount)) || Number(body.target_amount) <= 0) return json(400, { error: 'Goal name and target amount are required' });
        const goalName = String(body.goal_name || '').trim();
        const target = Number(body.target_amount);
        if (!goalName) return json(400, { error: 'Goal name and target amount are required' });
        const rows = await sql`
          INSERT INTO public.savings_goals (user_id, goal_name, target_amount, target_date)
          VALUES (${user.id}, ${goalName}, ${target}, ${body.target_date || null})
          RETURNING id, goal_name, target_amount::text AS target_amount, current_amount::text AS current_amount, target_date`;
        return json(200, { success: true, goal: rows[0] });
      }

      if (action === 'allocate_investment') {
        if (!Number.isFinite(amount) || amount <= 0) return json(400, { error: 'Enter a valid amount' });
        const rows = await sql`
          SELECT success, investment_id, message FROM public.allocate_investment(
            ${user.id}, ${amount}, ${currency}, ${body.product_name || null}, ${idempotencyKey})`;
        const result = rows[0];
        if (!result?.success) return json(400, { error: result?.message || 'Allocation failed' });
        return json(200, { success: true, investment_id: result.investment_id, message: result.message });
      }

      if (action === 'admin_approve_deposit') {
        if (!requireAdmin(user)) return json(403, { error: 'Admin access required' });
        const depositId = body.deposit_id;
        if (!depositId) return json(400, { error: 'deposit_id required' });
        const rows = await sql`SELECT success, message FROM public.approve_deposit(${depositId}::uuid, ${user.id}, ${idempotencyKey})`;
        const result = rows[0];
        if (!result?.success) return json(400, { error: result?.message || 'Approve failed' });
        return json(200, { success: true, message: result.message });
      }

      if (action === 'admin_complete_transfer') {
        if (!requireAdmin(user)) return json(403, { error: 'Admin access required' });
        const transferId = body.transfer_id;
        if (!transferId) return json(400, { error: 'transfer_id required' });
        const rows = await sql`SELECT success, message FROM public.complete_bank_transfer(${transferId}::uuid, ${user.id}, ${idempotencyKey})`;
        const result = rows[0];
        if (!result?.success) return json(400, { error: result?.message || 'Complete failed' });
        return json(200, { success: true, message: result.message });
      }

      if (action === 'admin_reject_transfer') {
        if (!requireAdmin(user)) return json(403, { error: 'Admin access required' });
        const transferId = body.transfer_id;
        if (!transferId) return json(400, { error: 'transfer_id required' });
        const rows = await sql`SELECT success, message FROM public.reject_bank_transfer(${transferId}::uuid, ${user.id}, ${idempotencyKey})`;
        const result = rows[0];
        if (!result?.success) return json(400, { error: result?.message || 'Reject failed' });
        return json(200, { success: true, message: result.message });
      }

      return json(400, { error: 'Unknown action' });
    } catch (error) {
      console.error('money api error', error);
      return json(500, { error: error?.message || 'Server error' });
    }
  },
};
