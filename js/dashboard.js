import { authClient } from './auth.js';
import { moneyApi, formatUsd } from './money.js';
import { consumeLoginWelcome } from './motion.js';

const gateMessage = document.getElementById('authGateMessage');
const appContent = document.getElementById('dashboardContent');
const userName = document.getElementById('userName');
const signOutButton = document.getElementById('signOutButton');
const balanceAmount = document.getElementById('balanceAmount');
const balanceMeta = document.getElementById('balanceMeta');
const accountNumberEl = document.getElementById('accountNumber');
const fundingButton = document.getElementById('fundingButton');
const fundingStatus = document.getElementById('fundingStatus');

function formatAccountNumber(value) {
  const digits = String(value || '').replace(/\D/g, '');
  if (digits.length !== 10) return value || '—';
  return `${digits.slice(0, 3)} ${digits.slice(3, 6)} ${digits.slice(6)}`;
}

async function loadBalances() {
  try {
    const data = await moneyApi('balances');
    if (balanceAmount) {
      balanceAmount.textContent = formatUsd(data.balances?.available);
    }
    if (balanceMeta) {
      balanceMeta.textContent = `Reserved ${formatUsd(data.balances?.reserved)} · Allocated ${formatUsd(data.balances?.allocated)}`;
    }
    if (accountNumberEl) {
      accountNumberEl.textContent = formatAccountNumber(data.account_number);
    }
    if (fundingStatus) {
      fundingStatus.textContent = '';
    }
  } catch (error) {
    if (fundingStatus) {
      fundingStatus.textContent = error.message || 'Could not load balances.';
      fundingStatus.dataset.state = 'error';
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
    consumeLoginWelcome();
  }
} catch (error) {
  window.location.replace('login.html');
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
    console.error('Unable to sign out.', error);
  }
});

fundingButton?.addEventListener('click', () => {
  window.location.href = 'deposit.html';
});
