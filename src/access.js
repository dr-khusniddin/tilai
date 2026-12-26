'use strict';
const db = require('./db');

const STAFF = ['admin', 'methodist'];

async function canManageGroup(user, groupId) {
  if (STAFF.includes(user.role)) return true;
  if (user.role !== 'teacher') return false;
  const g = await db.one('SELECT teacher_id FROM groups WHERE id=$1', [groupId]);
  return !!g && g.teacher_id === user.id;
}

async function teacherGroupIds(user) {
  if (STAFF.includes(user.role)) return (await db.many('SELECT id FROM groups')).map((r) => r.id);
  return (await db.many('SELECT id FROM groups WHERE teacher_id=$1', [user.id])).map((r) => r.id);
}

/** Может ли пользователь проверять попытку: преподаватель группы, назначенный проверяющий, методист, админ. */
async function canReview(user, attemptId) {
  if (STAFF.includes(user.role)) return true;
  if (user.role !== 'teacher') return false;
  const r = await db.one(
    `SELECT g.teacher_id,
            EXISTS (SELECT 1 FROM review_queue q WHERE q.attempt_id=at.id AND q.reviewer_id=$2 AND q.done=false) AS queued
       FROM attempts at JOIN assignments asg ON asg.id=at.assignment_id
       JOIN publications p ON p.id=asg.publication_id JOIN groups g ON g.id=p.group_id WHERE at.id=$1`, [attemptId, user.id]);
  return !!r && (r.teacher_id === user.id || r.queued);
}

async function canManageStudent(user, studentId) {
  if (STAFF.includes(user.role)) return true;
  const groups = await db.many('SELECT group_id FROM group_members WHERE user_id=$1', [studentId]);
  for (const g of groups) if (await canManageGroup(user, g.group_id)) return true;
  return false;
}

function wrap(fn) {
  return (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
}

module.exports = { STAFF, canManageGroup, canManageStudent, teacherGroupIds, canReview, wrap };
