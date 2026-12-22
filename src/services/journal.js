'use strict';
const db = require('../db');
const scoring = require('./scoring');
const settings = require('./settings');

const SKILLS = ['listening', 'dialogue', 'explanation', 'reading', 'writing'];

async function currentLevels(userIds) {
  if (!userIds.length) return {};
  const rows = await db.many(
    `SELECT DISTINCT ON (user_id, skill) user_id, skill, level, source, created_at
       FROM skill_levels WHERE user_id = ANY($1) ORDER BY user_id, skill, created_at DESC, id DESC`, [userIds]);
  const out = {};
  for (const r of rows) (out[r.user_id] ||= {})[r.skill] = { level: r.level, source: r.source, at: r.created_at };
  return out;
}

/** Три показателя «потенциала внутри уровня» по сопоставимым зачётным работам одного навыка. */
async function potential(studentId) {
  const rows = await db.many(
    `SELECT at.id, at.final_score, at.published_at, asg.level, t.skill,
            (SELECT (s.payload->>'next_level_readiness')::int FROM ai_suggestions s
              WHERE s.attempt_id=at.id AND s.error IS NULL ORDER BY s.id DESC LIMIT 1) AS readiness
       FROM attempts at JOIN assignments asg ON asg.id=at.assignment_id
       JOIN publications p ON p.id=asg.publication_id JOIN topics t ON t.id=p.topic_id
      WHERE asg.student_id=$1 AND at.mode='check' AND at.status='published' AND p.kind='lesson'
      ORDER BY at.published_at`, [studentId]);
  const bySkill = {};
  for (const r of rows) (bySkill[`${r.skill}:${r.level}`] ||= []).push(r);
  const out = [];
  for (const [k, list] of Object.entries(bySkill)) {
    const [skill, level] = k.split(':');
    const scores = list.map((r) => r.final_score);
    const ready = list.map((r) => r.readiness).filter((x) => x != null);
    out.push({
      skill, level,
      works: list.length,
      last_score: scores[scores.length - 1],
      readiness_next: ready.length ? Math.round(ready.slice(-3).reduce((s, x) => s + x, 0) / Math.min(3, ready.length)) : null,
      growth_per_work: scoring.growthSlope(scores),
      scores,
    });
  }
  return out;
}

async function minimumFor(studentId, scale) {
  const r = await db.one(
    `SELECT rv.* FROM reviews rv JOIN attempts at ON at.id=rv.attempt_id
       JOIN assignments asg ON asg.id=at.assignment_id JOIN publications p ON p.id=asg.publication_id
      WHERE asg.student_id=$1 AND p.kind='minimum' AND at.status='published'
      ORDER BY rv.id DESC LIMIT 1`, [studentId]);
  const flat = r ? { actions: Object.fromEntries(Object.entries(r.actions).map(([k, v]) => [k, v.points])) } : null;
  return scoring.minimumStatus(scale.minimum_thresholds, flat);
}

async function groupJournal(groupId) {
  const scale = await settings.getAll();
  const group = await db.one('SELECT g.*, c.title AS course_title FROM groups g JOIN courses c ON c.id=g.course_id WHERE g.id=$1', [groupId]);
  if (!group) return null;
  const students = await db.many(
    `SELECT u.id, u.full_name, ps.code FROM group_members gm JOIN users u ON u.id=gm.user_id
       LEFT JOIN pseudonyms ps ON ps.user_id=u.id WHERE gm.group_id=$1 AND u.role='student' AND u.status='active' ORDER BY u.full_name`, [groupId]);
  const pubs = await db.many(
    `SELECT p.id, p.kind, p.due_date, p.created_at, t.title, t.skill FROM publications p JOIN topics t ON t.id=p.topic_id
      WHERE p.group_id=$1 ORDER BY p.created_at`, [groupId]);
  const levels = await currentLevels(students.map((s) => s.id));
  const cells = await db.many(
    `SELECT asg.id AS assignment_id, asg.publication_id, asg.student_id, asg.level, v.supports,
            at.id AS attempt_id, at.mode, at.status, at.final_score, at.final_mark, at.attempt_no
       FROM assignments asg JOIN variants v ON v.id=asg.variant_id
       JOIN publications p ON p.id=asg.publication_id
       LEFT JOIN attempts at ON at.assignment_id=asg.id AND at.mode='check' AND at.status <> 'draft'
      WHERE p.group_id=$1`, [groupId]);
  const map = {};
  for (const c of cells) {
    const key = `${c.student_id}:${c.publication_id}`;
    const cell = (map[key] ||= { level: c.level, supports: c.supports, attempts: [] });
    if (c.attempt_id) cell.attempts.push({ id: c.attempt_id, mode: c.mode, status: c.status, final_score: c.final_score, final_mark: c.final_mark, attempt_no: c.attempt_no });
  }
  const rows = [];
  for (const s of students) {
    const row = { id: s.id, full_name: s.full_name, code: s.code, levels: levels[s.id] || {}, cells: {} };
    for (const p of pubs) {
      const cell = map[`${s.id}:${p.id}`];
      if (!cell) continue;
      const best = scoring.bestAttempt(cell.attempts);
      const pending = cell.attempts.find((a) => a.status !== 'published');
      row.cells[p.id] = {
        level: cell.level,
        supports: cell.supports,
        attempt_id: best?.id ?? null,
        score: best?.final_score ?? null,
        mark: best?.final_mark ?? null,
        status: pending ? pending.status : best ? 'published' : 'not_started',
        attempts_used: cell.attempts.length,
      };
    }
    row.minimum = await minimumFor(s.id, scale);
    rows.push(row);
  }
  return { group, publications: pubs, students: rows, scale };
}

module.exports = { SKILLS, currentLevels, potential, minimumFor, groupJournal };
