'use strict';
const express = require('express');
const db = require('../db');
const auth = require('../auth');
const { wrap } = require('../access');

const r = express.Router();
const LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1'];
const SKILLS = ['listening', 'dialogue', 'explanation', 'reading', 'writing'];

r.get('/courses', auth.requireAuth, wrap(async (req, res) => {
  res.json(await db.many('SELECT * FROM courses ORDER BY id'));
}));

r.post('/courses', auth.requireRole('admin', 'methodist'), wrap(async (req, res) => {
  const { slug, title, domain = 'general' } = req.body || {};
  if (!/^[a-z0-9-]{2,40}$/.test(slug || '') || !title?.uz || !title?.ru) return res.status(400).json({ error: 'bad_course' });
  res.json(await db.one('INSERT INTO courses(slug,title,domain) VALUES ($1,$2,$3) RETURNING *', [slug, title, domain]));
}));

r.get('/topics', auth.requireRole('admin', 'methodist', 'teacher'), wrap(async (req, res) => {
  res.json(await db.many(
    `SELECT t.id, t.course_id, t.title, t.skill, t.task_type, t.status,
            (SELECT array_agg(DISTINCT v.level) FROM variants v WHERE v.topic_id=t.id) AS levels
       FROM topics t WHERE ($1::int IS NULL OR t.course_id=$1) ORDER BY t.id`, [req.query.course_id || null]));
}));

r.get('/topics/:id', auth.requireRole('admin', 'methodist', 'teacher'), wrap(async (req, res) => {
  const t = await db.one('SELECT * FROM topics WHERE id=$1', [req.params.id]);
  if (!t) return res.status(404).json({ error: 'not_found' });
  t.variants = await db.many('SELECT * FROM variants WHERE topic_id=$1 ORDER BY set_no, level', [t.id]);
  res.json(t);
}));

function validActions(actions) {
  return Array.isArray(actions) && actions.length >= 1 && actions.every((a) => /^[a-z0-9_]{2,30}$/.test(a.key) && a.title);
}

r.post('/topics', auth.requireRole('admin', 'methodist'), wrap(async (req, res) => {
  const { course_id, title, skill, task_type = 'open', actions = [] } = req.body || {};
  if (!course_id || !title?.uz || !title?.ru || !SKILLS.includes(skill) || !validActions(actions)) return res.status(400).json({ error: 'bad_topic' });
  const t = await db.one('INSERT INTO topics(course_id,title,skill,task_type,actions) VALUES ($1,$2,$3,$4,$5) RETURNING *',
    [course_id, title, skill, task_type, JSON.stringify(actions)]);
  await db.audit(req.user.id, 'topic.create', 'topics', t.id);
  res.json(t);
}));

r.put('/topics/:id', auth.requireRole('admin', 'methodist'), wrap(async (req, res) => {
  const { title, skill, actions } = req.body || {};
  if (actions && !validActions(actions)) return res.status(400).json({ error: 'bad_actions' });
  if (skill && !SKILLS.includes(skill)) return res.status(400).json({ error: 'bad_skill' });
  const used = await db.one('SELECT 1 FROM publications WHERE topic_id=$1 LIMIT 1', [req.params.id]);
  if (used && actions) return res.status(409).json({ error: 'topic_in_use' });
  const t = await db.one(
    `UPDATE topics SET title=COALESCE($2,title), skill=COALESCE($3,skill), actions=COALESCE($4,actions), status='draft'
      WHERE id=$1 RETURNING *`, [req.params.id, title || null, skill || null, actions ? JSON.stringify(actions) : null]);
  await db.audit(req.user.id, 'topic.update', 'topics', t.id);
  res.json(t);
}));

r.put('/topics/:id/variants/:level/:set', auth.requireRole('admin', 'methodist'), wrap(async (req, res) => {
  const { level, set } = req.params;
  if (!LEVELS.includes(level) || !['1', '2'].includes(set)) return res.status(400).json({ error: 'bad_variant' });
  const { instruction, partner_card, facts = [], supports = [], example, criteria = [] } = req.body || {};
  if (!instruction?.uz || !instruction?.ru || !Array.isArray(criteria) || !criteria.every((c) => c.key && c.title && c.descriptor)) {
    return res.status(400).json({ error: 'bad_variant' });
  }
  const v = await db.one(
    `INSERT INTO variants(topic_id,level,set_no,instruction,partner_card,facts,supports,example,criteria)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
     ON CONFLICT (topic_id,level,set_no) DO UPDATE SET instruction=EXCLUDED.instruction, partner_card=EXCLUDED.partner_card,
       facts=EXCLUDED.facts, supports=EXCLUDED.supports, example=EXCLUDED.example, criteria=EXCLUDED.criteria
     RETURNING *`,
    [req.params.id, level, Number(set), instruction, partner_card || null, JSON.stringify(facts), JSON.stringify(supports), example || null, JSON.stringify(criteria)]);
  await db.query("UPDATE topics SET status='draft' WHERE id=$1", [req.params.id]);
  await db.audit(req.user.id, 'variant.upsert', 'variants', v.id);
  res.json(v);
}));

// Методист утверждает тему: должны быть все пять уровней основного набора, у каждого — критерии
r.post('/topics/:id/approve', auth.requireRole('admin', 'methodist'), wrap(async (req, res) => {
  const vs = await db.many('SELECT level, criteria FROM variants WHERE topic_id=$1 AND set_no=1', [req.params.id]);
  const have = new Set(vs.filter((v) => v.criteria.length).map((v) => v.level));
  const missing = LEVELS.filter((l) => !have.has(l));
  if (missing.length) return res.status(400).json({ error: 'variants_missing', details: missing });
  const t = await db.one("UPDATE topics SET status='approved', approved_by=$2 WHERE id=$1 RETURNING *", [req.params.id, req.user.id]);
  await db.audit(req.user.id, 'topic.approve', 'topics', t.id);
  res.json(t);
}));

module.exports = r;
