/* Loaded in the head so a saved theme is applied before the page is painted. */
(() => {
  const key = 'apexwings-theme';
  const root = document.documentElement;
  const system = window.matchMedia?.('(prefers-color-scheme: dark)');
  let preference = null;
  let theme;

  function readPreference() {
    try {
      const stored = window.localStorage.getItem(key);
      preference = stored === 'dark' || stored === 'light' ? stored : null;
    } catch (_) {
      // A blocked storage API must not prevent switching within this page.
    }
  }
  function apply(next) {
    theme = next;
    root.setAttribute('data-theme', next);
    root.style.colorScheme = next;
    document.querySelectorAll('meta[name="theme-color"]').forEach(meta => {
      meta.setAttribute('content', next === 'dark' ? '#0b1422' : '#1769e0');
    });
    document.querySelectorAll('[data-theme-toggle]').forEach(button => {
      const label = next === 'dark' ? 'Switch to light mode' : 'Switch to dark mode';
      button.setAttribute('aria-label', label);
      button.setAttribute('title', label);
      button.setAttribute('aria-pressed', String(next === 'dark'));
    });
  }
  function applyPreference() {
    apply(preference || (system?.matches ? 'dark' : 'light'));
  }
  function bindButtons() {
    document.querySelectorAll('[data-theme-toggle]').forEach(button => {
      button.addEventListener('click', () => {
        preference = theme === 'dark' ? 'light' : 'dark';
        try {window.localStorage.setItem(key, preference);} catch (_) {}
        applyPreference();
      });
      button.hidden = false;
    });
    applyPreference();
  }
  readPreference();
  applyPreference();
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bindButtons, {once:true});
  } else {
    bindButtons();
  }
  system?.addEventListener?.('change', () => {if (!preference) applyPreference();});
  window.addEventListener('storage', event => {
    if (event.key === key || event.key === null) {
      readPreference();
      applyPreference();
    }
  });
  window.addEventListener('pageshow', () => {readPreference(); applyPreference();});
})();
