(() => {
  const storageKey = 'solaris-theme';
  const currentTheme = () => document.documentElement.dataset.theme || 'dark';

  function applyTheme(theme, persist = true) {
    const next = theme === 'light' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    const themeColor = document.querySelector('meta[name="theme-color"]');
    if (themeColor) themeColor.setAttribute('content', next === 'light' ? '#f7f7f4' : '#000000');
    if (persist) {
      try { localStorage.setItem(storageKey, next); } catch (_) { /* storage may be unavailable */ }
    }
    document.querySelectorAll('[data-theme-toggle]').forEach((button) => {
      button.setAttribute('aria-checked', String(next === 'light'));
    });
  }

  try { applyTheme(localStorage.getItem(storageKey) || currentTheme(), false); }
  catch (_) { applyTheme(currentTheme(), false); }

  document.querySelectorAll('[data-theme-toggle]').forEach((button) => {
    button.addEventListener('click', () => applyTheme(currentTheme() === 'light' ? 'dark' : 'light'));
  });
})();
