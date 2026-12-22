'use strict';
const express = require('express');
const { rateLimit } = require('express-rate-limit');
const db = require('../db');
const auth = require('../auth');
const { wrap } = require('../access');

const r = express.Router();
const limiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 30, standardHeaders: true, legacyHeaders: false });

r.post('/login', limiter, wrap(async (req, res) => {
  const { login, password } = req.body || {};
  const u = await db.one('SELECT * FROM users WHERE login=$1 AND active', [String(login || '').trim().toLowerCase()]);
  if (!u || !(await auth.check(String(password || ''), u.password_hash))) {
    return res.status(401).json({ error: 'bad_credentials' });
  }
  auth.setCookie(res, auth.sign(u));
  await db.query('UPDATE users SET last_login_at=now() WHERE id=$1', [u.id]);
  await db.audit(u.id, 'login');
  res.json({ id: u.id, role: u.role, full_name: u.full_name, lang: u.lang });
}));

r.post('/logout', (req, res) => {
  res.clearCookie(auth.COOKIE);
  res.json({ ok: true });
});

r.get('/me', auth.requireAuth, wrap(async (req, res) => {
  const consents = await db.many('SELECT kind, granted FROM consents WHERE user_id=$1', [req.user.id]);
  res.json({ ...req.user, consents: Object.fromEntries(consents.map((c) => [c.kind, c.granted])) });
}));

r.post('/lang', auth.requireAuth, wrap(async (req, res) => {
  const lang = req.body?.lang;
  if (!['uz', 'ru', 'en'].includes(lang)) return res.status(400).json({ error: 'bad_lang' });
  await db.query('UPDATE users SET lang=$2 WHERE id=$1', [req.user.id, lang]);
  res.json({ ok: true });
}));

r.post('/password', auth.requireAuth, wrap(async (req, res) => {
  const { current, next } = req.body || {};
  const u = await db.one('SELECT password_hash FROM users WHERE id=$1', [req.user.id]);
  if (!(await auth.check(String(current || ''), u.password_hash))) return res.status(400).json({ error: 'bad_password' });
  if (String(next || '').length < 8) return res.status(400).json({ error: 'too_short' });
  await db.query('UPDATE users SET password_hash=$2 WHERE id=$1', [req.user.id, await auth.hash(next)]);
  await db.audit(req.user.id, 'password.change');
  res.json({ ok: true });
}));

// Согласия студента (для несовершеннолетних отмечаются администратором со слов родителя)
r.post('/consents', auth.requireAuth, wrap(async (req, res) => {
  const body = req.body || {};
  for (const kind of ['participation', 'recording', 'research']) {
    if (typeof body[kind] !== 'boolean') continue;
    if (req.user.is_minor) return res.status(403).json({ error: 'parent_consent_required' });
    await db.query(
      `INSERT INTO consents(user_id, kind, granted) VALUES ($1,$2,$3)
       ON CONFLICT (user_id, kind) DO UPDATE SET granted=EXCLUDED.granted, updated_at=now()`, [req.user.id, kind, body[kind]]);
  }
  await db.audit(req.user.id, 'consents.update', 'users', req.user.id, body);
  res.json({ ok: true });
}));

module.exports = r;
