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
  const u = await db.one("SELECT * FROM users WHERE login=$1", [String(login || '').trim().toLowerCase()]);
  if (!u || !(await auth.check(String(password || ''), u.password_hash))) {
    return res.status(401).json({ error: 'bad_credentials' });
  }
  if (!u.active || u.status === 'archived') return res.status(403).json({ error: 'account_archived' });
  if (u.banned_until && new Date(u.banned_until) > new Date()) {
    return res.status(403).json({ error: 'account_banned', details: { until: u.banned_until, reason: u.ban_reason } });
  }
  auth.setCookie(res, auth.sign(u));
  await db.query('UPDATE users SET last_login_at=now() WHERE id=$1', [u.id]);
  await db.audit(u.id, 'login');
  res.json({ id: u.id, role: u.role, full_name: u.full_name, lang: u.lang, status: u.status });
}));

r.post('/logout', (req, res) => {
  res.clearCookie(auth.COOKIE);
  res.json({ ok: true });
});

r.get('/me', auth.requireAuth, wrap(async (req, res) => {
  const consents = await db.many('SELECT kind, granted FROM consents WHERE user_id=$1', [req.user.id]);
  const groups = await db.many('SELECT g.id, g.name FROM group_members gm JOIN groups g ON g.id=gm.group_id WHERE gm.user_id=$1', [req.user.id]);
  const { banned_until, ...me } = req.user;
  res.json({ ...me, groups, consents: Object.fromEntries(consents.map((c) => [c.kind, c.granted])) });
}));

// Свой профиль: контакты и паспорт. ФИО, логин и роль меняет только администратор.
r.patch('/profile', auth.requireAuth, wrap(async (req, res) => {
  const v = require('../validate');
  const b = req.body || {};
  const upd = {};
  if ('email' in b) upd.email = v.email(b.email);
  if ('phone' in b) upd.phone = v.phone(b.phone);
  if ('passport' in b) upd.passport = v.passport(b.passport);
  const keys = Object.keys(upd);
  if (!keys.length) return res.json({ ok: true });
  try {
    await db.query(`UPDATE users SET ${keys.map((k, i) => `${k}=$${i + 2}`).join(', ')} WHERE id=$1`, [req.user.id, ...keys.map((k) => upd[k])]);
  } catch (e) {
    if (e.code === '23505') return res.status(409).json({ error: 'passport_taken' });
    throw e;
  }
  await db.audit(req.user.id, 'profile.update', 'users', req.user.id, { fields: keys });
  res.json({ ok: true, ...upd });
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
  if (String(next || '').length < 8) return res.status(400).json({ error: 'password_too_short' });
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
