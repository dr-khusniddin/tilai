// Входная диагностика уровня: блоки от A1 вверх, аудирование голосом браузера, короткое письмо, итог.
import { api, h, toast, errMsg, fmtDate } from '../core.js';
import { t } from '../i18n.js';

const SKILLS = ['listening', 'dialogue', 'explanation', 'reading', 'writing'];
const MAX_PLAYS = 3;
const hasTts = () => typeof window !== 'undefined' && 'speechSynthesis' in window && typeof window.SpeechSynthesisUtterance === 'function';

function pickVoice() {
  const voices = window.speechSynthesis.getVoices();
  return voices.find((v) => /^en-GB/i.test(v.lang)) || voices.find((v) => /^en-US/i.test(v.lang)) || voices.find((v) => /^en/i.test(v.lang)) || null;
}

function speak(text) {
  const s = window.speechSynthesis;
  s.cancel();
  const u = new SpeechSynthesisUtterance(text);
  const v = pickVoice();
  if (v) u.voice = v;
  u.lang = v?.lang || 'en-GB';
  u.rate = 0.9;
  s.speak(u);
}

function levelChip(l, big) {
  return h('span.level.' + l + (big ? '.level-xl' : ''), l);
}

function skillGrid(skills) {
  return h('div.levels', SKILLS.map((s) => h('div.level-box', h('span.muted', t('skill_' + s)), levelChip(skills[s]))));
}

// Итог для студента
function resultCard(v, onExit, exitLabel) {
  const r = v.result;
  return h('div.card.placement',
    h('p.eyebrow-small', t('pl_result_title')),
    h('div.row', { style: { alignItems: 'center', gap: '1rem' } }, levelChip(r.overall, true),
      h('div', h('h2', { style: { margin: 0 } }, t('pl_result_level', { level: r.overall })),
        h('p.muted', { style: { margin: '.25rem 0 0' } }, t('pl_result_score', { c: r.correct, n: r.total })))),
    r.below_a1 ? h('p.notice', t('pl_below_a1')) : null,
    h('h3', t('pl_by_skill')), skillGrid(r.skills),
    h('p.muted.small', t('pl_result_note')),
    onExit ? h('div.row', h('button.primary', { onclick: onExit }, exitLabel || t('pl_to_home'))) : null);
}

function introCard(start, canStart) {
  return h('div.card.placement',
    h('h2', t('pl_title')),
    h('p.lead', t('pl_intro')),
    h('ul', h('li', t('pl_rule_1')), h('li', t('pl_rule_2')), h('li', t('pl_rule_3'))),
    hasTts() ? null : h('p.notice', t('pl_no_tts')),
    canStart ? h('div.row', h('button.primary', { onclick: start }, t('pl_start'))) : h('p.muted', t('pl_wait_retake')));
}

function itemCard(it, n, onPick) {
  const name = 'q-' + it.id;
  const tts = hasTts();
  let plays = 0;
  const left = h('span.muted.small');
  const setLeft = () => { left.textContent = t('pl_plays_left', { n: MAX_PLAYS - plays }); };
  setLeft();
  const play = h('button', { type: 'button' }, '▶ ' + t('pl_listen'));
  play.onclick = () => {
    if (plays >= MAX_PLAYS) return;
    plays++; setLeft();
    if (plays >= MAX_PLAYS) play.disabled = true;
    speak(it.audio);
  };
  const options = [...it.options.map((o, i) => [i, o]), [-1, t('pl_dont_know')]];
  return h('fieldset.card.pl-item',
    h('legend.row', h('span.chip', t('pl_sec_' + it.section)), h('span.muted.small', '#' + n)),
    it.section === 'listening'
      ? (tts ? h('div.row', play, left) : h('blockquote', { lang: 'en' }, it.audio))
      : null,
    it.passage ? h('blockquote', { lang: 'en' }, it.passage) : null,
    h('p.pl-prompt', { lang: 'en' }, it.prompt),
    h('div.pl-options', options.map(([value, label]) => h('label.pl-option' + (value === -1 ? '.muted' : ''),
      h('input', { type: 'radio', name, value: String(value), onchange: () => onPick(it.id, value) }),
      h('span', value === -1 ? {} : { lang: 'en' }, label)))));
}

function blockView(v, submit) {
  const answers = {};
  const count = h('span.muted');
  const send = h('button.primary', { disabled: true }, t('pl_next'));
  const update = () => {
    const n = Object.keys(answers).length;
    count.textContent = t('pl_answered', { n, total: v.items.length });
    send.disabled = n < v.items.length;
  };
  send.onclick = () => submit(answers);
  update();
  return h('div',
    h('div.card.placement',
      h('div.row.between', h('h2', { style: { margin: 0 } }, t('pl_part', { n: v.step })), h('span.muted', t('pl_part_of', { n: v.max_steps }))),
      h('div.progress', h('div', { style: { width: Math.round(((v.step - 1) / v.max_steps) * 100) + '%' } })),
      h('p.muted', t('pl_block_hint'))),
    v.items.map((it, i) => itemCard(it, i + 1, (id, val) => { answers[id] = val; update(); })),
    h('div.card.row.between.sticky-bottom', count, send));
}

function writingView(finish) {
  const ta = h('textarea', { rows: 7, lang: 'en', placeholder: 'My name is …', spellcheck: false });
  const words = h('span.muted');
  const upd = () => { words.textContent = t('pl_words', { n: ta.value.trim().split(/\s+/).filter(Boolean).length }); };
  ta.oninput = upd; upd();
  return h('div.card.placement',
    h('h2', t('pl_writing_title')),
    h('p.lead', t('pl_writing_hint')),
    ta, h('div.row.between', words,
      h('div.row', h('button', { onclick: () => finish({ skip: true }) }, t('pl_skip_writing')),
        h('button.primary', { onclick: () => finish({ text: ta.value }) }, t('pl_finish')))));
}

// Компонент целиком; onExit — куда вернуться после итога
export function placementFlow({ onExit, exitLabel } = {}) {
  const root = h('div.placement-flow', h('div.loading', t('loading')));
  const show = (v) => {
    if (v.state === 'none' || (v.state === 'done' && v.can_start)) {
      root.replaceChildren(introCard(async () => {
        try { show(await api('/placement/start', { method: 'POST', body: { tts: hasTts() } })); } catch (e) { toast(errMsg(e), 'err'); }
      }, true));
    } else if (v.state === 'in_progress') {
      root.replaceChildren(blockView(v, async (answers) => {
        try { show(await api('/placement/block', { method: 'POST', body: { answers } })); window.scrollTo(0, 0); } catch (e) { toast(errMsg(e), 'err'); }
      }));
    } else if (v.state === 'writing') {
      root.replaceChildren(writingView(async (body) => {
        try { show(await api('/placement/writing', { method: 'POST', body })); window.scrollTo(0, 0); } catch (e) { toast(errMsg(e), 'err'); }
      }));
    } else {
      root.replaceChildren(resultCard(v, onExit, exitLabel));
    }
  };
  api('/placement').then(show).catch((e) => root.replaceChildren(h('div.card', h('p.error', errMsg(e)))));
  return root;
}

export async function page() {
  return h('div', placementFlow({ onExit: () => { location.hash = '#/home'; } }));
}

// Короткая карточка для главной студента
export async function homeCard() {
  const v = await api('/placement').catch(() => null);
  if (!v) return null;
  if (v.state === 'done' && !v.can_start) return null;
  const busy = v.state === 'in_progress' || v.state === 'writing';
  return h('div.card', { style: { borderColor: 'var(--c-orange)' } },
    h('h3', t('pl_title')), h('p', busy ? t('pl_continue_text') : t('pl_home_text')),
    h('a.button.primary', { href: '#/placement' }, busy ? t('pl_continue') : t('pl_start')));
}

// ---------- для преподавателя ----------
export function placementChip(p, onclick) {
  if (!p) return h('span.muted.small', t('pl_not_taken'));
  if (p.status !== 'done') return h('span.badge', t('pl_in_progress'));
  return h('button.small', { type: 'button', onclick, title: t('pl_details') }, t('pl_short') + ': ', levelChip(p.overall), p.applied_at ? ' ✓' : '');
}

export function placementDetails(d) {
  if (!d) return h('p.muted', t('pl_not_taken'));
  if (d.status !== 'done') return h('p', t('pl_in_progress'));
  const r = d.result;
  return h('div',
    h('div.row', { style: { alignItems: 'center', gap: '.75rem' } }, levelChip(r.overall, true),
      h('div', h('b', t('pl_result_level', { level: r.overall })), h('div.muted.small', t('pl_result_score', { c: r.correct, n: r.total }) + ' · ' + fmtDate(d.finished_at)))),
    r.below_a1 ? h('p.notice', t('pl_below_a1_staff')) : null,
    h('h4', t('pl_by_skill')), skillGrid(r.skills),
    h('h4', t('pl_blocks')),
    h('table.table', h('thead', h('tr', h('th', t('level')), h('th', t('pl_correct')), ...['listening', 'reading', 'grammar', 'vocabulary'].map((s) => h('th', t('pl_sec_' + s))))),
      h('tbody', d.blocks.map((b) => h('tr', h('td', levelChip(b.level)), h('td', h('b', `${b.correct}/${b.total}`)),
        ...['listening', 'reading', 'grammar', 'vocabulary'].map((s) => h('td', `${b.sections[s][0]}/${b.sections[s][1]}`)))))),
    h('h4', t('pl_writing_title')),
    d.writing_text ? h('blockquote', { lang: 'en' }, d.writing_text) : h('p.muted', t('pl_writing_skipped')),
    d.writing_level ? h('p', h('b', t('pl_writing_ai') + ': '), levelChip(d.writing_level), d.writing_note ? ' — ' + d.writing_note : '') : (d.writing_text ? h('p.muted.small', t('pl_writing_no_ai')) : null),
    d.tts_missing ? h('p.muted.small', t('pl_tts_missing_staff')) : null,
    d.applied_at ? h('p.muted.small', '✓ ' + t('pl_applied', { date: fmtDate(d.applied_at) })) : null,
    d.retake_allowed ? h('p.muted.small', t('pl_retake_allowed')) : null);
}
