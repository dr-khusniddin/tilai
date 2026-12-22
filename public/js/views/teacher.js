import { api, h, toast, errMsg, navigate, fmtDate, statusBadge, modal, field } from '../core.js';
import { t, L } from '../i18n.js';

const SKILLS = ['listening', 'dialogue', 'explanation', 'reading', 'writing'];
const LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'pending'];

export async function groups(_p, state) {
  const [list, courses, teachers] = await Promise.all([
    api('/groups'), api('/courses'),
    ['admin', 'methodist'].includes(state.me.role) ? api('/users?role=teacher') : Promise.resolve([]),
  ]);
  const canCreate = ['admin', 'methodist'].includes(state.me.role);
  const create = () => {
    const name = h('input');
    const course = h('select', courses.map((c) => h('option', { value: c.id }, L(c.title))));
    const teacher = h('select', h('option', { value: '' }, '—'), teachers.map((u) => h('option', { value: u.id }, u.full_name)));
    const arm = h('select', ['none', 'experimental', 'control'].map((a) => h('option', { value: a }, t('arm_' + a))));
    const stream = h('input', { placeholder: '2026' });
    modal(t('new_group'), h('div', field(t('name'), name), field(t('course'), course), field(t('teacher'), teacher), field(t('research_arm'), arm), field('Stream', stream)), [
      { label: t('cancel') },
      { label: t('save'), primary: true, onclick: async () => {
        try {
          await api('/groups', { method: 'POST', body: { name: name.value, course_id: Number(course.value), teacher_id: teacher.value ? Number(teacher.value) : null, research_arm: arm.value, stream: stream.value } });
          navigate('#/groups');
        } catch (e) { toast(errMsg(e), 'err'); return false; }
      } }]);
  };
  return h('div',
    h('div.row.between', h('h1', t('nav_groups')), canCreate ? h('button.primary', { onclick: create }, '+ ' + t('new_group')) : null),
    list.length ? h('div.grid', list.map((g) => h('a.card.task-card', { href: '#/group/' + g.id },
      h('h3', g.name), h('p.muted', L(g.course_title)),
      h('p', t('students') + ': ', h('b', g.students)),
      h('p.muted.small', (g.teacher_name || '—') + (g.research_arm !== 'none' ? ' · ' + t('arm_' + g.research_arm) : ''))))) : h('div.card.empty', '—'));
}

export async function group([id], state) {
  const groupsList = await api('/groups');
  const g = groupsList.find((x) => String(x.id) === id);
  if (!g) throw Object.assign(new Error('not_found'), { status: 404 });
  const tabs = [['journal', t('journal')], ['students', t('students')], ['publications', t('publications')]];
  const body = h('div');
  const tabBar = h('div.tabs', tabs.map(([k, label]) => h('button.tab', { 'data-k': k, onclick: () => show(k) }, label)));
  async function show(k) {
    tabBar.querySelectorAll('.tab').forEach((b) => b.classList.toggle('on', b.dataset.k === k));
    body.replaceChildren(h('div.loading', t('loading')));
    try {
      body.replaceChildren(k === 'journal' ? await journalTab(g) : k === 'students' ? await studentsTab(g, state) : await publicationsTab(g));
    } catch (e) { body.replaceChildren(h('p.error', errMsg(e))); }
  }
  show('journal');
  return h('div',
    h('a.link', { href: '#/groups' }, '← ' + t('nav_groups')),
    h('h1', g.name, h('small.muted', ' · ' + L(g.course_title))),
    tabBar, body);
}

const MIN_KEY = { not_configured: 'min_not_configured', no_data: 'min_no_data', done: 'min_done', recheck: 'min_recheck' };

async function journalTab(g) {
  const j = await api(`/groups/${g.id}/journal`);
  if (!j.publications.length) return h('div.card.empty', '—');
  return h('div.card.scroll',
    h('table.table.journal',
      h('thead', h('tr', h('th', t('full_name')), j.publications.map((p) => h('th', h('div', L(p.title)), h('small.muted', t('kind_' + p.kind) + ' · ' + fmtDate(p.created_at)))), h('th', t('minimum_title')))),
      h('tbody', j.students.map((s) => h('tr',
        h('td', h('div', s.full_name), h('small.muted', s.code)),
        j.publications.map((p) => {
          const c = s.cells[p.id];
          if (!c) return h('td.muted', '—');
          return h('td.cell',
            c.score != null ? h('div', h('b.big', c.score), ' ', h('span.mark', '«' + c.mark + '»')) : null,
            h('div.small', h('span.level', c.level), c.supports?.length ? h('span.muted', ' · ' + c.supports.map(L).join(', ')) : null),
            c.status !== 'published' ? statusBadge(c.status) : null);
        }),
        h('td', h('span.badge.min-' + s.minimum.status, t(MIN_KEY[s.minimum.status])),
          s.minimum.failed ? h('small.muted', ' ' + s.minimum.failed.join(', ')) : null))))));
}

async function studentsTab(g) {
  const members = (await api(`/groups/${g.id}/members`)).filter((m) => m.role === 'student');
  const editLevels = (m) => {
    const selects = Object.fromEntries(SKILLS.map((s) => [s, h('select', LEVELS.map((l) => h('option', { value: l, selected: m.levels[s]?.level === l }, l === 'pending' ? t('level_pending') : l)))]));
    const note = h('input', { placeholder: 'IELTS / OPT / …' });
    modal(m.full_name + ' · ' + t('set_levels'), h('div', SKILLS.map((s) => field(t('skill_' + s), selects[s])), field(t('comment'), note)), [
      { label: t('cancel') },
      { label: t('save'), primary: true, onclick: async () => {
        try {
          await api('/levels', { method: 'POST', body: { user_id: m.id, note: note.value, levels: Object.fromEntries(Object.entries(selects).map(([k, s]) => [k, s.value])) } });
          toast(t('saved'));
          navigate('#/group/' + g.id);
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
  return h('div.card.scroll',
    h('table.table',
      h('thead', h('tr', h('th', t('full_name')), SKILLS.map((s) => h('th', t('skill_' + s))), h('th', t('consents')), h('th', ''))),
      h('tbody', members.map((m) => h('tr',
        h('td', h('div', m.full_name), h('small.muted', m.code || ''), m.is_minor ? h('span.chip.small', t('minor')) : null),
        SKILLS.map((s) => h('td', m.levels[s] ? h('span.level', m.levels[s].level === 'pending' ? t('level_pending') : m.levels[s].level) : '—')),
        h('td.small', ['participation', 'recording', 'research'].map((k) => h('span', { title: t('consent_' + k), class: 'dot ' + (m.consents?.[k] ? 'on' : '') }))),
        h('td', h('button.small', { onclick: () => editLevels(m) }, t('set_levels')), ' ', h('button.small', { onclick: () => showPotential(m) }, '📈')))))));
}

async function publicationsTab(g) {
  const [topics, pubs] = await Promise.all([api('/topics'), api(`/groups/${g.id}/publications`)]);
  const approved = topics.filter((x) => x.status === 'approved');
  const topicSel = h('select', approved.map((x) => h('option', { value: x.id }, L(x.title) + ' · ' + t('skill_' + x.skill))));
  const kindSel = h('select', ['lesson', 'minimum'].map((k) => h('option', { value: k }, t('kind_' + k))));
  const minLevel = h('select', { hidden: true }, ['A1', 'A2', 'B1', 'B2', 'C1'].map((l) => h('option', { value: l, selected: l === 'A2' }, l)));
  kindSel.onchange = () => { minLevel.hidden = kindSel.value !== 'minimum'; };
  const due = h('input', { type: 'date' });
  const form = h('div.card',
    h('h3', t('publish')),
    h('div.row.wrap', field(t('topic'), topicSel), field(t('kind'), kindSel), field(t('level'), minLevel), field(t('due'), due)),
    h('button.primary', { disabled: !approved.length, onclick: async () => {
      try {
        const r = await api(`/groups/${g.id}/publications`, { method: 'POST', body: { topic_id: Number(topicSel.value), kind: kindSel.value, due_date: due.value || null, minimum_level: minLevel.value } });
        toast(t('publish_done', { n: r.assigned }) + (r.skipped.length ? ' ' + t('skipped', { n: r.skipped.length }) : ''));
        navigate('#/group/' + g.id);
      } catch (e) { toast(errMsg(e), 'err'); }
    } }, t('publish')));
  const members = pubs.length ? (await api(`/groups/${g.id}/members`)).filter((m) => m.role === 'student') : [];
  const list = pubs.map((p) => h('div.card',
    h('h3', L(p.title), h('small.muted', ' · ' + t('kind_' + p.kind) + ' · ' + fmtDate(p.created_at))),
    h('table.table', h('tbody', (p.assignments || []).map((a) => h('tr',
      h('td', a.full_name), h('td', h('span.level', a.level)),
      h('td', h('label.small', t('partner') + ' ',
        h('select', { onchange: async (e) => {
          try { await api(`/assignments/${a.assignment_id}/partner`, { method: 'POST', body: { partner_id: e.target.value || null } }); toast(t('saved')); } catch (err) { toast(errMsg(err), 'err'); }
        } }, h('option', { value: '' }, '—'), members.filter((m) => m.id !== a.student_id).map((m) => h('option', { value: m.id, selected: m.id === a.partner_id }, m.full_name)))))))))));
  return h('div', form, list);
}
