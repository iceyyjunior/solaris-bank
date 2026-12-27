function required(name) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Missing required server configuration: ${name}`);
  return value;
}

export async function sendAuthEmail({ to, subject, text }) {
  const apiKey = required('RESEND_API_KEY');
  const from = required('AUTH_EMAIL_FROM');
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      authorization: `Bearer ${apiKey}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify({ from, to: [to], subject, text }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) {
    // Do not log the address, one-time code, API key, or provider response body.
    throw new Error('The verification email could not be sent. Please try again shortly.');
  }
}

export function verificationEmailText(otp, type) {
  const label = type === 'email-verification' ? 'verify your email address' : 'confirm your request';
  return `Use this one-time code to ${label}: ${otp}\n\nThe code expires in five minutes. If you did not request it, you can ignore this email.`;
}

export function secondFactorEmailText(otp) {
  return `Use this one-time code to finish signing in to Solaris Bank: ${otp}\n\nThe code expires in three minutes. It can be used only once. If you did not try to sign in, change your password and contact support.`;
}
