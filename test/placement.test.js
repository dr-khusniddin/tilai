'use strict';
// Входная диагностика: проходится сразу после регистрации, ключ не уходит в браузер, уровень ставит человек.
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL || 'postgres://tilai:tilai@localhost:5432/tilai_test';
process.env.AI_MOCK = '1';
process.env.MAIL_MOCK = '1';

const test = require('node:test');
const assert = require('node:assert');
const request = require('supertest');
const db = require('../src/db');
const seed = require('../src/db/seed');
const bank = require('../src/db/placement-bank');
const general = require('../src/db/content-general');
const { createApp } = require('../src/app');

const app = createApp();
const H = { 'X-Requested-With': 'tilai' };
let admin; let teacher; let code; let groupId;

test.before(async () => {
  await db.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await db.migrate();
  await seed.ensureContent();
  admin = request.agent(app);
  await admin.post('/api/public/setup').set(H).send({ login: 'boss', full_name: 'Bosh Admin', password: 'a-very-long-pass' });
  const t = await admin.post('/api/users').set(H).send({ login: 'ustoz', full_name: 'Ustoz Karimova', role: 'teacher' });
  teacher = request.agent(app);
  await teacher.post('/api/auth/login').set(H).send({ login: 'ustoz', password: t.body.temp_password });
  const courses = (await admin.get('/api/courses')).body;
  const ge = courses.find((c) => c.slug === 'general-english');
  const g = await admin.post('/api/groups').set(H).send({ name: 'GE-1', course_id: ge.id, teacher_id: t.body.id });
  code = g.body.invite_code; groupId = g.body.id;
});
test.after(async () => { await db.pool.end(); });

async function register(login) {
  const s = request.agent(app);
  const r = await s.post('/api/public/register').set(H).send({ code, full_name: 'Test ' + login, login, password: 'secret123', adult: true, consents: { participation: true, research: true } });
  assert.strictEqual(r.status, 200, JSON.stringify(r.body));
  return s;
}

// Ответить на блок: правильные — первые `right` вопросов, остальные «не знаю»
async function answerBlock(s, view, right) {
  const answers = {};
  view.items.forEach((it, i) => {
    const item = bank.byId[it.id];
    const correctShown = it.options.indexOf(item.options[0]);
    answers[it.id] = i < right ? correctShown : -1;
  });
  return (await s.post('/api/placement/block').set(H).send({ answers })).body;
}

test('банк: общий английский — 10 тем по 10 вариантов; в диагностике по 8 вопросов на уровень', async () => {
  assert.strictEqual(general.topics.length, 10);
  for (const t of general.topics) assert.strictEqual(t.variants.length, 10);
  for (const l of bank.LEVELS) assert.strictEqual(bank.itemsFor(l).length, 8);
  const ids = new Set(bank.ITEMS.map((i) => i.id));
  assert.strictEqual(ids.size, bank.ITEMS.length);
  const n = await db.one("SELECT count(*)::int AS n FROM topics t JOIN courses c ON c.id=t.course_id WHERE c.slug='general-english' AND t.status='approved'");
  assert.strictEqual(n.n, 10);
});

test('диагностика доступна сразу после регистрации, пока студент ждёт одобрения', async () => {
  const s = await register('lola');
  assert.strictEqual((await s.get('/api/my/assignments')).body.error, 'pending_approval');
  const none = (await s.get('/api/placement')).body;
  assert.strictEqual(none.state, 'none');
  const v = (await s.post('/api/placement/start').set(H).send({ tts: true })).body;
  assert.strictEqual(v.state, 'in_progress');
  assert.strictEqual(v.items.length, 8);
  // ключ не уходит в браузер
  assert.ok(!JSON.stringify(v).includes('"answer"'));
  for (const it of v.items) assert.strictEqual(it.options.length, 4);
  // нельзя пропустить вопрос
  const partial = await s.post('/api/placement/block').set(H).send({ answers: { [v.items[0].id]: 0 } });
  assert.strictEqual(partial.body.error, 'answer_all');
});

test('адаптивно: прошёл A1 и A2, провалил B1 → итог A2, письмо, уровни по навыкам', async () => {
  const s = await register('jasur');
  let v = (await s.post('/api/placement/start').set(H).send({})).body;
  v = await answerBlock(s, v, 8); // A1
  assert.strictEqual(v.state, 'in_progress'); assert.strictEqual(v.step, 2);
  v = await answerBlock(s, v, 6); // A2: 6 из 8 — пройдено
  assert.strictEqual(v.step, 3);
  v = await answerBlock(s, v, 2); // B1: 2 из 8 — стоп
  assert.strictEqual(v.state, 'writing');
  const short = await s.post('/api/placement/writing').set(H).send({ text: 'Hi' });
  assert.strictEqual(short.body.error, 'writing_too_short');
  v = (await s.post('/api/placement/writing').set(H).send({ text: 'My name is Jasur. I live in Tashkent and I work in a hospital. I like football because it is fun.' })).body;
  assert.strictEqual(v.state, 'done');
  assert.strictEqual(v.result.overall, 'A2');
  assert.strictEqual(v.result.below_a1, false);
  assert.strictEqual(v.result.correct, 16); assert.strictEqual(v.result.total, 24);
  for (const k of ['listening', 'dialogue', 'explanation', 'reading', 'writing']) assert.ok(bank.LEVELS.includes(v.result.skills[k]), k);
  assert.strictEqual(v.result.skills.explanation, 'A2');
  // повторно нельзя, пока преподаватель не разрешит
  assert.strictEqual((await s.post('/api/placement/start').set(H).send({})).status, 409);
});

test('преподаватель видит итог, одобряет студента сразу с уровнями и разрешает пересдачу', async () => {
  const members = (await teacher.get(`/api/groups/${groupId}/members`)).body;
  const j = members.find((m) => m.full_name === 'Test Jasur');
  assert.strictEqual(j.placement.status, 'done');
  assert.strictEqual(j.placement.overall, 'A2');
  const detail = (await teacher.get(`/api/users/${j.id}/placement`)).body;
  assert.ok(detail.writing_text.includes('Jasur'));
  assert.strictEqual(detail.blocks.length, 3);
  const ap = (await teacher.post(`/api/users/${j.id}/approve`).set(H).send({ apply_levels: true })).body;
  assert.strictEqual(ap.ok, true);
  assert.strictEqual(ap.levels.explanation, 'A2');
  const after = (await teacher.get(`/api/groups/${groupId}/members`)).body.find((m) => m.id === j.id);
  assert.strictEqual(after.levels.explanation.level, 'A2');
  assert.ok(after.placement.applied_at);
  // студент теперь видит задания общего английского своего уровня после публикации
  const topics = (await teacher.get('/api/topics')).body.filter((t) => t.title.en === 'About me');
  assert.strictEqual(topics.length, 1);
  const pub = await teacher.post(`/api/groups/${groupId}/publications`).set(H).send({ topic_id: topics[0].id, due_date: '2027-12-30' });
  assert.strictEqual(pub.status, 200, JSON.stringify(pub.body));
  const s = request.agent(app);
  await s.post('/api/auth/login').set(H).send({ login: 'jasur', password: 'secret123' });
  const my = (await s.get('/api/my/assignments')).body;
  assert.strictEqual(my.length, 1);
  assert.strictEqual(my[0].level, 'A2');
  // пересдача
  await teacher.post(`/api/users/${j.id}/placement/retake`).set(H).send({});
  const again = (await s.post('/api/placement/start').set(H).send({})).body;
  assert.strictEqual(again.state, 'in_progress'); assert.strictEqual(again.step, 1);
});

test('совсем с нуля: провал A1 → A1, отметка «ниже A1»; письмо можно пропустить', async () => {
  const s = await register('zero');
  let v = (await s.post('/api/placement/start').set(H).send({ tts: false })).body;
  v = await answerBlock(s, v, 1);
  assert.strictEqual(v.state, 'writing');
  v = (await s.post('/api/placement/writing').set(H).send({ skip: true })).body;
  assert.strictEqual(v.result.overall, 'A1');
  assert.strictEqual(v.result.below_a1, true);
  const csv = (await admin.get('/api/research/placement.csv')).text;
  assert.ok(csv.split('\n').length >= 3);
  assert.ok(csv.includes('tts_missing'));
});

test('чужой преподаватель не видит диагностику студента', async () => {
  const t2 = await admin.post('/api/users').set(H).send({ login: 'ustoz2', full_name: 'Boshqa Ustoz', role: 'teacher' });
  const other = request.agent(app);
  await other.post('/api/auth/login').set(H).send({ login: 'ustoz2', password: t2.body.temp_password });
  const u = await db.one("SELECT id FROM users WHERE login='zero'");
  assert.strictEqual((await other.get(`/api/users/${u.id}/placement`)).status, 403);
});
