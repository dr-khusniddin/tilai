'use strict';
// Публичная часть: первый запуск (создание администратора) и регистрация студентов по коду группы.
const express = require('express');
const { rateLimit } = require('express-rate-limit');
const db = require('../db');
const auth = require('../auth');
const { code } = require('../db/seed');
const { wrap } = require('../access');

const r = express.Router();
const limiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 20, standardHeaders: true, legacyHeaders: false });
const LANGS = ['uz', 'ru', 'en'];

r.get('/status', wrap(async (_req, res) => {
  const u = await db.one("SELECT count(*)::int AS n FROM users WHERE role='admin'");
  res.json({ setup_needed: u.n === 0 });
}));

// Создание первого администратора — доступно только пока в системе нет ни одного администратора
r.post('/setup', limiter, wrap(async (req, res) => {
  const { login, full_name, password, lang = 'ru' } = req.body || {};
  const exists = await db.one("SELECT 1 FROM users WHERE role='admin' LIMIT 1");
  if (exists) return res.status(409).json({ error: 'already_set_up' });
  const v = require('../validate');
  const l = v.login(login);
  const name = v.fullName(full_name);
  v.password(password, 10);
  const user = await db.tx(async (c) => {
    await c.query('LOCK TABLE users IN EXCLUSIVE MODE');
    const n = (await c.query("SELECT count(*)::int AS n FROM users WHERE role='admin'")).rows[0].n;
    if (n > 0) return null;
    return (await c.query(
      "INSERT INTO users(login,password_hash,full_name,role,lang) VALUES ($1,$2,$3,'admin',$4) RETURNING id, role, full_name, lang",
      [l, await auth.hash(password), name, LANGS.includes(lang) ? lang : 'ru'])).rows[0];
  });
  if (!user) return res.status(409).json({ error: 'already_set_up' });
  await db.audit(user.id, 'setup.admin_created', 'users', user.id);
  auth.setCookie(res, auth.sign(user));
  res.json(user);
}));

r.get('/invite/:code', wrap(async (req, res) => {
  const g = await db.one(
    `SELECT g.name, c.title AS course_title, u.full_name AS teacher_name FROM groups g JOIN courses c ON c.id=g.course_id
       LEFT JOIN users u ON u.id=g.teacher_id WHERE g.invite_code=$1 AND g.invite_open`, [String(req.params.code || '').toUpperCase()]);
  if (!g) return res.status(404).json({ error: 'invite_not_found' });
  res.json(g);
}));

// Регистрация студента по коду группы
r.post('/register', limiter, wrap(async (req, res) => {
  const b = req.body || {};
  const v = require('../validate');
  const inviteCode = String(b.code || '').trim().toUpperCase();
  const login = v.login(b.login);
  const fullName = v.fullName(b.full_name);
  v.password(b.password);
  const email = v.email(b.email);
  const phone = v.phone(b.phone);
  if (!b.consents?.participation) return res.status(400).json({ error: 'consent_required' });
  const group = await db.one('SELECT id FROM groups WHERE invite_code=$1 AND invite_open', [inviteCode]);
  if (!group) return res.status(404).json({ error: 'invite_not_found' });
  const minor = b.adult !== true;
  const lang = LANGS.includes(b.lang) ? b.lang : 'uz';
  const user = await db.tx(async (c) => {
    const u = (await c.query(
      `INSERT INTO users(login,password_hash,full_name,role,lang,is_minor,email,phone,status)
       VALUES ($1,$2,$3,'student',$4,$5,$6,$7,'pending') ON CONFLICT (login) DO NOTHING RETURNING id, role, full_name, lang, is_minor, status`,
      [login, await auth.hash(b.password), fullName, lang, minor, email, phone])).rows[0];
    if (!u) return null;
    await c.query('INSERT INTO pseudonyms(user_id, code) VALUES ($1,$2)', [u.id, code()]);
    await c.query('INSERT INTO group_members(group_id, user_id) VALUES ($1,$2)', [group.id, u.id]);
    // Совершеннолетний даёт согласия сам. За несовершеннолетнего согласия отмечает администратор со слов родителя.
    if (!minor) {
      for (const kind of ['participation', 'recording', 'research']) {
        await c.query('INSERT INTO consents(user_id, kind, granted) VALUES ($1,$2,$3)', [u.id, kind, !!b.consents[kind]]);
      }
    }
    return u;
  });
  if (!user) return res.status(409).json({ error: 'login_taken' });
  await db.audit(user.id, 'register', 'groups', group.id);
  auth.setCookie(res, auth.sign(user));
  res.json(user);
}));

module.exports = r;
