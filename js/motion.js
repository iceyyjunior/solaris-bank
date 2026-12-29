/** Lightweight success / login motion for Solaris Bank */

export function ensureMotionStyles() {
  if (document.getElementById('solaris-motion-style')) return;
  const style = document.createElement('style');
  style.id = 'solaris-motion-style';
  style.textContent = `
    .sb-toast-host {
      position: fixed; z-index: 80; left: 50%; bottom: calc(5.5rem + env(safe-area-inset-bottom));
      transform: translateX(-50%);
      width: min(92vw, 380px); pointer-events: none;
      display: grid; gap: 0.55rem;
    }
    .sb-toast {
      pointer-events: auto;
      display: flex; align-items: center; gap: 0.75rem;
      padding: 0.85rem 1rem;
      border: 1px solid var(--border);
      border-radius: 16px;
      background: color-mix(in srgb, var(--surface) 92%, transparent);
      backdrop-filter: blur(16px);
      box-shadow: var(--shadow);
      animation: sb-toast-in 420ms cubic-bezier(.2,.8,.2,1);
    }
    .sb-toast[data-leaving="true"] { animation: sb-toast-out 280ms ease forwards; }
    .sb-toast-icon {
      display: grid; place-items: center;
      width: 36px; height: 36px; flex: 0 0 auto;
      border-radius: 12px;
      background: color-mix(in srgb, var(--highlight) 22%, var(--surface-raised));
      color: var(--text); font-weight: 800;
    }
    .sb-toast strong { display: block; font-size: 0.92rem; }
    .sb-toast span { display: block; color: var(--text-muted); font-size: 0.8rem; }
    .sb-success-overlay {
      position: fixed; inset: 0; z-index: 90;
      display: grid; place-items: center;
      padding: 1.5rem;
      background: rgba(0,0,0,.55);
      backdrop-filter: blur(8px);
      animation: sb-overlay-in 280ms ease;
    }
    .sb-success-card {
      width: min(100%, 320px);
      padding: 2rem 1.5rem 1.6rem;
      border-radius: 24px;
      border: 1px solid var(--border);
      background: var(--surface);
      box-shadow: var(--shadow);
      text-align: center;
      animation: sb-card-pop 420ms cubic-bezier(.2,.9,.2,1);
    }
    .sb-success-tick {
      width: 72px; height: 72px; margin: 0 auto 1rem;
      border-radius: 50%;
      display: grid; place-items: center;
      background: radial-gradient(circle at 30% 30%, #6ee7a8, #1f9d5a);
      box-shadow: 0 10px 28px rgba(31,157,90,.35);
      animation: sb-tick-pop 480ms cubic-bezier(.2,.9,.2,1);
    }
    .sb-success-tick svg {
      width: 34px; height: 34px; stroke: #fff; fill: none;
      stroke-width: 3; stroke-linecap: round; stroke-linejoin: round;
      stroke-dasharray: 48; stroke-dashoffset: 48;
      animation: sb-draw 520ms 120ms ease forwards;
    }
    .sb-success-card h2 {
      margin: 0 0 0.35rem;
      font-size: 1.2rem;
      letter-spacing: -0.03em;
    }
    .sb-success-card p {
      margin: 0;
      color: var(--text-muted);
      font-size: 0.92rem;
    }
    .sb-success-card .sb-success-amount {
      margin-top: 0.85rem;
      font-size: 1.35rem;
      font-weight: 800;
      letter-spacing: -0.03em;
    }
    .sb-login-welcome { animation: sb-rise 560ms cubic-bezier(.2,.8,.2,1); }
    @keyframes sb-toast-in {
      from { opacity: 0; transform: translateY(16px) scale(.96); }
      to { opacity: 1; transform: translateY(0) scale(1); }
    }
    @keyframes sb-toast-out {
      to { opacity: 0; transform: translateY(10px) scale(.97); }
    }
    @keyframes sb-overlay-in { from { opacity: 0; } to { opacity: 1; } }
    @keyframes sb-card-pop {
      from { opacity: 0; transform: scale(.86) translateY(12px); }
      to { opacity: 1; transform: scale(1) translateY(0); }
    }
    @keyframes sb-tick-pop {
      0% { transform: scale(.4); opacity: 0; }
      70% { transform: scale(1.08); opacity: 1; }
      100% { transform: scale(1); }
    }
    @keyframes sb-draw { to { stroke-dashoffset: 0; } }
    @keyframes sb-rise {
      from { opacity: 0; transform: translateY(12px); }
      to { opacity: 1; transform: translateY(0); }
    }
    @media (prefers-reduced-motion: reduce) {
      .sb-toast, .sb-success-overlay, .sb-success-card, .sb-success-tick, .sb-login-welcome { animation: none !important; }
      .sb-success-tick svg { stroke-dashoffset: 0; animation: none !important; }
    }
  `;
  document.head.appendChild(style);
}

function host() {
  ensureMotionStyles();
  let el = document.querySelector('.sb-toast-host');
  if (!el) {
    el = document.createElement('div');
    el.className = 'sb-toast-host';
    el.setAttribute('aria-live', 'polite');
    document.body.appendChild(el);
  }
  return el;
}

export function showToast(title, detail = '', { icon = '✓', duration = 3200 } = {}) {
  const toast = document.createElement('div');
  toast.className = 'sb-toast';
  toast.innerHTML = `<span class="sb-toast-icon" aria-hidden="true">${icon}</span><div><strong>${title}</strong><span>${detail}</span></div>`;
  host().appendChild(toast);
  window.setTimeout(() => {
    toast.dataset.leaving = 'true';
    window.setTimeout(() => toast.remove(), 280);
  }, duration);
  return toast;
}

export function showSuccessOverlay({ title = 'Successful', message = '', amount = '' } = {}) {
  ensureMotionStyles();
  const existing = document.querySelector('.sb-success-overlay');
  if (existing) existing.remove();

  const overlay = document.createElement('div');
  overlay.className = 'sb-success-overlay';
  overlay.setAttribute('role', 'status');
  overlay.innerHTML = `
    <div class="sb-success-card">
      <div class="sb-success-tick" aria-hidden="true">
        <svg viewBox="0 0 24 24"><path d="M5 13l4 4L19 7"/></svg>
      </div>
      <h2>${title}</h2>
      <p>${message}</p>
      ${amount ? `<div class="sb-success-amount">${amount}</div>` : ''}
    </div>
  `;
  document.body.appendChild(overlay);

  const close = () => overlay.remove();
  overlay.addEventListener('click', close);
  window.setTimeout(close, 2600);
  return overlay;
}

export function celebrateTransaction(title, detail) {
  showSuccessOverlay({
    title,
    message: detail || 'Your request was received.',
  });
  showToast(title, detail, { icon: '✓' });
}

export function celebrateDeposit(amountLabel, accountNumber) {
  showSuccessOverlay({
    title: 'Deposit requested successfully',
    message: accountNumber ? `Account ${accountNumber}` : 'Your deposit request was received.',
    amount: amountLabel || '',
  });
}

export function markLoginWelcome() {
  try { sessionStorage.setItem('solaris-just-logged-in', '1'); } catch {}
}

export function consumeLoginWelcome(selector = '.dashboard-top') {
  try {
    if (sessionStorage.getItem('solaris-just-logged-in') !== '1') return;
    sessionStorage.removeItem('solaris-just-logged-in');
  } catch { return; }
  ensureMotionStyles();
  const el = document.querySelector(selector);
  if (el) el.classList.add('sb-login-welcome');
  showToast('Welcome back', 'Your Solaris account is ready.', { icon: '$' });
}
