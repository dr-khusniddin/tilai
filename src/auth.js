'use strict';
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const config = require('./config');
const db = require('./db');

const COOKIE = 'tilai_session';

function sign(user) {
  return jwt.sign({ uid: user.id, role: user.role }, config.jwtSecret, { expiresIn: '7d' });
}

function setCookie(res, token) {
  res.cookie(COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.production,
    maxAge: 7 * 24 * 3600 * 1000,
  });
}

async function loadUser(req, _res, next) {
  const token = req.cookies?.[COOKIE];
  if (!token) return next();
  try {
    const p = jwt.verify(token, config.jwtSecret);
    const u = await db.one(
      `SELECT id, login, full_name, role, lang, is_minor, active, status, email, phone, passport, banned_until
         FROM users WHERE id=$1`, [p.uid]);
    const banned = u?.banned_until && new Date(u.banned_until) > new Date();
    if (u && u.active && u.status !== 'archived' && !banned) req.user = u;
  } catch (_) { /* истёкший токен — гость */ }
  next();
}

function requireAuth(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'unauthorized' });
  next();
}

function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) return res.status(401).json({ error: 'unauthorized' });
    if (!roles.includes(req.user.role)) return res.status(403).json({ error: 'forbidden' });
    next();
  };
}

// Защита от CSRF: изменяющие запросы обязаны идти с заголовком, который форма другого сайта не отправит
// Пока студента не одобрили, ему доступны только вход, профиль и экран ожидания
function pendingGuard(req, res, next) {
  if (req.user?.status === 'pending' && !req.path.startsWith('/auth/') && !req.path.startsWith('/public/') && req.path !== '/placement' && !req.path.startsWith('/placement/')) {
    return res.status(403).json({ error: 'pending_approval' });
  }
  next();
}

function csrfGuard(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  if (req.get('X-Requested-With') !== 'tilai') return res.status(403).json({ error: 'csrf' });
  next();
}

const hash = (pw) => bcrypt.hash(pw, 10);
const check = (pw, h) => bcrypt.compare(pw, h);

module.exports = { COOKIE, sign, setCookie, loadUser, requireAuth, requireRole, csrfGuard, pendingGuard, hash, check };
