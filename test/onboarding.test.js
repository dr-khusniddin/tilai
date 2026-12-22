'use strict';
// Рабочий запуск без демо: первый администратор → группа с кодом → регистрация студента → расписание и посещаемость.
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL || 'postgres://tilai:tilai@localhost:5432/tilai_test';
process.env.AI_MOCK = '1';
process.env.MAIL_MOCK = '1';
const mail = require('../src/services/mail');

const test = require('node:test');
const assert = require('node:assert');
const request = require('supertest');
const db = require('../src/db');
const seed = require('../src/db/seed');
const { createApp } = require('../src/app');

const app = createApp();
const H = { 'X-Requested-With': 'tilai' };

test.before(async () => {
  await db.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await db.migrate();
  await seed.ensureContent();
});
test.after(async () => { await db.pool.end(); });

let admin; let code; let groupId; let teacher;

test('пустая система просит создать администратора; второй раз — нельзя', async () => {
  assert.strictEqual((await request(app).get('/api/public/status')).body.setup_needed, true);
  admin = request.agent(app);
  const short = await admin.post('/api/public/setup').set(H).send({ login: 'boss', full_name: 'Bosh Admin', password: 'short' });
  assert.strictEqual(short.body.error, 'password_too_short');
  const r = await admin.post('/api/public/setup').set(H).send({ login: 'boss', full_name: 'Bosh Admin', password: 'a-very-long-pass' });
  assert.strictEqual(r.status, 200, JSON.stringify(r.body));
  assert.strictEqual(r.body.role, 'admin');
  const again = await request(app).post('/api/public/setup').set(H).send({ login: 'x2', full_name: 'Second', password: 'a-very-long-pass' });
  assert.strictEqual(again.status, 409);
  assert.strictEqual((await request(app).get('/api/public/status')).body.setup_needed, false);
});

test('администратор создаёт преподавателя и группу — у группы есть код приглашения', async () => {
  const t = await admin.post('/api/users').set(H).send({ login: 'ustoz', full_name: 'Ustoz Karimova', role: 'teacher' });
  assert.strictEqual(t.status, 200);
  teacher = request.agent(app);
  await teacher.post('/api/auth/login').set(H).send({ login: 'ustoz', password: t.body.temp_password });
  const course = (await admin.get('/api/courses')).body[0];
  const g = await admin.post('/api/groups').set(H).send({ name: 'TTA-101', course_id: course.id, teacher_id: t.body.id, subject: 'Medical English', starts_on: '2027-02-01', ends_on: '2027-06-30' });
  assert.strictEqual(g.status, 200, JSON.stringify(g.body));
  assert.match(g.body.invite_code, /^[A-Z2-9]{6}$/);
  code = g.body.invite_code; groupId = g.body.id;
});

test('регистрация по коду: неверный код, занятый логин, согласия', async () => {
  const info = await request(app).get('/api/public/invite/' + code.toLowerCase());
  assert.strictEqual(info.body.name, 'TTA-101');
  assert.strictEqual((await request(app).get('/api/public/invite/NOPE99')).status, 404);
  const s = request.agent(app);
  const noConsent = await s.post('/api/public/register').set(H).send({ code, full_name: 'Aziz Karimov', login: 'aziz', password: 'secret123', adult: true, consents: {} });
  assert.strictEqual(noConsent.body.error, 'consent_required');
  const badPhone = await s.post('/api/public/register').set(H).send({ code, full_name: 'Aziz Karimov', login: 'aziz', password: 'secret123', adult: true, phone: '12345', consents: { participation: true } });
  assert.strictEqual(badPhone.body.error, 'bad_phone');
  const ok = await s.post('/api/public/register').set(H).send({ code, full_name: 'aziz  karimov', login: 'Aziz', password: 'secret123', adult: true, lang: 'en', email: 'Aziz@Example.com', phone: '+998 (90) 123-45-67',
    consents: { participation: true, recording: true, research: false } });
  assert.strictEqual(ok.status, 200, JSON.stringify(ok.body));
  const me = (await s.get('/api/auth/me')).body;
  assert.strictEqual(me.role, 'student');
  assert.strictEqual(me.status, 'pending');
  assert.strictEqual((await s.get('/api/dashboard')).body.error, 'pending_approval');
  assert.strictEqual(me.lang, 'en');
  assert.deepStrictEqual(me.consents, { participation: true, recording: true, research: false });
  const dup = await request(app).post('/api/public/register').set(H).send({ code, full_name: 'Other', login: 'aziz', password: 'secret123', adult: true, consents: { participation: true } });
  assert.strictEqual(dup.status, 409);
  // несовершеннолетний: согласия не сохраняются, пока их не отметит администратор
  const minor = request.agent(app);
  await minor.post('/api/public/register').set(H).send({ code, full_name: 'Kichik Talaba', login: 'kichik', password: 'secret123', adult: false, consents: { participation: true, recording: true } });
  const mm = (await minor.get('/api/auth/me')).body;
  assert.strictEqual(mm.is_minor, true);
  assert.deepStrictEqual(mm.consents, {});
});

test('преподаватель видит заявку и одобряет; студенту приходит письмо', async () => {
  const pending = (await teacher.get('/api/pending')).body;
  assert.strictEqual(pending.length, 2);
  const aziz = pending.find((p) => p.full_name === 'Aziz Karimov');
  assert.ok(aziz, 'ФИО приведено к виду «Aziz Karimov»');
  assert.strictEqual(aziz.phone, '+998901234567');
  const r = await teacher.post(`/api/users/${aziz.id}/approve`).set(H).send({});
  assert.strictEqual(r.body.emailed, true);
  assert.strictEqual(mail.sent.at(-1).to, 'aziz@example.com');
  const kichik = pending.find((p) => p.full_name === 'Kichik Talaba');
  await teacher.post(`/api/users/${kichik.id}/approve`).set(H).send({});
});

test('закрытая регистрация не принимает новых студентов', async () => {
  await teacher.post(`/api/groups/${groupId}/invite`).set(H).send({ open: false });
  const r = await request(app).post('/api/public/register').set(H).send({ code, full_name: 'Late Student', login: 'late', password: 'secret123', adult: true, consents: { participation: true } });
  assert.strictEqual(r.status, 404);
  const re = await teacher.post(`/api/groups/${groupId}/invite`).set(H).send({ open: true, regenerate: true });
  assert.notStrictEqual(re.body.invite_code, code);
});

test('расписание и табель посещаемости', async () => {
  const bad = await teacher.post(`/api/groups/${groupId}/schedule`).set(H).send({ weekday: 1, starts_at: '15:00', ends_at: '14:00' });
  assert.strictEqual(bad.status, 400);
  await teacher.post(`/api/groups/${groupId}/schedule`).set(H).send({ weekday: 1, starts_at: '14:00', ends_at: '15:20', room: '204' });
  const sched = (await teacher.get(`/api/groups/${groupId}/schedule`)).body;
  assert.strictEqual(sched[0].starts_at, '14:00');
  const att = (await teacher.get(`/api/groups/${groupId}/attendance?month=2027-02`)).body;
  assert.deepStrictEqual(att.days.slice(0, 2), ['2027-02-01', '2027-02-08']); // понедельники
  const aziz = att.students.find((s) => s.full_name === 'Aziz Karimov');
  await teacher.put(`/api/groups/${groupId}/attendance`).set(H).send({ day: '2027-02-01', marks: { [aziz.id]: 'late' } });
  const after = (await teacher.get(`/api/groups/${groupId}/attendance?month=2027-02`)).body;
  assert.strictEqual(after.marks[0].status, 'late');
  // чужой преподаватель не видит табель
  const t2 = await admin.post('/api/users').set(H).send({ login: 'other', full_name: 'Other Teacher', role: 'teacher' });
  const other = request.agent(app);
  await other.post('/api/auth/login').set(H).send({ login: 'other', password: t2.body.temp_password });
  assert.strictEqual((await other.get(`/api/groups/${groupId}/attendance`)).status, 403);
});

test('панели ролей', async () => {
  const d = (await teacher.get('/api/dashboard')).body;
  assert.strictEqual(d.stats.groups, 1);
  assert.strictEqual(d.stats.students, 2);
  const s = request.agent(app);
  await s.post('/api/auth/login').set(H).send({ login: 'aziz', password: 'secret123' });
  const sd = (await s.get('/api/dashboard')).body;
  assert.strictEqual(sd.groups[0].name, 'TTA-101');
  assert.strictEqual(sd.schedule[0].room, '204');
});

test('профиль: телефон и паспорт проверяются и приводятся к виду', async () => {
  const s = request.agent(app);
  await s.post('/api/auth/login').set(H).send({ login: 'aziz', password: 'secret123' });
  assert.strictEqual((await s.patch('/api/auth/profile').set(H).send({ passport: 'A1234567' })).body.error, 'bad_passport');
  const ok = await s.patch('/api/auth/profile').set(H).send({ passport: 'aa 1234567', phone: '901112233' });
  assert.strictEqual(ok.body.passport, 'AA1234567');
  assert.strictEqual(ok.body.phone, '+998901112233');
  const rep = (await s.get('/api/my/report')).body;
  assert.strictEqual(rep.me.passport, 'AA1234567');
});

test('администратор: чёрный список до даты, архив, полное удаление с подтверждением', async () => {
  const users = (await admin.get('/api/users')).body;
  const aziz = users.find((u) => u.login === 'aziz');
  const past = await admin.post(`/api/users/${aziz.id}/ban`).set(H).send({ until: '2020-01-01' });
  assert.strictEqual(past.body.error, 'bad_ban_date');
  await admin.post(`/api/users/${aziz.id}/ban`).set(H).send({ until: '2099-01-01', reason: 'Spam' });
  const blocked = await request(app).post('/api/auth/login').set(H).send({ login: 'aziz', password: 'secret123' });
  assert.strictEqual(blocked.body.error, 'account_banned');
  assert.strictEqual(blocked.body.details.reason, 'Spam');
  await admin.post(`/api/users/${aziz.id}/unban`).set(H).send({});
  assert.strictEqual((await request(app).post('/api/auth/login').set(H).send({ login: 'aziz', password: 'secret123' })).status, 200);
  await admin.post(`/api/users/${aziz.id}/archive`).set(H).send({});
  assert.strictEqual((await request(app).post('/api/auth/login').set(H).send({ login: 'aziz', password: 'secret123' })).body.error, 'account_archived');
  await admin.post(`/api/users/${aziz.id}/restore`).set(H).send({});
  // правка всех полей
  const upd = await admin.patch(`/api/users/${aziz.id}`).set(H).send({ full_name: 'Aziz Karimov', email: 'new@mail.uz', password: 'newsecret1' });
  assert.strictEqual(upd.status, 200);
  assert.strictEqual((await request(app).post('/api/auth/login').set(H).send({ login: 'aziz', password: 'newsecret1' })).status, 200);
  // удаление: без верного подтверждения нельзя
  assert.strictEqual((await admin.delete(`/api/users/${aziz.id}`).set(H).send({ confirm: 'wrong' })).body.error, 'confirm_mismatch');
  assert.strictEqual((await admin.delete(`/api/users/${aziz.id}`).set(H).send({ confirm: 'aziz' })).status, 200);
  assert.ok(!(await admin.get('/api/users')).body.some((u) => u.login === 'aziz'));
  // последнего администратора нельзя архивировать/понизить
  const me = (await admin.get('/api/auth/me')).body;
  assert.strictEqual((await admin.patch(`/api/users/${me.id}`).set(H).send({ role: 'teacher' })).body.error, 'last_admin');
  // удаление преподавателя не ломается из-за его действий (публикации, отметки)
  const t = (await admin.get('/api/users')).body.find((u) => u.login === 'ustoz');
  assert.strictEqual((await admin.delete(`/api/users/${t.id}`).set(H).send({ confirm: 'ustoz' })).status, 200);
});

test('письмо всей группе: без email — пропускается', async () => {
  const g = (await admin.get('/api/groups')).body[0];
  const before = mail.sent.length;
  const r = await admin.post('/api/emails').set(H).send({ to: { group_id: g.id }, subject: 'Dars', body: 'Salom, {name}!' });
  assert.strictEqual(r.status, 200, JSON.stringify(r.body));
  assert.strictEqual(r.body.skipped, 1); // у несовершеннолетнего нет email
  assert.strictEqual(mail.sent.length, before);
  const hist = (await admin.get('/api/emails')).body;
  assert.strictEqual(hist[0].subject, 'Dars');
});
