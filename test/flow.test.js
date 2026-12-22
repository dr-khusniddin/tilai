'use strict';
// Сквозной сценарий на тестовой базе: публикация → ответ → ИИ (заглушка) → проверка → журнал → спор → выгрузка.
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL || 'postgres://tilai:tilai@localhost:5432/tilai_test';
process.env.AI_MOCK = '1';
process.env.UPLOADS_DIR = require('path').join(require('os').tmpdir(), 'tilai-test-uploads');

const test = require('node:test');
const assert = require('node:assert');
const request = require('supertest');
const db = require('../src/db');
const seed = require('../src/db/seed');
const wf = require('../src/services/workflow');
const { createApp } = require('../src/app');

const app = createApp();
const H = { 'X-Requested-With': 'tilai' };

async function login(name) {
  const agent = request.agent(app);
  const r = await agent.post('/api/auth/login').set(H).send({ login: name, password: 'demo12345' });
  assert.strictEqual(r.status, 200, name + ' login ' + JSON.stringify(r.body));
  return agent;
}

async function waitStatus(id, statuses) {
  for (let i = 0; i < 50; i++) {
    const a = await db.one('SELECT status FROM attempts WHERE id=$1', [id]);
    if (statuses.includes(a.status)) return a.status;
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error('timeout waiting for ' + statuses);
}

const ANSWER_A1 = "Hello, I am doctor Aziz. What is your name? Where does it hurt? When did it start? Yesterday? How bad is the pain, out of ten? So, you said head, six, yesterday evening, right?";

test.before(async () => {
  await db.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await db.migrate();
  const { course } = await seed.ensureContent();
  await seed.demo(course);
});

test.after(async () => { await db.pool.end(); });

let pubId; let topicId;

test('без заголовка X-Requested-With изменяющий запрос отклоняется (CSRF)', async () => {
  const r = await request(app).post('/api/auth/login').send({ login: 'admin', password: 'demo12345' });
  assert.strictEqual(r.status, 403);
});

test('преподаватель публикует тему: пять студентов получают пять разных вариантов', async () => {
  const t = await login('teacher1');
  const topics = (await t.get('/api/topics')).body;
  topicId = topics[0].id;
  const groups = (await t.get('/api/groups')).body;
  const r = await t.post(`/api/groups/${groups[0].id}/publications`).set(H).send({ topic_id: topicId });
  assert.strictEqual(r.status, 200, JSON.stringify(r.body));
  assert.strictEqual(r.body.assigned, 5);
  pubId = r.body.publication.id;
  const levels = (await db.many('SELECT DISTINCT level FROM assignments WHERE publication_id=$1', [pubId])).map((x) => x.level);
  assert.strictEqual(levels.length, 5);
});

test('студент не видит карточку пациента и чужие оценки', async () => {
  const s = await login('student1');
  const list = (await s.get('/api/my/assignments')).body;
  assert.strictEqual(list.length, 1);
  const d = (await s.get('/api/my/assignments/' + list[0].id)).body;
  assert.strictEqual(d.partner_card, undefined);
  assert.strictEqual(d.level, 'A1');
  const other = await db.one("SELECT a.id FROM assignments a JOIN users u ON u.id=a.student_id WHERE u.login='student2'");
  assert.strictEqual((await s.get('/api/my/assignments/' + other.id)).status, 404);
  assert.strictEqual((await s.get('/api/groups/1/journal')).status, 403);
});

let attemptId;

test('практика: ИИ даёт комментарий без отметки, преподаватель её не видит', async () => {
  const s = await login('student1');
  const asg = (await s.get('/api/my/assignments')).body[0];
  await s.post(`/api/my/assignments/${asg.id}/self-report`).set(H).send({ phase: 'pre', calm: 3, confidence: 2, others_effect: 4 });
  const p = (await s.post(`/api/my/assignments/${asg.id}/attempts`).set(H).send({ mode: 'practice' })).body;
  await s.post(`/api/my/attempts/${p.id}/submit`).set(H).send({ answer_text: 'Where does it hurt?', meta: { duration_ms: 30000, hints_opened: 3 } });
  await waitStatus(p.id, ['published']);
  const det = (await s.get('/api/my/attempts/' + p.id)).body;
  assert.ok(det.feedback.success);
  assert.strictEqual(det.final_score, null);
  const t = await login('teacher1');
  assert.strictEqual((await t.get(`/api/attempts/${p.id}/review`)).status, 403);
  const queue = (await t.get('/api/reviews/queue')).body;
  assert.ok(!queue.some((q) => q.id === p.id));
  // число зачётных попыток не изменилось
  const d = (await s.get('/api/my/assignments/' + asg.id)).body;
  assert.strictEqual(d.used, 0);
});

test('зачётная попытка: ИИ предлагает, преподаватель утверждает, публикуется 96', async () => {
  const s = await login('student1');
  const asg = (await s.get('/api/my/assignments')).body[0];
  const a = (await s.post(`/api/my/assignments/${asg.id}/attempts`).set(H).send({ mode: 'check' })).body;
  attemptId = a.id;
  assert.strictEqual(a.attempt_no, 1);
  await s.post(`/api/my/attempts/${a.id}/submit`).set(H).send({ answer_text: ANSWER_A1 });
  await waitStatus(a.id, ['ai_ready']);

  const t = await login('teacher1');
  const queue = (await t.get('/api/reviews/queue')).body;
  const item = queue.find((q) => q.id === a.id);
  assert.ok(item, 'в очереди');
  assert.ok(/^S-/.test(item.code), 'слепая проверка: код вместо имени');
  assert.strictEqual(item.full_name, undefined);
  const det = (await t.get(`/api/attempts/${a.id}/review`)).body;
  assert.ok(det.ai, 'есть предложение ИИ');
  assert.strictEqual(det.variant.criteria.length, 4);

  // пустой критерий блокирует публикацию
  const bad = await t.post(`/api/attempts/${a.id}/review`).set(H).send({ actions: { intro: 8, complaint: 8, onset: 8, intensity: 8, summary: 8 }, criteria: { interaction: 4 } });
  assert.strictEqual(bad.status, 400);
  assert.strictEqual(bad.body.error, 'missing_items');
  // снижение балла без комментария не принимается
  const noComment = await t.post(`/api/attempts/${a.id}/review`).set(H).send({
    actions: { intro: 8, complaint: 8, onset: 8, intensity: 8, summary: 8 }, criteria: { interaction: 4, vocabulary: 4, clarity: 3, accuracy: 4 } });
  assert.strictEqual(noComment.body.error, 'comment_required');

  const ok = await wf.saveReview(a.id, await db.one("SELECT * FROM users WHERE login='teacher1'"), {
    actions: { intro: 8, complaint: 8, onset: 8, intensity: 8, summary: 8 },
    criteria: { interaction: 4, vocabulary: 4, clarity: 3, accuracy: 4 },
    comments: { clarity: '"Where does it hurt?" — повтор по образцу' },
  }, { random: () => 0.99 });
  assert.strictEqual(ok.status, 'published');
  const done = await db.one('SELECT final_score, final_mark FROM attempts WHERE id=$1', [a.id]);
  assert.strictEqual(done.final_score, 96);
  assert.strictEqual(done.final_mark, 5);
});

test('журнал: отметка, уровень, минимум «не настроен»', async () => {
  const t = await login('teacher1');
  const groups = (await t.get('/api/groups')).body;
  const j = (await t.get(`/api/groups/${groups[0].id}/journal`)).body;
  const st = j.students.find((x) => x.full_name === 'Aziz Karimov');
  assert.strictEqual(st.cells[pubId].score, 96);
  assert.strictEqual(st.cells[pubId].level, 'A1');
  assert.strictEqual(st.minimum.status, 'not_configured');
});

test('двойная проверка: расхождение 77 и 89 требует решения методиста', async () => {
  const s = await login('student2');
  const asg = (await s.get('/api/my/assignments')).body[0];
  const a = (await s.post(`/api/my/assignments/${asg.id}/attempts`).set(H).send({ mode: 'check' })).body;
  await s.post(`/api/my/attempts/${a.id}/submit`).set(H).send({ answer_text: ANSWER_A1 });
  await waitStatus(a.id, ['ai_ready']);
  const t1 = await db.one("SELECT * FROM users WHERE login='teacher1'");
  const comments = { summary: 'x', onset: 'x', interaction: 'x', vocabulary: 'x', clarity: 'x', accuracy: 'x', intensity: 'x', complaint: 'x', intro: 'x' };
  // первая: 32 + 3,75*12 = 77 → 77; вторая: 40 + 3,75*13 = 88,75 → 89. Разница по сумме 11,75 > 10
  const r1 = await wf.saveReview(a.id, t1, { actions: { intro: 8, complaint: 8, onset: 8, intensity: 8, summary: 0 }, criteria: { interaction: 3, vocabulary: 3, clarity: 3, accuracy: 3 }, comments }, { random: () => 0 });
  assert.strictEqual(r1.status, 'second_review');
  const q = await db.one("SELECT reviewer_id FROM review_queue WHERE attempt_id=$1 AND kind='second'", [a.id]);
  assert.notStrictEqual(q.reviewer_id, t1.id);
  const second = await db.one('SELECT * FROM users WHERE id=$1', [q.reviewer_id]);
  // студент не видит отметку до завершения проверки
  const sv = (await s.get('/api/my/assignments/' + asg.id)).body;
  assert.strictEqual(sv.attempts.find((x) => x.id === a.id).final_score, null);
  const r2 = await wf.saveReview(a.id, second, { actions: { intro: 8, complaint: 8, onset: 8, intensity: 8, summary: 8 }, criteria: { interaction: 4, vocabulary: 3, clarity: 3, accuracy: 3 }, comments });
  assert.strictEqual(r2.status, 'under_review');
  const m = await db.one("SELECT * FROM users WHERE login='metodist'");
  await assert.rejects(() => wf.saveReview(a.id, m, { actions: { intro: 8, complaint: 8, onset: 8, intensity: 8, summary: 4 }, criteria: { interaction: 4, vocabulary: 3, clarity: 3, accuracy: 3 }, comments }), /justification_required/);
  const r3 = await wf.saveReview(a.id, m, { actions: { intro: 8, complaint: 8, onset: 8, intensity: 8, summary: 4 }, criteria: { interaction: 4, vocabulary: 3, clarity: 3, accuracy: 3 }, comments, comment: 'Пересказ неполный' });
  assert.strictEqual(r3.status, 'published');
  const done = await db.one('SELECT final_score FROM attempts WHERE id=$1', [a.id]);
  assert.strictEqual(done.final_score, 85); // 36 + 48,75 = 84,75 → 85
});

test('спор студента по критерию → пересмотр методистом с обоснованием', async () => {
  const s = await login('student1');
  const r = await s.post(`/api/my/attempts/${attemptId}/dispute`).set(H).send({ item_key: 'clarity', message: 'Я задал вопрос самостоятельно, без образца' });
  assert.strictEqual(r.status, 200, JSON.stringify(r.body));
  const st = await db.one('SELECT status FROM attempts WHERE id=$1', [attemptId]);
  assert.strictEqual(st.status, 'under_review');
  const m = await db.one("SELECT * FROM users WHERE login='metodist'");
  const out = await wf.saveReview(attemptId, m, {
    actions: { intro: 8, complaint: 8, onset: 8, intensity: 8, summary: 8 },
    criteria: { interaction: 4, vocabulary: 4, clarity: 4, accuracy: 4 }, comment: 'Согласна, вопрос задан самостоятельно' });
  assert.strictEqual(out.status, 'published');
  const det = (await s.get('/api/my/attempts/' + attemptId)).body;
  assert.strictEqual(det.final_score, 100);
  assert.strictEqual(det.disputes[0].status, 'resolved');
});

test('«Не удалось наблюдать»: работа без отметки, не ноль; потом завершается', async () => {
  const s = await login('student3');
  const asg = (await s.get('/api/my/assignments')).body[0];
  const a = (await s.post(`/api/my/assignments/${asg.id}/attempts`).set(H).send({ mode: 'check' })).body;
  await s.post(`/api/my/attempts/${a.id}/submit`).set(H).send({ answer_text: ANSWER_A1 });
  await waitStatus(a.id, ['ai_ready']);
  const t1 = await db.one("SELECT * FROM users WHERE login='teacher1'");
  const r = await wf.saveReview(a.id, t1, { actions: { intro: 8, complaint: 8, onset: 8, intensity: 8, summary: 8 }, criteria: { interaction: 4, vocabulary: 4, clarity: 4 }, not_observed: ['accuracy'] });
  assert.strictEqual(r.status, 'not_observed');
  const row = await db.one('SELECT final_score FROM attempts WHERE id=$1', [a.id]);
  assert.strictEqual(row.final_score, null);
  const r2 = await wf.saveReview(a.id, t1, { actions: { intro: 8, complaint: 8, onset: 8, intensity: 8, summary: 8 }, criteria: { interaction: 4, vocabulary: 4, clarity: 4, accuracy: 4 } }, { random: () => 0.99 });
  assert.strictEqual(r2.status, 'published');
});

test('вторая попытка получает равноценный вариант с другими фактами; третьей нет', async () => {
  const s = await login('student1');
  const asg = (await s.get('/api/my/assignments')).body[0];
  const a2 = (await s.post(`/api/my/assignments/${asg.id}/attempts`).set(H).send({ mode: 'check' })).body;
  assert.strictEqual(a2.attempt_no, 2);
  const v = await db.one('SELECT v.set_no FROM attempts a JOIN variants v ON v.id=a.variant_id WHERE a.id=$1', [a2.id]);
  assert.strictEqual(v.set_no, 2);
  await s.post(`/api/my/attempts/${a2.id}/submit`).set(H).send({ answer_text: 'Hello' });
  const a3 = await s.post(`/api/my/assignments/${asg.id}/attempts`).set(H).send({ mode: 'check' });
  assert.strictEqual(a3.status, 409);
});

test('настройки: сумма максимумов ≠ 100 отклоняется; изменения действуют только на новые публикации', async () => {
  const m = await login('metodist');
  const bad = await m.put('/api/settings').set(H).send({ criterion_multiplier: 4 });
  assert.strictEqual(bad.status, 400);
  const ok = await m.put('/api/settings').set(H).send({ minimum_thresholds: { intro: 4, complaint: 4, onset: 8, intensity: 4, summary: 4 } });
  assert.strictEqual(ok.status, 200);
  const old = await db.one('SELECT scale FROM publications WHERE id=$1', [pubId]);
  assert.strictEqual(old.scale.minimum_thresholds, null);
});

test('исследовательская выгрузка: без имён, только с согласием', async () => {
  await db.query("UPDATE consents SET granted=false WHERE kind='research' AND user_id=(SELECT id FROM users WHERE login='student3')");
  const r = await login('researcher');
  const csv = (await r.get('/api/research/scores.csv')).text;
  assert.ok(csv.includes('student,group_name'));
  assert.ok(!csv.includes('Aziz'), 'нет имён');
  const code3 = (await db.one("SELECT code FROM pseudonyms p JOIN users u ON u.id=p.user_id WHERE u.login='student3'")).code;
  assert.ok(!csv.includes(code3), 'нет студента без согласия');
  const code1 = (await db.one("SELECT code FROM pseudonyms p JOIN users u ON u.id=p.user_id WHERE u.login='student1'")).code;
  assert.ok(csv.includes(code1));
  const ai = (await r.get('/api/research/ai_agreement.csv')).text;
  assert.ok(ai.includes('ai_value'));
  const sr = (await r.get('/api/research/self_reports.csv')).text;
  assert.ok(sr.includes(code1));
  assert.strictEqual((await r.get('/api/groups')).status, 403);
});

test('студент видит свой прогресс: уровни и потенциал', async () => {
  const s = await login('student1');
  const p = (await s.get('/api/my/progress')).body;
  assert.strictEqual(p.levels.dialogue.level, 'A1');
  assert.ok(p.potential.length >= 1);
  assert.strictEqual(p.minimum.status, 'no_data');
});

test('аудио ответа хранится в базе и доступно проверяющему, но не чужому студенту', async () => {
  const s = await login('student4');
  const asg = (await s.get('/api/my/assignments')).body[0];
  const a = (await s.post(`/api/my/assignments/${asg.id}/attempts`).set(H).send({ mode: 'check' })).body;
  const bytes = Buffer.from('fake-webm-audio-bytes');
  const up = await s.post(`/api/my/attempts/${a.id}/audio`).set(H).attach('audio', bytes, { filename: 'a.webm', contentType: 'audio/webm' });
  assert.strictEqual(up.status, 200, JSON.stringify(up.body));
  await s.post(`/api/my/attempts/${a.id}/submit`).set(H).send({ answer_text: 'Hello, where does it hurt?' });
  const t = await login('teacher1');
  const got = await t.get(`/api/attempts/${a.id}/audio`).buffer(true).parse((res, cb) => { const c = []; res.on('data', (d) => c.push(d)); res.on('end', () => cb(null, Buffer.concat(c))); });
  assert.strictEqual(got.status, 200);
  assert.ok(Buffer.compare(got.body, bytes) === 0);
  const other = await login('student5');
  assert.strictEqual((await other.get(`/api/attempts/${a.id}/audio`)).status, 403);
});
