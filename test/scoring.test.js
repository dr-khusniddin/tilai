'use strict';
const test = require('node:test');
const assert = require('node:assert');
const s = require('../src/services/scoring');
const settings = require('../src/services/settings');

const scale = settings.DEFAULTS;
const acts = (...v) => Object.fromEntries(v.map((p, i) => ['a' + i, p]));
const crit = (...v) => Object.fromEntries(v.map((p, i) => ['c' + i, p]));

test('пример A1 из ТЗ: 40 + 56,25 → 96 («5»)', () => {
  const r = s.computeScore({ actions: acts(8, 8, 8, 8, 8), criteria: crit(4, 4, 3, 4) }, scale);
  assert.strictEqual(r.total, 96.25);
  assert.strictEqual(r.score, 96);
  assert.strictEqual(r.mark, 5);
});

test('пример C1 из ТЗ: 28 + 52,50 = 80,5 → 81 («4»)', () => {
  const r = s.computeScore({ actions: acts(8, 8, 0, 8, 4), criteria: crit(3, 4, 4, 3) }, scale);
  assert.strictEqual(r.total, 80.5);
  assert.strictEqual(r.score, 81);
  assert.strictEqual(r.mark, 4);
});

test('граница отметки: 90 → «5», 89 → «4»', () => {
  assert.strictEqual(s.markFor(90, scale), 5);
  assert.strictEqual(s.markFor(89, scale), 4);
  assert.strictEqual(s.markFor(60, scale), 3);
  assert.strictEqual(s.markFor(59, scale), 2);
});

test('полное выполнение любого варианта даёт 100', () => {
  const r = s.computeScore({ actions: acts(8, 8, 8, 8, 8), criteria: crit(4, 4, 4, 4) }, scale);
  assert.strictEqual(r.score, 100);
});

test('недопустимые баллы за действие отклоняются', () => {
  assert.throws(() => s.computeScore({ actions: acts(7), criteria: {} }, scale));
  assert.throws(() => s.computeScore({ actions: {}, criteria: crit(5) }, scale));
});

test('«Не удалось наблюдать» блокирует отметку, а не превращает её в ноль', () => {
  const r = s.computeScore({ actions: acts(8), criteria: {}, notObserved: ['c0'] }, scale);
  assert.strictEqual(r.score, null);
  assert.strictEqual(r.blocked, 'not_observed');
});

test('пустой критерий находится как пропуск', () => {
  assert.deepStrictEqual(s.missingItems({ actions: acts(8), criteria: {} }, ['a0'], ['c0']), ['c0']);
  assert.deepStrictEqual(s.missingItems({ actions: acts(8), criteria: {}, notObserved: ['c0'] }, ['a0'], ['c0']), []);
});

test('сумма максимумов, отличная от 100, отклоняется', () => {
  assert.deepStrictEqual(settings.validate(scale), []);
  assert.ok(settings.validate({ ...scale, criterion_multiplier: 4 }).includes('total_max_must_be_100'));
});

test('общий минимум: статусы', () => {
  assert.strictEqual(s.minimumStatus(null, null).status, 'not_configured');
  const th = { intro: 4, onset: 8 };
  assert.strictEqual(s.minimumStatus(th, null).status, 'no_data');
  assert.strictEqual(s.minimumStatus(th, { actions: { intro: 4, onset: 8 } }).status, 'done');
  assert.deepStrictEqual(s.minimumStatus(th, { actions: { intro: 8, onset: 4 } }), { status: 'recheck', failed: ['onset'] });
});

test('в журнал идёт лучший результат: 88 и 79 → 88', () => {
  const best = s.bestAttempt([
    { mode: 'check', status: 'published', final_score: 88 },
    { mode: 'check', status: 'published', final_score: 79 },
    { mode: 'practice', status: 'published', final_score: null },
  ]);
  assert.strictEqual(best.final_score, 88);
});

test('скорость роста — наклон по работам', () => {
  assert.strictEqual(s.growthSlope([60, 70, 80]), 10);
  assert.strictEqual(s.growthSlope([70]), null);
});

test('предложение перехода: две работы подряд ≥ 85 и все действия полные', () => {
  const ok = [{ final_score: 90, actions: { a: 8, b: 8 } }, { final_score: 86, actions: { a: 8, b: 8 } }];
  assert.strictEqual(s.transitionOffer(ok, scale, 8), true);
  const bad = [{ final_score: 90, actions: { a: 8, b: 4 } }, { final_score: 86, actions: { a: 8, b: 8 } }];
  assert.strictEqual(s.transitionOffer(bad, scale, 8), false);
});
