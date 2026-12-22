import { api, h, toast, errMsg, navigate, modal, field, fmtDate, pageHead, dataTable } from '../core.js';
import { icon } from '../icons.js';
import { t } from '../i18n.js';

const ROLES = ['student', 'teacher', 'methodist', 'researcher', 'admin'];

function showPasswords(rows) {
  modal(t('temp_password'), h('table.table', h('tbody', rows.map((r) => h('tr', h('td', r.login || r.line), h('td', r.ok === false ? h('span.error', r.error) : h('code', r.temp_password)))))));
}

export async function users() {
  const [list, groups] = await Promise.all([api('/users'), api('/groups')]);
  const create = () => {
    const login = h('input', { autocapitalize: 'none' });
    const name = h('input');
    const role = h('select', ROLES.map((r) => h('option', { value: r }, t('role_' + r))));
    const minor = h('input', { type: 'checkbox' });
    const group = h('select', h('option', { value: '' }, '—'), groups.map((g) => h('option', { value: g.id }, g.name)));
    modal(t('new_user'), h('div', field(t('login_name'), login), field(t('full_name'), name), field(t('role'), role), field(t('groups_title'), group), h('label.check', minor, t('minor'))), [
      { label: t('cancel') },
      { label: t('save'), primary: true, onclick: async () => {
        try {
          const u = await api('/users', { method: 'POST', body: { login: login.value, full_name: name.value, role: role.value, is_minor: minor.checked } });
          if (group.value) await api(`/groups/${group.value}/members`, { method: 'POST', body: { user_ids: [u.id] } });
          showPasswords([u]);
          setTimeout(() => navigate('#/users'), 0);
        } catch (e) { toast(errMsg(e), 'err'); return false; }
      } }]);
  };
  const importCsv = () => {
    const ta = h('textarea', { rows: 10, placeholder: 'login;full_name;role;group' });
    modal(t('import_csv'), h('div', h('p.small.muted', t('import_hint')), ta), [
      { label: t('cancel') },
      { label: t('save'), primary: true, onclick: async () => {
        try { showPasswords(await api('/users/import', { method: 'POST', body: ta.value })); } catch (e) { toast(errMsg(e), 'err'); return false; }
      } }]);
  };
  const edit = (u) => {
    const name = h('input', { value: u.full_name });
    const role = h('select', ROLES.map((r) => h('option', { value: r, selected: r === u.role }, t('role_' + r))));
    const active = h('input', { type: 'checkbox', checked: u.active });
    const minor = h('input', { type: 'checkbox', checked: u.is_minor });
    const pc = ['participation', 'recording', 'research'].map((k) => [k, h('input', { type: 'checkbox' })]);
    modal(u.login, h('div', field(t('full_name'), name), field(t('role'), role), h('label.check', active, t('active')), h('label.check', minor, t('minor')),
      u.role === 'student' ? h('div', h('h4', t('parent_consent')), pc.map(([k, i]) => h('label.check', i, t('consent_' + k)))) : null,
      h('button', { onclick: async () => { try { showPasswords([{ login: u.login, ...(await api(`/users/${u.id}/reset-password`, { method: 'POST' })) }]); } catch (e) { toast(errMsg(e), 'err'); } } }, t('reset_password'))), [
      { label: t('cancel') },
      { label: t('save'), primary: true, onclick: async () => {
        try {
          await api('/users/' + u.id, { method: 'PATCH', body: { full_name: name.value, role: role.value, active: active.checked, is_minor: minor.checked } });
          if (u.role === 'student' && minor.checked && pc.some(([, i]) => i.checked)) {
            await api(`/users/${u.id}/consents`, { method: 'POST', body: { ...Object.fromEntries(pc.map(([k, i]) => [k, i.checked])), by_parent: true } });
          }
          toast(t('saved'));
          navigate('#/users');
        } catch (e) { toast(errMsg(e), 'err'); return false; }
      } }]);
  };
  const roleChip = { admin: 'pink', methodist: 'orange', teacher: 'teal', student: 'solid', researcher: 'green' };
  return h('div',
    pageHead(t('users_title'),
      h('button', { onclick: async () => {
        const p = await api('/pseudonyms');
        modal(t('pseudonyms'), h('table.table', h('tbody', p.map((x) => h('tr', h('td', h('code', x.code)), h('td', x.full_name))))));
      } }, t('pseudonyms')),
      h('button', { onclick: importCsv }, t('import_csv')),
      h('button.primary.round', { title: t('new_user'), onclick: create }, icon('plus'))),
    h('div.card', dataTable({
      rows: list,
      onRow: edit,
      columns: [
        { title: t('full_name'), render: (u) => h('div', { style: { opacity: u.active ? 1 : 0.5 } }, h('b', u.full_name)), text: (u) => u.full_name },
        { title: t('login_name'), render: (u) => h('code', u.login), text: (u) => u.login },
        { title: t('role'), render: (u) => h('span.chip.' + roleChip[u.role], t('role_' + u.role)), text: (u) => t('role_' + u.role) },
        { title: '', render: (u) => u.is_minor ? h('span.badge', t('minor')) : '' },
        { title: '', render: (u) => h('span.small.muted', fmtDate(u.created_at)) },
      ],
    })));
}

export async function audit() {
  const rows = await api('/audit');
  return h('div', pageHead(t('nav_audit')), h('div.card.scroll', h('table.table', h('tbody', rows.map((r) => h('tr',
    h('td.small', new Date(r.at).toLocaleString()), h('td', r.full_name || '—'), h('td', h('code', r.action)), h('td.small.muted', r.entity ? `${r.entity} #${r.entity_id ?? ''}` : ''), h('td.small.muted', r.data ? JSON.stringify(r.data).slice(0, 120) : '')))))));
}
