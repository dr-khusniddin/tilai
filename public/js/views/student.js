import { api, h, toast, errMsg, navigate, fmtDate, statusBadge, modal, pageHead } from '../core.js';
import { t, L } from '../i18n.js';

const SKILLS = ['listening', 'dialogue', 'explanation', 'reading', 'writing'];

// ---------- согласия ----------
function consentCard(me, onDone) {
  const boxes = {};
  const row = (k) => {
    boxes[k] = h('input', { type: 'checkbox', checked: !!me.consents?.[k] });
    return h('label.check', boxes[k], t('consent_' + k));
  };
  return h('div.card',
    h('h2', t('consent_title')),
    me.is_minor ? h('p.muted', t('parent_consent')) : null,
    row('participation'), row('recording'), row('research'),
    h('button.primary', { disabled: me.is_minor, onclick: async () => {
      const body = Object.fromEntries(Object.entries(boxes).map(([k, b]) => [k, b.checked]));
      try {
        await api('/auth/consents', { method: 'POST', body });
        Object.assign(me.consents ||= {}, body);
        toast(t('saved'));
        onDone?.();
      } catch (e) { toast(errMsg(e), 'err'); }
    } }, t('save')));
}

// ---------- список заданий ----------
export async function tasks(_p, state) {
  if (!state.me.consents?.participation) {
    return h('div', h('p.notice', t('consent_needed')), consentCard(state.me, () => navigate('#/tasks')));
  }
  const list = await api('/my/assignments');
  if (!list.length) return h('div.card.empty', t('no_tasks'));
  return h('div',
    pageHead(t('nav_tasks')),
    h('div.grid', list.map((a) => h('a.card.task-card', { href: '#/task/' + a.id },
      h('div.row', h('span.chip', t('kind_' + a.kind)), h('span.level.' + a.level, a.level)),
      h('h3', L(a.title)),
      h('p.muted', t('skill_' + a.skill)),
      a.due_date ? h('p.muted', t('due') + ': ' + fmtDate(a.due_date)) : null,
      h('div.row.foot',
        h('span', t('attempts_left') + ': ', h('b', Math.max(0, a.check_attempts - a.used))),
        a.pending ? statusBadge(a.pending) : a.best != null ? h('span', t('best') + ': ', h('b', a.best)) : null)))));
}

// ---------- самоотчёт ----------
function scale5(name, labelLow, labelHigh) {
  const wrap = h('div.scale5', { role: 'radiogroup' });
  let value = null;
  for (let i = 1; i <= 5; i++) {
    const b = h('button.scale-btn', { type: 'button', 'aria-label': String(i), onclick: () => {
      value = i;
      wrap.querySelectorAll('button').forEach((x, j) => x.classList.toggle('on', j + 1 === i));
    } }, String(i));
    wrap.append(b);
  }
  return { el: h('div.scale-row', h('span.label', name), h('div.scale-line', h('small', labelLow), wrap, h('small', labelHigh))), get: () => value };
}

function selfReport(assignmentId, phase, attemptId, onDone) {
  const calm = scale5(t('calm'), t('scale_low'), t('scale_high'));
  const conf = scale5(t('confidence'), t('scale_low'), t('scale_high'));
  const others = scale5(t('others_effect'), '1', '5');
  const send = async () => {
    const body = { phase, attempt_id: attemptId, calm: calm.get(), confidence: conf.get(), others_effect: others.get() };
    if (body.calm || body.confidence || body.others_effect) {
      await api(`/my/assignments/${assignmentId}/self-report`, { method: 'POST', body }).catch(() => {});
    }
    onDone();
  };
  return h('div.card.soft',
    h('h3', phase === 'pre' ? t('self_pre') : t('self_post')),
    calm.el, conf.el, others.el, h('p.hint', t('others_scale')),
    h('p.muted.small', t('self_note')),
    h('div.row', h('button', { onclick: onDone }, t('skip')), h('button.primary', { onclick: send }, t('save'))));
}

// ---------- запись голоса ----------
function recorder(onChange) {
  let mediaRec = null; let chunks = []; let blob = null; let stream = null;
  const status = h('span.rec-status');
  const audio = h('audio', { controls: true, hidden: true });
  const btn = h('button.rec', { type: 'button' }, '● ' + t('record'));
  let count = 0;
  const supported = !!(navigator.mediaDevices?.getUserMedia && window.MediaRecorder);
  btn.onclick = async () => {
    if (mediaRec && mediaRec.state === 'recording') { mediaRec.stop(); return; }
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (_) { status.textContent = t('no_mic'); return; }
    const type = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'].find((m) => MediaRecorder.isTypeSupported?.(m)) || '';
    mediaRec = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
    chunks = [];
    mediaRec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    mediaRec.onstop = () => {
      stream.getTracks().forEach((tr) => tr.stop());
      blob = new Blob(chunks, { type: mediaRec.mimeType || 'audio/webm' });
      audio.src = URL.createObjectURL(blob);
      audio.hidden = false;
      btn.textContent = '● ' + t('re_record');
      btn.classList.remove('on');
      status.textContent = t('audio_ready');
      count++;
      onChange?.(blob, count);
    };
    mediaRec.start();
    btn.textContent = '■ ' + t('stop');
    btn.classList.add('on');
    status.textContent = t('recording');
  };
  return { el: supported ? h('div.recorder', btn, status, audio) : h('p.notice', t('no_mic')), getBlob: () => blob, count: () => count };
}

// ---------- страница задания ----------
export async function task([id], state) {
  const a = await api('/my/assignments/' + id);
  const root = h('div');
  const left = Math.max(0, a.check_attempts - a.used);

  const info = h('div.card',
    h('div.row', h('a.link', { href: '#/tasks' }, '← ' + t('back')), h('span.chip', t('kind_' + a.kind)), h('span.level', a.level)),
    h('h1', L(a.title)),
    h('h3', t('goal')), h('p.lead', L(a.instruction)),
    h('h3', t('you_get_points_for')),
    h('ol.points', a.actions.map((x) => h('li', h('b', L(x.title)), h('span.muted', ' — ' + L(x.full))))),
    a.criteria.length ? h('details', h('summary', t('level_criteria') + ' (' + a.level + ')'),
      h('ul', a.criteria.map((c) => h('li', h('b', L(c.title) + ': '), L(c.descriptor))))) : null,
    a.supports.length ? h('p', h('b', t('allowed_supports') + ': '), a.supports.map(L).join(' · ')) : null,
    h('p.muted', t('attempts_info', { used: a.used, max: a.check_attempts })));

  const stage = h('div');
  const start = (mode) => {
    stage.replaceChildren(selfReport(a.id, 'pre', null, () => answerPanel(mode)));
    stage.scrollIntoView({ behavior: 'smooth' });
  };

  const confirmCheck = () => modal(t('before_check'), h('div',
    h('p', t('attempts_info', { used: a.used, max: a.check_attempts })),
    a.supports.length ? h('p', h('b', t('allowed_supports') + ': '), a.supports.map(L).join(' · ')) : null,
    h('p.muted', t('who_sees'))), [
    { label: t('cancel') },
    { label: t('start_check'), primary: true, onclick: () => start('check') },
  ]);

  const actions = h('div.card.actions-card',
    a.kind !== 'minimum' ? h('button.big', { onclick: () => start('practice') }, t('practice')) : null,
    h('button.big.primary', { disabled: left === 0, onclick: confirmCheck }, t('go_check')),
    a.kind !== 'minimum' ? h('p.muted.small', t('practice_note')) : null);

  async function answerPanel(mode) {
    let attempt;
    try { attempt = await api(`/my/assignments/${a.id}/attempts`, { method: 'POST', body: { mode } }); } catch (e) { toast(errMsg(e), 'err'); return; }
    const started = Date.now();
    let hints = 0; let recordings = 0;
    const rec = a.recording_consent ? recorder((_b, n) => { recordings = n; }) : { el: h('p.notice', t('no_recording_consent')), getBlob: () => null };
    const text = h('textarea', { rows: 5, placeholder: t('answer_ph'), lang: 'en', spellcheck: false });
    const hintBox = h('div.hint-box');
    const hintBtns = mode === 'practice' ? h('div.row',
      a.example ? h('button', { type: 'button', onclick: () => { hints++; hintBox.replaceChildren(h('p', h('b', t('example') + ': '), a.example)); } }, t('need_hint')) : null,
      a.supports.length ? h('button', { type: 'button', onclick: () => { hints++; hintBox.append(h('p', a.supports.map(L).join(' · '))); } }, t('show_supports')) : null) : null;
    const submitBtn = h('button.primary.big', { onclick: async () => {
      submitBtn.disabled = true;
      try {
        const blob = rec.getBlob();
        if (blob) {
          const fd = new FormData();
          fd.append('audio', blob, 'answer.' + (blob.type.includes('mp4') ? 'm4a' : 'webm'));
          await api(`/my/attempts/${attempt.id}/audio`, { method: 'POST', form: fd });
        }
        await api(`/my/attempts/${attempt.id}/submit`, { method: 'POST', body: {
          answer_text: text.value, meta: { duration_ms: Date.now() - started, hints_opened: hints, recordings } } });
        stage.replaceChildren(selfReport(a.id, 'post', attempt.id, () => afterSubmit(mode, attempt.id)));
      } catch (e) { toast(errMsg(e), 'err'); submitBtn.disabled = false; }
    } }, t('submit'));
    stage.replaceChildren(h('div.card.answer',
      h('h2', mode === 'practice' ? t('attempt_practice') : t('attempt_check') + (attempt.attempt_no ? ` · ${attempt.attempt_no}/${a.check_attempts}` : '')),
      h('p.lead', L(a.instruction)),
      hintBtns, hintBox,
      rec.el,
      h('label.field', h('span.label', t('or_type')), text),
      h('div.row', h('button', { onclick: () => navigate('#/tasks') }, t('continue_later')), submitBtn)));
  }

  async function afterSubmit(mode, attemptId) {
    if (mode === 'check') {
      stage.replaceChildren(h('div.card.soft', h('p.lead', t('submitted')), h('button', { onclick: () => navigate('#/task/' + a.id) }, t('back'))));
      return;
    }
    const box = h('div.card.soft', h('p', t('practice_wait')));
    stage.replaceChildren(box);
    for (let i = 0; i < 40; i++) {
      await new Promise((r) => setTimeout(r, 1500));
      const d = await api('/my/attempts/' + attemptId).catch(() => null);
      if (d?.feedback) {
        box.replaceChildren(feedbackCard(d.feedback),
          h('div.row', h('button.primary', { onclick: () => start('practice') }, t('try_again')), h('button', { onclick: () => navigate('#/tasks') }, t('finish_today'))));
        return;
      }
    }
    box.replaceChildren(h('p', t('submitted')));
  }

  const history = a.attempts.filter((x) => x.status !== 'draft');
  root.append(...[info, actions, stage,
    history.length ? h('div.card', h('h3', t('my_attempts')), h('ul.history', history.map((x) => h('li',
      h('a', { href: '#/attempt/' + x.id }, (x.mode === 'practice' ? t('attempt_practice') : t('attempt_check') + ' ' + (x.attempt_no || '')) + ' · ' + fmtDate(x.submitted_at)),
      ' ', x.mode === 'check' ? statusBadge(x.status) : null,
      x.final_score != null ? h('b', ' ' + x.final_score) : null)))) : null].filter(Boolean));
  return root;
}

function feedbackCard(fb) {
  return h('div.feedback',
    h('div.fb-item.ok', h('span.fb-label', t('your_success')), h('p', fb.success)),
    h('div.fb-item.next', h('span.fb-label', t('next_step')), h('p', fb.next_step)));
}

// ---------- результат попытки: сначала успех и шаг, подробности по кнопке ----------
export async function attempt([id]) {
  const d = await api('/my/attempts/' + id);
  const details = h('div', { hidden: true });
  const root = h('div.card',
    h('button.link', { onclick: () => history.back() }, '← ' + t('back')),
    h('h2', d.mode === 'practice' ? t('attempt_practice') : t('attempt_check')),
    d.mode === 'check' ? statusBadge(d.status) : null,
    d.feedback ? feedbackCard(d.feedback) : h('p.muted', t('submitted')),
    d.mode === 'check' && d.status === 'published' ? h('button', { onclick: () => { details.hidden = !details.hidden; } }, t('see_details')) : null,
    details);
  if (d.review) {
    const item = (key, title, value, max) => {
      const btn = h('button.link.small', { onclick: () => dispute(key, title) }, t('dispute'));
      return h('tr', h('td', L(title)), h('td.num', `${value} / ${max}`), h('td', d.disputes.some((x) => x.item_key === key) ? '' : btn));
    };
    const dispute = (key, title) => {
      const ta = h('textarea', { rows: 4, placeholder: t('dispute_ph') });
      modal(t('dispute') + ': ' + L(title), ta, [{ label: t('cancel') }, { label: t('submit'), primary: true, onclick: async () => {
        try { await api(`/my/attempts/${id}/dispute`, { method: 'POST', body: { item_key: key, message: ta.value } }); toast(t('dispute_sent')); navigate('#/attempt/' + id); } catch (e) { toast(errMsg(e), 'err'); return false; }
      } }]);
    };
    details.append(...[
      h('p.score-line', t('score') + ': ', h('b.big', d.final_score), ' / 100 · ', t('mark') + ': ', h('b.big', d.final_mark), ' · ', t('level') + ' ', h('span.level', d.level)),
      h('table.table',
        h('thead', h('tr', h('th', t('common_actions')), h('th', ''), h('th', ''))),
        h('tbody', d.actions.map((a) => item(a.key, a.title, d.review.actions[a.key]?.points ?? '—', d.scale.action_full))),
        h('thead', h('tr', h('th', t('level_criteria')), h('th', ''), h('th', ''))),
        h('tbody', d.criteria.map((c) => item(c.key, c.title, d.review.criteria[c.key]?.score ?? '—', d.scale.criterion_max)))),
      d.disputes.length ? h('div', d.disputes.map((x) => h('p.muted', `${x.item_key}: ${x.message}`, x.resolution ? h('br') : null, x.resolution ? h('b', '→ ' + x.resolution) : null))) : null].filter(Boolean));
  }
  return root;
}

// ---------- прогресс ----------
export async function progress(_p, state) {
  const d = await api('/my/progress');
  const minKey = { not_configured: 'min_not_configured', no_data: 'min_no_data', done: 'min_done', recheck: 'min_recheck' }[d.minimum.status];
  return h('div',
    pageHead(t('nav_progress')),
    h('div.card', h('h3', t('my_levels')),
      h('div.levels', SKILLS.map((s) => h('div.level-box', h('span.muted', t('skill_' + s)),
        h('b.level-big', d.levels[s] ? (d.levels[s].level === 'pending' ? t('level_pending') : d.levels[s].level) : '—'))))),
    h('div.card', h('h3', t('potential_title')),
      d.potential.length ? d.potential.map((p) => h('div.potential',
        h('h4', t('skill_' + p.skill) + ' · ', h('span.level', p.level), h('span.muted', ` · ${p.works} ${t('works')}`)),
        h('div.metrics',
          metric(t('within_level'), p.last_score != null ? p.last_score : '—', '/100'),
          metric(t('readiness_next'), p.readiness_next != null ? p.readiness_next + '%' : '—'),
          metric(t('growth'), p.growth_per_work != null ? (p.growth_per_work > 0 ? '+' : '') + p.growth_per_work.toFixed(1) : '—', t('per_work'))),
        sparkline(p.scores))) : h('p.muted', '—')),
    h('div.card', h('h3', t('minimum_title')), h('span.badge.min-' + d.minimum.status, t(minKey))),
    consentCard(state.me));
}

function metric(label, value, unit) {
  return h('div.metric', h('span.muted.small', label), h('b', value), unit ? h('small.muted', ' ' + unit) : null);
}

function sparkline(scores) {
  if (!scores || scores.length < 2) return null;
  const w = 220, hgt = 48, max = 100;
  const pts = scores.map((s, i) => `${(i / (scores.length - 1)) * w},${hgt - (s / max) * hgt}`).join(' ');
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', `0 0 ${w} ${hgt}`);
  svg.setAttribute('class', 'spark');
  svg.innerHTML = `<polyline fill="none" stroke="currentColor" stroke-width="2" points="${pts}"/>`;
  return svg;
}

// ---------- роль партнёра ----------
export async function partner() {
  const list = await api('/my/partner');
  return h('div', pageHead(t('nav_partner')),
    list.length ? list.map((p) => h('div.card',
      h('h3', t('partner_title')), h('p.muted', `${L(p.title)} · ${p.student_name} · ${p.level}`),
      h('blockquote.partner-card', L(p.partner_card)),
      h('p.hint', t('partner_note')))) : h('div.card.empty', t('no_partner')));
}
