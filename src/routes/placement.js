'use strict';
// Входная диагностика: студент проходит сразу после регистрации (в том числе пока ждёт одобрения).
const express = require('express');
const auth = require('../auth');
const db = require('../db');
const pl = require('../services/placement');
const { wrap, canManageStudent } = require('../access');

const r = express.Router();
const student = auth.requireRole('student');
const staff = auth.requireRole('admin', 'methodist', 'teacher');

r.get('/placement', student, wrap(async (req, res) => {
  res.json(pl.view(await pl.latest(req.user.id)));
}));

r.post('/placement/start', student, wrap(async (req, res) => {
  res.json(pl.view(await pl.start(req.user, { tts: req.body?.tts !== false })));
}));

r.post('/placement/block', student, wrap(async (req, res) => {
  res.json(pl.view(await pl.submitBlock(req.user, req.body?.answers)));
}));

r.post('/placement/writing', student, wrap(async (req, res) => {
  res.json(pl.view(await pl.finish(req.user, { text: req.body?.text, skip: !!req.body?.skip })));
}));

// ---------- для преподавателя ----------
async function guard(req, res) {
  const u = await db.one("SELECT id, role FROM users WHERE id=$1", [req.params.id]);
  if (!u || u.role !== 'student') { res.status(404).json({ error: 'not_found' }); return null; }
  if (!(await canManageStudent(req.user, u.id))) { res.status(403).json({ error: 'forbidden' }); return null; }
  return u;
}

r.get('/users/:id/placement', staff, wrap(async (req, res) => {
  const u = await guard(req, res); if (!u) return;
  res.json(pl.staffView(await pl.latest(u.id)));
}));

r.post('/users/:id/placement/apply', staff, wrap(async (req, res) => {
  const u = await guard(req, res); if (!u) return;
  res.json({ ok: true, levels: await pl.apply(u.id, req.user) });
}));

r.post('/users/:id/placement/retake', staff, wrap(async (req, res) => {
  const u = await guard(req, res); if (!u) return;
  res.json(await pl.allowRetake(u.id, req.user));
}));

module.exports = r;
