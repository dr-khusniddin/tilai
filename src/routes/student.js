'use strict';
const express = require('express');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const multer = require('multer');
const db = require('../db');
const auth = require('../auth');
const config = require('../config');
const wf = require('../services/workflow');
const journal = require('../services/journal');
const scoring = require('../services/scoring');
const { wrap } = require('../access');

const r = express.Router();
const student = auth.requireRole('student');

fs.mkdirSync(config.uploadsDir, { recursive: true });
const upload = multer({
  storage: multer.diskStorage({
    destination: config.uploadsDir,
    filename: (_req, file, cb) => cb(null, crypto.randomBytes(16).toString('hex') + (path.extname(file.originalname || '').slice(0, 6) || '.webm')),
  }),
  limits: { fileSize: config.maxAudioMb * 1024 * 1024 },
  fileFilter: (_req, file, cb) => cb(null, /^audio\//.test(file.mimetype) || file.mimetype === 'video/webm'),
});

async function consent(userId, kind) {
  const c = await db.one('SELECT granted FROM consents WHERE user_id=$1 AND kind=$2', [userId, kind]);
  return !!c?.granted;
}

r.get('/my/assignments', student, wrap(async (req, res) => {
  const rows = await db.many(
    `SELECT asg.id, asg.level, p.kind, p.due_date, p.created_at, t.title, t.skill, p.scale->'check_attempts' AS check_attempts,
            (SELECT count(*)::int FROM attempts a WHERE a.assignment_id=asg.id AND a.mode='check' AND a.status<>'draft') AS used,
            (SELECT max(a.final_score) FROM attempts a WHERE a.assignment_id=asg.id AND a.mode='check' AND a.status='published') AS best,
            (SELECT a.status FROM attempts a WHERE a.assignment_id=asg.id AND a.mode='check' AND a.status NOT IN ('draft','published') ORDER BY a.id DESC LIMIT 1) AS pending
       FROM assignments asg JOIN publications p ON p.id=asg.publication_id JOIN topics t ON t.id=p.topic_id
      WHERE asg.student_id=$1 ORDER BY p.created_at DESC`, [req.user.id]);
  res.json(rows);
}));

r.get('/my/assignments/:id', student, wrap(async (req, res) => {
  const asg = await db.one(
    `SELECT asg.*, p.kind, p.due_date, p.scale, t.title, t.skill, t.actions
       FROM assignments asg JOIN publications p ON p.id=asg.publication_id JOIN topics t ON t.id=p.topic_id
      WHERE asg.id=$1 AND asg.student_id=$2`, [req.params.id, req.user.id]);
  if (!asg) return res.status(404).json({ error: 'not_found' });
  const variant = await db.one('SELECT * FROM variants WHERE id=$1', [asg.variant_id]);
  const attempts = await db.many(
    `SELECT id, mode, attempt_no, status, final_score, final_mark, feedback, submitted_at, published_at, (audio_path IS NOT NULL) AS has_audio
       FROM attempts WHERE assignment_id=$1 ORDER BY id`, [asg.id]);
  const used = attempts.filter((a) => a.mode === 'check' && a.status !== 'draft').length;
  const isMin = asg.kind === 'minimum';
  res.json({
    id: asg.id, kind: asg.kind, level: asg.level, due_date: asg.due_date, title: asg.title, skill: asg.skill,
    instruction: variant.instruction,
    // Студент не видит карточку пациента — только цель, опоры и критерии
    supports: isMin ? [] : variant.supports,
    example: isMin ? null : variant.example,
    actions: asg.actions.map((a) => ({ key: a.key, title: a.title, full: a.full })),
    criteria: isMin ? [] : variant.criteria,
    check_attempts: asg.scale.check_attempts, used,
    recording_consent: await consent(req.user.id, 'recording'),
    attempts: attempts.map((a) => ({
      ...a,
      // во время пересмотра отметка скрыта
      final_score: a.status === 'published' ? a.final_score : null,
      final_mark: a.status === 'published' ? a.final_mark : null,
    })),
  });
}));

r.post('/my/assignments/:id/self-report', student, wrap(async (req, res) => {
  const asg = await db.one('SELECT id FROM assignments WHERE id=$1 AND student_id=$2', [req.params.id, req.user.id]);
  if (!asg) return res.status(404).json({ error: 'not_found' });
  const { phase, calm, confidence, others_effect, note, attempt_id } = req.body || {};
  if (!['pre', 'post'].includes(phase)) return res.status(400).json({ error: 'bad_phase' });
  const v = (x) => (x == null || x === '' ? null : Math.max(1, Math.min(5, Number(x))));
  await db.query(
    'INSERT INTO self_reports(assignment_id, attempt_id, phase, calm, confidence, others_effect, note) VALUES ($1,$2,$3,$4,$5,$6,$7)',
    [asg.id, attempt_id || null, phase, v(calm), v(confidence), v(others_effect), note ? String(note).slice(0, 500) : null]);
  res.json({ ok: true });
}));

r.post('/my/assignments/:id/attempts', student, wrap(async (req, res) => {
  const mode = req.body?.mode === 'check' ? 'check' : 'practice';
  if (!(await consent(req.user.id, 'participation'))) return res.status(403).json({ error: 'consent_required' });
  const a = await wf.startAttempt(Number(req.params.id), req.user.id, mode);
  res.json({ id: a.id, mode: a.mode, attempt_no: a.attempt_no });
}));

r.post('/my/attempts/:id/audio', student, upload.single('audio'), wrap(async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'no_audio' });
  const a = await db.one(
    "SELECT at.id, at.audio_path FROM attempts at JOIN assignments asg ON asg.id=at.assignment_id WHERE at.id=$1 AND asg.student_id=$2 AND at.status='draft'",
    [req.params.id, req.user.id]);
  if (!a || !(await consent(req.user.id, 'recording'))) {
    fs.unlink(req.file.path, () => {});
    return res.status(a ? 403 : 404).json({ error: a ? 'recording_consent_required' : 'not_found' });
  }
  if (a.audio_path) fs.unlink(a.audio_path, () => {});
  await db.query('UPDATE attempts SET audio_path=$2 WHERE id=$1', [a.id, req.file.path]);
  res.json({ ok: true });
}));

r.post('/my/attempts/:id/submit', student, wrap(async (req, res) => {
  const a = await wf.submitAttempt(Number(req.params.id), req.user.id, req.body || {});
  res.json({ id: a.id, status: a.status });
}));

// Подробный разбор — по кнопке «Посмотреть подробнее»
r.get('/my/attempts/:id', student, wrap(async (req, res) => {
  const { attempt, topic, variant, scale } = await wf.attemptContext(req.params.id);
  if (attempt.student_id !== req.user.id) return res.status(404).json({ error: 'not_found' });
  const review = attempt.status === 'published' && attempt.mode === 'check'
    ? await db.one("SELECT actions, criteria FROM reviews WHERE attempt_id=$1 AND kind<>'second' ORDER BY id DESC LIMIT 1", [attempt.id])
    : null;
  const aiS = attempt.mode === 'practice' ? await wf.latestAi(attempt.id) : null;
  res.json({
    id: attempt.id, mode: attempt.mode, status: attempt.status, level: variant.level,
    final_score: attempt.status === 'published' ? attempt.final_score : null,
    final_mark: attempt.status === 'published' ? attempt.final_mark : null,
    feedback: attempt.feedback,
    transcript: attempt.transcript,
    review,
    practice_hint: aiS ? { next_level_readiness: aiS.payload.next_level_readiness } : null,
    actions: topic.actions.map((a) => ({ key: a.key, title: a.title })),
    criteria: variant.criteria.map((c) => ({ key: c.key, title: c.title, descriptor: c.descriptor })),
    scale: { action_full: scale.action_points.full, criterion_max: scale.criterion_max },
    disputes: await db.many('SELECT item_key, message, status, resolution FROM disputes WHERE attempt_id=$1', [attempt.id]),
  });
}));

r.post('/my/attempts/:id/dispute', student, wrap(async (req, res) => {
  const d = await wf.openDispute(Number(req.params.id), req.user.id, req.body?.item_key, req.body?.message);
  await db.audit(req.user.id, 'dispute.open', 'attempts', Number(req.params.id));
  res.json(d);
}));

// Роль «Партнёр»: карточка пациента видна, пока у партнёрской работы нет отправленной попытки
r.get('/my/partner', student, wrap(async (req, res) => {
  const rows = await db.many(
    `SELECT asg.id, t.title, asg.level, v.partner_card, u.full_name AS student_name
       FROM assignments asg JOIN publications p ON p.id=asg.publication_id JOIN topics t ON t.id=p.topic_id
       JOIN variants v ON v.id=asg.variant_id JOIN users u ON u.id=asg.student_id
      WHERE asg.partner_id=$1
        AND NOT EXISTS (SELECT 1 FROM attempts a WHERE a.assignment_id=asg.id AND a.mode='check' AND a.status<>'draft')`, [req.user.id]);
  res.json(rows);
}));

// Личный прогресс: уровни, три показателя потенциала, общий минимум
r.get('/my/progress', student, wrap(async (req, res) => {
  const settings = require('../services/settings');
  const scale = await settings.getAll();
  res.json({
    levels: (await journal.currentLevels([req.user.id]))[req.user.id] || {},
    potential: await journal.potential(req.user.id),
    minimum: await journal.minimumFor(req.user.id, scale),
  });
}));

module.exports = r;
