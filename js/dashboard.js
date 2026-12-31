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

function ensureFrozenBanner(reason) {
  let banner = document.getElementById('frozenBanner');
  if (!banner) {
    banner = document.createElement('div');
    banner.id = 'frozenBanner';
    banner.setAttribute('role', 'status');
    banner.style.cssText = 'margin:0 0 1rem;padding:.9rem 1rem;border-radius:14px;border:1px solid color-mix(in srgb,#d14b4b 40%,var(--border));background:color-mix(in srgb,#d14b4b 12%,var(--surface));font-size:.9rem;';
    const top = document.querySelector('.dashboard-top');
    if (top?.parentNode) top.parentNode.insertBefore(banner, top.nextSibling);
    else appContent?.prepend(banner);
  }
  banner.innerHTML = `<strong>Account restricted</strong><div class="muted" style="margin-top:.25rem">${reason || 'Transactions are disabled. You can still view your balance.'}</div>`;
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
    if (data.account_status?.frozen) {
      ensureFrozenBanner(data.account_status.freeze_reason);
      if (fundingButton) {
        fundingButton.setAttribute('aria-disabled', 'true');
        fundingButton.style.opacity = '0.55';
        fundingButton.style.pointerEvents = 'none';
      }
      if (fundingStatus) {
        fundingStatus.textContent = 'Account restricted — deposits and transfers are disabled.';
        fundingStatus.dataset.state = 'error';
      }
    } else if (fundingStatus) {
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

fundingButton?.addEventListener('click', (event) => {
  if (fundingButton.getAttribute('aria-disabled') === 'true') {
    event.preventDefault();
    return;
  }
  window.location.href = 'deposit.html';
});
