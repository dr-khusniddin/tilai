import { api, h, toast, errMsg, modal, field } from './core.js';
import { t, setLang, getLang, LANGS } from './i18n.js';
import { icon } from './icons.js';
import { applyTheme, toggleTheme, getTheme } from './theme.js';
import * as pub from './views/public.js';
import * as dash from './views/dashboard.js';
import * as student from './views/student.js';
import * as teacher from './views/teacher.js';
import * as review from './views/review.js';
import * as methodist from './views/methodist.js';
import * as admin from './views/admin.js';
import * as research from './views/research.js';

const state = { me: null, setupNeeded: false };
const main = () => document.getElementById('main');

const NAV = {
  student: [['#/home', 'nav_dashboard', 'home'], ['#/tasks', 'nav_tasks', 'tasks'], ['#/progress', 'nav_progress', 'progress'], ['#/partner', 'nav_partner', 'partner']],
  teacher: [['#/home', 'nav_dashboard', 'home'], ['#/groups', 'nav_groups', 'groups'], ['#/review', 'nav_review', 'review']],
  methodist: [['#/home', 'nav_dashboard', 'home'], ['#/groups', 'nav_groups', 'groups'], ['#/review', 'nav_review', 'review'], ['#/topics', 'nav_topics', 'topics'], ['#/settings', 'nav_settings', 'settings']],
  admin: [['#/home', 'nav_dashboard', 'home'], ['#/users', 'nav_users', 'users'], ['#/groups', 'nav_groups', 'groups'], ['#/topics', 'nav_topics', 'topics'],
    ['#/review', 'nav_review', 'review'], ['#/settings', 'nav_settings', 'settings'], ['#/research', 'nav_research', 'research'], ['#/audit', 'nav_audit', 'audit']],
  researcher: [['#/research', 'nav_research', 'research']],
};

const ROUTES = [
  [/^#\/home$/, () => dash.home],
  [/^#\/tasks$/, () => student.tasks],
  [/^#\/task\/(\d+)$/, () => student.task],
  [/^#\/attempt\/(\d+)$/, () => student.attempt],
  [/^#\/progress$/, () => student.progress],
  [/^#\/partner$/, () => student.partner],
  [/^#\/groups$/, () => teacher.groups],
  [/^#\/group\/(\d+)$/, () => teacher.group],
  [/^#\/review$/, () => review.queue],
  [/^#\/review\/(\d+)$/, () => review.attempt],
  [/^#\/topics$/, () => methodist.topics],
  [/^#\/topic\/(\d+|new)$/, () => methodist.topic],
  [/^#\/settings$/, () => methodist.settings],
  [/^#\/users$/, () => admin.users],
  [/^#\/audit$/, () => admin.audit],
  [/^#\/research$/, () => research.page],
];

export function langSelect(onChange) {
  return h('select.lang', { 'aria-label': t('language'), onchange: async (e) => {
    setLang(e.target.value);
    if (state.me) await api('/auth/lang', { method: 'POST', body: { lang: e.target.value } }).catch(() => {});
    onChange?.();
    render();
  } }, LANGS.map((l) => h('option', { value: l, selected: getLang() === l }, { uz: 'Oʻzbekcha', ru: 'Русский', en: 'English' }[l])));
}

export function themeButton(cls = '') {
  const b = h('button.theme-btn' + cls, { type: 'button', title: getTheme() === 'dark' ? t('theme_light') : t('theme_dark'), 'aria-label': t('theme_dark') },
    icon(getTheme() === 'dark' ? 'sun' : 'moon'));
  b.onclick = () => { toggleTheme(); b.replaceChildren(icon(getTheme() === 'dark' ? 'sun' : 'moon')); };
  return b;
}

function initials(name) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
}

function sidebar() {
  const me = state.me;
  const nav = (NAV[me.role] || []).map(([href, key, ic]) => h('a', {
    href, class: location.hash === href || location.hash.startsWith(href + '/') || (href === '#/groups' && location.hash.startsWith('#/group/')) || (href === '#/topics' && location.hash.startsWith('#/topic/')) || (href === '#/tasks' && location.hash.startsWith('#/task')) ? 'active' : '',
    onclick: () => document.body.classList.remove('menu-open'),
  }, icon(ic), h('span', t(key))));
  return h('aside.sidebar',
    h('a.brand', { href: '#/home' }, h('img', { src: '/icons/logo.svg', alt: '', width: 36, height: 36 }),
      h('div', h('span.brand-name', 'Til', h('b', ' AI')), h('span.brand-ver', t('app_tagline')))),
    h('nav.side-nav', nav),
    h('div.side-tools', langSelect(), themeButton()),
    h('div.me-card',
      h('div.avatar', initials(me.full_name)),
      h('div.who', { role: 'button', tabIndex: 0, style: { cursor: 'pointer' }, onclick: userMenu, onkeydown: (e) => { if (e.key === 'Enter') userMenu(); } },
        h('b', me.full_name), h('small', t('role_' + me.role))),
      h('button', { title: t('logout'), 'aria-label': t('logout'), onclick: logout }, icon('logout'))));
}

async function logout() {
  await api('/auth/logout', { method: 'POST' }).catch(() => {});
  state.me = null;
  location.hash = '#/';
  render();
}

function userMenu() {
  const cur = h('input', { type: 'password', autocomplete: 'current-password' });
  const nxt = h('input', { type: 'password', autocomplete: 'new-password', minLength: 8 });
  modal(state.me.full_name, h('div',
    h('p.muted', t('role_' + state.me.role) + ' · ' + state.me.login),
    h('h4', t('change_password')), field(t('password'), cur), field(t('password') + ' · ' + t('password_min8'), nxt)), [
    { label: t('logout'), onclick: logout },
    { label: t('save'), primary: true, onclick: async () => {
      try { await api('/auth/password', { method: 'POST', body: { current: cur.value, next: nxt.value } }); toast(t('saved')); } catch (e) { toast(errMsg(e), 'err'); return false; }
    } },
  ]);
}

async function route() {
  const m = main();
  const hash = location.hash || '';
  const home = NAV[state.me.role][0][0];
  if (!hash || hash === '#/' || hash === '#' || hash.startsWith('#/login') || hash.startsWith('#/register') || hash === '#/setup') {
    location.replace(home);
    return;
  }
  for (const [re, get] of ROUTES) {
    const match = hash.match(re);
    if (match) {
      m.replaceChildren(h('div.loading', t('loading')));
      try {
        m.replaceChildren(await get()(match.slice(1), state));
      } catch (e) {
        if (e.status === 401) { state.me = null; return render(); }
        m.replaceChildren(h('div.card', h('p.error', errMsg(e))));
      }
      window.scrollTo(0, 0);
      return;
    }
  }
  m.replaceChildren(h('div.card.empty', '404'));
}

function renderShell() {
  const app = document.getElementById('app');
  app.replaceChildren(h('div.shell',
    sidebar(),
    h('div.backdrop', { onclick: () => document.body.classList.remove('menu-open') }),
    h('div.content',
      h('header.topbar',
        h('button.icon', { 'aria-label': t('menu'), onclick: () => document.body.classList.toggle('menu-open') }, icon('menu')),
        h('span.brand-name', 'Til', h('b', ' AI')), h('span', { style: { flex: 1 } }), themeButton()),
      h('main#main'))));
  route();
}

function render() {
  document.title = 'Til AI';
  if (!state.me) {
    document.getElementById('app').replaceChildren(pub.render(state, { onAuth: boot, langSelect, themeButton, setup: state.setupNeeded }));
    return;
  }
  renderShell();
}

export async function boot() {
  try {
    state.me = await api('/auth/me');
    setLang(state.me.lang);
  } catch (_) {
    state.me = null;
    try { state.setupNeeded = (await api('/public/status')).setup_needed; } catch (_) { /* */ }
  }
  render();
}

window.addEventListener('hashchange', () => {
  if (!state.me) return render();
  document.querySelector('.sidebar')?.replaceWith(sidebar());
  route();
});
applyTheme();
setLang(getLang());
boot();

if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
