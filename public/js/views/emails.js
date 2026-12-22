// Письма студентам: история и окно отправки.
import { api, h, toast, errMsg, modal, field, pageHead, dataTable, fmtDate, fmtNum } from '../core.js';
import { t } from '../i18n.js';
import { icon } from '../icons.js';

/** to: { group_id } или { user_ids, names } */
export async function composeEmail(to, groups = null) {
  const st = await api('/emails/status').catch(() => ({ enabled: false }));
  const subject = h('input', { maxLength: 200 });
  const body = h('textarea', { rows: 8, maxLength: 10000 });
  let groupSel = null;
  if (!to && groups) groupSel = h('select', groups.map((g) => h('option', { value: g.id }, g.name)));
  modal(t('compose'), h('div',
    st.enabled ? null : h('p.notice', t('mail_off')),
    to?.names ? field(t('recipients'), h('div', to.names.map((n) => h('span.chip', { style: { margin: '0 .25rem .25rem 0' } }, n)))) : null,
    to?.group_name ? field(t('recipients'), h('span.chip', t('to_group') + ': ' + to.group_name)) : null,
    groupSel ? field(t('to_group'), groupSel) : null,
    field(t('subject'), subject), field(t('message'), body, t('name_hint', { name: '{name}' }))), [
    { label: t('cancel') },
    { label: t('write_email'), primary: true, onclick: async () => {
      try {
        const target = groupSel ? { group_id: Number(groupSel.value) } : to.group_id ? { group_id: to.group_id } : { user_ids: to.user_ids };
        const r = await api('/emails', { method: 'POST', body: { to: target, subject: subject.value, body: body.value } });
        toast(t('sent_result', { s: r.sent, k: r.skipped, f: r.failed }), r.failed ? 'err' : 'ok');
      } catch (e) { toast(errMsg(e), 'err'); return false; }
    } }]);
}

export async function page() {
  const [list, groups, st] = await Promise.all([api('/emails'), api('/groups'), api('/emails/status')]);
  return h('div',
    pageHead(t('emails_title'), h('button.primary', { onclick: () => composeEmail(null, groups) }, icon('plus'), t('compose'))),
    st.enabled ? null : h('p.notice', t('mail_off')),
    h('div.card', dataTable({
      rows: list,
      columns: [
        { title: t('subject'), render: (e) => h('b', e.subject), text: (e) => e.subject },
        { title: t('sender'), render: (e) => e.sender || '—', text: (e) => e.sender || '' },
        { title: t('recipients'), render: (e) => fmtNum(e.recipients) },
        { title: '', render: (e) => h('span.small', h('span.status-pill.status-active', '✓ ' + e.sent), ' ', e.skipped ? h('span.status-pill.status-pending', '∅ ' + e.skipped) : null, ' ', e.failed ? h('span.status-pill.status-banned', '✕ ' + e.failed) : null) },
        { title: t('due'), render: (e) => fmtDate(e.created_at) },
      ],
    })));
}
