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
      headers: {
        cookie,
        accept: 'application/json',
      },
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const data = await res.json();
    const user = data?.user || data?.data?.user || data?.session?.user;
    if (!user?.id) return null;
    return {
      id: String(user.id),
      email: user.email || null,
      name: user.name || null,
    };
  } catch {
    return null;
  }
}

async function ensureDb() {
  if (!process.env.DATABASE_URL && !process.env.POSTGRES_URL && !process.env.NEON_DATABASE_URL) {
    throw new Error('DATABASE_URL is not configured on this deployment');
  }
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
    if (!user) {
      return json(401, { error: 'Sign in required' });
    }

    const url = new URL(request.url);
    const action = url.searchParams.get('action') || 'balances';

    try {
      if (request.method === 'GET' && action === 'balances') {
        await sql`SELECT public.ensure_user_ledger_accounts(${user.id}, 'USD')`;
        const rows = await sql`
          SELECT account_type, currency, balance::text AS balance
          FROM public.ledger_accounts
          WHERE user_id = ${user.id}
          ORDER BY account_type
        `;
        const balances = { available: '0.00', reserved: '0.00', allocated: '0.00', currency: 'USD' };
        for (const row of rows) {
          balances[row.account_type] = Number(row.balance).toFixed(2);
          balances.currency = row.currency;
        }
        return json(200, { user, balances });
      }

      if (request.method !== 'POST') {
        return json(405, { error: 'Method not allowed' });
      }

      const body = await request.json().catch(() => ({}));
      const amount = Number(body.amount);
      const currency = (body.currency || 'USD').toUpperCase();
      const idempotencyKey = body.idempotency_key || crypto.randomUUID();

      if (action === 'bank_transfer') {
        if (!Number.isFinite(amount) || amount <= 0) {
          return json(400, { error: 'Enter a valid amount' });
        }
        const rows = await sql`
          SELECT success, transfer_id, message
          FROM public.create_bank_transfer(
            ${user.id},
            ${amount},
            ${currency},
            ${body.recipient_name || null},
            ${body.recipient_account || null},
            ${body.recipient_bank || null},
            ${body.narration || null},
            ${idempotencyKey}
          )
        `;
        const result = rows[0];
        if (!result?.success) {
          return json(400, { error: result?.message || 'Transfer failed', transfer_id: result?.transfer_id || null });
        }
        return json(200, {
          success: true,
          transfer_id: result.transfer_id,
          message: result.message,
          status: 'reserved',
        });
      }

      if (action === 'p2p_transfer') {
        if (!Number.isFinite(amount) || amount <= 0) {
          return json(400, { error: 'Enter a valid amount' });
        }
        const recipient = String(body.recipient || '').trim().toLowerCase();
        if (!recipient) {
          return json(400, { error: 'Recipient email is required' });
        }

        const recipients = await sql`
          SELECT id::text AS id, email, name
          FROM neon_auth."user"
          WHERE lower(email) = ${recipient}
          LIMIT 1
        `;
        const toUser = recipients[0];
        if (!toUser) {
          return json(404, { error: 'No Solaris account found for that email' });
        }
        if (toUser.id === user.id) {
          return json(400, { error: 'You cannot send money to yourself' });
        }

        const rows = await sql`
          SELECT success, transfer_id, message
          FROM public.execute_p2p_transfer(
            ${user.id},
            ${toUser.id},
            ${amount},
            ${currency},
            ${body.note || body.narration || null},
            ${idempotencyKey}
          )
        `;
        const result = rows[0];
        if (!result?.success) {
          return json(400, { error: result?.message || 'Payment failed', transfer_id: result?.transfer_id || null });
        }
        return json(200, {
          success: true,
          transfer_id: result.transfer_id,
          message: result.message,
          recipient: { email: toUser.email, name: toUser.name },
        });
      }

      if (action === 'request_deposit') {
        if (!Number.isFinite(amount) || amount <= 0) {
          return json(400, { error: 'Enter a valid amount' });
        }
        const rows = await sql`
          INSERT INTO public.deposits (user_id, amount, currency, status, reference, notes)
          VALUES (${user.id}, ${amount}, ${currency}, 'pending_review', ${body.reference || null}, ${body.notes || null})
          RETURNING id, status, amount::text AS amount, currency, created_at
        `;
        return json(200, { success: true, deposit: rows[0] });
      }

      if (action === 'request_withdrawal') {
        if (!Number.isFinite(amount) || amount <= 0) {
          return json(400, { error: 'Enter a valid amount' });
        }

        const insertRows = await sql`
          INSERT INTO public.withdrawals (user_id, amount, currency, status, payout_details, notes)
          VALUES (
            ${user.id},
            ${amount},
            ${currency},
            'pending_review',
            ${JSON.stringify(body.payout_details || {})}::jsonb,
            ${body.notes || null}
          )
          RETURNING id
        `;
        const withdrawalId = insertRows[0]?.id;
        if (!withdrawalId) {
          return json(500, { error: 'Could not create withdrawal request' });
        }

        const debit = await sql`
          SELECT success, message, new_balance::text AS new_balance
          FROM public.apply_ledger_entry(
            ${user.id},
            'available',
            'withdrawal_reserve',
            ${amount},
            ${currency},
            'debit',
            'withdrawal',
            ${withdrawalId}::uuid,
            ${'Withdrawal reserve'},
            ${user.id},
            ${idempotencyKey + '-available-debit'}
          )
        `;
        if (!debit[0]?.success) {
          await sql`UPDATE public.withdrawals SET status = 'cancelled', updated_at = now() WHERE id = ${withdrawalId}::uuid`;
          return json(400, { error: debit[0]?.message || 'insufficient funds' });
        }

        const credit = await sql`
          SELECT success, message
          FROM public.apply_ledger_entry(
            ${user.id},
            'reserved',
            'withdrawal_reserve',
            ${amount},
            ${currency},
            'credit',
            'withdrawal',
            ${withdrawalId}::uuid,
            ${'Withdrawal reserve'},
            ${user.id},
            ${idempotencyKey + '-reserved-credit'}
          )
        `;
        if (!credit[0]?.success) {
          await sql`
            SELECT public.apply_ledger_entry(
              ${user.id},
              'available',
              'withdrawal_release',
              ${amount},
              ${currency},
              'credit',
              'withdrawal',
              ${withdrawalId}::uuid,
              ${'Withdrawal reserve rollback'},
              ${'system'},
              ${idempotencyKey + '-rollback'}
            )
          `;
          await sql`UPDATE public.withdrawals SET status = 'cancelled', updated_at = now() WHERE id = ${withdrawalId}::uuid`;
          return json(400, { error: credit[0]?.message || 'Could not reserve funds' });
        }

        return json(200, {
          success: true,
          withdrawal_id: withdrawalId,
          status: 'pending_review',
          available_balance: debit[0].new_balance,
        });
      }

      return json(400, { error: 'Unknown action' });
    } catch (error) {
      console.error('money api error', error);
      return json(500, { error: error?.message || 'Server error' });
    }
  },
};
