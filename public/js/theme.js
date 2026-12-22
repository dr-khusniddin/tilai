// Светлая / тёмная тема. По умолчанию — как в системе пользователя.
const KEY = 'tilai_theme';

export function getTheme() {
  try {
    const t = localStorage.getItem(KEY);
    if (t === 'light' || t === 'dark') return t;
  } catch (_) { /* приватный режим */ }
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export function applyTheme(t = getTheme()) {
  document.documentElement.dataset.theme = t;
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', t === 'dark' ? '#17142F' : '#6C5DD3');
}

export function toggleTheme() {
  const next = getTheme() === 'dark' ? 'light' : 'dark';
  try { localStorage.setItem(KEY, next); } catch (_) { /* */ }
  applyTheme(next);
  return next;
}
