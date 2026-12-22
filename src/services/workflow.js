'use strict';
// Жизненный цикл попытки: ответ → расшифровка → предложение ИИ → проверка человеком
// → (двойная проверка / пересмотр / спор) → публикация.
const db = require('../db');
const ai = require('./ai');
const transcribe = require('./transcribe');
const scoring = require('./scoring');
const settings = require('./settings');

function httpError(status, code, details) {
  return Object.assign(new Error(code), { status, details });
}

async function attemptContext(attemptId) {
  const a = await db.one(
    `SELECT at.*, asg.student_id, asg.publication_id, asg.level AS asg_level, asg.partner_id,
            p.group_id, p.topic_id, p.kind AS pub_kind, p.scale, g.teacher_id
       FROM attempts at
       JOIN assignments asg ON asg.id = at.assignment_id
       JOIN publications p ON p.id = asg.publication_id
       JOIN groups g ON g.id = p.group_id
      WHERE at.id = $1`, [attemptId]);
  if (!a) throw httpError(404, 'not_found');
  const topic = await db.one('SELECT * FROM topics WHERE id=$1', [a.topic_id]);
  const variant = await db.one('SELECT * FROM variants WHERE id=$1', [a.variant_id]);
  return { attempt: a, topic, variant, scale: a.scale };
}

/** Выбор варианта: зачётная попытка N берёт набор N (равноценная ситуация с другими фактами), если он есть. */
async function pickVariant(topicId, level, setNo) {
  return (await db.one('SELECT * FROM variants WHERE topic_id=$1 AND level=$2 AND set_no=$3', [topicId, level, setNo]))
    || db.one('SELECT * FROM variants WHERE topic_id=$1 AND level=$2 ORDER BY set_no LIMIT 1', [topicId, level]);
}

async function startAttempt(assignmentId, studentId, mode) {
  const asg = await db.one(
    `SELECT asg.*, p.topic_id, p.scale, p.kind FROM assignments asg JOIN publications p ON p.id=asg.publication_id
      WHERE asg.id=$1 AND asg.student_id=$2`, [assignmentId, studentId]);
  if (!asg) throw httpError(404, 'not_found');
  if (asg.kind === 'minimum' && mode === 'practice') throw httpError(400, 'no_practice_on_minimum');
  // незавершённый черновик того же режима переиспользуем
  const draft = await db.one("SELECT * FROM attempts WHERE assignment_id=$1 AND mode=$2 AND status='draft'", [assignmentId, mode]);
  if (draft) return draft;
  let attemptNo = null;
  let setNo = 1;
  if (mode === 'check') {
    const used = await db.one("SELECT count(*)::int AS n FROM attempts WHERE assignment_id=$1 AND mode='check' AND status<>'draft'", [assignmentId]);
    if (used.n >= asg.scale.check_attempts) throw httpError(409, 'no_attempts_left');
    attemptNo = used.n + 1;
    setNo = attemptNo;
  }
  const variant = await pickVariant(asg.topic_id, asg.level, setNo);
  return db.one(
    'INSERT INTO attempts(assignment_id, mode, attempt_no, variant_id) VALUES ($1,$2,$3,$4) RETURNING *',
    [assignmentId, mode, attemptNo, variant.id]);
}

async function submitAttempt(attemptId, studentId, { answer_text, meta }) {
  const { attempt } = await attemptContext(attemptId);
  if (attempt.student_id !== studentId) throw httpError(404, 'not_found');
  if (attempt.status !== 'draft') throw httpError(409, 'already_submitted');
  const text = (answer_text || '').trim();
  if (!text && !attempt.audio_path) throw httpError(400, 'empty_answer');
  const transcript = text || null;
  await db.query(
    `UPDATE attempts SET answer_text=$2, transcript=$3, transcript_source=$4, meta=meta || $5::jsonb,
            status='submitted', submitted_at=now() WHERE id=$1`,
    [attemptId, text || null, transcript, transcript ? 'student_text' : null, JSON.stringify(meta || {})]);
  // обработка в фоне: расшифровка и предложение ИИ не задерживают ответ студенту
  setImmediate(() => processAttempt(attemptId).catch((e) => console.error('processAttempt', attemptId, e.message)));
  return db.one('SELECT * FROM attempts WHERE id=$1', [attemptId]);
}

async function processAttempt(attemptId) {
  let { attempt, topic, variant, scale } = await attemptContext(attemptId);
  if (!attempt.transcript && attempt.audio_path && transcribe.enabled()) {
    try {
      const f = await db.one('SELECT mime, data FROM audio_files WHERE attempt_id=$1', [attemptId]);
      const text = f ? await transcribe.transcribe(f.data, f.mime) : null;
      if (text) {
        await db.query("UPDATE attempts SET transcript=$2, transcript_source='whisper' WHERE id=$1", [attemptId, text]);
        attempt.transcript = text;
      }
    } catch (e) {
      console.error('transcribe failed', attemptId, e.message);
    }
  }
  if (!attempt.transcript || !ai.enabled() || topic.task_type !== 'open') return;
  await runAi(attemptId);
}

async function runAi(attemptId) {
  const { attempt, topic, variant, scale } = await attemptContext(attemptId);
  if (!attempt.transcript) throw httpError(400, 'no_transcript');
  const next = scoring.nextLevel(variant.level);
  const nextVariant = next ? await db.one('SELECT * FROM variants WHERE topic_id=$1 AND level=$2 ORDER BY set_no LIMIT 1', [topic.id, next]) : null;
  const student = await db.one('SELECT lang FROM users WHERE id=$1', [attempt.student_id]);
  try {
    const res = await ai.assess({ topic, variant, nextVariant, answer: attempt.transcript, scale, feedbackLang: student.lang });
    await db.query('INSERT INTO ai_suggestions(attempt_id, model, payload) VALUES ($1,$2,$3)', [attemptId, res.model, JSON.stringify(res.payload)]);
    if (attempt.mode === 'practice') {
      // практика: только комментарий ИИ студенту, без отметки и без преподавателя
      await db.query("UPDATE attempts SET feedback=$2, status='published', published_at=now() WHERE id=$1",
        [attemptId, JSON.stringify(res.payload.feedback)]);
    } else if (attempt.status === 'submitted') {
      await db.query("UPDATE attempts SET status='ai_ready' WHERE id=$1", [attemptId]);
    }
    return res.payload;
  } catch (e) {
    await db.query('INSERT INTO ai_suggestions(attempt_id, model, error) VALUES ($1,$2,$3)', [attemptId, 'error', e.message]);
    throw e;
  }
}

async function latestAi(attemptId) {
  return db.one('SELECT * FROM ai_suggestions WHERE attempt_id=$1 AND error IS NULL ORDER BY id DESC LIMIT 1', [attemptId]);
}

function sameAsAi(ai, body) {
  if (!ai?.payload) return null;
  const p = ai.payload;
  for (const [k, v] of Object.entries(body.actions || {})) if (p.actions?.[k]?.points !== Number(v)) return false;
  for (const [k, v] of Object.entries(body.criteria || {})) if (p.criteria?.[k]?.score !== Number(v)) return false;
  return true;
}

async function chooseSecondReviewer(groupTeacherId, firstReviewerId) {
  return db.one(
    `SELECT id FROM users WHERE role IN ('teacher','methodist') AND active AND id <> $1
      ORDER BY (id = $2) DESC, random() LIMIT 1`, [firstReviewerId, groupTeacherId || 0]);
}

async function methodist() {
  return db.one("SELECT id FROM users WHERE role='methodist' AND active ORDER BY id LIMIT 1")
    || db.one("SELECT id FROM users WHERE role='admin' AND active ORDER BY id LIMIT 1");
}

/**
 * Сохранение проверки. body: {actions:{k:points}, criteria:{k:score}, not_observed:[], comments:{k:text}, feedback:{success,next_step}, comment}
 * random — для тестов (выбор двойной проверки).
 */
async function saveReview(attemptId, reviewer, body, { random = Math.random } = {}) {
  const { attempt, topic, variant, scale } = await attemptContext(attemptId);
  if (attempt.mode !== 'check') throw httpError(400, 'practice_not_graded');
  const isMinimum = attempt.pub_kind === 'minimum';
  const actionKeys = topic.actions.map((a) => a.key);
  const criterionKeys = isMinimum ? [] : variant.criteria.map((c) => c.key);
  const notObserved = body.not_observed || [];
  const values = {
    actions: Object.fromEntries(actionKeys.filter((k) => body.actions?.[k] !== undefined).map((k) => [k, Number(body.actions[k])])),
    criteria: Object.fromEntries(criterionKeys.filter((k) => body.criteria?.[k] !== undefined).map((k) => [k, Number(body.criteria[k])])),
    notObserved,
  };
  const missing = scoring.missingItems(values, actionKeys, criterionKeys);
  if (missing.length) throw httpError(400, 'missing_items', missing);

  // при снижении балла проверяющий указывает фрагмент ответа / комментарий
  const comments = body.comments || {};
  const needComment = [];
  for (const k of actionKeys) if (values.actions[k] !== undefined && values.actions[k] < scale.action_points.full && !comments[k]) needComment.push(k);
  for (const k of criterionKeys) if (values.criteria[k] !== undefined && values.criteria[k] < scale.criterion_max && !comments[k]) needComment.push(k);
  if (needComment.length) throw httpError(400, 'comment_required', needComment);

  let kind;
  const queue = await db.many('SELECT * FROM review_queue WHERE attempt_id=$1 AND done=false', [attemptId]);
  const myQueue = queue.find((q) => q.reviewer_id === reviewer.id);
  if (attempt.status === 'second_review') {
    if (!myQueue || myQueue.kind !== 'second') throw httpError(403, 'not_your_review');
    kind = 'second';
  } else if (attempt.status === 'under_review') {
    if (!myQueue) throw httpError(403, 'not_your_review');
    kind = myQueue.kind === 'dispute' ? 'dispute' : 'resolution';
    if (!body.comment) throw httpError(400, 'justification_required');
  } else if (['submitted', 'ai_ready', 'not_observed'].includes(attempt.status)) {
    kind = 'first';
  } else if (attempt.status === 'published' && ['admin', 'methodist'].includes(reviewer.role)) {
    // администратор или методист исправляет уже опубликованную оценку — только с обоснованием
    kind = 'resolution';
    if (!body.comment) throw httpError(400, 'justification_required');
  } else {
    throw httpError(409, 'not_reviewable');
  }

  const result = isMinimum
    ? { total: Object.values(values.actions).reduce((s, v) => s + v, 0), score: null, mark: null }
    : scoring.computeScore(values, scale);
  if (isMinimum && notObserved.length) result.total = null;
  const aiS = await latestAi(attemptId);
  const itemComments = Object.fromEntries(Object.entries(comments).filter(([k]) => actionKeys.includes(k) || criterionKeys.includes(k)));

  return db.tx(async (c) => {
    const actionsJson = Object.fromEntries(Object.entries(values.actions).map(([k, v]) => [k, { points: v, comment: itemComments[k] || '' }]));
    const criteriaJson = Object.fromEntries(Object.entries(values.criteria).map(([k, v]) => [k, { score: v, comment: itemComments[k] || '' }]));
    const review = (await c.query(
      `INSERT INTO reviews(attempt_id, reviewer_id, kind, actions, criteria, not_observed, total, score, ai_agreed, comment)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
      [attemptId, reviewer.id, kind, actionsJson, criteriaJson, notObserved, result.total, result.score, sameAsAi(aiS, values), body.comment || null])).rows[0];
    if (myQueue) await c.query('UPDATE review_queue SET done=true WHERE attempt_id=$1 AND kind=$2', [attemptId, myQueue.kind]);

    const feedback = body.feedback || aiS?.payload?.feedback || null;

    if (notObserved.length) {
      await c.query("UPDATE attempts SET status='not_observed' WHERE id=$1", [attemptId]);
      return { review, status: 'not_observed' };
    }

    if (kind === 'first') {
      const second = random() < scale.double_check_share ? await chooseSecondReviewer(attempt.teacher_id, reviewer.id) : null;
      if (second) {
        await c.query("INSERT INTO review_queue(attempt_id, reviewer_id, kind) VALUES ($1,$2,'second') ON CONFLICT (attempt_id, kind) DO UPDATE SET reviewer_id=EXCLUDED.reviewer_id, done=false", [attemptId, second.id]);
        await c.query("UPDATE attempts SET status='second_review', feedback=$2 WHERE id=$1", [attemptId, JSON.stringify(feedback)]);
        return { review, status: 'second_review' };
      }
      await publish(c, attemptId, result, feedback);
      return { review, status: 'published' };
    }

    if (kind === 'second') {
      const first = (await c.query("SELECT * FROM reviews WHERE attempt_id=$1 AND kind='first' ORDER BY id DESC LIMIT 1", [attemptId])).rows[0];
      const diff = Math.abs(Number(first.total) - Number(result.total));
      if (diff > scale.discrepancy_limit) {
        const m = await methodist();
        await c.query("INSERT INTO review_queue(attempt_id, reviewer_id, kind) VALUES ($1,$2,'resolution') ON CONFLICT (attempt_id, kind) DO UPDATE SET reviewer_id=EXCLUDED.reviewer_id, done=false", [attemptId, m.id]);
        await c.query("UPDATE attempts SET status='under_review' WHERE id=$1", [attemptId]);
        return { review, status: 'under_review', diff };
      }
      const firstResult = { total: Number(first.total), score: first.score, mark: scoring.markFor(first.score, scale) };
      await publish(c, attemptId, firstResult, attempt.feedback);
      return { review, status: 'published', diff };
    }

    // resolution / dispute
    if (kind === 'dispute') {
      await c.query("UPDATE disputes SET status='resolved', resolution=$2, resolved_by=$3, resolved_at=now() WHERE attempt_id=$1 AND status='open'",
        [attemptId, body.comment, reviewer.id]);
    }
    await publish(c, attemptId, result, feedback || attempt.feedback);
    return { review, status: 'published' };
  });
}

async function publish(c, attemptId, result, feedback) {
  await c.query(
    "UPDATE attempts SET status='published', final_total=$2, final_score=$3, final_mark=$4, feedback=$5, published_at=now() WHERE id=$1",
    [attemptId, result.total, result.score, result.mark, feedback ? JSON.stringify(feedback) : null]);
}

async function openDispute(attemptId, studentId, itemKey, message) {
  const { attempt, topic, variant } = await attemptContext(attemptId);
  if (attempt.student_id !== studentId) throw httpError(404, 'not_found');
  if (attempt.status !== 'published' || attempt.mode !== 'check') throw httpError(409, 'not_disputable');
  const keys = [...topic.actions.map((a) => a.key), ...variant.criteria.map((c) => c.key)];
  if (!keys.includes(itemKey)) throw httpError(400, 'bad_item');
  if (!message || message.trim().length < 5) throw httpError(400, 'message_required');
  const m = await methodist();
  return db.tx(async (c) => {
    const d = (await c.query('INSERT INTO disputes(attempt_id, student_id, item_key, message) VALUES ($1,$2,$3,$4) RETURNING *',
      [attemptId, studentId, itemKey, message.trim()])).rows[0];
    await c.query("INSERT INTO review_queue(attempt_id, reviewer_id, kind) VALUES ($1,$2,'dispute') ON CONFLICT (attempt_id, kind) DO UPDATE SET reviewer_id=EXCLUDED.reviewer_id, done=false", [attemptId, m.id]);
    await c.query("UPDATE attempts SET status='under_review' WHERE id=$1", [attemptId]);
    return d;
  });
}

module.exports = { attemptContext, startAttempt, submitAttempt, processAttempt, runAi, latestAi, saveReview, openDispute, pickVariant, httpError };
