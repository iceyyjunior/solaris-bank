import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { isAllowedAuthPath, sanitizeAuthBody } from '../api/lib/auth-route-policy.mjs';
import { decryptTaxId, encryptTaxId } from '../api/lib/profile-crypto.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const readProjectFile = (path) => readFileSync(resolve(root, path), 'utf8');
const originalKey = process.env.PROFILE_ENCRYPTION_KEY;

test('auth routes expose only password auth, email verification, and email OTP MFA', () => {
  for (const route of [
    'sign-up/email', 'sign-in/email', 'get-session', 'sign-out',
    'email-otp/send-verification-otp', 'email-otp/verify-email',
    'two-factor/send-otp', 'two-factor/verify-otp',
  ]) assert.equal(isAllowedAuthPath(route), true, route);
  for (const route of [
    'sign-in/email-otp', 'two-factor/disable', 'two-factor/enable',
    'two-factor/verify-totp', 'two-factor/verify-backup-code', 'sign-in/social',
  ]) assert.equal(isAllowedAuthPath(route), false, route);
});

test('sign-out accepts an empty request body', () => {
  assert.deepEqual(sanitizeAuthBody('sign-out', {}), {});
});

test('trusted-device requests are always rewritten to false', () => {
  assert.deepEqual(sanitizeAuthBody('two-factor/send-otp', { trustDevice: true }), { trustDevice: false });
  assert.deepEqual(sanitizeAuthBody('two-factor/verify-otp', { code: '012345', trustDevice: true }), { code: '012345', trustDevice: false });
});

test('verification email route cannot be repurposed for passwordless sign-in', () => {
  assert.throws(() => sanitizeAuthBody('email-otp/send-verification-otp', { email: 'a@example.com', type: 'sign-in' }));
});

test('browser login fails closed unless the server starts email OTP MFA and a session follows verification', () => {
  const login = readProjectFile('login.html');
  assert.match(login, /twoFactorRedirect === true/);
  assert.match(login, /twoFactorMethods\.includes\('otp'\)/);
  assert.match(login, /authClient\.twoFactor\.verifyOtp\(\{ code \}\)/);
  assert.match(login, /sessionResult\.data\?\.session/);
  assert.match(login, /window\.location\.replace\('dashboard\.html'\)/);
});

test('signup saves the profile only after the distinct email and MFA verification steps', () => {
  const signup = readProjectFile('signup.html');
  assert.match(signup, /authClient\.emailOtp\.verifyEmail\(\{ email: currentEmail\(\), otp: code \}\)/);
  assert.match(signup, /authClient\.twoFactor\.verifyOtp\(\{ code \}\)/);
  assert.match(signup, /if \(!session\?\.session \|\| !session\?\.user\)/);
  assert.match(signup, /const result = await profileApi\.upsert\(pendingProfile\)/);
});

test('profile onboarding collects the required personal fields', () => {
  const signup = readProjectFile('signup.html');
  const dashboard = readProjectFile('dashboard.html');
  for (const field of ['fullName', 'dateOfBirth', 'homeAddress', 'taxId', 'phoneNumber']) {
    assert.match(signup, new RegExp(`id="${field}"`), field);
  }
  for (const field of ['full_name', 'date_of_birth', 'home_address', 'tax_id', 'phone_number']) {
    assert.match(signup, new RegExp(`${field}`), field);
  }
  assert.match(dashboard, /id="profileDetails"/);
  assert.match(dashboard, /id="profileTaxId"/);
});

test('UI-only financial pages use current review wording without outdated demo disclaimers', () => {
  const pages = ['transfer.html', 'savings.html', 'invest.html', 'p2p.html', 'cheque.html']
    .map(readProjectFile)
    .join('\n');
  assert.match(pages, /Review your transfer details above\./);
  assert.match(pages, /data-ui-only-form/);
  for (const phrase of [
    'Review the details in this transfer interface.',
    'Interface only. No transfer is submitted.',
    'This transfer interface does not submit or move money.',
    'Investment information is not connected to trading or investment services.',
    'Savings-goal information stays in this interface and is not connected to an account.',
    'Funding and balance data are not connected to a banking service.',
  ]) assert.equal(pages.includes(phrase), false, phrase);
});

test('auth and account branding uses a dollar sign artwork mark', () => {
  for (const file of ['login.html', 'signup.html', 'dashboard.html']) {
    assert.match(readProjectFile(file), />\$/);
  }
  assert.doesNotMatch(readProjectFile('login.html'), /auth-art-core">S</);
  assert.doesNotMatch(readProjectFile('signup.html'), /auth-art-core">S</);
});

test('browser auth and dashboard do not retain Neon SDK or direct Data API access', () => {
  const browser = `${readProjectFile('js/auth.js')}\n${readProjectFile('js/dashboard.js')}`;
  assert.doesNotMatch(browser, /@neon\/neon-js|createClient\(|\/rest\/v1|neonauth\./i);
  assert.match(browser, /\/api\/auth\//);
  assert.match(browser, /\/api\/profile/);
});

test('tax IDs are encrypted at rest and decrypt only with the configured key', () => {
  process.env.PROFILE_ENCRYPTION_KEY = Buffer.alloc(32, 17).toString('base64');
  const envelope = encryptTaxId('tax-id-test-9471');
  assert.match(envelope, /^enc:v1:/);
  assert.equal(envelope.includes('tax-id-test-9471'), false);
  assert.equal(decryptTaxId(envelope), 'tax-id-test-9471');
  const pieces = envelope.split(':');
  const cipher = pieces[4];
  pieces[4] = `${cipher[0] === 'A' ? 'B' : 'A'}${cipher.slice(1)}`;
  assert.throws(() => decryptTaxId(pieces.join(':')));
});

test('tax ID encryption fails closed when key material is malformed', () => {
  process.env.PROFILE_ENCRYPTION_KEY = 'bad';
  assert.throws(() => encryptTaxId('tax-id-test'));
  if (originalKey === undefined) delete process.env.PROFILE_ENCRYPTION_KEY;
  else process.env.PROFILE_ENCRYPTION_KEY = originalKey;
});
