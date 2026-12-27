import { Pool } from 'pg';
import { betterAuth } from 'better-auth';
import { emailOTP, twoFactor } from 'better-auth/plugins';
import { sendAuthEmail, verificationEmailText, secondFactorEmailText } from './email.mjs';

let pool;
let auth;
let roleCheck;

function requiredEnv(name) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Missing required server configuration: ${name}`);
  return value;
}

export function getPool() {
  if (!pool) {
    pool = new Pool({
      connectionString: requiredEnv('AUTH_DATABASE_URL'),
      options: '-c search_path=neon_auth,public',
      max: 3,
      idleTimeoutMillis: 10_000,
      connectionTimeoutMillis: 10_000,
    });
  }
  return pool;
}

export async function assertRuntimeRole() {
  if (!roleCheck) {
    roleCheck = (async () => {
      const { rows } = await getPool().query(`
        SELECT r.rolsuper, r.rolbypassrls,
               c.relowner = r.oid AS owns_profiles,
               has_table_privilege(current_user, c.oid, 'SELECT') AS can_read_profiles,
               has_table_privilege(current_user, c.oid, 'INSERT') AS can_insert_profiles,
               has_table_privilege(current_user, c.oid, 'UPDATE') AS can_update_profiles
        FROM pg_roles AS r
        JOIN pg_class AS c ON c.oid = 'public.account_profiles'::regclass
        WHERE r.rolname = current_user
        LIMIT 1
      `);
      const role = rows[0];
      if (!role || role.rolsuper || role.rolbypassrls || role.owns_profiles ||
          !role.can_read_profiles || !role.can_insert_profiles || !role.can_update_profiles) {
        throw new Error('The auth database role does not meet the required least-privilege profile policy.');
      }
    })().catch((error) => {
      roleCheck = null;
      throw error;
    });
  }
  return roleCheck;
}

export function getAuth() {
  if (!auth) {
    const secret = requiredEnv('BETTER_AUTH_SECRET');
    if (Buffer.byteLength(secret, 'utf8') < 32) {
      throw new Error('BETTER_AUTH_SECRET must contain at least 32 bytes.');
    }

    const baseURL = requiredEnv('AUTH_BASE_URL').replace(/\/$/, '');
    const trustedOrigins = new Set([
      'https://solarisenergygroups.com',
      'https://www.solarisenergygroups.com',
      ...((process.env.AUTH_TRUSTED_ORIGINS || '').split(',').map((value) => value.trim()).filter(Boolean)),
    ]);
    if (process.env.NODE_ENV !== 'production') {
      trustedOrigins.add('http://localhost:8888');
      trustedOrigins.add('http://127.0.0.1:8888');
    }

    auth = betterAuth({
      appName: 'Solaris Bank',
      baseURL,
      basePath: '/api/auth',
      secret,
      trustedOrigins: [...trustedOrigins],
      database: getPool(),
      advanced: {
        database: { generateId: 'uuid' },
        useSecureCookies: process.env.NODE_ENV === 'production',
        defaultCookieAttributes: {
          httpOnly: true,
          secure: process.env.NODE_ENV === 'production',
          sameSite: 'lax',
          path: '/',
        },
      },
      emailAndPassword: {
        enabled: true,
        requireEmailVerification: true,
        autoSignIn: false,
      },
      emailVerification: {
        sendOnSignUp: true,
        autoSignInAfterVerification: false,
      },
      databaseHooks: {
        user: {
          create: {
            before: async (user) => ({ data: { ...user, twoFactorEnabled: true } }),
          },
          update: {
            before: async (data) => ({ data: { ...data, twoFactorEnabled: true } }),
          },
        },
      },
      rateLimit: {
        enabled: true,
        storage: 'database',
        window: 60,
        max: 10,
      },
      plugins: [
        emailOTP({
          overrideDefaultEmailVerification: true,
          otpLength: 6,
          expiresIn: 300,
          allowedAttempts: 5,
          storeOTP: 'hashed',
          async sendVerificationOTP({ email, otp, type }) {
            await sendAuthEmail({
              to: email,
              subject: type === 'email-verification' ? 'Your Solaris Bank verification code' : 'Your Solaris Bank security code',
              text: verificationEmailText(otp, type),
            });
          },
        }),
        twoFactor({
          otpOptions: {
            digits: 6,
            period: 3,
            allowedAttempts: 5,
            storeOTP: 'hashed',
            async sendOTP({ user, otp }) {
              await sendAuthEmail({
                to: user.email,
                subject: 'Your Solaris Bank sign-in code',
                text: secondFactorEmailText(otp),
              });
            },
          },
        }),
      ],
    });
  }
  return auth;
}
