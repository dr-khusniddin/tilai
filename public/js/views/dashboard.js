import { homeCard } from './placement.js';
import { api, h, pageHead, stat, fmtDate, statusBadge, navigate } from '../core.js';
import { t, L } from '../i18n.js';
import { icon } from '../icons.js';

function scheduleList(rows, showGroup = true) {
  if (!rows.length) return h('p.muted', t('no_lessons_today'));
  return h('ul.list-plain', rows.map((s) => h('li',
    h('span.time-pill', `${s.starts_at}–${s.ends_at}`),
    h('div', { style: { flex: 1 } }, h('b', showGroup ? (s.group_name || s.name) : t('wd_' + s.weekday)), s.room ? h('div.small.muted', t('room') + ': ' + s.room) : null),
    s.weekday && showGroup ? h('span.chip', t('wd_' + s.weekday)) : null)));
}

export async function home(_p, state) {
  const d = await api('/dashboard');
  const first = state.me.full_name.split(' ')[0];
  if (d.role === 'student') {
    const pl = await homeCard();
    return h('div',
      pageHead(t('dash_hello', { name: first })),
      pl,
      h('div.stats',
        stat('tasks', 'orange', d.stats.open_tasks, t('stat_open_tasks'), '#/tasks'),
        stat('book', 'purple', d.stats.all_tasks, t('nav_tasks'), '#/tasks'),
        stat('spark', 'teal', d.stats.practice, t('stat_practice')),
        stat('groups', 'green', d.groups.length, t('my_groups'))),
      h('div.grid-2',
        h('div.card', h('h3', icon('calendar'), ' ', t('my_schedule')),
          d.schedule.length ? scheduleList(d.schedule) : h('p.muted', '—')),
        h('div.card', h('h3', icon('growth'), ' ', t('recent_results')),
          d.recent.length ? h('ul.list-plain', d.recent.map((r) => h('li', { style: { cursor: 'pointer' }, onclick: () => navigate('#/attempt/' + r.id) },
            h('span.level.' + r.level, r.level), h('span', { style: { flex: 1 } }, L(r.title)),
            h('b.big', r.final_score), h('span.mark', '«' + r.final_mark + '»')))) : h('p.muted', '—'))),
      h('div.card', h('h3', t('my_groups')),
        d.groups.length ? h('ul.list-plain', d.groups.map((g) => h('li', h('div.avatar', { style: { background: 'var(--primary)' } }, g.name.slice(0, 2).toUpperCase()),
          h('div', h('b', g.name), h('div.small.muted', [L(g.course_title), g.teacher_name].filter(Boolean).join(' · ')))))) : h('p.muted', '—')));
  }
  if (d.role === 'researcher') return h('div', pageHead(t('dash_hello', { name: first })));
  const s = d.stats;
  const staff = ['admin', 'methodist'].includes(d.role);
  return h('div',
    pageHead(t('dash_hello', { name: first })),
    h('div.stats',
      stat('groups', 'purple', s.groups, t('stat_groups'), '#/groups'),
      stat('users', 'teal', s.students, t('stat_students'), '#/groups'),
      s.pending ? stat('users', 'orange', s.pending, t('pending_list'), d.role === 'admin' ? '#/users?f=pending' : '#/groups') : null,
      stat('review', 'orange', s.to_review, t('stat_to_review'), '#/review'),
      stat('flag', 'pink', s.assigned, t('stat_assigned'), '#/review'),
      stat('tasks', 'green', s.publications, t('stat_publications')),
      staff ? stat('inbox', 'blue', s.disputes, t('stat_disputes'), '#/review') : null,
      staff ? stat('topics', 'purple', s.topics, t('stat_topics'), '#/topics') : null,
      staff && d.role === 'admin' ? stat('users', 'green', s.users, t('stat_users'), '#/users') : null),
    h('div.grid-2',
      h('div.card', h('h3', icon('calendar'), ' ', t('today_lessons')), scheduleList(d.today)),
      h('div.card', h('h3', icon('inbox'), ' ', t('recent_works')),
        d.recent.length ? h('ul.list-plain', d.recent.map((r) => h('li', { style: { cursor: 'pointer' }, onclick: () => navigate('#/review/' + r.id) },
          h('code', r.code), h('span.level.' + r.level, r.level),
          h('div', { style: { flex: 1 } }, L(r.title), h('div.small.muted', r.group_name + ' · ' + fmtDate(r.submitted_at))),
          statusBadge(r.status)))) : h('p.muted', '—'))));
}
