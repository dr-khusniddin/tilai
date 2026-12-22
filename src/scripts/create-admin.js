'use strict';
// Создание первого администратора на рабочем сервере:
//   node src/scripts/create-admin.js <login> "<ФИО>"
// Пароль запрашивается в терминале и нигде не сохраняется в открытом виде.
const readline = require('readline');
const db = require('../db');
const { hash } = require('../auth');
const { ensureContent } = require('../db/seed');

async function ask(q) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((r) => rl.question(q, (a) => { rl.close(); r(a); }));
}

async function main() {
  const [login, name] = process.argv.slice(2);
  if (!login || !name) { console.log('Usage: node src/scripts/create-admin.js <login> "<Full name>"'); process.exit(1); }
  const pw = await ask('Password (min 10 chars): ');
  if (pw.length < 10) { console.log('Too short'); process.exit(1); }
  await db.migrate();
  await ensureContent();
  await db.query("INSERT INTO users(login,password_hash,full_name,role,lang) VALUES ($1,$2,$3,'admin','ru')", [login, await hash(pw), name]);
  console.log('Admin created:', login);
  await db.pool.end();
}
main().catch((e) => { console.error(e.message); process.exit(1); });
