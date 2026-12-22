import { api, h, toast, errMsg, navigate, fmtDate, statusBadge, pageHead, dataTable } from '../core.js';
import { t, L } from '../i18n.js';

export async function queue() {
  const list = await api('/reviews/queue');
  return h('div',
    pageHead(t('nav_review')),
    h('div.card', dataTable({
      rows: list,
      empty: t('queue_empty'),
      onRow: (r) => navigate('#/review/' + r.id),
      columns: [
        { title: t('code'), render: (r) => h('div', h('code', r.code || '—'), h('div.small.muted', r.group_name)), text: (r) => (r.code || '') + ' ' + r.group_name },
        { title: t('topic'), render: (r) => h('span', L(r.title), r.pub_kind === 'minimum' ? h('span.chip', { style: { marginLeft: '.4rem' } }, t('kind_minimum')) : null), text: (r) => L(r.title) },
        { title: t('level'), render: (r) => h('span.level.' + r.level, r.level), text: (r) => r.level },
        { title: '', render: (r) => r.queue_kind ? h('span.chip.orange', t('queue_' + r.queue_kind)) : statusBadge(r.status) },
        { title: t('due'), render: (r) => fmtDate(r.submitted_at) },
      ],
    })));
}

export async function attempt([id], appState) {
  const d = await api(`/attempts/${id}/review`);
  const s = d.scale;
  const pts = [s.action_points.full, s.action_points.partial, s.action_points.none];
  const ai = d.ai;
  const state = { actions: {}, criteria: {}, comments: {}, notObserved: new Set() };
  // предзаполнение: решение по спору/пересмотру — из последней оценки, иначе из предложения ИИ
  const last = d.reviews.length ? d.reviews[d.reviews.length - 1] : null;
  for (const a of d.topic.actions) {
    const v = last?.actions?.[a.key]?.points ?? ai?.actions?.[a.key]?.points;
    if (v != null) state.actions[a.key] = v;
  }
  for (const c of d.variant.criteria) {
    const v = last?.criteria?.[c.key]?.score ?? ai?.criteria?.[c.key]?.score;
    if (v != null) state.criteria[c.key] = v;
  }

  const totalEl = h('b.big');
  const recompute = () => {
    const a = Object.values(state.actions).reduce((x, y) => x + Number(y), 0);
    const c = Object.values(state.criteria).reduce((x, y) => x + Number(y), 0);
    const tot = d.pub_kind === 'minimum' ? a : a + s.criterion_multiplier * c;
    totalEl.textContent = state.notObserved.size ? '—' : (Math.round(tot * 100) / 100).toString();
  };

  const commentBox = (key, needed) => {
    const inp = h('input.comment', { placeholder: t('comment'), value: state.comments[key] || '', oninput: (e) => { state.comments[key] = e.target.value; } });
    inp.hidden = !needed();
    return inp;
  };

  const itemRow = (key, title, descr, options, kind, aiItem) => {
    const cur = kind === 'action' ? state.actions : state.criteria;
    const max = options[0] ?? 4;
    let comment;
    const needed = () => cur[key] !== undefined && Number(cur[key]) < (kind === 'action' ? s.action_points.full : s.criterion_max);
    const btns = h('div.seg', options.map((v) => h('button', { type: 'button', class: Number(cur[key]) === v ? 'on' : '', onclick: (e) => {
      cur[key] = v;
      e.target.parentNode.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b === e.target));
      comment.hidden = !needed();
      recompute();
    } }, String(v))));
    comment = commentBox(key, needed);
    if (aiItem?.evidence && !state.comments[key]) { comment.value = '"' + aiItem.evidence + '"'; state.comments[key] = comment.value; }
    const no = h('input', { type: 'checkbox', onchange: (e) => { e.target.checked ? state.notObserved.add(key) : state.notObserved.delete(key); btns.classList.toggle('disabled', e.target.checked); recompute(); } });
    return h('div.item',
      h('div.item-head', h('b', L(title)), h('label.check.small', no, t('not_observed'))),
      descr ? h('p.small.muted', descr) : null,
      btns,
      aiItem ? h('div.ai-line', h('span.chip.ai', 'AI ' + (kind === 'action' ? aiItem.points : aiItem.score) + '/' + max),
        aiItem.evidence ? h('q', aiItem.evidence) : null, h('span.small.muted', ' ' + aiItem.reason)) : null,
      comment);
  };

  const actionsBox = h('div', d.topic.actions.map((a) => itemRow(a.key, a.title,
    `${s.action_points.full}: ${L(a.full)} · ${s.action_points.partial}: ${L(a.partial)} · ${s.action_points.none}: ${L(a.none)}`,
    pts, 'action', ai?.actions?.[a.key])));
  const critBox = h('div', d.variant.criteria.map((c) => itemRow(c.key, c.title, L(c.descriptor), [4, 3, 2, 1, 0], 'criterion', ai?.criteria?.[c.key])));

  const fbSuccess = h('textarea', { rows: 2, value: ai?.feedback?.success || '' });
  const fbNext = h('textarea', { rows: 2, value: ai?.feedback?.next_step || '' });
  const justification = h('textarea', { rows: 2, placeholder: t('justification') });
  const regrade = d.status === 'published' && ['admin', 'methodist'].includes(appState?.me?.role);
  const needsJustification = d.status === 'under_review' || regrade;

  // расшифровка
  const tr = h('textarea', { rows: 8, value: d.transcript || '', lang: 'en' });
  const transcriptCard = h('div.card',
    h('h3', t('transcript'), d.transcript_source ? h('small.muted', ' · ' + d.transcript_source) : null),
    d.has_audio ? h('audio', { controls: true, src: `/api/attempts/${id}/audio`, preload: 'none' }) : null,
    !d.transcript ? h('p.notice', t('transcript_missing')) : null,
    tr,
    h('div.row',
      h('button', { onclick: async () => { try { await api(`/attempts/${id}/transcript`, { method: 'PUT', body: { transcript: tr.value } }); toast(t('saved')); } catch (e) { toast(errMsg(e), 'err'); } } }, t('save_transcript')),
      d.ai_enabled && d.pub_kind !== 'minimum' ? h('button', { onclick: async (e) => {
        e.target.disabled = true;
        try { await api(`/attempts/${id}/ai`, { method: 'POST' }); navigate('#/review/' + id); } catch (err) { toast(errMsg(err), 'err'); e.target.disabled = false; }
      } }, t('ai_run')) : null),
    d.meta?.duration_ms ? h('p.small.muted', `⏱ ${Math.round(d.meta.duration_ms / 1000)} s · hints: ${d.meta.hints_opened ?? 0}`) : null);

  const contextCard = h('div.card.soft',
    h('div.row', h('span.chip', d.code), h('span.level', d.level), d.attempt_no ? h('span.chip', '#' + d.attempt_no) : null, statusBadge(d.status),
      d.queue_kind ? h('span.chip', t('queue_' + d.queue_kind)) : null),
    h('h2', L(d.topic.title)),
    h('p', L(d.variant.instruction)),
    d.variant.facts?.length ? h('p.small', h('b', t('facts') + ': '), d.variant.facts.map(L).join(' · ')) : null,
    d.variant.supports?.length ? h('p.small', h('b', t('allowed_supports') + ': '), d.variant.supports.map(L).join(' · ')) : null,
    d.variant.partner_card ? h('details', h('summary', t('partner_card')), h('p.small', L(d.variant.partner_card))) : null);

  const aiCard = ai
    ? h('div.card.ai-card', h('h3', t('ai_suggest')), h('p.small.muted', t('ai_note')),
      d.pub_kind !== 'minimum' ? h('p', t('readiness') + ': ', h('b', ai.next_level_readiness + '%'), ai.next_level_note ? h('span.small.muted', ' — ' + ai.next_level_note) : null) : null)
    : h('div.card.soft', h('p.muted', d.ai_error ? `AI: ${d.ai_error}` : d.ai_enabled ? t('ai_run') + '…' : t('ai_off')));

  const prev = d.reviews.length ? h('div.card', h('h3', t('previous_reviews')),
    d.reviews.map((r) => h('div.small', h('b', r.kind + ': ' + (r.score ?? r.total ?? '—')), r.comment ? ' — ' + r.comment : '')),
    d.disputes.map((x) => h('p.notice', h('b', t('student_dispute') + ' (' + x.item_key + '): '), x.message))) : null;

  const submit = h('button.primary.big', { onclick: async () => {
    submit.disabled = true;
    try {
      const r = await api(`/attempts/${id}/review`, { method: 'POST', body: {
        actions: state.actions, criteria: state.criteria, not_observed: [...state.notObserved],
        comments: state.comments, feedback: { success: fbSuccess.value, next_step: fbNext.value }, comment: justification.value || undefined } });
      toast(t('review_saved_' + ({ published: 'published', second_review: 'second', under_review: 'under', not_observed: 'not_observed' }[r.status])));
      navigate('#/review');
    } catch (e) {
      submit.disabled = false;
      toast(e.message === 'comment_required' ? t('comment_required') + ': ' + e.details.join(', ') : errMsg(e), 'err');
    }
  } }, t('confirm_review'));

  recompute();
  return h('div',
    h('a.link', { href: '#/review' }, '← ' + t('nav_review')),
    regrade ? h('p.notice', t('regrade_note')) : null,
    h('div.review-grid',
      h('div', contextCard, transcriptCard, prev),
      h('div', aiCard,
        h('div.card', h('h3', t('common_actions')), actionsBox,
          d.variant.criteria.length ? [h('h3', t('level_criteria') + ' · ' + d.level), critBox] : null,
          h('h3', t('feedback_for_student')), h('label.field', h('span.label', t('your_success')), fbSuccess), h('label.field', h('span.label', t('next_step')), fbNext),
          needsJustification ? h('label.field', h('span.label', t('justification')), justification) : null,
          h('div.row.between.sticky', h('span', t('total') + ': ', totalEl, d.pub_kind === 'minimum' ? '' : ' / 100'), d.status === 'published' && !regrade ? h('span', statusBadge('published')) : submit)))));
}
