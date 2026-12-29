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
    .sb-success-burst {
      position: fixed; inset: 0; z-index: 70; pointer-events: none;
      display: grid; place-items: center;
      background: radial-gradient(circle at center, color-mix(in srgb, var(--highlight) 12%, transparent), transparent 55%);
      animation: sb-burst-fade 900ms ease forwards;
    }
    .sb-success-burst .ring {
      width: 72px; height: 72px; border-radius: 50%;
      border: 2px solid var(--highlight);
      animation: sb-ring 700ms cubic-bezier(.2,.8,.2,1) forwards;
    }
    .sb-login-welcome {
      animation: sb-rise 560ms cubic-bezier(.2,.8,.2,1);
    }
    @keyframes sb-toast-in {
      from { opacity: 0; transform: translateY(16px) scale(.96); }
      to { opacity: 1; transform: translateY(0) scale(1); }
    }
    @keyframes sb-toast-out {
      to { opacity: 0; transform: translateY(10px) scale(.97); }
    }
    @keyframes sb-burst-fade {
      0% { opacity: 0; }
      20% { opacity: 1; }
      100% { opacity: 0; }
    }
    @keyframes sb-ring {
      from { transform: scale(.55); opacity: 0; }
      40% { opacity: 1; }
      to { transform: scale(1.35); opacity: 0; }
    }
    @keyframes sb-rise {
      from { opacity: 0; transform: translateY(12px); }
      to { opacity: 1; transform: translateY(0); }
    }
    @media (prefers-reduced-motion: reduce) {
      .sb-toast, .sb-success-burst, .sb-login-welcome { animation: none !important; }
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

export function playSuccessBurst() {
  ensureMotionStyles();
  const burst = document.createElement('div');
  burst.className = 'sb-success-burst';
  burst.innerHTML = '<div class="ring" aria-hidden="true"></div>';
  document.body.appendChild(burst);
  window.setTimeout(() => burst.remove(), 900);
}

export function celebrateTransaction(title, detail) {
  playSuccessBurst();
  showToast(title, detail, { icon: '$' });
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
  playSuccessBurst();
}
