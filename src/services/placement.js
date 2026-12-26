'use strict';
// Входная диагностика: блоки по уровням A1→C1. Следующий блок открывается, только если пройден текущий
// (5 из 8). В конце — короткое письмо. Итог — предварительные уровни по навыкам; ставит их человек.
const crypto = require('crypto');
const db = require('../db');
const bank = require('../db/placement-bank');
const ai = require('./ai');

const SECTIONS = ['listening', 'reading', 'grammar', 'vocabulary'];
const SKILLS = ['listening', 'dialogue', 'explanation', 'reading', 'writing'];
const idx = (l) => bank.LEVELS.indexOf(l);
const lower = (a, b) => (idx(a) <= idx(b) ? a : b);
const err = (code, status = 400) => Object.assign(new Error(code), { status });

function shuffle(n) {
  const a = [...Array(n).keys()];
  for (let i = n - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

async function latest(userId) {
  return db.one('SELECT * FROM placement_tests WHERE user_id=$1 ORDER BY started_at DESC, id DESC LIMIT 1', [userId]);
}

function canStart(test) {
  return !test || (test.status === 'done' && test.retake_allowed);
}

function ordersFor(level) {
  return Object.fromEntries(bank.itemsFor(level).map((i) => [i.id, shuffle(i.options.length)]));
}

// Что видит студент: текущий блок без ключа, или итог
function view(test) {
  if (!test) return { state: 'none', can_start: true };
  const base = {
    id: test.id, state: test.status, can_start: canStart(test),
    step: test.blocks.length + 1, max_steps: bank.LEVELS.length,
    started_at: test.started_at, finished_at: test.finished_at,
  };
  if (test.status === 'in_progress') {
    base.items = bank.itemsFor(test.current_level).map((i) => ({
      id: i.id, section: i.section, prompt: i.prompt, passage: i.passage || null, audio: i.audio || null,
      options: (test.orders[i.id] || [...i.options.keys()]).map((o) => i.options[o]),
    }));
  }
  if (test.status === 'done') base.result = test.result;
  return base;
}

async function start(user, { tts = true } = {}) {
  const cur = await latest(user.id);
  if (cur && cur.status !== 'done') return cur;
  if (!canStart(cur)) throw err('placement_done', 409);
  return db.one(
    `INSERT INTO placement_tests(user_id,current_level,orders,tts_missing) VALUES ($1,'A1',$2,$3) RETURNING *`,
    [user.id, JSON.stringify(ordersFor('A1')), !tts]
  );
}

async function submitBlock(user, answers) {
  const test = await latest(user.id);
  if (!test || test.status !== 'in_progress') throw err('no_active_test', 409);
  const items = bank.itemsFor(test.current_level);
  const given = answers || {};
  const sections = Object.fromEntries(SECTIONS.map((s) => [s, [0, 0]]));
  const saved = { ...test.answers };
  let correct = 0;
  for (const it of items) {
    const v = given[it.id];
    if (v === undefined) throw err('answer_all');
    const shown = Number(v); // -1 = «не знаю»
    if (!Number.isInteger(shown) || shown < -1 || shown >= it.options.length) throw err('bad_answer');
    const original = shown === -1 ? -1 : test.orders[it.id][shown];
    saved[it.id] = original;
    sections[it.section][1]++;
    if (original === 0) { correct++; sections[it.section][0]++; }
  }
  const blocks = [...test.blocks, { level: test.current_level, correct, total: items.length, sections }];
  const passed = correct >= bank.PASS_MARK;
  const next = bank.LEVELS[idx(test.current_level) + 1];
  if (passed && next) {
    return db.one(
      `UPDATE placement_tests SET answers=$2, blocks=$3, current_level=$4, orders=orders || $5::jsonb WHERE id=$1 RETURNING *`,
      [test.id, JSON.stringify(saved), JSON.stringify(blocks), next, JSON.stringify(ordersFor(next))]
    );
  }
  return db.one(
    "UPDATE placement_tests SET answers=$2, blocks=$3, status='writing' WHERE id=$1 RETURNING *",
    [test.id, JSON.stringify(saved), JSON.stringify(blocks)]
  );
}

// Итог по блокам: общий уровень = последний пройденный блок; по разделам — пока раздел не «провален» (0 из 2)
function compute(test, writingLevel) {
  const blocks = test.blocks;
  const passed = blocks.filter((b) => b.correct >= bank.PASS_MARK);
  const overall = passed.length ? passed[passed.length - 1].level : 'A1';
  const sections = {};
  for (const s of SECTIONS) {
    let lvl = null;
    for (const b of blocks) {
      if (b.sections[s][0] >= 1) lvl = b.level; else break;
    }
    sections[s] = lvl || 'A1';
  }
  const correct = blocks.reduce((a, b) => a + b.correct, 0);
  const total = blocks.reduce((a, b) => a + b.total, 0);
  const writing = writingLevel ? lower(writingLevel, bank.LEVELS[Math.min(idx(overall) + 1, 4)]) : overall;
  return {
    overall,
    below_a1: passed.length === 0,
    correct, total,
    sections,
    writing_from_text: !!writingLevel,
    skills: {
      listening: sections.listening,
      reading: lower(sections.reading, bank.LEVELS[Math.min(idx(overall) + 1, 4)]),
      dialogue: lower(sections.listening, overall),
      explanation: overall,
      writing,
    },
  };
}

async function finish(user, { text, skip } = {}) {
  const test = await latest(user.id);
  if (!test || test.status !== 'writing') throw err('no_active_test', 409);
  const clean = skip ? '' : String(text || '').trim().slice(0, 4000);
  if (!skip && clean.split(/\s+/).filter(Boolean).length < 3) throw err('writing_too_short');
  let level = null; let note = null;
  if (clean && ai.enabled()) {
    try {
      const est = await ai.estimateWriting(clean);
      level = est.level; note = est.note;
    } catch (e) { console.error('placement ai', e.message); }
  }
  const result = compute(test, level);
  return db.one(
    `UPDATE placement_tests SET status='done', writing_text=$2, writing_level=$3, writing_note=$4, result=$5,
            finished_at=now(), retake_allowed=false WHERE id=$1 RETURNING *`,
    [test.id, clean || null, level, note, JSON.stringify(result)]
  );
}

// Поставить уровни по диагностике (решение преподавателя/админа)
async function apply(studentId, byUser) {
  const test = await latest(studentId);
  if (!test || test.status !== 'done') throw err('no_result', 409);
  for (const s of SKILLS) {
    await db.query(
      "INSERT INTO skill_levels(user_id,skill,level,source,note,set_by) VALUES ($1,$2,$3,'diagnostic',$4,$5)",
      [studentId, s, test.result.skills[s], 'placement #' + test.id, byUser.id]
    );
  }
  await db.query('UPDATE placement_tests SET applied_by=$2, applied_at=now() WHERE id=$1', [test.id, byUser.id]);
  await db.audit(byUser.id, 'placement.apply', 'users', studentId, { test: test.id, levels: test.result.skills });
  return test.result.skills;
}

async function allowRetake(studentId, byUser) {
  const test = await latest(studentId);
  if (!test) return { ok: true }; // ещё не проходил — можно и так
  if (test.status !== 'done') throw err('test_in_progress', 409);
  await db.query('UPDATE placement_tests SET retake_allowed=true, retake_by=$2 WHERE id=$1', [test.id, byUser.id]);
  await db.audit(byUser.id, 'placement.retake', 'users', studentId, { test: test.id });
  return { ok: true };
}

// Подробности для преподавателя
function staffView(test) {
  if (!test) return null;
  return {
    id: test.id, status: test.status, started_at: test.started_at, finished_at: test.finished_at,
    blocks: test.blocks, result: test.result, writing_text: test.writing_text, writing_level: test.writing_level,
    writing_note: test.writing_note, tts_missing: test.tts_missing, retake_allowed: test.retake_allowed,
    applied_at: test.applied_at,
  };
}

// Короткая сводка по списку студентов
async function summaries(userIds) {
  if (!userIds.length) return {};
  const rows = await db.many(
    `SELECT DISTINCT ON (user_id) user_id, status, result->>'overall' AS overall, applied_at, retake_allowed
       FROM placement_tests WHERE user_id = ANY($1) ORDER BY user_id, started_at DESC, id DESC`, [userIds]);
  return Object.fromEntries(rows.map((r) => [r.user_id, r]));
}

module.exports = { latest, view, start, submitBlock, finish, compute, apply, allowRetake, staffView, summaries, canStart };
