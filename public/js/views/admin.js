import { api, h, toast, errMsg, navigate, modal, field, fmtDate, pageHead, dataTable, phoneInput, passportInput, loginInput, nameInput, confirmModal } from '../core.js';
import { t } from '../i18n.js';
import { icon } from '../icons.js';
import { composeEmail } from './emails.js';

const ROLES = ['student', 'teacher', 'methodist', 'researcher', 'admin'];
const ROLE_CHIP = { admin: 'pink', methodist: 'orange', teacher: 'teal', student: 'solid', researcher: 'green' };

function isBanned(u) { return u.banned_until && new Date(u.banned_until) > new Date(); }
function accState(u) { return isBanned(u) ? 'banned' : u.status; }

function showPasswords(rows) {
  modal(t('temp_password'), h('table.table', h('tbody', rows.map((r) => h('tr', h('td', r.login || r.line), h('td', r.ok === false ? h('span.error', r.error) : h('code', r.temp_password)))))));
}

function userForm(u = {}, groups = []) {
  const f = {
    name: nameInput(u.full_name || ''),
    login: loginInput(u.login || ''),
    role: h('select', ROLES.map((r) => h('option', { value: r, selected: (u.role || 'student') === r }, t('role_' + r)))),
    email: h('input', { type: 'email', value: u.email || '', maxLength: 120 }),
    phone: phoneInput(u.phone),
    passport: passportInput(u.passport),
    lang: h('select', ['uz', 'ru', 'en'].map((l) => h('option', { value: l, selected: (u.lang || 'uz') === l }, { uz: 'Oʻzbekcha', ru: 'Русский', en: 'English' }[l]))),
    minor: h('input', { type: 'checkbox', checked: !!u.is_minor }),
    password: h('input', { type: 'password', autocomplete: 'new-password', placeholder: u.id ? '••••••••' : '' }),
    group: u.id ? null : h('select', h('option', { value: '' }, '—'), groups.map((g) => h('option', { value: g.id }, g.name))),
  };
  const body = h('div',
    h('div.form-grid',
      field(t('full_name'), f.name), field(t('login_name'), f.login),
      field(t('role'), f.role), field(t('language'), f.lang),
      field(t('email'), f.email), field(t('phone'), f.phone),
      field(t('passport'), f.passport), field(u.id ? t('new_password') : t('password'), f.password, u.id ? t('password_min8') : t('password_min8') + ' · ' + t('optional')),
      f.group ? field(t('groups_title'), f.group) : null),
    h('label.check', f.minor, t('minor')));
  const value = () => {
    const v = { full_name: f.name.value, login: f.login.value, role: f.role.value, email: f.email.value, phone: f.phone.getValue(), passport: f.passport.getValue(), lang: f.lang.value, is_minor: f.minor.checked };
    if (f.password.value) v.password = f.password.value;
    return v;
  };
  return { body, value, group: () => f.group?.value };
}

export async function users() {
  const [list, groups] = await Promise.all([api('/users'), api('/groups')]);
  let filter = new URLSearchParams(location.hash.split('?')[1] || '').get('f') || 'all';
  const tableSlot = h('div');
  const counts = { all: list.length, pending: 0, active: 0, banned: 0, archived: 0 };
  for (const u of list) counts[accState(u)]++;
  const reload = () => navigate('#/users?f=' + filter);

  const create = () => {
    const form = userForm({}, groups);
    modal(t('new_user'), form.body, [{ label: t('cancel') }, { label: t('save'), primary: true, onclick: async () => {
      try {
        const u = await api('/users', { method: 'POST', body: form.value() });
        if (form.group()) await api(`/groups/${form.group()}/members`, { method: 'POST', body: { user_ids: [u.id] } });
        if (u.temp_password) showPasswords([u]); else toast(t('saved'));
        setTimeout(reload, 0);
      } catch (e) { toast(errMsg(e), 'err'); return false; }
    } }]);
  };
  const edit = (u) => {
    const form = userForm(u);
    const pc = ['participation', 'recording', 'research'].map((k) => [k, h('input', { type: 'checkbox' })]);
    modal(u.full_name, h('div', form.body,
      u.role === 'student' && u.is_minor ? h('div', h('h4', t('parent_consent')), pc.map(([k, i]) => h('label.check', i, t('consent_' + k)))) : null), [
      { label: t('cancel') },
      { label: t('save_changes'), primary: true, onclick: async () => {
        try {
          await api('/users/' + u.id, { method: 'PATCH', body: form.value() });
          if (u.role === 'student' && u.is_minor && pc.some(([, i]) => i.checked)) {
            await api(`/users/${u.id}/consents`, { method: 'POST', body: { ...Object.fromEntries(pc.map(([k, i]) => [k, i.checked])), by_parent: true } });
          }
          toast(t('saved'));
          reload();
        } catch (e) { toast(errMsg(e), 'err'); return false; }
      } }]);
  };
  const act = async (path, msg, body) => {
    try { await api(path, { method: 'POST', body }); toast(t(msg)); reload(); } catch (e) { toast(errMsg(e), 'err'); }
  };
  const ban = (u) => {
    const until = h('input', { type: 'date', value: new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10), min: new Date(Date.now() + 864e5).toISOString().slice(0, 10) });
    const reason = h('input', { maxLength: 300 });
    modal(t('ban') + ' · ' + u.full_name, h('div', field(t('ban_until'), until), field(t('reason'), reason)), [
      { label: t('cancel') },
      { label: t('ban'), danger: true, onclick: async () => {
        try { await api(`/users/${u.id}/ban`, { method: 'POST', body: { until: until.value + 'T23:59:59', reason: reason.value } }); toast(t('banned_msg')); reload(); } catch (e) { toast(errMsg(e), 'err'); return false; }
      } }]);
  };
  const remove = async (u) => {
    const ok = await confirmModal(t('delete_forever') + ' · ' + u.full_name, t('delete_user_text'), { danger: true, confirmLabel: t('delete_forever'), typeToConfirm: u.login });
    if (!ok) return;
    try { await api('/users/' + u.id, { method: 'DELETE', body: { confirm: ok } }); toast(t('deleted_msg')); reload(); } catch (e) { toast(errMsg(e), 'err'); }
  };
  const menu = (u, anchor) => {
    document.querySelector('.menu-pop')?.remove();
    const st = accState(u);
    const item = (ic, label, fn, cls = '') => h('button' + (cls ? '.' + cls : ''), { onclick: (e) => { e.stopPropagation(); pop.remove(); fn(); } }, icon(ic), label);
    const pop = h('div.menu-pop',
      st === 'pending' ? item('review', t('approve_user'), () => act(`/users/${u.id}/approve`, 'approved_msg')) : null,
      st === 'pending' ? item('trash', t('reject_user'), () => act(`/users/${u.id}/reject`, 'rejected_msg'), 'red') : null,
      item('edit', t('edit_user'), () => edit(u)),
      u.role === 'student' ? item('inbox', t('write_email'), () => composeEmail({ user_ids: [u.id], names: [u.full_name] })) : null,
      item('shield', t('reset_password'), async () => { try { showPasswords([{ login: u.login, ...(await api(`/users/${u.id}/reset-password`, { method: 'POST' })) }]); } catch (e) { toast(errMsg(e), 'err'); } }),
      st === 'banned' ? item('shield', t('unban'), () => act(`/users/${u.id}/unban`, 'restored_msg')) : item('flag', t('ban'), () => ban(u), 'red'),
      st === 'archived' ? item('growth', t('restore'), () => act(`/users/${u.id}/restore`, 'restored_msg')) : item('book', t('archive'), () => act(`/users/${u.id}/archive`, 'archived_msg')),
      item('trash', t('delete_forever'), () => remove(u), 'red'));
    // меню показываем поверх таблицы, рядом с кнопкой, не выходя за край экрана
    document.body.append(pop);
    const r = anchor.getBoundingClientRect();
    const w = pop.offsetWidth; const hgt = pop.offsetHeight;
    pop.style.position = 'fixed';
    pop.style.left = Math.max(8, Math.min(window.innerWidth - w - 8, r.right - w)) + 'px';
    pop.style.top = (r.bottom + hgt + 8 > window.innerHeight ? Math.max(8, r.top - hgt - 4) : r.bottom + 4) + 'px';
    const close = () => { pop.remove(); window.removeEventListener('scroll', close, true); };
    window.addEventListener('scroll', close, true);
    setTimeout(() => document.addEventListener('click', close, { once: true }), 0);
  };

  const draw = () => {
    const rows = list.filter((u) => filter === 'all' || accState(u) === filter);
    tableSlot.replaceChildren(dataTable({
      rows,
      onRow: edit,
      pageSize: 25,
      columns: [
        { title: t('full_name'), render: (u) => h('div', h('b', u.full_name), u.groups ? h('div.small.muted', u.groups) : null), text: (u) => `${u.full_name} ${u.groups || ''} ${u.email || ''} ${u.phone || ''} ${u.passport || ''}` },
        { title: t('login_name'), render: (u) => h('code', u.login), text: (u) => u.login },
        { title: t('role'), render: (u) => h('span.chip.' + ROLE_CHIP[u.role], t('role_' + u.role)), text: (u) => t('role_' + u.role) },
        { title: t('email') + ' / ' + t('phone'), render: (u) => h('div.small', u.email || '—', h('br'), u.phone ? h('span.muted', u.phone) : null) },
        { title: '', render: (u) => {
          const st = accState(u);
          return h('div', h('span.status-pill.status-' + st, t('acc_' + st)), st === 'banned' ? h('div.small.muted', '→ ' + fmtDate(u.banned_until)) : null);
        } },
        { title: '', cls: 'actions', render: (u) => h('div.rel',
          accState(u) === 'pending' ? h('button.sq.green', { title: t('approve_user'), onclick: (e) => { e.stopPropagation(); return act(`/users/${u.id}/approve`, 'approved_msg'); } }, icon('review')) : null,
          h('button.sq.purple', { title: t('more'), onclick: (e) => { e.stopPropagation(); menu(u, e.currentTarget); } }, '⋯')) },
      ],
    }));
  };
  const filters = h('div.filters', ['all', 'pending', 'active', 'banned', 'archived'].map((k) => h('button', {
    class: k === filter ? 'on' : '',
    onclick: (e) => { filter = k; e.target.parentNode.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b === e.target)); draw(); },
  }, (k === 'all' ? t('all') : t('acc_' + k)) + ' · ' + counts[k])));
  draw();

  const importCsv = () => {
    const ta = h('textarea', { rows: 10, placeholder: 'login;full_name;role;group' });
    modal(t('import_csv'), h('div', h('p.small.muted', t('import_hint')), ta), [
      { label: t('cancel') },
      { label: t('save'), primary: true, onclick: async () => {
        try { showPasswords(await api('/users/import', { method: 'POST', body: ta.value })); } catch (e) { toast(errMsg(e), 'err'); return false; }
      } }]);
  };
  return h('div',
    pageHead(t('users_title'),
      h('button', { onclick: async () => {
        const p = await api('/pseudonyms');
        modal(t('pseudonyms'), h('table.table', h('tbody', p.map((x) => h('tr', h('td', h('code', x.code)), h('td', x.full_name))))));
      } }, t('pseudonyms')),
      h('button', { onclick: importCsv }, t('import_csv')),
      h('button.primary.round', { title: t('new_user'), onclick: create }, icon('plus'))),
    h('div.card', filters, tableSlot));
}

export async function audit() {
  const rows = await api('/audit');
  return h('div', pageHead(t('nav_audit')), h('div.card', dataTable({
    rows, pageSize: 50,
    columns: [
      { title: t('due'), render: (r) => h('span.small', new Date(r.at).toLocaleString()) },
      { title: t('full_name'), render: (r) => r.full_name || '—', text: (r) => r.full_name || '' },
      { title: t('actions'), render: (r) => h('code', r.action), text: (r) => r.action },
      { title: '', render: (r) => h('span.small.muted', r.entity ? `${r.entity} #${r.entity_id ?? ''}` : '') },
      { title: '', render: (r) => h('span.small.muted', r.data ? JSON.stringify(r.data).slice(0, 120) : ''), text: (r) => (r.data ? JSON.stringify(r.data) : '') },
    ],
  })));
}
