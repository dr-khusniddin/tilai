'use strict';
const express = require('express');
const crypto = require('crypto');
const db = require('../db');
const auth = require('../auth');
const settings = require('../services/settings');
const journal = require('../services/journal');
const placement = require('../services/placement');
const { code } = require('../db/seed');
const { wrap, canManageGroup, teacherGroupIds, STAFF } = require('../access');

const r = express.Router();
const ROLES = ['admin', 'methodist', 'teacher', 'student', 'researcher'];

function tempPassword() {
  return crypto.randomBytes(6).toString('base64url');
}

// ---------- пользователи ----------
r.get('/users', auth.requireRole('admin', 'methodist', 'teacher'), wrap(async (req, res) => {
  const role = req.query.role || null;
  const status = req.query.status || null;
  const rows = await db.many(
    `SELECT u.id, u.login, u.full_name, u.role, u.lang, u.is_minor, u.active, u.status, u.email, u.phone, u.passport,
            u.banned_until, u.ban_reason, u.created_at, u.last_login_at, u.approved_at,
            (SELECT string_agg(g.name, ', ' ORDER BY g.name) FROM group_members gm JOIN groups g ON g.id=gm.group_id WHERE gm.user_id=u.id) AS groups
       FROM users u WHERE ($1::text IS NULL OR u.role=$1) AND ($2::text IS NULL OR u.status=$2)
      ORDER BY (u.status='pending') DESC, u.role, u.full_name`, [role, status]);
  if (req.user.role === 'teacher') {
    return res.json(rows.filter((u) => ['student', 'teacher'].includes(u.role) && u.status === 'active')
      .map(({ login, passport, phone, email, ban_reason, banned_until, ...u }) => u));
  }
  if (req.user.role === 'methodist') return res.json(rows.map(({ passport, ...u }) => u));
  res.json(rows);
}));

async function createUser(b) {
  const v = require('../validate');
  const login = v.login(b.login);
  const fullName = v.fullName(b.full_name);
  if (!ROLES.includes(b.role)) throw Object.assign(new Error('bad_role'), { status: 400 });
  const pw = b.password ? v.password(b.password) : tempPassword();
  let u;
  try {
    u = await db.one(
      `INSERT INTO users(login,password_hash,full_name,role,lang,is_minor,email,phone,passport)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT (login) DO NOTHING RETURNING id, login, full_name, role`,
      [login, await auth.hash(pw), fullName, b.role, ['uz', 'ru', 'en'].includes(b.lang) ? b.lang : 'uz', !!b.is_minor,
        v.email(b.email), v.phone(b.phone), v.passport(b.passport)]);
  } catch (e) {
    if (e.code === '23505') throw Object.assign(new Error('passport_taken'), { status: 409 });
    throw e;
  }
  if (!u) throw Object.assign(new Error('login_taken'), { status: 409 });
  if (b.role === 'student') await db.query('INSERT INTO pseudonyms(user_id, code) VALUES ($1,$2)', [u.id, code()]);
  return { ...u, temp_password: b.password ? undefined : pw };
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

// Полная правка пользователя администратором
r.patch('/users/:id', auth.requireRole('admin'), wrap(async (req, res) => {
  const v = require('../validate');
  const b = req.body || {};
  const target = await db.one('SELECT * FROM users WHERE id=$1', [req.params.id]);
  if (!target) return res.status(404).json({ error: 'not_found' });
  const upd = {};
  if ('full_name' in b) upd.full_name = v.fullName(b.full_name);
  if ('login' in b) upd.login = v.login(b.login);
  if ('role' in b) { if (!ROLES.includes(b.role)) return res.status(400).json({ error: 'bad_role' }); upd.role = b.role; }
  if ('email' in b) upd.email = v.email(b.email);
  if ('phone' in b) upd.phone = v.phone(b.phone);
  if ('passport' in b) upd.passport = v.passport(b.passport);
  if ('lang' in b && ['uz', 'ru', 'en'].includes(b.lang)) upd.lang = b.lang;
  if ('is_minor' in b) upd.is_minor = !!b.is_minor;
  if (b.password) upd.password_hash = await auth.hash(v.password(b.password));
  if (target.role === 'admin' && upd.role && upd.role !== 'admin') {
    const n = await db.one("SELECT count(*)::int AS n FROM users WHERE role='admin' AND status='active' AND id<>$1", [target.id]);
    if (!n.n) return res.status(409).json({ error: 'last_admin' });
  }
  const keys = Object.keys(upd);
  if (keys.length) {
    try {
      await db.query(`UPDATE users SET ${keys.map((k, i) => `${k}=$${i + 2}`).join(', ')} WHERE id=$1`, [target.id, ...keys.map((k) => upd[k])]);
    } catch (e) {
      if (e.code === '23505') return res.status(409).json({ error: e.constraint === 'users_passport_uq' ? 'passport_taken' : 'login_taken' });
      throw e;
    }
  }
  if ((upd.role || target.role) === 'student') await db.query('INSERT INTO pseudonyms(user_id, code) VALUES ($1,$2) ON CONFLICT DO NOTHING', [target.id, code()]);
  await db.audit(req.user.id, 'user.update', 'users', target.id, { fields: keys.map((k) => (k === 'password_hash' ? 'password' : k)) });
  res.json({ ok: true });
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
            (SELECT count(*)::int FROM group_members gm JOIN users s ON s.id=gm.user_id WHERE gm.group_id=g.id AND s.role='student' AND s.status='active') AS students,
            (SELECT count(*)::int FROM group_members gm JOIN users s ON s.id=gm.user_id WHERE gm.group_id=g.id AND s.status='pending') AS pending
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
    `SELECT u.id, u.full_name, u.role, u.is_minor, u.status, u.email, ps.code,
            (SELECT json_object_agg(kind, granted) FROM consents c WHERE c.user_id=u.id) AS consents
       FROM group_members gm JOIN users u ON u.id=gm.user_id LEFT JOIN pseudonyms ps ON ps.user_id=u.id
      WHERE gm.group_id=$1 AND u.status<>'archived' ORDER BY (u.status='pending') DESC, u.full_name`, [req.params.id]);
  const levels = await journal.currentLevels(members.map((m) => m.id));
  const tests = await placement.summaries(members.map((m) => m.id));
  res.json(members.map((m) => ({ ...m, levels: levels[m.id] || {}, placement: tests[m.id] || null })));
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
