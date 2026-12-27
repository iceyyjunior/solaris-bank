(() => {
  const storageKey = 'solaris-theme';
  const currentTheme = () => document.documentElement.dataset.theme || 'dark';

  function applyTheme(theme, persist = true) {
    const next = theme === 'light' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    if (persist) {
      try { localStorage.setItem(storageKey, next); } catch (_) { /* storage may be unavailable */ }
    }
    document.querySelectorAll('[data-theme-toggle]').forEach((button) => {
      button.setAttribute('aria-pressed', String(next === 'light'));
      button.textContent = next === 'light' ? 'Light mode' : 'Dark mode';
      button.setAttribute('aria-label', `Switch to ${next === 'light' ? 'dark' : 'light'} theme`);
    });
  }

  try { applyTheme(localStorage.getItem(storageKey) || currentTheme(), false); }
  catch (_) { applyTheme(currentTheme(), false); }

  document.addEventListener('DOMContentLoaded', () => {
    applyTheme(currentTheme(), false);
    document.querySelectorAll('[data-theme-toggle]').forEach((button) => {
      button.addEventListener('click', () => applyTheme(currentTheme() === 'light' ? 'dark' : 'light'));
    });
  });
})();
