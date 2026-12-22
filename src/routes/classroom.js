'use strict';
// Приглашение в группу, расписание, табель посещаемости и сводные панели ролей.
const express = require('express');
const crypto = require('crypto');
const db = require('../db');
const auth = require('../auth');
const { wrap, canManageGroup, teacherGroupIds, STAFF } = require('../access');

const r = express.Router();
const staff = auth.requireRole('admin', 'methodist', 'teacher');

function inviteCode() {
  // без похожих символов (0/O, 1/I)
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return Array.from(crypto.randomBytes(6), (b) => abc[b % abc.length]).join('');
}

async function guard(req, res) {
  if (!(await canManageGroup(req.user, req.params.id))) { res.status(403).json({ error: 'forbidden' }); return false; }
  return true;
}

r.post('/groups/:id/invite', staff, wrap(async (req, res) => {
  if (!(await guard(req, res))) return;
  const { open, regenerate } = req.body || {};
  const g = await db.one('SELECT invite_code FROM groups WHERE id=$1', [req.params.id]);
  const codeV = regenerate || !g.invite_code ? inviteCode() : g.invite_code;
  const out = await db.one('UPDATE groups SET invite_code=$2, invite_open=COALESCE($3, invite_open) WHERE id=$1 RETURNING invite_code, invite_open',
    [req.params.id, codeV, typeof open === 'boolean' ? open : null]);
  await db.audit(req.user.id, 'group.invite', 'groups', Number(req.params.id), out);
  res.json(out);
}));

// ---------- расписание ----------
r.get('/groups/:id/schedule', auth.requireAuth, wrap(async (req, res) => {
  const member = await db.one('SELECT 1 FROM group_members WHERE group_id=$1 AND user_id=$2', [req.params.id, req.user.id]);
  if (!member && !(await canManageGroup(req.user, req.params.id))) return res.status(403).json({ error: 'forbidden' });
  res.json(await db.many("SELECT id, weekday, to_char(starts_at,'HH24:MI') AS starts_at, to_char(ends_at,'HH24:MI') AS ends_at, room FROM schedule WHERE group_id=$1 ORDER BY weekday, starts_at", [req.params.id]));
}));

r.post('/groups/:id/schedule', staff, wrap(async (req, res) => {
  if (!(await guard(req, res))) return;
  const { weekday, starts_at, ends_at, room } = req.body || {};
  const time = /^([01]\d|2[0-3]):[0-5]\d$/;
  if (!(weekday >= 1 && weekday <= 7) || !time.test(starts_at || '') || !time.test(ends_at || '') || ends_at <= starts_at) {
    return res.status(400).json({ error: 'bad_schedule' });
  }
  res.json(await db.one('INSERT INTO schedule(group_id, weekday, starts_at, ends_at, room) VALUES ($1,$2,$3,$4,$5) RETURNING id',
    [req.params.id, weekday, starts_at, ends_at, room || null]));
}));

r.delete('/groups/:id/schedule/:sid', staff, wrap(async (req, res) => {
  if (!(await guard(req, res))) return;
  await db.query('DELETE FROM schedule WHERE id=$1 AND group_id=$2', [req.params.sid, req.params.id]);
  res.json({ ok: true });
}));

// ---------- табель посещаемости ----------
function monthRange(month) {
  const m = /^(\d{4})-(\d{2})$/.exec(month || '');
  const now = new Date();
  const y = m ? Number(m[1]) : now.getFullYear();
  const mo = m ? Number(m[2]) : now.getMonth() + 1;
  const from = `${y}-${String(mo).padStart(2, '0')}-01`;
  const last = new Date(Date.UTC(y, mo, 0)).getUTCDate();
  return { from, to: `${y}-${String(mo).padStart(2, '0')}-${last}`, y, mo, last };
}

r.get('/groups/:id/attendance', staff, wrap(async (req, res) => {
  if (!(await guard(req, res))) return;
  const { from, to, y, mo, last } = monthRange(req.query.month);
  const slots = await db.many('SELECT DISTINCT weekday FROM schedule WHERE group_id=$1', [req.params.id]);
  const weekdays = new Set(slots.map((s) => s.weekday));
  // дни занятий по расписанию + дни, где уже есть отметки
  const marks = await db.many("SELECT user_id, to_char(day,'YYYY-MM-DD') AS day, status FROM attendance WHERE group_id=$1 AND day BETWEEN $2 AND $3", [req.params.id, from, to]);
  const days = new Set(marks.map((m) => m.day));
  for (let d = 1; d <= last; d++) {
    const date = new Date(Date.UTC(y, mo - 1, d));
    const wd = ((date.getUTCDay() + 6) % 7) + 1;
    if (weekdays.has(wd)) days.add(date.toISOString().slice(0, 10));
  }
  const students = await db.many(
    "SELECT u.id, u.full_name FROM group_members gm JOIN users u ON u.id=gm.user_id WHERE gm.group_id=$1 AND u.role='student' AND u.status='active' ORDER BY u.full_name", [req.params.id]);
  res.json({ month: `${y}-${String(mo).padStart(2, '0')}`, days: [...days].sort(), students, marks });
}));

r.put('/groups/:id/attendance', staff, wrap(async (req, res) => {
  if (!(await guard(req, res))) return;
  const { day, marks } = req.body || {};
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day || '')) return res.status(400).json({ error: 'bad_day' });
  const members = new Set((await db.many('SELECT user_id FROM group_members WHERE group_id=$1', [req.params.id])).map((m) => m.user_id));
  for (const [uid, status] of Object.entries(marks || {})) {
    if (!members.has(Number(uid))) continue;
    if (status === null || status === '') {
      await db.query('DELETE FROM attendance WHERE group_id=$1 AND user_id=$2 AND day=$3', [req.params.id, uid, day]);
    } else if (['present', 'absent', 'late', 'excused'].includes(status)) {
      await db.query(
        `INSERT INTO attendance(group_id,user_id,day,status,marked_by) VALUES ($1,$2,$3,$4,$5)
         ON CONFLICT (group_id,user_id,day) DO UPDATE SET status=EXCLUDED.status, marked_by=EXCLUDED.marked_by, marked_at=now()`,
        [req.params.id, uid, day, status, req.user.id]);
    }
  }
  res.json({ ok: true });
}));

// ---------- сводные панели ----------
r.get('/dashboard', auth.requireAuth, wrap(async (req, res) => {
  const u = req.user;
  if (u.role === 'student') {
    const groups = await db.many(
      `SELECT g.id, g.name, c.title AS course_title, t.full_name AS teacher_name FROM group_members gm JOIN groups g ON g.id=gm.group_id
         JOIN courses c ON c.id=g.course_id LEFT JOIN users t ON t.id=g.teacher_id WHERE gm.user_id=$1`, [u.id]);
    const schedule = await db.many(
      `SELECT s.weekday, to_char(s.starts_at,'HH24:MI') AS starts_at, to_char(s.ends_at,'HH24:MI') AS ends_at, s.room, g.name AS group_name
         FROM schedule s JOIN group_members gm ON gm.group_id=s.group_id JOIN groups g ON g.id=s.group_id WHERE gm.user_id=$1 ORDER BY s.weekday, s.starts_at`, [u.id]);
    const stats = await db.one(
      `SELECT count(*) FILTER (WHERE NOT EXISTS (SELECT 1 FROM attempts a WHERE a.assignment_id=asg.id AND a.mode='check' AND a.status<>'draft'))::int AS open_tasks,
              count(*)::int AS all_tasks
         FROM assignments asg WHERE asg.student_id=$1`, [u.id]);
    const practice = await db.one(
      "SELECT count(*)::int AS n FROM attempts a JOIN assignments asg ON asg.id=a.assignment_id WHERE asg.student_id=$1 AND a.mode='practice' AND a.status<>'draft'", [u.id]);
    const recent = await db.many(
      `SELECT a.id, a.final_score, a.final_mark, a.published_at, t.title, asg.level FROM attempts a JOIN assignments asg ON asg.id=a.assignment_id
         JOIN publications p ON p.id=asg.publication_id JOIN topics t ON t.id=p.topic_id
        WHERE asg.student_id=$1 AND a.mode='check' AND a.status='published' ORDER BY a.published_at DESC LIMIT 5`, [u.id]);
    return res.json({ role: 'student', groups, schedule, stats: { ...stats, practice: practice.n }, recent });
  }
  if (['teacher', 'methodist', 'admin'].includes(u.role)) {
    const ids = await teacherGroupIds(u);
    const stats = await db.one(
      `SELECT (SELECT count(*)::int FROM groups WHERE id = ANY($1)) AS groups,
              (SELECT count(DISTINCT gm.user_id)::int FROM group_members gm JOIN users s ON s.id=gm.user_id WHERE gm.group_id = ANY($1) AND s.role='student' AND s.status='active') AS students,
              (SELECT count(DISTINCT gm.user_id)::int FROM group_members gm JOIN users s ON s.id=gm.user_id WHERE gm.group_id = ANY($1) AND s.status='pending') AS pending,
              (SELECT count(*)::int FROM attempts a JOIN assignments asg ON asg.id=a.assignment_id JOIN publications p ON p.id=asg.publication_id
                 WHERE p.group_id = ANY($1) AND a.mode='check' AND a.status IN ('submitted','ai_ready','not_observed')) AS to_review,
              (SELECT count(*)::int FROM review_queue q WHERE q.reviewer_id=$2 AND NOT q.done) AS assigned,
              (SELECT count(*)::int FROM publications WHERE group_id = ANY($1)) AS publications,
              (SELECT count(*)::int FROM disputes d WHERE d.status='open') AS disputes`, [ids, u.id]);
    const today = ((new Date().getDay() + 6) % 7) + 1;
    const todayLessons = await db.many(
      `SELECT s.group_id, g.name, to_char(s.starts_at,'HH24:MI') AS starts_at, to_char(s.ends_at,'HH24:MI') AS ends_at, s.room
         FROM schedule s JOIN groups g ON g.id=s.group_id WHERE s.group_id = ANY($1) AND s.weekday=$2 ORDER BY s.starts_at`, [ids, today]);
    const recent = await db.many(
      `SELECT a.id, a.status, a.submitted_at, ps.code, asg.level, t.title, g.name AS group_name
         FROM attempts a JOIN assignments asg ON asg.id=a.assignment_id JOIN publications p ON p.id=asg.publication_id
         JOIN groups g ON g.id=p.group_id JOIN topics t ON t.id=p.topic_id LEFT JOIN pseudonyms ps ON ps.user_id=asg.student_id
        WHERE p.group_id = ANY($1) AND a.mode='check' AND a.status <> 'draft' ORDER BY a.submitted_at DESC NULLS LAST LIMIT 8`, [ids]);
    const extra = STAFF.includes(u.role) ? await db.one(
      `SELECT (SELECT count(*)::int FROM users WHERE status='active') AS users,
              (SELECT count(*)::int FROM users WHERE role='teacher' AND active) AS teachers,
              (SELECT count(*)::int FROM topics) AS topics,
              (SELECT count(*)::int FROM topics WHERE status='draft') AS draft_topics`) : {};
    return res.json({ role: u.role, stats: { ...stats, ...extra }, today: todayLessons, recent });
  }
  res.json({ role: u.role });
}));

module.exports = { router: r, inviteCode };
