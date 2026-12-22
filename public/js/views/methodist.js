import { api, h, toast, errMsg, navigate, field, linesToArray, pageHead, confirmModal } from '../core.js';
import { icon } from '../icons.js';
import { t, L } from '../i18n.js';

const SKILLS = ['listening', 'dialogue', 'explanation', 'reading', 'writing'];
const LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1'];

export async function topics(_p, state) {
  const [list, courses] = await Promise.all([api('/topics'), api('/courses')]);
  const canEdit = ['admin', 'methodist'].includes(state.me.role);
  return h('div',
    pageHead(t('topics_title'), canEdit ? h('a.button.primary', { href: '#/topic/new' }, icon('plus'), t('new_topic')) : null),
    courses.map((c) => h('div.card',
      h('h3', L(c.title)),
      h('table.table', h('thead', h('tr', h('th', t('topic')), h('th', t('skill')), h('th', t('variants')), h('th', ''))), h('tbody', list.filter((x) => x.course_id === c.id).map((x) => h('tr', { class: 'clickable', onclick: () => navigate('#/topic/' + x.id) },
        h('td', L(x.title)), h('td', t('skill_' + x.skill)),
        h('td', (x.levels || []).sort().map((l) => h('span.level.' + l, l))),
        h('td', h('span.badge.' + (x.status === 'approved' ? 'st-published' : 'st-draft'), t(x.status))))))))));
}

const LG = ['uz', 'ru', 'en'];
const bi = (obj = {}) => Object.fromEntries(LG.map((l) => [l, h('input', { value: obj?.[l] || '' })]));
const biArea = (obj = {}, rows = 3) => Object.fromEntries(LG.map((l) => [l, h('textarea', { rows, value: obj?.[l] || '' })]));
const biVal = (x) => Object.fromEntries(LG.map((l) => [l, x[l].value.trim()]));
const biField = (label, x) => h('div.bi', h('span.label', label), h('div.bi-row', LG.map((l) => h('label', l === 'uz' ? 'oʻzbekcha' : l === 'ru' ? 'русский' : 'English', x[l]))));

export async function topic([id], state) {
  const isNew = id === 'new';
  const [courses, tp] = await Promise.all([api('/courses'), isNew ? Promise.resolve(null) : api('/topics/' + id)]);
  const canEdit = ['admin', 'methodist'].includes(state.me.role);
  const title = bi(tp?.title);
  const course = h('select', { disabled: !isNew }, courses.map((c) => h('option', { value: c.id, selected: tp?.course_id === c.id }, L(c.title))));
  const skill = h('select', SKILLS.map((s) => h('option', { value: s, selected: tp?.skill === s }, t('skill_' + s))));

  // редактор общих действий
  const actionRows = [];
  const actionsWrap = h('div');
  const addAction = (a = {}) => {
    const row = { key: h('input', { value: a.key || '', placeholder: 'key', pattern: '[a-z0-9_]+' }), title: bi(a.title), full: bi(a.full), partial: bi(a.partial), none: bi(a.none) };
    actionRows.push(row);
    actionsWrap.append(h('div.card.soft', field('key', row.key), biField(t('name'), row.title), biField('8', row.full), biField('4', row.partial), biField('0', row.none)));
  };
  (tp?.actions || []).forEach((a) => addAction(a));
  if (isNew) for (let i = 0; i < 5; i++) addAction();

  const saveTopic = async () => {
    const body = {
      course_id: Number(course.value), title: biVal(title), skill: skill.value,
      actions: actionRows.filter((r) => r.key.value.trim()).map((r) => {
        const old = tp?.actions?.find((a) => a.key === r.key.value.trim());
        return { key: r.key.value.trim(), title: biVal(r.title), full: biVal(r.full), partial: biVal(r.partial), none: biVal(r.none), keywords: old?.keywords };
      }),
    };
    try {
      const saved = isNew ? await api('/topics', { method: 'POST', body }) : await api('/topics/' + id, { method: 'PUT', body });
      toast(t('saved'));
      navigate('#/topic/' + saved.id);
    } catch (e) { toast(errMsg(e), 'err'); }
  };

  const head = h('div.card',
    h('a.link', { href: '#/topics' }, '← ' + t('topics_title')),
    h('div.row.between', h('h1', isNew ? t('new_topic') : L(tp.title)),
      tp ? h('span.badge.' + (tp.status === 'approved' ? 'st-published' : 'st-draft'), t(tp.status)) : null),
    biField(t('name'), title), h('div.row.wrap', field(t('course'), course), field(t('skill'), skill)),
    h('details', { open: isNew }, h('summary', t('actions_editor')), actionsWrap, h('button', { onclick: () => addAction() }, '+')),
    canEdit ? h('div.row', h('button.primary', { onclick: saveTopic }, t('save')),
      tp ? h('button', { onclick: async () => {
        try { await api(`/topics/${id}/approve`, { method: 'POST' }); toast(t('approved')); navigate('#/topic/' + id); } catch (e) { toast(errMsg(e), 'err'); }
      } }, t('approve')) : null,
      tp ? h('button.danger', { onclick: async () => {
        const ok = await confirmModal(t('delete_topic'), L(tp.title), { danger: true, confirmLabel: t('delete_forever') });
        if (!ok) return;
        try { await api('/topics/' + id, { method: 'DELETE' }); toast(t('deleted_msg')); navigate('#/topics'); } catch (e) { toast(errMsg(e), 'err'); }
      } }, t('delete_topic')) : null) : null);

  if (isNew) return head;

  // варианты по уровням: набор 1 — основной, набор 2 — для пересдачи
  const variantEditor = (level, set) => {
    const v = tp.variants.find((x) => x.level === level && x.set_no === set) || {};
    const instr = biArea(v.instruction, 2);
    const card = biArea(v.partner_card, 3);
    const linesOf = (arr) => Object.fromEntries(LG.map((l) => [l, (arr || []).map((x) => (typeof x === 'string' ? x : x[l] || '')).join('\n')]));
    const supports = biArea(linesOf(v.supports), 3);
    const facts = biArea(linesOf(v.facts), 3);
    const example = h('input', { value: v.example || '', lang: 'en' });
    const crits = (v.criteria?.length ? v.criteria : ['interaction', 'vocabulary', 'clarity', 'accuracy'].map((key) => ({ key }))).map((c) => ({ key: c.key, title: bi(c.title), descr: biArea(c.descriptor, 2) }));
    return h('details.card.soft', h('summary', h('b', level), ` · set ${set}`, v.id ? '' : h('span.muted', ' — ' + t('draft'))),
      biField(t('instruction'), instr), biField(t('partner_card'), card),
      biField(t('facts_lines'), facts), biField(t('supports_lines'), supports), field(t('example'), example),
      h('h4', t('level_criteria')),
      crits.map((c) => h('div', h('b.small', c.key), biField(t('name'), c.title), biField('4', c.descr))),
      canEdit ? h('button.primary', { onclick: async () => {
        const toBi = (x) => {
          const cols = Object.fromEntries(LG.map((l) => [l, linesToArray(x[l].value)]));
          const n = Math.max(...LG.map((l) => cols[l].length));
          return Array.from({ length: n }, (_, i) => Object.fromEntries(LG.map((l) => [l, cols[l][i] || cols.ru[i] || cols.uz[i] || ''])));
        };
        try {
          await api(`/topics/${id}/variants/${level}/${set}`, { method: 'PUT', body: {
            instruction: biVal(instr), partner_card: biVal(card), facts: toBi(facts), supports: toBi(supports), example: example.value,
            criteria: crits.map((c) => ({ key: c.key, title: biVal(c.title), descriptor: biVal(c.descr) })) } });
          toast(t('saved'));
        } catch (e) { toast(errMsg(e), 'err'); }
      } }, t('save')) : null);
  };

  return h('div', head,
    h('h2', t('variants')),
    [1, 2].map((set) => h('div', LEVELS.map((l) => variantEditor(l, set)))));
}

export async function settings(_p, state) {
  const s = await api('/settings');
  const canEdit = ['admin', 'methodist'].includes(state.me.role);
  const num = (v, step = 1) => h('input', { type: 'number', value: v, step, disabled: !canEdit });
  const f = {
    full: num(s.action_points.full), partial: num(s.action_points.partial), none: num(s.action_points.none),
    mult: num(s.criterion_multiplier, 0.05),
    m5: num(s.mark_thresholds['5']), m4: num(s.mark_thresholds['4']), m3: num(s.mark_thresholds['3']),
    works: num(s.transition_offer.works), minScore: num(s.transition_offer.min_score), trial: num(s.transition_trial_min),
    attempts: num(s.check_attempts), share: num(Math.round(s.double_check_share * 100)), diff: num(s.discrepancy_limit),
    survey: num(s.survey_min_responses), retention: num(s.recording_retention_days),
  };
  const topicsList = await api('/topics');
  const keys = [...new Set((await Promise.all(topicsList.slice(0, 1).map((x) => api('/topics/' + x.id)))).flatMap((x) => x.actions.map((a) => a.key)))];
  const minInputs = Object.fromEntries(keys.map((k) => [k, num(s.minimum_thresholds?.[k] ?? '')]));
  const row = (label, ...inputs) => h('tr', h('td', label), h('td', inputs));
  return h('div',
    pageHead(t('settings_title')),
    h('p.notice', t('settings_note')),
    h('div.card', h('table.table.settings', h('tbody',
      row(t('set_points'), f.full, f.partial, f.none),
      row(t('set_mult'), f.mult),
      row(t('set_marks'), f.m5, f.m4, f.m3),
      row(t('set_transition'), f.works, f.minScore),
      row(t('set_trial'), f.trial),
      row(t('set_attempts'), f.attempts),
      row(t('set_double'), f.share),
      row(t('set_discrepancy'), f.diff),
      row(t('set_survey'), f.survey),
      row(t('set_retention'), f.retention)))),
    h('div.card', h('h3', t('min_thresholds')), h('div.row.wrap', keys.map((k) => field(k, minInputs[k])))),
    canEdit ? h('button.primary', { onclick: async () => {
      const n = (x) => Number(x.value);
      const mins = Object.fromEntries(Object.entries(minInputs).filter(([, i]) => i.value !== '').map(([k, i]) => [k, n(i)]));
      try {
        await api('/settings', { method: 'PUT', body: {
          action_points: { full: n(f.full), partial: n(f.partial), none: n(f.none) }, criterion_multiplier: n(f.mult),
          mark_thresholds: { 5: n(f.m5), 4: n(f.m4), 3: n(f.m3) }, transition_offer: { works: n(f.works), min_score: n(f.minScore) },
          transition_trial_min: n(f.trial), check_attempts: n(f.attempts), double_check_share: n(f.share) / 100, discrepancy_limit: n(f.diff),
          survey_min_responses: n(f.survey), recording_retention_days: n(f.retention),
          minimum_thresholds: Object.keys(mins).length ? mins : null } });
        toast(t('saved'));
      } catch (e) { toast(errMsg(e), 'err'); }
    } }, t('save')) : null);
}
