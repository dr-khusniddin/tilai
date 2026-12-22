'use strict';
// Управление аккаунтами и содержимым: одобрение, блокировка, архив, удаление; письма.
const express = require('express');
const db = require('../db');
const auth = require('../auth');
const mail = require('../services/mail');
const { wrap, canManageGroup, teacherGroupIds, STAFF } = require('../access');

const r = express.Router();
const admin = auth.requireRole('admin');
const staff = auth.requireRole('admin', 'methodist', 'teacher');

function siteUrl(req) {
  return process.env.SITE_URL || `${req.protocol}://${req.get('host')}`;
}

async function canManageStudent(user, studentId) {
  if (STAFF.includes(user.role)) return true;
  const groups = await db.many('SELECT group_id FROM group_members WHERE user_id=$1', [studentId]);
  for (const g of groups) if (await canManageGroup(user, g.group_id)) return true;
  return false;
}

const MSG = {
  approved: {
    uz: (n) => ({ s: 'Til AI: hisobingiz tasdiqlandi', t: `Assalomu alaykum, ${n}!\n\nSizning Til AI dagi hisobingiz tasdiqlandi. Endi tizimga kirib, vazifalarni bajarishingiz mumkin.` }),
    ru: (n) => ({ s: 'Til AI: ваш аккаунт подтверждён', t: `Здравствуйте, ${n}!\n\nВаш аккаунт в Til AI подтверждён. Теперь можно войти и выполнять задания.` }),
    en: (n) => ({ s: 'Til AI: your account is approved', t: `Hello ${n},\n\nYour Til AI account has been approved. You can now sign in and start your tasks.` }),
  },
};

// ---------- ожидающие одобрения ----------
r.get('/pending', staff, wrap(async (req, res) => {
  const ids = await teacherGroupIds(req.user);
  res.json(await db.many(
    `SELECT u.id, u.full_name, u.login, u.email, u.phone, u.is_minor, u.created_at, g.id AS group_id, g.name AS group_name
       FROM users u JOIN group_members gm ON gm.user_id=u.id JOIN groups g ON g.id=gm.group_id
      WHERE u.status='pending' AND g.id = ANY($1) ORDER BY u.created_at`, [ids]));
}));

r.post('/users/:id/approve', staff, wrap(async (req, res) => {
  const u = await db.one("SELECT * FROM users WHERE id=$1 AND status='pending'", [req.params.id]);
  if (!u) return res.status(404).json({ error: 'not_found' });
  if (!(await canManageStudent(req.user, u.id))) return res.status(403).json({ error: 'forbidden' });
  await db.query("UPDATE users SET status='active', approved_by=$2, approved_at=now() WHERE id=$1", [u.id, req.user.id]);
  await db.audit(req.user.id, 'user.approve', 'users', u.id);
  let emailed = false;
  if (u.email && mail.enabled()) {
    const m = (MSG.approved[u.lang] || MSG.approved.ru)(u.full_name);
    try { await mail.send({ to: u.email, subject: m.s, text: m.t, siteUrl: siteUrl(req) }); emailed = true; } catch (e) { console.error('mail', e.message); }
  }
  res.json({ ok: true, emailed });
}));

// Отклонить заявку: аккаунт без работ удаляется полностью
r.post('/users/:id/reject', staff, wrap(async (req, res) => {
  const u = await db.one("SELECT id FROM users WHERE id=$1 AND status='pending'", [req.params.id]);
  if (!u) return res.status(404).json({ error: 'not_found' });
  if (!(await canManageStudent(req.user, u.id))) return res.status(403).json({ error: 'forbidden' });
  await db.query('DELETE FROM users WHERE id=$1', [u.id]);
  await db.audit(req.user.id, 'user.reject', 'users', u.id);
  res.json({ ok: true });
}));

// ---------- временный чёрный список ----------
r.post('/users/:id/ban', admin, wrap(async (req, res) => {
  const { until, reason } = req.body || {};
  const d = new Date(until);
  if (!until || Number.isNaN(d.getTime()) || d <= new Date()) return res.status(400).json({ error: 'bad_ban_date' });
  if (Number(req.params.id) === req.user.id) return res.status(400).json({ error: 'cannot_ban_self' });
  const u = await db.one('UPDATE users SET banned_until=$2, ban_reason=$3 WHERE id=$1 RETURNING id', [req.params.id, d.toISOString(), String(reason || '').slice(0, 300) || null]);
  if (!u) return res.status(404).json({ error: 'not_found' });
  await db.audit(req.user.id, 'user.ban', 'users', u.id, { until: d.toISOString(), reason });
  res.json({ ok: true });
}));

r.post('/users/:id/unban', admin, wrap(async (req, res) => {
  await db.query('UPDATE users SET banned_until=NULL, ban_reason=NULL WHERE id=$1', [req.params.id]);
  await db.audit(req.user.id, 'user.unban', 'users', Number(req.params.id));
  res.json({ ok: true });
}));

// ---------- архив и полное удаление ----------
r.post('/users/:id/archive', admin, wrap(async (req, res) => {
  if (Number(req.params.id) === req.user.id) return res.status(400).json({ error: 'cannot_archive_self' });
  const t = await db.one('SELECT role FROM users WHERE id=$1', [req.params.id]);
  if (!t) return res.status(404).json({ error: 'not_found' });
  if (t.role === 'admin') {
    const n = await db.one("SELECT count(*)::int AS n FROM users WHERE role='admin' AND status='active' AND id<>$1", [req.params.id]);
    if (!n.n) return res.status(409).json({ error: 'last_admin' });
  }
  await db.query("UPDATE users SET status='archived', active=false, archived_at=now() WHERE id=$1", [req.params.id]);
  await db.audit(req.user.id, 'user.archive', 'users', Number(req.params.id));
  res.json({ ok: true });
}));

r.post('/users/:id/restore', admin, wrap(async (req, res) => {
  await db.query("UPDATE users SET status='active', active=true, archived_at=NULL WHERE id=$1 AND status='archived'", [req.params.id]);
  await db.audit(req.user.id, 'user.restore', 'users', Number(req.params.id));
  res.json({ ok: true });
}));

// Полное удаление: нужно ввести логин пользователя для подтверждения. Удаляются и все его работы.
r.delete('/users/:id', admin, wrap(async (req, res) => {
  const t = await db.one('SELECT id, login, role FROM users WHERE id=$1', [req.params.id]);
  if (!t) return res.status(404).json({ error: 'not_found' });
  if (t.id === req.user.id) return res.status(400).json({ error: 'cannot_delete_self' });
  if (String(req.body?.confirm || '').trim().toLowerCase() !== t.login) return res.status(400).json({ error: 'confirm_mismatch' });
  if (t.role === 'admin') {
    const n = await db.one("SELECT count(*)::int AS n FROM users WHERE role='admin' AND status='active' AND id<>$1", [t.id]);
    if (!n.n) return res.status(409).json({ error: 'last_admin' });
  }
  await db.query('DELETE FROM users WHERE id=$1', [t.id]);
  await db.audit(req.user.id, 'user.delete', 'users', t.id, { login: t.login, role: t.role });
  res.json({ ok: true });
}));

// ---------- удаление групп, публикаций, тем ----------
r.delete('/groups/:id', admin, wrap(async (req, res) => {
  const g = await db.one('SELECT id, name FROM groups WHERE id=$1', [req.params.id]);
  if (!g) return res.status(404).json({ error: 'not_found' });
  if (String(req.body?.confirm || '').trim() !== g.name) return res.status(400).json({ error: 'confirm_mismatch' });
  await db.query('DELETE FROM groups WHERE id=$1', [g.id]);
  await db.audit(req.user.id, 'group.delete', 'groups', g.id, { name: g.name });
  res.json({ ok: true });
}));

r.delete('/publications/:id', auth.requireRole('admin', 'methodist'), wrap(async (req, res) => {
  const p = await db.one('DELETE FROM publications WHERE id=$1 RETURNING id, group_id', [req.params.id]);
  if (!p) return res.status(404).json({ error: 'not_found' });
  await db.audit(req.user.id, 'publication.delete', 'publications', p.id);
  res.json({ ok: true });
}));

r.delete('/topics/:id', auth.requireRole('admin', 'methodist'), wrap(async (req, res) => {
  const used = await db.one('SELECT 1 FROM publications WHERE topic_id=$1 LIMIT 1', [req.params.id]);
  if (used) return res.status(409).json({ error: 'topic_in_use' });
  await db.query('DELETE FROM topics WHERE id=$1', [req.params.id]);
  await db.audit(req.user.id, 'topic.delete', 'topics', Number(req.params.id));
  res.json({ ok: true });
}));

// ---------- письма ----------
r.get('/emails/status', staff, (_req, res) => res.json({ enabled: mail.enabled() }));

r.get('/emails', staff, wrap(async (req, res) => {
  const own = STAFF.includes(req.user.role) ? null : req.user.id;
  res.json(await db.many(
    `SELECT e.id, e.subject, e.sent, e.failed, e.skipped, e.kind, e.created_at, cardinality(e.recipient_ids) AS recipients, u.full_name AS sender
       FROM emails e LEFT JOIN users u ON u.id=e.sender_id WHERE ($1::int IS NULL OR e.sender_id=$1) ORDER BY e.id DESC LIMIT 200`, [own]));
}));

// to: { user_ids: [...] } или { group_id }
r.post('/emails', staff, wrap(async (req, res) => {
  const { to = {}, subject, body } = req.body || {};
  const subj = String(subject || '').trim();
  const text = String(body || '').trim();
  if (subj.length < 2 || subj.length > 200 || text.length < 2 || text.length > 10000) return res.status(400).json({ error: 'bad_email_message' });
  if (!mail.enabled()) return res.status(503).json({ error: 'mail_not_configured' });
  let ids = [];
  if (to.group_id) {
    if (!(await canManageGroup(req.user, to.group_id))) return res.status(403).json({ error: 'forbidden' });
    ids = (await db.many("SELECT u.id FROM group_members gm JOIN users u ON u.id=gm.user_id WHERE gm.group_id=$1 AND u.role='student' AND u.status='active'", [to.group_id])).map((x) => x.id);
  } else {
    ids = [...new Set((to.user_ids || []).map(Number).filter(Boolean))];
    for (const id of ids) if (!(await canManageStudent(req.user, id))) return res.status(403).json({ error: 'forbidden' });
  }
  if (!ids.length) return res.status(400).json({ error: 'no_recipients' });
  const users = await db.many('SELECT id, email, full_name FROM users WHERE id = ANY($1)', [ids]);
  let sent = 0; let failed = 0; let skipped = 0;
  for (const u of users) {
    if (!u.email) { skipped++; continue; }
    try {
      await mail.send({ to: u.email, subject: subj, text: text.replace(/\{name\}/g, u.full_name), siteUrl: siteUrl(req) });
      sent++;
    } catch (e) { failed++; console.error('mail', u.id, e.message); }
  }
  await db.query('INSERT INTO emails(sender_id, subject, body, recipient_ids, sent, failed, skipped) VALUES ($1,$2,$3,$4,$5,$6,$7)',
    [req.user.id, subj, text, ids, sent, failed, skipped]);
  await db.audit(req.user.id, 'email.send', 'emails', null, { recipients: ids.length, sent, failed, skipped });
  res.json({ sent, failed, skipped });
}));

module.exports = r;
