import { placementChip, placementDetails } from './placement.js';
import { api, h, toast, errMsg, navigate, fmtDate, statusBadge, modal, field, pageHead, dataTable, iconBtn, confirmModal, fmtNum } from '../core.js';
import { composeEmail } from './emails.js';
import { t, L } from '../i18n.js';
import { icon } from '../icons.js';

const SKILLS = ['listening', 'dialogue', 'explanation', 'reading', 'writing'];
const LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'pending'];
const MIN_KEY = { not_configured: 'min_not_configured', no_data: 'min_no_data', done: 'min_done', recheck: 'min_recheck' };

function groupForm(courses, teachers, g = {}) {
  const f = {
    name: h('input', { value: g.name || '' }),
    course: h('select', { disabled: !!g.id }, courses.map((c) => h('option', { value: c.id, selected: g.course_id === c.id }, L(c.title)))),
    teacher: h('select', h('option', { value: '' }, '—'), teachers.map((u) => h('option', { value: u.id, selected: g.teacher_id === u.id }, u.full_name))),
    subject: h('input', { value: g.subject || '' }),
    starts: h('input', { type: 'date', value: g.starts_on?.slice(0, 10) || '' }),
    ends: h('input', { type: 'date', value: g.ends_on?.slice(0, 10) || '' }),
    arm: h('select', ['none', 'experimental', 'control'].map((a) => h('option', { value: a, selected: g.research_arm === a }, t('arm_' + a)))),
    stream: h('input', { value: g.stream || '' }),
  };
  const body = h('div', field(t('name'), f.name), field(t('course'), f.course), field(t('teacher'), f.teacher), field(t('subject'), f.subject),
    h('div.row.wrap', field(t('period') + ' · 1', f.starts), field(t('period') + ' · 2', f.ends)),
    h('div.row.wrap', field(t('research_arm'), f.arm), field('Stream', f.stream)));
  const value = () => ({ name: f.name.value, course_id: Number(f.course.value), teacher_id: f.teacher.value ? Number(f.teacher.value) : null,
    subject: f.subject.value || null, starts_on: f.starts.value || null, ends_on: f.ends.value || null, research_arm: f.arm.value, stream: f.stream.value || null });
  return { body, value };
}

export async function groups(_p, state) {
  const canCreate = ['admin', 'methodist'].includes(state.me.role);
  const [list, courses, teachers] = await Promise.all([
    api('/groups'), api('/courses'), canCreate ? api('/users?role=teacher') : Promise.resolve([]),
  ]);
  const create = () => {
    const form = groupForm(courses, teachers);
    modal(t('new_group'), form.body, [{ label: t('cancel') }, { label: t('save'), primary: true, onclick: async () => {
      try { const g = await api('/groups', { method: 'POST', body: form.value() }); navigate('#/group/' + g.id); } catch (e) { toast(errMsg(e), 'err'); return false; }
    } }]);
  };
  return h('div',
    pageHead(t('nav_groups'), canCreate ? h('button.primary.round', { title: t('new_group'), onclick: create }, icon('plus')) : null),
    h('div.card', dataTable({
      rows: list,
      onRow: (g) => navigate('#/group/' + g.id),
      columns: [
        { title: t('name'), render: (g) => h('b', g.name), text: (g) => g.name },
        { title: t('course'), render: (g) => L(g.course_title), text: (g) => L(g.course_title) },
        { title: t('teacher'), render: (g) => g.teacher_name || '—', text: (g) => g.teacher_name || '' },
        { title: t('students'), render: (g) => h('span', h('span.chip', fmtNum(g.students)), g.pending ? h('span.status-pill.status-pending', { style: { marginLeft: '.35rem' } }, '+' + g.pending) : null) },
        { title: t('research_arm'), render: (g) => g.research_arm !== 'none' ? h('span.chip.' + (g.research_arm === 'experimental' ? 'orange' : 'teal'), t('arm_' + g.research_arm)) : '—' },
        { title: t('invite_code'), render: (g) => g.invite_code ? h('code', g.invite_code) : '—', text: (g) => g.invite_code || '' },
      ],
    })));
}

function groupCard(g, state, refresh) {
  const link = `${location.origin}/#/register/${g.invite_code}`;
  const canEdit = ['admin', 'methodist'].includes(state.me.role);
  const row = (k, v) => v ? h('div.gc-row', h('span', k), h('b', v)) : null;
  return h('div.group-card',
    h('div.gc-ava', g.name.slice(0, 2).toUpperCase()),
    h('h2', g.name),
    h('div.gc-chip', h('span.chip', { style: { background: g.invite_open ? 'var(--c-green)' : 'rgba(255,255,255,.25)', color: '#fff' } }, g.invite_open ? t('invite_open') : t('invite_closed'))),
    row(t('course'), L(g.course_title)), row(t('subject'), g.subject), row(t('teacher'), g.teacher_name), row(t('students'), fmtNum(g.students)),
    row(t('period'), g.starts_on ? `${fmtDate(g.starts_on)} – ${fmtDate(g.ends_on)}` : null),
    row(t('research_arm'), g.research_arm !== 'none' ? t('arm_' + g.research_arm) : null),
    h('div.invite-box',
      h('div.small', { style: { opacity: .8 } }, t('invite_code')),
      h('div.invite-code', g.invite_code || '—'),
      h('div.row', { style: { marginTop: '.5rem' } },
        h('button.small', { onclick: async () => { try { await navigator.clipboard.writeText(link); toast(t('copied')); } catch (_) { modal(t('invite_link'), h('code', link)); } } }, icon('copy'), t('invite_link')),
        h('button.small', { onclick: async () => { await api(`/groups/${g.id}/invite`, { method: 'POST', body: { open: !g.invite_open } }); refresh(); } }, g.invite_open ? t('invite_close_btn') : t('invite_open_btn')),
        h('button.small', { onclick: async () => { await api(`/groups/${g.id}/invite`, { method: 'POST', body: { regenerate: true } }); refresh(); } }, t('regenerate')))),
    h('div.row', { style: { marginTop: '.8rem' } },
      h('button.small', { style: { background: 'rgba(255,255,255,.18)', color: '#fff', border: 'none' }, onclick: () => composeEmail({ group_id: g.id, group_name: g.name }) }, icon('inbox'), t('write_email')),
      state.me.role === 'admin' ? h('button.small', { style: { background: 'rgba(255,255,255,.18)', color: '#fff', border: 'none' }, onclick: async () => {
        const ok = await confirmModal(t('delete_group'), t('delete_user_text'), { danger: true, confirmLabel: t('delete_forever'), typeToConfirm: g.name });
        if (!ok) return;
        try { await api('/groups/' + g.id, { method: 'DELETE', body: { confirm: ok } }); toast(t('deleted_msg')); navigate('#/groups'); } catch (e) { toast(errMsg(e), 'err'); }
      } }, icon('trash'), t('delete_group')) : null),
    canEdit ? h('button.small', { style: { marginTop: '.5rem', background: 'rgba(255,255,255,.18)', color: '#fff', border: 'none' }, onclick: async () => {
      const [courses, teachers] = await Promise.all([api('/courses'), api('/users?role=teacher')]);
      const form = groupForm(courses, teachers, g);
      modal(g.name, form.body, [{ label: t('cancel') }, { label: t('save'), primary: true, onclick: async () => {
        try { await api('/groups/' + g.id, { method: 'PATCH', body: form.value() }); refresh(); } catch (e) { toast(errMsg(e), 'err'); return false; }
      } }]);
    } }, icon('edit'), t('edit')) : null);
}

export async function group([id], state) {
  const load = async () => (await api('/groups')).find((x) => String(x.id) === id);
  const g = await load();
  if (!g) throw Object.assign(new Error('not_found'), { status: 404 });
  const tabs = [['journal', t('journal')], ['students', t('students')], ['publications', t('publications')], ['schedule', t('schedule')], ['attendance', t('attendance')]];
  const body = h('div');
  const tabBar = h('div.tabs', tabs.map(([k, label]) => h('button.tab', { 'data-k': k, onclick: () => { show(k); } }, label)));
  let current = 'journal';
  async function show(k) {
    current = k;
    tabBar.querySelectorAll('.tab').forEach((b) => b.classList.toggle('on', b.dataset.k === k));
    body.replaceChildren(h('div.loading', t('loading')));
    try {
      const fn = { journal: journalTab, students: studentsTab, publications: publicationsTab, schedule: scheduleTab, attendance: attendanceTab }[k];
      body.replaceChildren(await fn(g, () => show(current), state));
    } catch (e) { body.replaceChildren(h('div.card', h('p.error', errMsg(e)))); }
  }
  const cardSlot = h('div', groupCard(g, state, async () => { cardSlot.replaceChildren(groupCard(await load(), state, () => navigate('#/group/' + id))); }));
  show('journal');
  return h('div',
    h('a.link', { href: '#/groups' }, '← ' + t('nav_groups')),
    h('div.group-layout', cardSlot, h('div', tabBar, body)));
}

async function journalTab(g) {
  const j = await api(`/groups/${g.id}/journal`);
  if (!j.publications.length) return h('div.card.empty', t('no_tasks'));
  return h('div.card.scroll',
    h('table.table.journal',
      h('thead', h('tr', h('th', t('full_name')), j.publications.map((p) => h('th', h('div', L(p.title)), h('small', { style: { opacity: .8, textTransform: 'none' } }, t('kind_' + p.kind) + ' · ' + fmtDate(p.created_at)))), h('th', t('minimum_title')))),
      h('tbody', j.students.map((s) => h('tr',
        h('td', h('b', s.full_name), h('div.small.muted', s.code)),
        j.publications.map((p) => {
          const c = s.cells[p.id];
          if (!c) return h('td.muted', '—');
          return h('td.cell', c.attempt_id ? { class: 'clickable', title: t('see_details'), onclick: () => navigate('#/review/' + c.attempt_id) } : {},
            c.score != null ? h('div', h('b.big', c.score), ' ', h('span.mark', '«' + c.mark + '»')) : null,
            h('div.small', h('span.level.' + c.level, c.level), c.supports?.length ? h('span.muted', ' ' + c.supports.map(L).join(', ')) : null),
            c.status !== 'published' ? statusBadge(c.status) : null);
        }),
        h('td', h('span.badge.min-' + s.minimum.status, t(MIN_KEY[s.minimum.status])),
          s.minimum.failed ? h('div.small.muted', s.minimum.failed.join(', ')) : null))))));
}

async function studentsTab(g, refresh) {
  const all = (await api(`/groups/${g.id}/members`)).filter((m) => m.role === 'student');
  const pending = all.filter((m) => m.status === 'pending');
  const members = all.filter((m) => m.status === 'active');
  const selected = new Set();
  const act = async (path, msg) => { try { await api(path, { method: 'POST' }); toast(t(msg)); refresh(); } catch (e) { toast(errMsg(e), 'err'); } };
  const pendingCard = pending.length ? h('div.card', { style: { borderColor: 'var(--c-orange)' } },
    h('h3', t('pending_list'), ' ', h('span.status-pill.status-pending', String(pending.length))),
    h('ul.list-plain', pending.map((m) => h('li',
      h('div', { style: { flex: 1 } }, h('b', m.full_name), h('div.small.muted', [m.email, fmtDate(m.created_at)].filter(Boolean).join(' · ')), m.is_minor ? h('span.chip', t('minor')) : null),
      placementChip(m.placement, () => showPlacement(m, refresh)),
      h('button.small.green', { onclick: () => approve(m) }, icon('review'), t('approve_user')),
      h('button.small', { onclick: async () => {
        const ok = await confirmModal(t('reject_user'), m.full_name, { danger: true, confirmLabel: t('reject_user') });
        if (ok) await act(`/users/${m.id}/reject`, 'rejected_msg');
      } }, t('reject_user')))))) : null;
  const approve = (m) => {
    if (m.placement?.status !== 'done') return act(`/users/${m.id}/approve`, 'approved_msg');
    const box = h('input', { type: 'checkbox', checked: true });
    modal(t('approve_user') + ' · ' + m.full_name, h('div',
      h('p', t('pl_result_level', { level: m.placement.overall })),
      h('label.row', box, h('span', t('pl_approve_with')))), [
      { label: t('cancel') },
      { label: t('approve_user'), primary: true, onclick: async () => {
        try { await api(`/users/${m.id}/approve`, { method: 'POST', body: { apply_levels: box.checked } }); toast(t('approved_msg')); refresh(); } catch (e) { toast(errMsg(e), 'err'); return false; }
      } }]);
  };
  const emailBtn = h('button', { onclick: () => {
    const ids = [...selected];
    if (!ids.length) return composeEmail({ group_id: g.id, group_name: g.name });
    composeEmail({ user_ids: ids, names: members.filter((m) => selected.has(m.id)).map((m) => m.full_name) });
  } }, icon('inbox'), t('write_email'));
  const editLevels = (m) => {
    const selects = Object.fromEntries(SKILLS.map((s) => [s, h('select', LEVELS.map((l) => h('option', { value: l, selected: m.levels[s]?.level === l }, l === 'pending' ? t('level_pending') : l)))]));
    const note = h('input', { placeholder: 'IELTS / OPT / …' });
    modal(m.full_name + ' · ' + t('set_levels'), h('div', SKILLS.map((s) => field(t('skill_' + s), selects[s])), field(t('comment'), note)), [
      { label: t('cancel') },
      { label: t('save'), primary: true, onclick: async () => {
        try {
          await api('/levels', { method: 'POST', body: { user_id: m.id, note: note.value, levels: Object.fromEntries(Object.entries(selects).map(([k, s]) => [k, s.value])) } });
          toast(t('saved'));
          refresh();
        } catch (e) { toast(errMsg(e), 'err'); return false; }
      } }]);
  };
  const showPotential = async (m) => {
    const p = await api(`/students/${m.id}/potential`);
    modal(m.full_name, p.length ? h('div', p.map((x) => h('div.potential',
      h('h4', t('skill_' + x.skill) + ' · ' + x.level + ` · ${x.works} ${t('works')}`),
      h('div.metrics',
        h('div.metric', h('span.muted.small', t('within_level')), h('b', x.last_score ?? '—')),
        h('div.metric', h('span.muted.small', t('readiness_next')), h('b', x.readiness_next != null ? x.readiness_next + '%' : '—')),
        h('div.metric', h('span.muted.small', t('growth')), h('b', x.growth_per_work != null ? x.growth_per_work.toFixed(1) : '—')))))) : h('p.muted', '—'));
  };
  return h('div', pendingCard, h('div.card', h('div.row.between', { style: { marginBottom: '.5rem' } }, h('span.muted.small', t('to_selected') + ' / ' + t('to_group')), emailBtn), dataTable({
    rows: members,
    empty: t('invite_link') + ': ' + `${location.origin}/#/register/${g.invite_code}`,
    columns: [
      { title: '', render: (m) => h('input', { type: 'checkbox', onclick: (e) => e.stopPropagation(), onchange: (e) => { if (e.target.checked) selected.add(m.id); else selected.delete(m.id); } }) },
      { title: t('full_name'), render: (m) => h('div', h('b', m.full_name), h('div.small.muted', m.code || ''), m.is_minor ? h('span.chip', t('minor')) : null), text: (m) => m.full_name + ' ' + (m.code || '') },
      ...SKILLS.map((s) => ({ title: t('skill_' + s), render: (m) => m.levels[s] ? (m.levels[s].level === 'pending' ? h('span.badge', t('level_pending')) : h('span.level.' + m.levels[s].level, m.levels[s].level)) : '—' })),
      { title: t('pl_short'), render: (m) => placementChip(m.placement, () => showPlacement(m, refresh)) },
      { title: t('consents'), render: (m) => h('span', ['participation', 'recording', 'research'].map((k) => h('span', { title: t('consent_' + k), class: 'dot ' + (m.consents?.[k] ? 'on' : '') }))) },
      { title: '', cls: 'actions', render: (m) => h('span', iconBtn('edit', 'green', t('set_levels'), () => editLevels(m)), iconBtn('growth', 'teal', t('potential_title'), () => showPotential(m)), iconBtn('inbox', 'purple', t('write_email'), () => composeEmail({ user_ids: [m.id], names: [m.full_name] }))) },
    ],
  })));
}

async function publicationsTab(g, refresh, state) {
  const [topics, pubs] = await Promise.all([api('/topics'), api(`/groups/${g.id}/publications`)]);
  const approved = topics.filter((x) => x.status === 'approved' && x.course_id === g.course_id);
  const topicSel = h('select', approved.map((x) => h('option', { value: x.id }, L(x.title) + ' · ' + t('skill_' + x.skill))));
  const kindSel = h('select', ['lesson', 'minimum'].map((k) => h('option', { value: k }, t('kind_' + k))));
  const minLevel = h('select', { disabled: true }, ['A1', 'A2', 'B1', 'B2', 'C1'].map((l) => h('option', { value: l, selected: l === 'A2' }, l)));
  kindSel.onchange = () => { minLevel.disabled = kindSel.value !== 'minimum'; };
  const due = h('input', { type: 'date' });
  const form = h('div.card',
    h('h3', icon('plus'), ' ', t('publish')),
    h('div.row.wrap', field(t('topic'), topicSel), field(t('kind'), kindSel), field(t('level') + ' (' + t('kind_minimum') + ')', minLevel), field(t('due'), due)),
    h('button.primary', { disabled: !approved.length, onclick: async () => {
      try {
        const r = await api(`/groups/${g.id}/publications`, { method: 'POST', body: { topic_id: Number(topicSel.value), kind: kindSel.value, due_date: due.value || null, minimum_level: minLevel.value } });
        toast(t('publish_done', { n: r.assigned }) + (r.skipped.length ? ' ' + t('skipped', { n: r.skipped.length }) : ''));
        navigate('#/group/' + g.id);
      } catch (e) { toast(errMsg(e), 'err'); }
    } }, t('publish')));
  const members = pubs.length ? (await api(`/groups/${g.id}/members`)).filter((m) => m.role === 'student') : [];
  const list = pubs.map((p) => h('div.card',
    h('div.row.between', h('h3', { style: { margin: 0 } }, L(p.title)), h('div.row', h('span.chip', t('kind_' + p.kind) + ' · ' + fmtDate(p.created_at)),
      ['admin', 'methodist'].includes(state?.me?.role) ? iconBtn('trash', 'red', t('delete_publication'), async () => {
        const ok = await confirmModal(t('delete_publication'), t('delete_user_text'), { danger: true, confirmLabel: t('delete_forever') });
        if (!ok) return;
        try { await api('/publications/' + p.id, { method: 'DELETE' }); toast(t('deleted_msg')); refresh(); } catch (e) { toast(errMsg(e), 'err'); }
      }) : null)),
    h('div.scroll', { style: { marginTop: '.6rem' } }, h('table.table',
      h('thead', h('tr', h('th', t('full_name')), h('th', t('level')), h('th', t('partner')))),
      h('tbody', (p.assignments || []).map((a) => h('tr',
        h('td', a.full_name), h('td', h('span.level.' + a.level, a.level)),
        h('td', h('select', { style: { maxWidth: '240px' }, onchange: async (e) => {
          try { await api(`/assignments/${a.assignment_id}/partner`, { method: 'POST', body: { partner_id: e.target.value || null } }); toast(t('saved')); } catch (err) { toast(errMsg(err), 'err'); }
        } }, h('option', { value: '' }, '—'), members.filter((m) => m.id !== a.student_id).map((m) => h('option', { value: m.id, selected: m.id === a.partner_id }, m.full_name)))))))))));
  return h('div', form, list);
}

async function scheduleTab(g, refresh) {
  const rows = await api(`/groups/${g.id}/schedule`);
  const wd = h('select', [1, 2, 3, 4, 5, 6, 7].map((d) => h('option', { value: d }, t('wd_' + d))));
  const from = h('input', { type: 'time', value: '14:00' });
  const to = h('input', { type: 'time', value: '15:20' });
  const room = h('input', { placeholder: '204' });
  return h('div',
    h('div.card', h('h3', icon('plus'), ' ', t('add_lesson')),
      h('div.row.wrap', field(t('weekday'), wd), field(t('time_from'), from), field(t('time_to'), to), field(t('room'), room)),
      h('button.primary', { onclick: async () => {
        try { await api(`/groups/${g.id}/schedule`, { method: 'POST', body: { weekday: Number(wd.value), starts_at: from.value, ends_at: to.value, room: room.value } }); refresh(); } catch (e) { toast(errMsg(e), 'err'); }
      } }, t('save'))),
    h('div.card', h('table.table',
      h('thead', h('tr', h('th', t('weekday')), h('th', t('time_from')), h('th', t('time_to')), h('th', t('room')), h('th', ''))),
      h('tbody', rows.length ? rows.map((r) => h('tr', h('td', h('b', t('wd_' + r.weekday))), h('td', r.starts_at), h('td', r.ends_at), h('td', r.room || '—'),
        h('td.actions', iconBtn('trash', 'red', t('delete'), async () => { await api(`/groups/${g.id}/schedule/${r.id}`, { method: 'DELETE' }); refresh(); }))))
        : h('tr', h('td', { colSpan: 5, class: 'muted' }, '—'))))));
}

const ATT = ['present', 'absent', 'late', 'excused'];
const ATT_SIGN = { present: '✓', absent: '✕', late: '◷', excused: '○' };

async function attendanceTab(g, refresh, monthArg) {
  const now = new Date();
  const month = monthArg || `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const d = await api(`/groups/${g.id}/attendance?month=${month}`);
  const marks = {};
  for (const m of d.marks) marks[`${m.user_id}:${m.day}`] = m.status;
  const monthIn = h('input', { type: 'month', value: d.month, style: { width: 'auto' } });
  const wrap = h('div');
  monthIn.onchange = async () => wrap.replaceWith(await attendanceTab(g, refresh, monthIn.value));
  const cell = (uid, day) => {
    const key = `${uid}:${day}`;
    const td = h('td.a-cell', { title: day });
    const paint = () => { const s = marks[key]; td.className = 'a-cell ' + (s ? 'a-' + s : ''); td.textContent = s ? ATT_SIGN[s] : '·'; td.title = s ? t('att_' + s) : day; };
    td.onclick = async () => {
      const cur = marks[key];
      const next = cur ? ATT[ATT.indexOf(cur) + 1] || null : 'present';
      try {
        await api(`/groups/${g.id}/attendance`, { method: 'PUT', body: { day, marks: { [uid]: next } } });
        if (next) marks[key] = next; else delete marks[key];
        paint();
      } catch (e) { toast(errMsg(e), 'err'); }
    };
    paint();
    return td;
  };
  wrap.append(
    h('div.card',
      h('div.row.between', h('div.row', field(t('month'), monthIn)),
        h('div.row.small', ATT.map((s) => h('span', h('b.a-' + s, ATT_SIGN[s]), ' ' + t('att_' + s))))),
      h('p.hint', t('att_hint')),
      !d.days.length ? h('p.notice', t('no_lessons')) : h('div.scroll', h('table.table.att',
        h('thead', h('tr', h('th', t('full_name')), d.days.map((day) => h('th.day', day.slice(8))))),
        h('tbody', d.students.map((s) => h('tr', h('td', h('b', s.full_name)), d.days.map((day) => cell(s.id, day)))))))));
  return wrap;
}

// Подробности диагностики студента: итог по частям, текст, кнопки «поставить уровни» и «пересдача»
async function showPlacement(m, refresh) {
  const d = await api(`/users/${m.id}/placement`);
  const actions = [{ label: t('close') }];
  if (d?.status === 'done') {
    actions.unshift({ label: t('pl_retake'), onclick: async () => {
      try { await api(`/users/${m.id}/placement/retake`, { method: 'POST' }); toast(t('pl_retake_done')); refresh(); } catch (e) { toast(errMsg(e), 'err'); return false; }
    } });
    if (m.status === 'active') actions.unshift({ label: t('pl_apply'), primary: true, onclick: async () => {
      try { await api(`/users/${m.id}/placement/apply`, { method: 'POST' }); toast(t('pl_apply_done')); refresh(); } catch (e) { toast(errMsg(e), 'err'); return false; }
    } });
  }
  modal(m.full_name + ' · ' + t('pl_short'), placementDetails(d), actions);
}
