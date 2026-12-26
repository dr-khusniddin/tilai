'use strict';
// Наполнение базы: курс и тема всегда; демо-группа — только с флагом --demo.
const crypto = require('crypto');
const db = require('./index');
const { hash } = require('../auth');
const medical = require('./content-medical');
const general = require('./content-general');

// Стартовый банк: медицинский английский и общий английский. Уже загруженное не трогается,
// поэтому правки методиста не перезаписываются, а новые темы добавляются при следующем запуске.
const BANK = [
  { course: medical.course, topics: [{ topic: medical.topic, variants: medical.variants }] },
  { course: general.course, topics: general.topics },
];

async function ensureCourse(c) {
  let course = await db.one('SELECT * FROM courses WHERE slug=$1', [c.slug]);
  if (!course) {
    course = await db.one('INSERT INTO courses(slug,title,domain) VALUES ($1,$2,$3) RETURNING *', [c.slug, c.title, c.domain]);
  }
  return course;
}

async function ensureTopic(course, tp, variants) {
  let topic = await db.one("SELECT * FROM topics WHERE course_id=$1 AND title->>'en'=$2", [course.id, tp.title.en]);
  if (topic) return topic;
  topic = await db.one(
    `INSERT INTO topics(course_id,title,skill,task_type,actions,status) VALUES ($1,$2,$3,$4,$5,'approved') RETURNING *`,
    [course.id, tp.title, tp.skill, tp.task_type, JSON.stringify(tp.actions)]
  );
  for (const v of variants) {
    await db.query(
      `INSERT INTO variants(topic_id,level,set_no,instruction,partner_card,facts,supports,example,criteria)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [topic.id, v.level, v.set_no, v.instruction, v.partner_card, JSON.stringify(v.facts), JSON.stringify(v.supports), v.example, JSON.stringify(v.criteria)]
    );
  }
  return topic;
}

async function ensureContent() {
  let first = null;
  for (const b of BANK) {
    const course = await ensureCourse(b.course);
    for (const t of b.topics) {
      const topic = await ensureTopic(course, t.topic, t.variants);
      if (!first) first = { course, topic };
    }
  }
  return first;
}

function code() {
  return 'S-' + crypto.randomBytes(3).toString('hex').toUpperCase();
}

async function createUser({ login, password, full_name, role, lang = 'uz' }) {
  const existing = await db.one('SELECT * FROM users WHERE login=$1', [login]);
  if (existing) return existing;
  const u = await db.one(
    'INSERT INTO users(login,password_hash,full_name,role,lang) VALUES ($1,$2,$3,$4,$5) RETURNING *',
    [login, await hash(password), full_name, role, lang]
  );
  if (role === 'student') await db.query('INSERT INTO pseudonyms(user_id, code) VALUES ($1,$2)', [u.id, code()]);
  return u;
}

async function demo(course) {
  const pw = 'demo12345';
  const admin = await createUser({ login: 'admin', password: pw, full_name: 'Administrator', role: 'admin', lang: 'ru' });
  const methodist = await createUser({ login: 'metodist', password: pw, full_name: 'Metodist Karimova', role: 'methodist' });
  const t1 = await createUser({ login: 'teacher1', password: pw, full_name: "O'qituvchi Rahimova", role: 'teacher' });
  await createUser({ login: 'teacher2', password: pw, full_name: 'Преподаватель Иванова', role: 'teacher', lang: 'ru' });
  await createUser({ login: 'researcher', password: pw, full_name: 'Tadqiqotchi', role: 'researcher' });
  const names = [['A1', 'Aziz Karimov'], ['A2', 'Dilnoza Yusupova'], ['B1', 'Jasur Aliyev'], ['B2', 'Malika Tosheva'], ['C1', 'Timur Saidov']];
  let group = await db.one("SELECT * FROM groups WHERE name='Demo 101'");
  if (!group) group = await db.one("INSERT INTO groups(name,course_id,teacher_id,research_arm,stream) VALUES ('Demo 101',$1,$2,'experimental','2026') RETURNING *", [course.id, t1.id]);
  let i = 1;
  for (const [level, name] of names) {
    const s = await createUser({ login: 'student' + i, password: pw, full_name: name, role: 'student' });
    await db.query('INSERT INTO group_members VALUES ($1,$2) ON CONFLICT DO NOTHING', [group.id, s.id]);
    const has = await db.one('SELECT 1 FROM skill_levels WHERE user_id=$1', [s.id]);
    if (!has) {
      for (const skill of ['listening', 'dialogue', 'explanation', 'reading', 'writing']) {
        await db.query("INSERT INTO skill_levels(user_id,skill,level,source,set_by,note) VALUES ($1,$2,$3,'manual',$4,'demo')", [s.id, skill, level, methodist.id]);
      }
      for (const kind of ['participation', 'recording', 'research']) {
        await db.query('INSERT INTO consents(user_id,kind,granted) VALUES ($1,$2,true) ON CONFLICT DO NOTHING', [s.id, kind]);
      }
    }
    i++;
  }
  console.log(`Demo users created. Password for all: ${pw} (admin, metodist, teacher1, teacher2, researcher, student1..student5)`);
  return { admin };
}

async function main() {
  await db.migrate();
  const { course } = await ensureContent();
  if (process.argv.includes('--demo')) await demo(course);
  await db.pool.end();
}

if (require.main === module) {
  main().catch((e) => { console.error(e); process.exit(1); });
}

module.exports = { ensureContent, createUser, demo, code };
