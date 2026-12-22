'use strict';
const db = require('../db');

// Настраиваемые параметры (раздел 8 ТЗ). Значения по умолчанию.
const DEFAULTS = {
  action_points: { full: 8, partial: 4, none: 0 },  // баллы за общее действие
  actions_count: 5,                                   // число общих действий
  criteria_count: 4,                                  // число уровневых критериев
  criterion_max: 4,                                   // максимум за критерий
  criterion_multiplier: 3.75,                         // 4 × 4 × 3,75 = 60
  mark_thresholds: { '5': 90, '4': 75, '3': 60 },    // сверить с положением ТашМИ
  transition_offer: { works: 2, min_score: 85 },      // предложение пробы следующего уровня
  transition_trial_min: 70,
  check_attempts: 2,                                  // число зачётных попыток
  double_check_share: 0.10,                           // доля двойной проверки
  discrepancy_limit: 10,                              // допустимое расхождение проверяющих
  survey_min_responses: 10,
  recording_retention_days: 540,                      // ~ до конца следующего учебного года
  minimum_thresholds: null,                           // {action_key: min_points}; null — «Минимум не настроен»
};

async function getAll() {
  const rows = await db.many('SELECT key, value FROM settings');
  const out = JSON.parse(JSON.stringify(DEFAULTS));
  for (const r of rows) out[r.key] = r.value;
  return out;
}

function validate(s) {
  const errors = [];
  const ap = s.action_points;
  if (!ap || !(ap.full > ap.partial && ap.partial >= ap.none && ap.none >= 0)) errors.push('action_points');
  const max = ap.full * s.actions_count + s.criterion_multiplier * s.criteria_count * s.criterion_max;
  if (Math.abs(max - 100) > 1e-9) errors.push('total_max_must_be_100');
  const t = s.mark_thresholds;
  if (!t || !(t['5'] > t['4'] && t['4'] > t['3'] && t['3'] > 0 && t['5'] <= 100)) errors.push('mark_thresholds');
  if (!(s.check_attempts >= 1 && s.check_attempts <= 5)) errors.push('check_attempts');
  if (!(s.double_check_share >= 0 && s.double_check_share <= 1)) errors.push('double_check_share');
  return errors;
}

async function update(patch, userId) {
  const current = await getAll();
  const next = { ...current, ...patch };
  const errors = validate(next);
  if (errors.length) {
    const e = new Error('invalid_settings');
    e.status = 400;
    e.details = errors;
    throw e;
  }
  for (const [k, v] of Object.entries(patch)) {
    if (!(k in DEFAULTS)) continue;
    await db.query(
      `INSERT INTO settings(key, value, updated_by, updated_at) VALUES ($1,$2,$3,now())
       ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value, updated_by=EXCLUDED.updated_by, updated_at=now()`,
      [k, JSON.stringify(v), userId]
    );
  }
  await db.audit(userId, 'settings.update', 'settings', null, patch);
  return getAll();
}

module.exports = { DEFAULTS, getAll, update, validate };
