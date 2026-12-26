import { api, h, pageHead } from '../core.js';
import { t } from '../i18n.js';

export async function page() {
  const s = await api('/research/summary');
  const link = (href, label) => h('a.button', { href: '/api/research/' + href, download: true }, '⬇ ' + label);
  return h('div',
    pageHead(t('research_title')),
    h('p.notice', t('research_note')),
    h('div.card', h('div.row.wrap',
      link('scores.csv', t('export_scores')), link('ai_agreement.csv', t('export_ai')),
      link('self_reports.csv', t('export_self')), link('practice.csv', t('export_practice')), link('placement.csv', t('export_placement')))),
    h('div.card', h('div.metrics',
      h('div.metric', h('span.muted.small', t('r_double')), h('b', s.double_checked.n)),
      h('div.metric', h('span.muted.small', t('r_resolutions')), h('b', s.resolutions.n)),
      h('div.metric', h('span.muted.small', t('r_disputes')), h('b', `${s.disputes.n} (${s.disputes.open})`)),
      h('div.metric', h('span.muted.small', t('r_agreement')), h('b', s.ai_agreement.pct ?? '—')),
      h('div.metric', h('span.muted.small', t('r_selfreports')), h('b', s.self_reports.n)),
      h('div.metric', h('span.muted.small', t('r_placement')), h('b', s.placement?.n ?? 0)))));
}
