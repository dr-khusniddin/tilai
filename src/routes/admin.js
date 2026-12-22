'use strict';
const express = require('express');
const crypto = require('crypto');
const db = require('../db');
const auth = require('../auth');
const settings = require('../services/settings');
const journal = require('../services/journal');
const { code } = require('../db/seed');
const { wrap, canManageGroup, teacherGroupIds, STAFF } = require('../access');

const r = express.Router();
const ROLES = ['admin', 'methodist', 'teacher', 'student', 'researcher'];

function tempPassword() {
  return crypto.randomBytes(6).toString('base64url');
}

// ---------- пользователи (администратор) ----------
r.get('/users', auth.requireRole('admin', 'methodist', 'teacher'), wrap(async (req, res) => {
  const role = req.query.role;
  const rows = await db.many(
    `SELECT u.id, u.login, u.full_name, u.role, u.lang, u.is_minor, u.active, u.created_at
       FROM users u WHERE ($1::text IS NULL OR u.role=$1) ORDER BY u.role, u.full_name`, [role || null]);
  // преподаватель видит только студентов и коллег без логинов администраторов
  if (req.user.role === 'teacher') return res.json(rows.filter((u) => ['student', 'teacher'].includes(u.role)).map(({ login, ...u }) => u));
  res.json(rows);
}));

async function createUser({ login, full_name, role, lang = 'uz', is_minor = false, password }) {
  login = String(login || '').trim().toLowerCase();
  if (!/^[a-z0-9._-]{3,40}$/.test(login)) throw Object.assign(new Error('bad_login'), { status: 400 });
  if (!full_name || !ROLES.includes(role)) throw Object.assign(new Error('bad_user'), { status: 400 });
  const pw = password || tempPassword();
  const u = await db.one(
    'INSERT INTO users(login,password_hash,full_name,role,lang,is_minor) VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (login) DO NOTHING RETURNING id, login, full_name, role',
    [login, await auth.hash(pw), full_name.trim(), role, lang, !!is_minor]);
  if (!u) throw Object.assign(new Error('login_taken'), { status: 409 });
  if (role === 'student') await db.query('INSERT INTO pseudonyms(user_id, code) VALUES ($1,$2)', [u.id, code()]);
  return { ...u, temp_password: pw };
}

r.post('/users', auth.requireRole('admin'), wrap(async (req, res) => {
  const u = await createUser(req.body || {});
  await db.audit(req.user.id, 'user.create', 'users', u.id, { role: u.role });
  res.json(u);
}));

// Импорт CSV: login;full_name;role;group  (разделитель ; или ,)
r.post('/users/import', auth.requireRole('admin'), express.text({ limit: '1mb', type: '*/*' }), wrap(async (req, res) => {
  const text = typeof req.body === 'string' ? req.body : '';
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const out = [];
  for (const [i, line] of lines.entries()) {
    const cols = line.split(/[;,]/).map((c) => c.trim());
    if (i === 0 && /login/i.test(cols[0])) continue;
    const [login, full_name, role = 'student', groupName] = cols;
    try {
      const u = await createUser({ login, full_name, role });
      if (groupName) {
        const g = await db.one('SELECT id FROM groups WHERE name=$1', [groupName]);
        if (g) await db.query('INSERT INTO group_members VALUES ($1,$2) ON CONFLICT DO NOTHING', [g.id, u.id]);
      }
      out.push({ line: i + 1, ok: true, login: u.login, temp_password: u.temp_password });
    } catch (e) {
      out.push({ line: i + 1, ok: false, error: e.message });
    }
  }
  await db.audit(req.user.id, 'user.import', 'users', null, { count: out.filter((o) => o.ok).length });
  res.json(out);
}));

r.patch('/users/:id', auth.requireRole('admin'), wrap(async (req, res) => {
  const { full_name, role, active, is_minor, lang } = req.body || {};
  if (role && !ROLES.includes(role)) return res.status(400).json({ error: 'bad_role' });
  const u = await db.one(
    `UPDATE users SET full_name=COALESCE($2,full_name), role=COALESCE($3,role), active=COALESCE($4,active),
            is_minor=COALESCE($5,is_minor), lang=COALESCE($6,lang) WHERE id=$1 RETURNING id, login, full_name, role, active, is_minor, lang`,
    [req.params.id, full_name ?? null, role ?? null, active ?? null, is_minor ?? null, lang ?? null]);
  if (!u) return res.status(404).json({ error: 'not_found' });
  if (u.role === 'student') await db.query('INSERT INTO pseudonyms(user_id, code) VALUES ($1,$2) ON CONFLICT DO NOTHING', [u.id, code()]);
  await db.audit(req.user.id, 'user.update', 'users', u.id, req.body);
  res.json(u);
}));

r.post('/users/:id/reset-password', auth.requireRole('admin'), wrap(async (req, res) => {
  const pw = tempPassword();
  const u = await db.one('UPDATE users SET password_hash=$2 WHERE id=$1 RETURNING id', [req.params.id, await auth.hash(pw)]);
  if (!u) return res.status(404).json({ error: 'not_found' });
  await db.audit(req.user.id, 'user.reset_password', 'users', u.id);
  res.json({ temp_password: pw });
}));

// Согласие родителя для несовершеннолетнего отмечает администратор
r.post('/users/:id/consents', auth.requireRole('admin'), wrap(async (req, res) => {
  const body = req.body || {};
  for (const kind of ['participation', 'recording', 'research']) {
    if (typeof body[kind] !== 'boolean') continue;
    await db.query(
      `INSERT INTO consents(user_id, kind, granted, by_parent) VALUES ($1,$2,$3,$4)
       ON CONFLICT (user_id, kind) DO UPDATE SET granted=EXCLUDED.granted, by_parent=EXCLUDED.by_parent, updated_at=now()`,
      [req.params.id, kind, body[kind], !!body.by_parent]);
  }
  await db.audit(req.user.id, 'consents.set', 'users', Number(req.params.id), body);
  res.json({ ok: true });
}));

// Таблица соответствия кодов и имён — только администратор
r.get('/pseudonyms', auth.requireRole('admin'), wrap(async (req, res) => {
  res.json(await db.many('SELECT p.code, u.full_name, u.login FROM pseudonyms p JOIN users u ON u.id=p.user_id ORDER BY p.code'));
}));

// ---------- группы ----------
r.get('/groups', auth.requireRole('admin', 'methodist', 'teacher'), wrap(async (req, res) => {
  const ids = await teacherGroupIds(req.user);
  res.json(await db.many(
    `SELECT g.*, c.title AS course_title, u.full_name AS teacher_name,
            (SELECT count(*)::int FROM group_members gm JOIN users s ON s.id=gm.user_id WHERE gm.group_id=g.id AND s.role='student') AS students
       FROM groups g JOIN courses c ON c.id=g.course_id LEFT JOIN users u ON u.id=g.teacher_id
      WHERE g.id = ANY($1) ORDER BY g.name`, [ids]));
}));

r.post('/groups', auth.requireRole('admin', 'methodist'), wrap(async (req, res) => {
  const { name, course_id, teacher_id, research_arm = 'none', stream, subject, starts_on, ends_on } = req.body || {};
  if (!name || !course_id) return res.status(400).json({ error: 'bad_group' });
  const { inviteCode } = require('./classroom');
  const g = await db.one(
    'INSERT INTO groups(name,course_id,teacher_id,research_arm,stream,subject,starts_on,ends_on,invite_code) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *',
    [name, course_id, teacher_id || null, research_arm, stream || null, subject || null, starts_on || null, ends_on || null, inviteCode()]);
  await db.audit(req.user.id, 'group.create', 'groups', g.id);
  res.json(g);
}));

r.patch('/groups/:id', auth.requireRole('admin', 'methodist'), wrap(async (req, res) => {
  const { name, teacher_id, research_arm, stream, subject, starts_on, ends_on } = req.body || {};
  const g = await db.one(
    `UPDATE groups SET name=COALESCE($2,name), teacher_id=COALESCE($3,teacher_id), research_arm=COALESCE($4,research_arm), stream=COALESCE($5,stream),
            subject=COALESCE($6,subject), starts_on=COALESCE($7,starts_on), ends_on=COALESCE($8,ends_on)
      WHERE id=$1 RETURNING *`, [req.params.id, name ?? null, teacher_id ?? null, research_arm ?? null, stream ?? null, subject ?? null, starts_on || null, ends_on || null]);
  if (!g) return res.status(404).json({ error: 'not_found' });
  await db.audit(req.user.id, 'group.update', 'groups', g.id, req.body);
  res.json(g);
}));

r.get('/groups/:id/members', auth.requireRole('admin', 'methodist', 'teacher'), wrap(async (req, res) => {
  if (!(await canManageGroup(req.user, req.params.id))) return res.status(403).json({ error: 'forbidden' });
  const members = await db.many(
    `SELECT u.id, u.full_name, u.role, u.is_minor, ps.code,
            (SELECT json_object_agg(kind, granted) FROM consents c WHERE c.user_id=u.id) AS consents
       FROM group_members gm JOIN users u ON u.id=gm.user_id LEFT JOIN pseudonyms ps ON ps.user_id=u.id
      WHERE gm.group_id=$1 ORDER BY u.full_name`, [req.params.id]);
  const levels = await journal.currentLevels(members.map((m) => m.id));
  res.json(members.map((m) => ({ ...m, levels: levels[m.id] || {} })));
}));

r.post('/groups/:id/members', auth.requireRole('admin', 'methodist'), wrap(async (req, res) => {
  const ids = (req.body?.user_ids || []).map(Number);
  for (const id of ids) await db.query('INSERT INTO group_members VALUES ($1,$2) ON CONFLICT DO NOTHING', [req.params.id, id]);
  res.json({ ok: true });
}));

r.delete('/groups/:id/members/:uid', auth.requireRole('admin', 'methodist'), wrap(async (req, res) => {
  await db.query('DELETE FROM group_members WHERE group_id=$1 AND user_id=$2', [req.params.id, req.params.uid]);
  res.json({ ok: true });
}));

// ---------- уровни по навыкам (ручной ввод; диагностика — этап 2) ----------
r.post('/levels', auth.requireRole('admin', 'methodist', 'teacher'), wrap(async (req, res) => {
  const { user_id, levels, note } = req.body || {};
  const groups = await db.many('SELECT group_id FROM group_members WHERE user_id=$1', [user_id]);
  let allowed = STAFF.includes(req.user.role);
  for (const g of groups) if (await canManageGroup(req.user, g.group_id)) allowed = true;
  if (!allowed) return res.status(403).json({ error: 'forbidden' });
  for (const [skill, level] of Object.entries(levels || {})) {
    if (!journal.SKILLS.includes(skill) || !['A1', 'A2', 'B1', 'B2', 'C1', 'pending'].includes(level)) continue;
    const cur = await db.one('SELECT level FROM skill_levels WHERE user_id=$1 AND skill=$2 ORDER BY created_at DESC, id DESC LIMIT 1', [user_id, skill]);
    if (cur?.level === level) continue;
    await db.query("INSERT INTO skill_levels(user_id,skill,level,source,note,set_by) VALUES ($1,$2,$3,'manual',$4,$5)", [user_id, skill, level, note || null, req.user.id]);
  }
  await db.audit(req.user.id, 'levels.set', 'users', user_id, levels);
  res.json((await journal.currentLevels([user_id]))[user_id] || {});
}));

r.get('/levels/:userId/history', auth.requireRole('admin', 'methodist', 'teacher'), wrap(async (req, res) => {
  res.json(await db.many(
    `SELECT sl.skill, sl.level, sl.source, sl.note, sl.created_at, u.full_name AS set_by
       FROM skill_levels sl LEFT JOIN users u ON u.id=sl.set_by WHERE sl.user_id=$1 ORDER BY sl.created_at DESC`, [req.params.userId]));
}));

// ---------- настройки ----------
r.get('/settings', auth.requireRole('admin', 'methodist', 'teacher', 'researcher'), wrap(async (req, res) => {
  res.json(await settings.getAll());
}));

r.put('/settings', auth.requireRole('admin', 'methodist'), wrap(async (req, res) => {
  res.json(await settings.update(req.body || {}, req.user.id));
}));

r.get('/audit', auth.requireRole('admin'), wrap(async (req, res) => {
  res.json(await db.many(
    'SELECT a.*, u.full_name FROM audit_log a LEFT JOIN users u ON u.id=a.user_id ORDER BY a.id DESC LIMIT 300'));
}));

module.exports = r;
