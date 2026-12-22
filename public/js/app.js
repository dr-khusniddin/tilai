import { api, h, toast, errMsg, modal, field } from './core.js';
import { t, setLang, getLang } from './i18n.js';
import * as student from './views/student.js';
import * as teacher from './views/teacher.js';
import * as review from './views/review.js';
import * as methodist from './views/methodist.js';
import * as admin from './views/admin.js';
import * as research from './views/research.js';

const state = { me: null };
const main = () => document.getElementById('main');

const NAV = {
  student: [['#/tasks', 'nav_tasks'], ['#/progress', 'nav_progress'], ['#/partner', 'nav_partner']],
  teacher: [['#/groups', 'nav_groups'], ['#/review', 'nav_review']],
  methodist: [['#/groups', 'nav_groups'], ['#/review', 'nav_review'], ['#/topics', 'nav_topics'], ['#/settings', 'nav_settings']],
  admin: [['#/users', 'nav_users'], ['#/groups', 'nav_groups'], ['#/topics', 'nav_topics'], ['#/settings', 'nav_settings'], ['#/review', 'nav_review'], ['#/research', 'nav_research'], ['#/audit', 'nav_audit']],
  researcher: [['#/research', 'nav_research']],
};

const ROUTES = [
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

function logo() {
  return h('a.logo', { href: '#/' },
    h('img', { src: '/icons/logo.svg', alt: '', width: 32, height: 32 }),
    h('span.logo-text', 'Til', h('b', ' AI')));
}

function header() {
  const me = state.me;
  const nav = (NAV[me.role] || []).map(([href, key]) => h('a', { href, class: location.hash.startsWith(href) ? 'active' : '' }, t(key)));
  const langSel = h('select.lang', { 'aria-label': 'Language', onchange: async (e) => {
    setLang(e.target.value);
    await api('/auth/lang', { method: 'POST', body: { lang: e.target.value } }).catch(() => {});
    render();
  } }, ['uz', 'ru'].map((l) => h('option', { value: l, selected: getLang() === l }, l.toUpperCase())));
  return h('header.top',
    h('div.top-inner', logo(), h('nav.main-nav', nav),
      h('div.user', langSel,
        h('button.link', { onclick: userMenu, title: t('role_' + me.role) }, me.full_name))));
}

function userMenu() {
  const cur = h('input', { type: 'password', autocomplete: 'current-password' });
  const nxt = h('input', { type: 'password', autocomplete: 'new-password', minLength: 8 });
  modal(state.me.full_name, h('div',
    h('p.muted', t('role_' + state.me.role)),
    h('h4', t('change_password')), field(t('password'), cur), field(t('password') + ' (new)', nxt),
  ), [
    { label: t('logout'), onclick: async () => { await api('/auth/logout', { method: 'POST' }); state.me = null; location.hash = ''; render(); } },
    { label: t('save'), primary: true, onclick: async () => {
      try { await api('/auth/password', { method: 'POST', body: { current: cur.value, next: nxt.value } }); toast(t('saved')); } catch (e) { toast(errMsg(e), 'err'); return false; }
    } },
  ]);
}

function loginView() {
  const login = h('input', { name: 'login', autocomplete: 'username', required: true, autocapitalize: 'none' });
  const pw = h('input', { name: 'password', type: 'password', autocomplete: 'current-password', required: true });
  const msg = h('p.error');
  const form = h('form.login-card', { onsubmit: async (e) => {
    e.preventDefault();
    msg.textContent = '';
    try {
      await api('/auth/login', { method: 'POST', body: { login: login.value, password: pw.value } });
      await boot();
    } catch (err) { msg.textContent = err.status === 401 ? t('bad_credentials') : errMsg(err); }
  } },
  h('div.login-logo', h('img', { src: '/icons/logo.svg', alt: '', width: 64, height: 64 }), h('h1', 'Til', h('b', ' AI')), h('p.muted', t('app_tagline'))),
  field(t('login_name'), login), field(t('password'), pw), msg,
  h('button.primary.wide', { type: 'submit' }, t('login')),
  h('div.lang-switch', ['uz', 'ru'].map((l) => h('button.link', { type: 'button', onclick: () => { setLang(l); render(); } }, l.toUpperCase()))));
  return h('div.login-wrap', form);
}

async function route() {
  const m = main();
  const hash = location.hash || '';
  if (!hash || hash === '#/' || hash === '#') {
    location.hash = NAV[state.me.role][0][0];
    return;
  }
  for (const [re, get] of ROUTES) {
    const match = hash.match(re);
    if (match) {
      m.replaceChildren(h('div.loading', t('loading')));
      try {
        const view = await get()(match.slice(1), state);
        m.replaceChildren(view);
      } catch (e) {
        if (e.status === 401) { state.me = null; return render(); }
        m.replaceChildren(h('div.card', h('p.error', errMsg(e))));
      }
      window.scrollTo(0, 0);
      return;
    }
  }
  m.replaceChildren(h('div.card', '404'));
}

function render() {
  const app = document.getElementById('app');
  if (!state.me) { app.replaceChildren(loginView()); return; }
  app.replaceChildren(header(), h('main#main.container'));
  route();
}

async function boot() {
  try {
    state.me = await api('/auth/me');
    setLang(state.me.lang);
  } catch (_) { state.me = null; }
  render();
}

window.addEventListener('hashchange', () => { if (state.me) { document.querySelector('header.top')?.replaceWith(header()); route(); } });
setLang(getLang());
boot();

if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
