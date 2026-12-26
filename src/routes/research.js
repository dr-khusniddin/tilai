'use strict';
// Исследовательские выгрузки: только обезличенные коды, только студенты с согласием на исследование.
const express = require('express');
const db = require('../db');
const auth = require('../auth');
const { wrap } = require('../access');

const r = express.Router();
const researcher = auth.requireRole('researcher', 'admin', 'methodist');

function csv(rows, columns) {
  const esc = (v) => {
    if (v == null) return '';
    const s = typeof v === 'object' ? JSON.stringify(v) : String(v);
    return /[",\n;]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  return '\uFEFF' + [columns.join(','), ...rows.map((r) => columns.map((c) => esc(r[c])).join(','))].join('\n');
}

function send(res, name, rows, columns) {
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${name}"`);
  res.send(csv(rows, columns));
}

const CONSENTED = `EXISTS (SELECT 1 FROM consents c WHERE c.user_id = asg.student_id AND c.kind='research' AND c.granted)`;

// Длинный формат: одна строка = одна оценка одного действия или критерия одним проверяющим
r.get('/research/scores.csv', researcher, wrap(async (req, res) => {
  const rows = await db.many(
    `SELECT ps.code AS student, g.name AS group_name, g.research_arm AS arm, g.stream, t.skill, t.title->>'en' AS topic,
            asg.level, v.set_no, at.id AS attempt_id, at.attempt_no, p.kind AS pub_kind, rv.kind AS review_kind,
            'R' || rv.reviewer_id AS reviewer, rv.created_at::date AS date, rv.score AS attempt_score, rv.ai_agreed,
            item.key AS item, item.type AS item_type, item.value
       FROM reviews rv JOIN attempts at ON at.id=rv.attempt_id JOIN assignments asg ON asg.id=at.assignment_id
       JOIN publications p ON p.id=asg.publication_id JOIN groups g ON g.id=p.group_id JOIN topics t ON t.id=p.topic_id
       JOIN variants v ON v.id=at.variant_id JOIN pseudonyms ps ON ps.user_id=asg.student_id
       CROSS JOIN LATERAL (
         SELECT k AS key, 'action' AS type, (val->>'points')::numeric AS value FROM jsonb_each(rv.actions) AS x(k, val)
         UNION ALL
         SELECT k, 'criterion', (val->>'score')::numeric FROM jsonb_each(rv.criteria) AS y(k, val)
       ) item
      WHERE ${CONSENTED} ORDER BY at.id, rv.id, item.type, item.key`);
  send(res, 'tilai_scores_long.csv', rows,
    ['student', 'group_name', 'arm', 'stream', 'skill', 'topic', 'level', 'set_no', 'attempt_id', 'attempt_no', 'pub_kind', 'review_kind', 'reviewer', 'date', 'attempt_score', 'ai_agreed', 'item', 'item_type', 'value']);
}));

// Согласие ИИ и человека: предложение ИИ рядом с итоговой оценкой первого проверяющего
r.get('/research/ai_agreement.csv', researcher, wrap(async (req, res) => {
  const rows = await db.many(
    `SELECT ps.code AS student, asg.level, at.id AS attempt_id, s.model, item.key AS item, item.type AS item_type,
            item.ai_value, item.human_value, (s.payload->>'next_level_readiness')::int AS next_level_readiness
       FROM attempts at JOIN assignments asg ON asg.id=at.assignment_id JOIN pseudonyms ps ON ps.user_id=asg.student_id
       JOIN LATERAL (SELECT * FROM ai_suggestions s WHERE s.attempt_id=at.id AND s.error IS NULL ORDER BY s.id DESC LIMIT 1) s ON true
       JOIN LATERAL (SELECT * FROM reviews rv WHERE rv.attempt_id=at.id AND rv.kind='first' ORDER BY rv.id LIMIT 1) rv ON true
       CROSS JOIN LATERAL (
         SELECT k AS key, 'action' AS type, (s.payload->'actions'->k->>'points')::numeric AS ai_value, (rv.actions->k->>'points')::numeric AS human_value
           FROM jsonb_object_keys(rv.actions) AS k
         UNION ALL
         SELECT k, 'criterion', (s.payload->'criteria'->k->>'score')::numeric, (rv.criteria->k->>'score')::numeric
           FROM jsonb_object_keys(rv.criteria) AS k
       ) item
      WHERE at.mode='check' AND ${CONSENTED} ORDER BY at.id`);
  send(res, 'tilai_ai_vs_human.csv', rows, ['student', 'level', 'attempt_id', 'model', 'item', 'item_type', 'ai_value', 'human_value', 'next_level_readiness']);
}));

// Самоотчёты о самочувствии + поведенческие данные попытки (практика тоже — только с согласием)
r.get('/research/self_reports.csv', researcher, wrap(async (req, res) => {
  const rows = await db.many(
    `SELECT ps.code AS student, g.name AS group_name, g.research_arm AS arm, asg.level, t.skill, sr.phase,
            sr.calm, sr.confidence, sr.others_effect, at.mode, at.id AS attempt_id,
            (at.meta->>'duration_ms')::int AS duration_ms, (at.meta->>'hints_opened')::int AS hints_opened,
            (at.meta->>'recordings')::int AS recordings, sr.created_at
       FROM self_reports sr JOIN assignments asg ON asg.id=sr.assignment_id
       JOIN publications p ON p.id=asg.publication_id JOIN groups g ON g.id=p.group_id JOIN topics t ON t.id=p.topic_id
       JOIN pseudonyms ps ON ps.user_id=asg.student_id LEFT JOIN attempts at ON at.id=sr.attempt_id
      WHERE ${CONSENTED} ORDER BY sr.created_at`);
  send(res, 'tilai_self_reports.csv', rows,
    ['student', 'group_name', 'arm', 'level', 'skill', 'phase', 'calm', 'confidence', 'others_effect', 'mode', 'attempt_id', 'duration_ms', 'hints_opened', 'recordings', 'created_at']);
}));

// Число репетиций (практика) — обезличенно и только с согласием
r.get('/research/practice.csv', researcher, wrap(async (req, res) => {
  const rows = await db.many(
    `SELECT ps.code AS student, t.skill, asg.level, asg.id AS assignment_id,
            count(*) FILTER (WHERE at.mode='practice' AND at.status<>'draft')::int AS practice_attempts,
            max(at.final_score) FILTER (WHERE at.mode='check' AND at.status='published') AS best_check_score
       FROM assignments asg JOIN attempts at ON at.assignment_id=asg.id JOIN publications p ON p.id=asg.publication_id
       JOIN topics t ON t.id=p.topic_id JOIN pseudonyms ps ON ps.user_id=asg.student_id
      WHERE ${CONSENTED} GROUP BY ps.code, t.skill, asg.level, asg.id ORDER BY ps.code`);
  send(res, 'tilai_practice.csv', rows, ['student', 'skill', 'level', 'assignment_id', 'practice_attempts', 'best_check_score']);
}));

// Сводка для методиста по итогам пилота
// Входная диагностика: одна строка = одна попытка диагностики
r.get('/research/placement.csv', researcher, wrap(async (req, res) => {
  const rows = await db.many(
    `SELECT ps.code AS student, pt.id AS test_id, pt.started_at::date AS date, pt.status,
            extract(epoch FROM (pt.finished_at - pt.started_at))::int AS seconds,
            pt.result->>'overall' AS overall, (pt.result->>'correct')::int AS correct, (pt.result->>'total')::int AS total,
            pt.result->'sections'->>'listening' AS listening, pt.result->'sections'->>'reading' AS reading,
            pt.result->'sections'->>'grammar' AS grammar, pt.result->'sections'->>'vocabulary' AS vocabulary,
            pt.writing_level, coalesce(array_length(regexp_split_to_array(trim(pt.writing_text), '\\s+'), 1), 0) AS writing_words,
            pt.tts_missing, pt.applied_at IS NOT NULL AS applied, pt.blocks
       FROM placement_tests pt JOIN pseudonyms ps ON ps.user_id=pt.user_id
      WHERE EXISTS (SELECT 1 FROM consents c WHERE c.user_id=pt.user_id AND c.kind='research' AND c.granted)
      ORDER BY pt.started_at`);
  send(res, 'tilai_placement.csv', rows,
    ['student', 'test_id', 'date', 'status', 'seconds', 'overall', 'correct', 'total', 'listening', 'reading', 'grammar', 'vocabulary', 'writing_level', 'writing_words', 'tts_missing', 'applied', 'blocks']);
}));

r.get('/research/summary', researcher, wrap(async (req, res) => {
  const q = async (sql) => (await db.one(sql)) || {};
  res.json({
    double_checked: await q(`SELECT count(DISTINCT attempt_id)::int AS n FROM reviews WHERE kind='second'`),
    resolutions: await q(`SELECT count(*)::int AS n FROM reviews WHERE kind='resolution'`),
    disputes: await q(`SELECT count(*)::int AS n, count(*) FILTER (WHERE status='open')::int AS open FROM disputes`),
    ai_agreement: await q(`SELECT round(100.0 * avg(CASE WHEN ai_agreed THEN 1 ELSE 0 END), 1) AS pct FROM reviews WHERE kind='first' AND ai_agreed IS NOT NULL`),
    self_reports: await q(`SELECT count(*)::int AS n FROM self_reports`),
    placement: await q(`SELECT count(*) FILTER (WHERE status='done')::int AS n FROM placement_tests`),
  });
}));

module.exports = r;
