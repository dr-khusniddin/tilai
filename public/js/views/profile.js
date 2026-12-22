// Профиль пользователя и печатный отчёт «Мои данные».
import { api, h, toast, errMsg, field, pageHead, phoneInput, passportInput, fmtDate, fmtNum } from '../core.js';
import { t, L } from '../i18n.js';
import { icon } from '../icons.js';

const SKILLS = ['listening', 'dialogue', 'explanation', 'reading', 'writing'];

export async function profile(_p, state) {
  const me = await api('/auth/me');
  const email = h('input', { type: 'email', value: me.email || '', autocomplete: 'email', maxLength: 120 });
  const phone = phoneInput(me.phone);
  const pass = passportInput(me.passport);
  const cur = h('input', { type: 'password', autocomplete: 'current-password' });
  const nxt = h('input', { type: 'password', autocomplete: 'new-password', minLength: 8 });
  return h('div',
    pageHead(t('profile'), me.role === 'student' ? h('a.button', { href: '#/report' }, icon('book'), t('download_data')) : null),
    h('div.grid-2',
      h('div.card',
        h('div.row', { style: { gap: '1rem', marginBottom: '1rem' } },
          h('div.avatar', { style: { width: '64px', height: '64px', fontSize: '1.4rem' } }, me.full_name.split(' ').slice(0, 2).map((w) => w[0]).join('').toUpperCase()),
          h('div', h('h2', { style: { margin: 0 } }, me.full_name), h('div.muted', t('role_' + me.role) + ' · ', h('code', me.login)),
            me.groups?.length ? h('div.small.muted', me.groups.map((g) => g.name).join(', ')) : null)),
        h('form', { onsubmit: async () => {
          try {
            await api('/auth/profile', { method: 'PATCH', body: { email: email.value, phone: phone.getValue(), passport: pass.getValue() } });
            toast(t('saved'));
          } catch (e) { toast(errMsg(e), 'err'); }
        } },
        field(t('email'), email), field(t('phone'), phone), field(t('passport'), pass, 'AA1234567'),
        h('button.primary', { type: 'submit' }, t('save_changes')))),
      h('div.card',
        h('h3', t('change_password')),
        h('form', { onsubmit: async () => {
          try {
            await api('/auth/password', { method: 'POST', body: { current: cur.value, next: nxt.value } });
            cur.value = ''; nxt.value = '';
            toast(t('saved'));
          } catch (e) { toast(errMsg(e), 'err'); }
        } },
        field(t('password'), cur), field(t('new_password'), nxt, t('password_min8')),
        h('button.primary', { type: 'submit' }, t('save'))))));
}

export async function report() {
  const d = await api('/my/report');
  const csv = () => {
    const rows = [['topic', 'skill', 'level', 'attempt', 'score', 'mark', 'date'],
      ...d.results.map((r) => [L(r.title), t('skill_' + r.skill), r.level, r.attempt_no, r.final_score, r.final_mark, (r.published_at || '').slice(0, 10)])];
    const text = '\uFEFF' + rows.map((r) => r.map((c) => `"${String(c ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
    const a = h('a', { href: URL.createObjectURL(new Blob([text], { type: 'text/csv' })), download: 'tilai-results.csv' });
    document.body.append(a); a.click(); a.remove();
  };
  const row = (k, v) => (v ? h('tr', h('th', k), h('td', v)) : null);
  return h('div.report',
    h('div.row.no-print', { style: { marginBottom: '1rem' } },
      h('a.link', { href: '#/profile' }, '← ' + t('profile')), h('span', { style: { flex: 1 } }),
      h('button', { onclick: csv }, icon('book'), t('csv')),
      h('button.primary', { onclick: () => window.print() }, t('print'))),
    h('div.card',
      h('div.row.between', h('h1', t('my_data')), h('img', { src: '/icons/logo.svg', alt: 'Til AI', width: 44, height: 44 })),
      h('table', h('tbody',
        row(t('full_name'), d.me.full_name), row(t('login_name'), d.me.login), row(t('passport'), d.me.passport),
        row(t('email'), d.me.email), row(t('phone'), d.me.phone), row(t('groups_title'), d.me.groups),
        row(t('generated'), fmtDate(d.generated_at)))),
      h('h3', t('my_levels')),
      h('table', h('thead', h('tr', SKILLS.map((s) => h('th', t('skill_' + s))))),
        h('tbody', h('tr', SKILLS.map((s) => h('td', d.levels[s] ? (d.levels[s].level === 'pending' ? t('level_pending') : d.levels[s].level) : '—'))))),
      h('h3', t('results')),
      d.results.length ? h('table',
        h('thead', h('tr', h('th', t('topic')), h('th', t('level')), h('th', t('score')), h('th', t('mark')), h('th', t('due')))),
        h('tbody', d.results.map((r) => h('tr', h('td', L(r.title) + ' · ' + t('skill_' + r.skill)), h('td', r.level), h('td.num', fmtNum(r.final_score)), h('td.num', r.final_mark), h('td', fmtDate(r.published_at))))))
        : h('p.muted', '—'),
      d.potential.length ? [h('h3', t('potential_title')), h('table',
        h('thead', h('tr', h('th', t('skill')), h('th', t('within_level')), h('th', t('readiness_next')), h('th', t('growth')))),
        h('tbody', d.potential.map((p) => h('tr', h('td', t('skill_' + p.skill) + ' · ' + p.level), h('td.num', fmtNum(p.last_score)),
          h('td.num', p.readiness_next != null ? p.readiness_next + '%' : '—'), h('td.num', p.growth_per_work != null ? p.growth_per_work.toFixed(1) : '—')))))] : null));
}
