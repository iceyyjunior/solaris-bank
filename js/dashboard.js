import { authClient } from './auth.js';
import { moneyApi, formatUsd } from './money.js';

const gateMessage = document.getElementById('authGateMessage');
const appContent = document.getElementById('dashboardContent');
const userName = document.getElementById('userName');
const signOutButton = document.getElementById('signOutButton');
const balanceAmount = document.getElementById('balanceAmount');
const balanceMeta = document.getElementById('balanceMeta');
const fundingButton = document.getElementById('fundingButton');
const fundingStatus = document.getElementById('fundingStatus');

async function loadBalances() {
  try {
    const data = await moneyApi('balances');
    if (balanceAmount) {
      balanceAmount.textContent = formatUsd(data.balances?.available);
    }
    if (balanceMeta) {
      balanceMeta.textContent = `Reserved ${formatUsd(data.balances?.reserved)} · Allocated ${formatUsd(data.balances?.allocated)}`;
    }
    if (fundingStatus) {
      fundingStatus.textContent = 'Balances are live from the Solaris ledger.';
    }
  } catch (error) {
    if (fundingStatus) {
      fundingStatus.textContent = error.message || 'Could not load ledger balances.';
    }
  }
}

try {
  const result = await authClient.getSession();
  if (result.error) throw result.error;
  const user = result.data?.user || result.data?.session?.user;
  if (!user) {
    window.location.replace('login.html');
  } else {
    if (gateMessage) gateMessage.hidden = true;
    if (appContent) appContent.hidden = false;
    if (userName) userName.textContent = user.name || user.email || 'Customer';
    await loadBalances();
  }
} catch (error) {
  if (gateMessage) {
    gateMessage.hidden = false;
    gateMessage.textContent = 'We could not check your sign-in. Please reload or sign in again.';
  }
  console.error('Unable to load the Solaris account session.', error);
}

signOutButton?.addEventListener('click', async () => {
  signOutButton.disabled = true;
  try {
    const result = await authClient.signOut();
    if (result.error) throw result.error;
    window.location.replace('login.html');
  } catch (error) {
    signOutButton.disabled = false;
    if (gateMessage) {
      gateMessage.hidden = false;
      gateMessage.textContent = 'Sign-out could not be completed. Please try again.';
    }
    console.error('Unable to sign out.', error);
  }
});

fundingButton?.addEventListener('click', async () => {
  const raw = window.prompt('Deposit amount (USD) to request for review:');
  if (raw == null) return;
  const amount = Number(raw);
  if (!Number.isFinite(amount) || amount <= 0) {
    if (fundingStatus) fundingStatus.textContent = 'Enter a valid deposit amount.';
    return;
  }
  fundingButton.disabled = true;
  if (fundingStatus) fundingStatus.textContent = 'Submitting deposit request…';
  try {
    const result = await moneyApi('request_deposit', {
      body: { amount, currency: 'USD', reference: `web-${Date.now()}` },
    });
    if (fundingStatus) {
      fundingStatus.textContent = `Deposit request submitted (${result.deposit?.id}). An admin must approve before funds are credited.`;
    }
  } catch (error) {
    if (fundingStatus) fundingStatus.textContent = error.message || 'Deposit request failed.';
  } finally {
    fundingButton.disabled = false;
  }
});
