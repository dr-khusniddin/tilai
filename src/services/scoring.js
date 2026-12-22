'use strict';
// Расчёт оценки (раздел 6 ТЗ). Чистые функции — покрыты тестами.

const LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1'];

function nextLevel(level) {
  const i = LEVELS.indexOf(level);
  return i >= 0 && i < LEVELS.length - 1 ? LEVELS[i + 1] : null;
}

// Округление один раз до целого, 0,5 вверх. Числа вида x.5 считаются точно.
function roundHalfUp(x) {
  return Math.floor(x + 0.5 + 1e-9);
}

/**
 * actions: {key: points}, criteria: {key: score 0..max}
 * notObserved: ключи, которые не удалось наблюдать — пока они есть, отметка не выставляется
 */
function computeScore({ actions, criteria, notObserved = [] }, scale) {
  if (notObserved.length) return { total: null, score: null, mark: null, blocked: 'not_observed' };
  const allowed = new Set(Object.values(scale.action_points));
  let a = 0;
  for (const [k, p] of Object.entries(actions || {})) {
    if (!allowed.has(Number(p))) throw Object.assign(new Error('bad_action_points:' + k), { status: 400 });
    a += Number(p);
  }
  let c = 0;
  for (const [k, s] of Object.entries(criteria || {})) {
    const v = Number(s);
    if (!Number.isInteger(v) || v < 0 || v > scale.criterion_max) throw Object.assign(new Error('bad_criterion:' + k), { status: 400 });
    c += v;
  }
  const total = a + scale.criterion_multiplier * c;
  const score = roundHalfUp(total);
  return { actionsSum: a, criteriaSum: c, total, score, mark: markFor(score, scale) };
}

function markFor(score, scale) {
  const t = scale.mark_thresholds;
  if (score >= t['5']) return 5;
  if (score >= t['4']) return 4;
  if (score >= t['3']) return 3;
  return 2;
}

/**
 * Проверка полноты: каждый критерий и действие варианта должен быть заполнен
 * или явно отмечен «Не удалось наблюдать». Пустой критерий блокирует публикацию.
 */
function missingItems({ actions, criteria, notObserved = [] }, actionKeys, criterionKeys) {
  const miss = [];
  for (const k of actionKeys) if (actions?.[k] === undefined && !notObserved.includes(k)) miss.push(k);
  for (const k of criterionKeys) if (criteria?.[k] === undefined && !notObserved.includes(k)) miss.push(k);
  return miss;
}

/** Общий минимум: только общие действия, пороги задаёт методист. */
function minimumStatus(thresholds, minimumReview) {
  if (!thresholds || !Object.keys(thresholds).length) return { status: 'not_configured' };
  if (!minimumReview) return { status: 'no_data' };
  const failed = [];
  for (const [k, min] of Object.entries(thresholds)) {
    const got = Number(minimumReview.actions?.[k] ?? 0);
    if (got < Number(min)) failed.push(k);
  }
  return failed.length ? { status: 'recheck', failed } : { status: 'done' };
}

/** Лучший результат среди опубликованных зачётных попыток. */
function bestAttempt(attempts) {
  const done = attempts.filter((a) => a.mode === 'check' && a.status === 'published' && a.final_score != null);
  if (!done.length) return null;
  return done.reduce((b, a) => (a.final_score > b.final_score ? a : b));
}

/** Предложение пробы следующего уровня: N последних опубликованных зачётных работ подряд ≥ порога и все действия полные. */
function transitionOffer(recent, scale, fullPoints) {
  const n = scale.transition_offer.works;
  if (recent.length < n) return false;
  return recent.slice(0, n).every((r) =>
    r.final_score >= scale.transition_offer.min_score &&
    Object.values(r.actions || {}).every((p) => Number(p) === fullPoints)
  );
}

/** Скорость роста: наклон линейной регрессии баллов по порядковому номеру работы. */
function growthSlope(scores) {
  const n = scores.length;
  if (n < 2) return null;
  const xs = scores.map((_, i) => i);
  const mx = xs.reduce((s, x) => s + x, 0) / n;
  const my = scores.reduce((s, y) => s + y, 0) / n;
  let num = 0, den = 0;
  for (let i = 0; i < n; i++) { num += (xs[i] - mx) * (scores[i] - my); den += (xs[i] - mx) ** 2; }
  return den ? num / den : null;
}

module.exports = { LEVELS, nextLevel, roundHalfUp, computeScore, markFor, missingItems, minimumStatus, bestAttempt, transitionOffer, growthSlope };
