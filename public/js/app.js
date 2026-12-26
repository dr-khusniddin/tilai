import { api, h } from './core.js';
import { t, setLang, getLang, LANGS } from './i18n.js';
import { icon } from './icons.js';
import { applyTheme, toggleTheme, getTheme } from './theme.js';
import * as pub from './views/public.js';
import * as dash from './views/dashboard.js';
import * as student from './views/student.js';
import * as placement from './views/placement.js';
import * as teacher from './views/teacher.js';
import * as review from './views/review.js';
import * as methodist from './views/methodist.js';
import * as admin from './views/admin.js';
import * as research from './views/research.js';
import * as profile from './views/profile.js';
import * as emails from './views/emails.js';

const state = { me: null, setupNeeded: false };
const main = () => document.getElementById('main');

const NAV = {
  student: [['#/home', 'nav_dashboard', 'home'], ['#/tasks', 'nav_tasks', 'tasks'], ['#/progress', 'nav_progress', 'progress'], ['#/placement', 'nav_placement', 'flag'], ['#/partner', 'nav_partner', 'partner'], ['#/profile', 'nav_profile', 'users']],
  teacher: [['#/home', 'nav_dashboard', 'home'], ['#/groups', 'nav_groups', 'groups'], ['#/review', 'nav_review', 'review'], ['#/emails', 'nav_emails', 'inbox'], ['#/profile', 'nav_profile', 'users']],
  methodist: [['#/home', 'nav_dashboard', 'home'], ['#/groups', 'nav_groups', 'groups'], ['#/review', 'nav_review', 'review'], ['#/topics', 'nav_topics', 'topics'], ['#/emails', 'nav_emails', 'inbox'], ['#/settings', 'nav_settings', 'settings'], ['#/profile', 'nav_profile', 'users']],
  admin: [['#/home', 'nav_dashboard', 'home'], ['#/users', 'nav_users', 'users'], ['#/groups', 'nav_groups', 'groups'], ['#/topics', 'nav_topics', 'topics'],
    ['#/review', 'nav_review', 'review'], ['#/emails', 'nav_emails', 'inbox'], ['#/settings', 'nav_settings', 'settings'], ['#/research', 'nav_research', 'research'], ['#/audit', 'nav_audit', 'audit']],
  researcher: [['#/research', 'nav_research', 'research'], ['#/profile', 'nav_profile', 'users']],
};

const ROUTES = [
  [/^#\/home$/, () => dash.home],
  [/^#\/tasks$/, () => student.tasks],
  [/^#\/placement$/, () => placement.page],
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
  [/^#\/users(\?.*)?$/, () => admin.users],
  [/^#\/audit$/, () => admin.audit],
  [/^#\/research$/, () => research.page],
  [/^#\/profile$/, () => profile.profile],
  [/^#\/report$/, () => profile.report],
  [/^#\/emails$/, () => emails.page],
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
      h('div.who', { role: 'button', tabIndex: 0, style: { cursor: 'pointer' }, onclick: () => { location.hash = '#/profile'; }, onkeydown: (e) => { if (e.key === 'Enter') location.hash = '#/profile'; } },
        h('b', me.full_name), h('small', t('role_' + me.role))),
      h('button', { title: t('logout'), 'aria-label': t('logout'), onclick: logout }, icon('logout'))));
}

async function logout() {
  await api('/auth/logout', { method: 'POST' }).catch(() => {});
  state.me = null;
  location.hash = '#/';
  render();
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
        if (e.message === 'pending_approval') return boot();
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

function pendingView() {
  const card = h('div.auth-card', { style: { textAlign: 'center' } });
  const slot = h('div');
  const showMain = () => {
    card.classList.remove('pending-wide');
    card.replaceChildren(
      h('img', { src: '/icons/logo.svg', alt: '', width: 64, height: 64 }),
      h('h1', t('pending_title')),
      h('p.muted', t('pending_text')),
      state.me.groups?.length ? h('p', h('span.chip', state.me.groups.map((g) => g.name).join(', '))) : null,
      slot,
      h('div.row', { style: { justifyContent: 'center', marginTop: '1rem' } },
        h('button', { onclick: () => boot() }, '↻'), langSelect(), themeButton(), h('button', { onclick: logout }, icon('logout'), t('logout'))));
    if (state.me.role !== 'student') return;
    api('/placement').then((v) => {
      if (v.state === 'done' && v.result) {
        slot.replaceChildren(h('div.card.soft', { style: { textAlign: 'left' } },
          h('b', t('pl_result_level', { level: v.result.overall })), h('p.muted.small', t('pl_result_note'))));
      } else {
        const busy = v.state === 'in_progress' || v.state === 'writing';
        slot.replaceChildren(h('div.card.soft', { style: { textAlign: 'left' } },
          h('h3', t('pl_title')), h('p', busy ? t('pl_continue_text') : t('pl_pending_text')),
          h('button.primary', { onclick: openTest }, busy ? t('pl_continue') : t('pl_start'))));
      }
    }).catch(() => {});
  };
  const openTest = () => {
    card.classList.add('pending-wide');
    card.style.textAlign = 'left';
    card.replaceChildren(
      h('div.row', h('button', { onclick: () => { card.style.textAlign = 'center'; showMain(); } }, '← ' + t('pl_back_pending'))),
      placement.placementFlow({ onExit: () => { card.style.textAlign = 'center'; showMain(); }, exitLabel: t('pl_back_pending') }));
  };
  showMain();
  return h('div.pending-wrap', card);
}

function render() {
  document.title = 'Til AI';
  if (state.me?.status === 'pending') {
    document.getElementById('app').replaceChildren(pendingView());
    return;
  }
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
