// Публичная часть: главная страница, вход, регистрация по коду группы, первоначальная настройка.
import { api, h, errMsg, field } from '../core.js';
import { t } from '../i18n.js';
import { icon } from '../icons.js';

function topbar(ctx) {
  return h('header.pub-top',
    h('a.brand', { href: '#/' }, h('img', { src: '/icons/logo.svg', alt: '', width: 38, height: 38 }), h('span.brand-name', { style: { color: 'var(--primary)' } }, 'Til', h('b', ' AI'))),
    h('div.spacer'), ctx.langSelect(), ctx.themeButton(),
    location.hash.startsWith('#/login') || ctx.setup ? null : h('a.button.primary', { href: '#/login' }, t('land_login')));
}

function shell(ctx, body) {
  return h('div.public', topbar(ctx), body, h('footer.pub-foot', '© ' + new Date().getFullYear() + ' ' + t('land_footer')));
}

function landing(ctx) {
  const feat = (ic, color, ti, de) => h('div.card.feature', h('div.ico.' + color, icon(ic)), h('h3', t(ti)), h('p', t(de)));
  const levelRow = (lvl, w, lbl) => h('div.ha-row', h('span.level.' + lvl, lvl), h('span', { style: { minWidth: '92px' } }, lbl), h('div.bar', h('i', { style: { width: w + '%' } })), h('b', w));
  return shell(ctx, h('div',
    h('section.hero',
      h('div',
        h('h1', t('land_title')),
        h('p', t('land_sub')),
        h('div.row', { style: { marginTop: '1.4rem' } },
          h('a.button.primary.big', { href: '#/register' }, icon('plus'), t('land_register')),
          h('a.button.big', { href: '#/login' }, t('land_login')))),
      h('div.hero-art',
        h('div.row.between', h('b', 'Group 101'), h('span.chip', { style: { background: 'rgba(255,255,255,.2)', color: '#fff' } }, 'A1 – C1')),
        levelRow('A1', 92, 'Aziz'), levelRow('B1', 84, 'Dilnoza'), levelRow('C1', 81, 'Timur'),
        h('p.small', { style: { opacity: .85, marginBottom: 0 } }, t('land_f1_d')))),
    h('section.features',
      feat('shield', 'purple', 'land_f1_t', 'land_f1_d'), feat('spark', 'blue', 'land_f2_t', 'land_f2_d'),
      feat('heart', 'pink', 'land_f3_t', 'land_f3_d'), feat('growth', 'green', 'land_f4_t', 'land_f4_d')),
    h('section.how',
      h('h2', t('land_how')),
      h('div.steps', ['land_s1', 'land_s2', 'land_s3'].map((k, i) => h('div.card.step', h('span.num', i + 1), h('p', { style: { margin: 0 } }, t(k)))))),
  ));
}

function loginForm(ctx) {
  const login = h('input', { name: 'login', autocomplete: 'username', required: true, autocapitalize: 'none' });
  const pw = h('input', { name: 'password', type: 'password', autocomplete: 'current-password', required: true });
  const msg = h('p.error');
  return shell(ctx, h('div.auth-wrap', h('form.auth-card', { onsubmit: async (e) => {
    e.preventDefault();
    msg.textContent = '';
    try {
      await api('/auth/login', { method: 'POST', body: { login: login.value, password: pw.value } });
      location.hash = '#/home';
      await ctx.onAuth();
    } catch (err) { msg.textContent = err.status === 401 ? t('bad_credentials') : errMsg(err); }
  } },
  h('div', { style: { textAlign: 'center' } }, h('img', { src: '/icons/logo.svg', alt: '', width: 64, height: 64 })),
  h('h1', t('login')),
  field(t('login_name'), login), field(t('password'), pw), msg,
  h('button.primary.wide.big', { type: 'submit' }, t('login')),
  h('p.alt', h('a', { href: '#/register' }, t('no_account'))))));
}

function registerForm(ctx, presetCode) {
  const codeIn = h('input', { value: presetCode || '', autocapitalize: 'characters', placeholder: 'ABC123', style: { textTransform: 'uppercase', letterSpacing: '.15em', fontWeight: 800 } });
  const found = h('div');
  const rest = h('div', { hidden: true });
  const msg = h('p.error');
  const name = h('input', { autocomplete: 'name' });
  const login = h('input', { autocomplete: 'username', autocapitalize: 'none' });
  const pw = h('input', { type: 'password', autocomplete: 'new-password', minLength: 8 });
  const email = h('input', { type: 'email', autocomplete: 'email' });
  const adult = h('input', { type: 'checkbox', checked: true });
  const c = { participation: h('input', { type: 'checkbox' }), recording: h('input', { type: 'checkbox' }), research: h('input', { type: 'checkbox' }) };
  const minorNote = h('p.notice.small', { hidden: true }, t('minor_note'));
  adult.onchange = () => { minorNote.hidden = adult.checked; Object.values(c).forEach((x) => { x.disabled = !adult.checked; }); c.participation.disabled = false; };
  const check = async () => {
    msg.textContent = '';
    try {
      const g = await api('/public/invite/' + encodeURIComponent(codeIn.value.trim().toUpperCase()));
      found.replaceChildren(h('div.group-found', h('b', g.name), h('div.small', [g.course_title?.[document.documentElement.lang] || g.course_title?.en, g.teacher_name].filter(Boolean).join(' · '))));
      rest.hidden = false;
    } catch (e) { found.replaceChildren(); rest.hidden = true; msg.textContent = errMsg(e); }
  };
  rest.append(
    field(t('full_name'), name), field(t('login_name'), login, t('err_bad_login')), field(t('password'), pw, t('password_min8')),
    field(t('email') + ' (' + t('optional') + ')', email),
    h('label.check', adult, t('i_am_adult')), minorNote,
    h('h3', t('consent_title')),
    h('label.check', c.participation, t('consent_participation')),
    h('label.check', c.recording, t('consent_recording')),
    h('label.check', c.research, t('consent_research')),
    h('button.primary.wide.big', { type: 'submit' }, t('register')));
  if (presetCode) setTimeout(check, 0);
  return shell(ctx, h('div.auth-wrap', h('form.auth-card', { onsubmit: async (e) => {
    e.preventDefault();
    if (rest.hidden) return check();
    msg.textContent = '';
    try {
      await api('/public/register', { method: 'POST', body: {
        code: codeIn.value, full_name: name.value, login: login.value, password: pw.value, email: email.value || null,
        adult: adult.checked, lang: document.documentElement.lang,
        consents: { participation: c.participation.checked, recording: c.recording.checked, research: c.research.checked } } });
      location.hash = '#/home';
      await ctx.onAuth();
    } catch (err) { msg.textContent = errMsg(err); }
  } },
  h('h1', t('register_title')),
  field(t('invite_code'), h('div.row', { style: { flexWrap: 'nowrap' } }, codeIn, h('button', { type: 'button', onclick: check }, t('check_code')))),
  found, rest, msg,
  h('p.alt', h('a', { href: '#/login' }, t('have_account'))))));
}

function setupForm(ctx) {
  const name = h('input', { autocomplete: 'name' });
  const login = h('input', { autocomplete: 'username', autocapitalize: 'none', value: 'admin' });
  const pw = h('input', { type: 'password', autocomplete: 'new-password', minLength: 10 });
  const msg = h('p.error');
  return shell(ctx, h('div.auth-wrap', h('form.auth-card', { onsubmit: async (e) => {
    e.preventDefault();
    msg.textContent = '';
    try {
      await api('/public/setup', { method: 'POST', body: { full_name: name.value, login: login.value, password: pw.value, lang: document.documentElement.lang } });
      location.hash = '#/home';
      await ctx.onAuth();
    } catch (err) { msg.textContent = errMsg(err); }
  } },
  h('div', { style: { textAlign: 'center' } }, h('img', { src: '/icons/logo.svg', alt: '', width: 64, height: 64 })),
  h('h1', t('setup_title')), h('p.muted', { style: { textAlign: 'center' } }, t('setup_text')),
  field(t('full_name'), name), field(t('login_name'), login), field(t('password'), pw, t('password_min10')), msg,
  h('button.primary.wide.big', { type: 'submit' }, t('create_admin')))));
}

export function render(state, ctx) {
  const hash = location.hash || '#/';
  if (state.setupNeeded) return setupForm(ctx);
  if (hash.startsWith('#/login')) return loginForm(ctx);
  const m = hash.match(/^#\/register(?:\/([A-Za-z0-9]+))?/);
  if (m) return registerForm(ctx, m[1]);
  // ссылка-приглашение вида /?join=CODE
  const join = new URLSearchParams(location.search).get('join');
  if (join) return registerForm(ctx, join);
  return landing(ctx);
}
