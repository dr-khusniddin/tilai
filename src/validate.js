'use strict';
// Проверка и приведение пользовательских данных к одному виду.

function bad(code) {
  return Object.assign(new Error(code), { status: 400 });
}

/** Телефон Узбекистана → +998XXXXXXXXX. Пусто → null. */
function phone(v) {
  if (v == null || String(v).trim() === '') return null;
  let d = String(v).replace(/\D/g, '');
  if (d.length === 9) d = '998' + d;
  if (!/^998\d{9}$/.test(d)) throw bad('bad_phone');
  return '+' + d;
}

/** Паспорт гражданина Узбекистана: 2 латинские буквы + 7 цифр (AA1234567). */
function passport(v) {
  if (v == null || String(v).trim() === '') return null;
  const p = String(v).toUpperCase().replace(/\s/g, '');
  if (!/^[A-Z]{2}\d{7}$/.test(p)) throw bad('bad_passport');
  return p;
}

function email(v) {
  if (v == null || String(v).trim() === '') return null;
  const e = String(v).trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/.test(e) || e.length > 120) throw bad('bad_email');
  return e;
}

function login(v) {
  const l = String(v || '').trim().toLowerCase();
  if (!/^[a-z0-9._-]{3,40}$/.test(l)) throw bad('bad_login');
  return l;
}

/** ФИО: убираем лишние пробелы, первая буква каждого слова — заглавная. */
function fullName(v) {
  const n = String(v || '').replace(/\s+/g, ' ').trim();
  if (n.length < 3 || n.length > 120) throw bad('bad_name');
  return n.split(' ').map((w) => (w ? w[0].toLocaleUpperCase() + w.slice(1) : w)).join(' ');
}

function password(v, min = 8) {
  const p = String(v || '');
  if (p.length < min) throw bad('password_too_short');
  if (p.length > 200) throw bad('password_too_long');
  return p;
}

module.exports = { phone, passport, email, login, fullName, password, bad };
