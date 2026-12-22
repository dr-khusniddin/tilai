'use strict';
const express = require('express');
const db = require('../db');
const auth = require('../auth');
const settings = require('../services/settings');
const journal = require('../services/journal');
const wf = require('../services/workflow');
const ai = require('../services/ai');
const { wrap, canManageGroup, canReview, teacherGroupIds, STAFF } = require('../access');

const r = express.Router();
const staff = auth.requireRole('admin', 'methodist', 'teacher');

// ---------- публикация темы группе: каждый студент получает вариант своего уровня ----------
r.post('/groups/:id/publications', staff, wrap(async (req, res) => {
  const groupId = Number(req.params.id);
  if (!(await canManageGroup(req.user, groupId))) return res.status(403).json({ error: 'forbidden' });
  const { topic_id, kind = 'lesson', due_date, minimum_level = 'A2' } = req.body || {};
  const topic = await db.one('SELECT * FROM topics WHERE id=$1', [topic_id]);
  if (!topic) return res.status(404).json({ error: 'topic_not_found' });
  if (topic.status !== 'approved') return res.status(409).json({ error: 'topic_not_approved' });
  const scale = await settings.getAll();
  const students = await db.many(
    "SELECT u.id FROM group_members gm JOIN users u ON u.id=gm.user_id WHERE gm.group_id=$1 AND u.role='student' AND u.active AND u.status='active'", [groupId]);
  const levels = await journal.currentLevels(students.map((s) => s.id));
  const result = await db.tx(async (c) => {
    const pub = (await c.query(
      'INSERT INTO publications(group_id, topic_id, kind, due_date, scale, published_by) VALUES ($1,$2,$3,$4,$5,$6) RETURNING *',
      [groupId, topic.id, kind, due_date || null, JSON.stringify({ ...scale, minimum_level: kind === 'minimum' ? minimum_level : undefined }), req.user.id])).rows[0];
    const skipped = [];
    let assigned = 0;
    for (const s of students) {
      const level = kind === 'minimum' ? minimum_level : levels[s.id]?.[topic.skill]?.level;
      if (!level || level === 'pending') { skipped.push({ student_id: s.id, reason: 'level_pending' }); continue; }
      const v = (await c.query('SELECT id FROM variants WHERE topic_id=$1 AND level=$2 ORDER BY set_no LIMIT 1', [topic.id, level])).rows[0];
      if (!v) { skipped.push({ student_id: s.id, reason: 'variant_missing', level }); continue; }
      await c.query('INSERT INTO assignments(publication_id, student_id, variant_id, level) VALUES ($1,$2,$3,$4)', [pub.id, s.id, v.id, level]);
      assigned++;
    }
    return { publication: pub, assigned, skipped };
  });
  await db.audit(req.user.id, 'publication.create', 'publications', result.publication.id, { assigned: result.assigned });
  res.json(result);
}));

r.get('/groups/:id/publications', staff, wrap(async (req, res) => {
  if (!(await canManageGroup(req.user, req.params.id))) return res.status(403).json({ error: 'forbidden' });
  res.json(await db.many(
    `SELECT p.id, p.kind, p.due_date, p.created_at, t.title, t.skill,
            (SELECT json_agg(json_build_object('assignment_id', a.id, 'student_id', a.student_id, 'level', a.level, 'partner_id', a.partner_id,
                    'full_name', u.full_name) ORDER BY u.full_name)
               FROM assignments a JOIN users u ON u.id=a.student_id WHERE a.publication_id=p.id) AS assignments
       FROM publications p JOIN topics t ON t.id=p.topic_id WHERE p.group_id=$1 ORDER BY p.created_at DESC`, [req.params.id]));
}));

// Назначить партнёра (студент, который играет пациента)
r.post('/assignments/:id/partner', staff, wrap(async (req, res) => {
  const a = await db.one('SELECT a.*, p.group_id FROM assignments a JOIN publications p ON p.id=a.publication_id WHERE a.id=$1', [req.params.id]);
  if (!a) return res.status(404).json({ error: 'not_found' });
  if (!(await canManageGroup(req.user, a.group_id))) return res.status(403).json({ error: 'forbidden' });
  const pid = req.body?.partner_id ? Number(req.body.partner_id) : null;
  if (pid === a.student_id) return res.status(400).json({ error: 'self_partner' });
  await db.query('UPDATE assignments SET partner_id=$2 WHERE id=$1', [a.id, pid]);
  res.json({ ok: true });
}));

r.get('/groups/:id/journal', staff, wrap(async (req, res) => {
  if (!(await canManageGroup(req.user, req.params.id))) return res.status(403).json({ error: 'forbidden' });
  res.json(await journal.groupJournal(req.params.id));
}));

r.get('/students/:id/potential', staff, wrap(async (req, res) => {
  const groups = await db.many('SELECT group_id FROM group_members WHERE user_id=$1', [req.params.id]);
  let ok = STAFF.includes(req.user.role);
  for (const g of groups) if (await canManageGroup(req.user, g.group_id)) ok = true;
  if (!ok) return res.status(403).json({ error: 'forbidden' });
  res.json(await journal.potential(req.params.id));
}));

// ---------- очередь проверки (слепая: код вместо имени) ----------
r.get('/reviews/queue', staff, wrap(async (req, res) => {
  const groupIds = await teacherGroupIds(req.user);
  const rows = await db.many(
    `SELECT at.id, at.status, at.attempt_no, at.submitted_at, asg.level, ps.code, t.title, p.kind AS pub_kind, g.name AS group_name,
            q.kind AS queue_kind, (at.transcript IS NOT NULL) AS has_transcript
       FROM attempts at JOIN assignments asg ON asg.id=at.assignment_id
       JOIN publications p ON p.id=asg.publication_id JOIN groups g ON g.id=p.group_id
       JOIN topics t ON t.id=p.topic_id LEFT JOIN pseudonyms ps ON ps.user_id=asg.student_id
       LEFT JOIN review_queue q ON q.attempt_id=at.id AND q.done=false AND q.reviewer_id=$2
      WHERE at.mode='check' AND (
              (at.status IN ('submitted','ai_ready','not_observed') AND p.group_id = ANY($1))
           OR (at.status IN ('second_review','under_review') AND q.reviewer_id=$2))
      ORDER BY at.submitted_at`, [groupIds, req.user.id]);
  res.json(rows);
}));

r.get('/attempts/:id/review', staff, wrap(async (req, res) => {
  if (!(await canReview(req.user, req.params.id))) return res.status(403).json({ error: 'forbidden' });
  const { attempt, topic, variant } = await wf.attemptContext(req.params.id);
  if (attempt.mode !== 'check') return res.status(403).json({ error: 'practice_private' });
  const code = await db.one('SELECT code FROM pseudonyms WHERE user_id=$1', [attempt.student_id]);
  const aiS = await wf.latestAi(attempt.id);
  const aiErr = await db.one('SELECT error, created_at FROM ai_suggestions WHERE attempt_id=$1 AND error IS NOT NULL ORDER BY id DESC LIMIT 1', [attempt.id]);
  const queue = await db.one('SELECT kind FROM review_queue WHERE attempt_id=$1 AND reviewer_id=$2 AND done=false', [attempt.id, req.user.id]);
  // Вторая проверка независимая: первую оценку не показываем. При пересмотре и споре — показываем все.
  let reviews = [];
  let disputes = [];
  if (attempt.status === 'under_review' || attempt.status === 'published' || attempt.status === 'not_observed') {
    reviews = await db.many('SELECT kind, actions, criteria, not_observed, total, score, comment, created_at FROM reviews WHERE attempt_id=$1 ORDER BY id', [attempt.id]);
    disputes = await db.many('SELECT item_key, message, status, resolution, created_at FROM disputes WHERE attempt_id=$1 ORDER BY id', [attempt.id]);
  }
  res.json({
    id: attempt.id, status: attempt.status, attempt_no: attempt.attempt_no, code: code?.code, level: variant.level,
    pub_kind: attempt.pub_kind, queue_kind: queue?.kind || null,
    transcript: attempt.transcript, transcript_source: attempt.transcript_source, answer_text: attempt.answer_text,
    has_audio: !!attempt.audio_path, meta: attempt.meta, submitted_at: attempt.submitted_at,
    topic: { title: topic.title, actions: topic.actions.map(({ keywords, ...a }) => a), skill: topic.skill },
    variant: { level: variant.level, set_no: variant.set_no, instruction: variant.instruction, facts: variant.facts, supports: variant.supports,
      example: variant.example, criteria: attempt.pub_kind === 'minimum' ? [] : variant.criteria, partner_card: variant.partner_card },
    ai: aiS ? aiS.payload : null, ai_error: aiErr && !aiS ? aiErr.error : null, ai_enabled: ai.enabled(),
    scale: attempt.scale, reviews, disputes,
  });
}));

// Расшифровку вводит/исправляет проверяющий (если whisper не настроен или ошибся)
r.put('/attempts/:id/transcript', staff, wrap(async (req, res) => {
  if (!(await canReview(req.user, req.params.id))) return res.status(403).json({ error: 'forbidden' });
  const text = String(req.body?.transcript || '').trim();
  if (!text) return res.status(400).json({ error: 'empty' });
  await db.query("UPDATE attempts SET transcript=$2, transcript_source='teacher' WHERE id=$1", [req.params.id, text]);
  await db.audit(req.user.id, 'attempt.transcript', 'attempts', Number(req.params.id));
  res.json({ ok: true });
}));

r.post('/attempts/:id/ai', staff, wrap(async (req, res) => {
  if (!(await canReview(req.user, req.params.id))) return res.status(403).json({ error: 'forbidden' });
  res.json(await wf.runAi(req.params.id));
}));

r.post('/attempts/:id/review', staff, wrap(async (req, res) => {
  if (!(await canReview(req.user, req.params.id))) return res.status(403).json({ error: 'forbidden' });
  const out = await wf.saveReview(Number(req.params.id), req.user, req.body || {});
  await db.audit(req.user.id, 'review.save', 'attempts', Number(req.params.id), { status: out.status, kind: out.review.kind });
  res.json({ status: out.status, diff: out.diff, score: out.review.score });
}));

// Аудио ответа: студент-владелец или проверяющий
r.get('/attempts/:id/audio', auth.requireAuth, wrap(async (req, res) => {
  const a = await db.one('SELECT at.mode, asg.student_id FROM attempts at JOIN assignments asg ON asg.id=at.assignment_id WHERE at.id=$1', [req.params.id]);
  if (!a) return res.status(404).end();
  const owner = a.student_id === req.user.id;
  if (!owner && !(a.mode === 'check' && (await canReview(req.user, req.params.id)))) return res.status(403).end();
  const f = await db.one('SELECT mime, data FROM audio_files WHERE attempt_id=$1', [req.params.id]);
  if (!f) return res.status(404).end();
  await db.audit(req.user.id, 'audio.access', 'attempts', Number(req.params.id));
  res.setHeader('Cache-Control', 'private, no-store');
  res.type(f.mime).send(f.data);
}));

module.exports = r;
