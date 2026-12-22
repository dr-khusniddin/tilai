// Общие утилиты интерфейса: API, построение DOM, уведомления, роутинг.
import { t } from './i18n.js';
import { icon } from './icons.js';

export async function api(path, { method = 'GET', body, form, raw } = {}) {
  const opts = { method, headers: { 'X-Requested-With': 'tilai' }, credentials: 'same-origin' };
  if (form) opts.body = form;
  else if (body !== undefined) {
    opts.headers['Content-Type'] = typeof body === 'string' ? 'text/plain' : 'application/json';
    opts.body = typeof body === 'string' ? body : JSON.stringify(body);
  }
  const res = await fetch('/api' + path, opts);
  if (raw) return res;
  const data = res.headers.get('content-type')?.includes('json') ? await res.json() : await res.text();
  if (!res.ok) {
    const err = new Error(data?.error || res.statusText);
    err.status = res.status;
    err.details = data?.details;
    throw err;
  }
  return data;
}

// h('div.card#id', {onclick}, children...)
export function h(sel, attrs, ...children) {
  if (attrs == null || typeof attrs !== 'object' || attrs instanceof Node || Array.isArray(attrs)) {
    children.unshift(attrs);
    attrs = {};
  }
  const [tag, ...rest] = sel.split(/(?=[.#])/);
  const el = document.createElement(tag || 'div');
  for (const r of rest) {
    if (r[0] === '.') el.classList.add(r.slice(1));
    else if (r[0] === '#') el.id = r.slice(1);
  }
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'onclick' && (tag === 'button' || tag === 'a')) el.addEventListener('click', busyHandler(el, v));
    else if (k === 'onsubmit') el.addEventListener('submit', busySubmit(el, v));
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className += ' ' + v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k in el && k !== 'list' && k !== 'type') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  const add = (c) => {
    if (c == null || c === false) return;
    if (Array.isArray(c)) c.forEach(add);
    else el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  };
  children.forEach(add);
  return el;
}

// Кнопка блокируется, пока выполняется её асинхронное действие — нет двойных отправок
function busyHandler(el, fn) {
  return async (e) => {
    if (el.dataset.busy) { e.preventDefault(); return; }
    const r = fn(e);
    if (r && typeof r.then === 'function') {
      el.dataset.busy = '1';
      el.classList.add('busy');
      if ('disabled' in el) el.disabled = true;
      try { await r; } finally {
        delete el.dataset.busy;
        el.classList.remove('busy');
        if ('disabled' in el && el.isConnected) el.disabled = false;
      }
    }
  };
}

function busySubmit(form, fn) {
  return async (e) => {
    e.preventDefault();
    if (form.dataset.busy) return;
    form.dataset.busy = '1';
    const btns = form.querySelectorAll('button[type=submit]');
    btns.forEach((b) => { b.disabled = true; b.classList.add('busy'); });
    try { await fn(e); } finally {
      delete form.dataset.busy;
      btns.forEach((b) => { b.disabled = false; b.classList.remove('busy'); });
    }
  };
}

export function toast(msg, kind = 'ok') {
  const el = h('div.toast.' + kind, { role: 'status' }, msg);
  document.body.append(el);
  setTimeout(() => el.classList.add('show'), 10);
  setTimeout(() => { el.classList.remove('show'); setTimeout(() => el.remove(), 300); }, 3500);
}

export function errMsg(e) {
  if (e.message === 'account_banned' && e.details) {
    return t('err_account_banned', { until: fmtDate(e.details.until) }) + (e.details.reason ? ' ' + t('reason') + ': ' + e.details.reason : '');
  }
  if (e.status === 429) return t('err_too_many');
  if (e.message === 'Failed to fetch' || e.name === 'TypeError') return t('err_network');
  const k = 'err_' + e.message;
  const tr = t(k);
  if (tr !== k) return tr;
  if (e.status >= 500) return t('err_server_error');
  return `${t('error')}: ${e.message}${e.details && typeof e.details !== 'object' ? '' : ''}${Array.isArray(e.details) ? ' (' + e.details.join(', ') + ')' : ''}`;
}

// ---------- числа и маски ввода ----------
export function fmtNum(n) {
  if (n == null || n === '') return '—';
  const x = Number(n);
  if (!Number.isFinite(x)) return String(n);
  const [i, d] = String(Math.round(x * 100) / 100).split('.');
  return i.replace(/\B(?=(\d{3})+(?!\d))/g, '\u00A0') + (d ? ',' + d : '');
}

/** Телефон: +998 (90) 123-45-67. Хранится как +998901234567. */
export function phoneInput(value) {
  const el = h('input', { type: 'tel', inputMode: 'tel', autocomplete: 'tel', placeholder: '+998 (__) ___-__-__' });
  const fmt = (digits) => {
    let d = digits.replace(/\D/g, '');
    if (d.startsWith('998')) d = d.slice(3);
    d = d.slice(0, 9);
    if (!d) return '';
    let out = '+998 (' + d.slice(0, 2);
    if (d.length >= 2) out += ') ' + d.slice(2, 5);
    if (d.length > 5) out += '-' + d.slice(5, 7);
    if (d.length > 7) out += '-' + d.slice(7, 9);
    return out;
  };
  const digitsOf = (v) => {
    let d = (v.includes('+998') ? v.replace('+998', '') : v).replace(/\D/g, '');
    // номер ввели целиком с кодом страны (998…) — код отбрасываем
    if (d.length > 9 && d.startsWith('998')) d = d.slice(3);
    return d.slice(0, 9);
  };
  const toEnd = () => { const n = el.value.length; el.setSelectionRange(n, n); };
  let prev = '';
  el.value = fmt(value || '');
  prev = digitsOf(el.value);
  el.addEventListener('input', (e) => {
    let d = digitsOf(el.value);
    // удаление разделителя (скобки, пробела, дефиса) удаляет и последнюю цифру
    if (e.inputType?.startsWith('delete') && d === prev) d = d.slice(0, -1);
    el.value = d ? fmt('998' + d) : (e.inputType?.startsWith('delete') ? '' : '+998 (');
    prev = digitsOf(el.value);
    toEnd();
  });
  el.addEventListener('focus', () => { if (!el.value) el.value = '+998 ('; toEnd(); requestAnimationFrame(toEnd); });
  el.addEventListener('mouseup', () => { if (el.value === '+998 (') toEnd(); });
  el.addEventListener('blur', () => { if (el.value.replace(/\D/g, '').length <= 3) el.value = ''; });
  el.getValue = () => { const d = el.value.replace(/\D/g, ''); return d.length > 3 ? '+' + d : null; };
  return el;
}

/** Паспорт: 2 заглавные латинские буквы + 7 цифр (AA1234567). */
export function passportInput(value) {
  const el = h('input', { autocomplete: 'off', placeholder: 'AA1234567', maxLength: 9, spellcheck: false, style: { textTransform: 'uppercase', letterSpacing: '.08em' } });
  const fmt = (v) => {
    const s = String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    const letters = s.slice(0, 2).replace(/[^A-Z]/g, '');
    const digits = s.slice(letters.length).replace(/\D/g, '').slice(0, 7);
    return letters + (letters.length === 2 ? digits : '');
  };
  el.value = fmt(value);
  el.addEventListener('input', () => { el.value = fmt(el.value); const n = el.value.length; el.setSelectionRange(n, n); });
  el.getValue = () => el.value || null;
  return el;
}

/** Логин: только латиница в нижнем регистре, цифры, точка, дефис, подчёркивание. */
export function loginInput(value = '') {
  const el = h('input', { value, autocomplete: 'username', autocapitalize: 'none', spellcheck: false, maxLength: 40 });
  el.addEventListener('input', () => { const p = el.selectionStart; el.value = el.value.toLowerCase().replace(/[^a-z0-9._-]/g, ''); el.setSelectionRange(p, p); });
  return el;
}

/** ФИО: без двойных пробелов, первая буква слов заглавная (при выходе из поля). */
export function nameInput(value = '') {
  const el = h('input', { value, autocomplete: 'name', maxLength: 120 });
  el.addEventListener('blur', () => {
    el.value = el.value.replace(/\s+/g, ' ').trim().split(' ').map((w) => (w ? w[0].toLocaleUpperCase() + w.slice(1) : w)).join(' ');
  });
  return el;
}

export function confirmModal(title, text, { confirmLabel, danger, typeToConfirm } = {}) {
  return new Promise((resolve) => {
    const inp = typeToConfirm ? h('input', { placeholder: typeToConfirm, autocomplete: 'off' }) : null;
    let done = false;
    const close = modal(title, h('div', h('p', text), inp ? field(t('type_to_confirm', { v: typeToConfirm }), inp) : null), [
      { label: t('cancel'), onclick: () => { done = true; resolve(null); } },
      { label: confirmLabel || t('yes'), primary: !danger, danger, onclick: () => {
        if (inp && inp.value.trim().toLowerCase() !== typeToConfirm.toLowerCase()) { inp.focus(); inp.classList.add('invalid'); return false; }
        done = true; resolve(inp ? inp.value.trim() : true);
      } },
    ], () => { if (!done) resolve(null); });
  });
}

export function navigate(hash) {
  if (location.hash === hash) window.dispatchEvent(new HashChangeEvent('hashchange'));
  else location.hash = hash;
}

export function fmtDate(d) {
  if (!d) return '';
  return new Date(d).toLocaleDateString(undefined, { day: '2-digit', month: '2-digit', year: 'numeric' });
}

export function modal(title, body, actions = [], onClose) {
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  const close = () => { wrap.remove(); document.removeEventListener('keydown', onKey); onClose?.(); };
  document.addEventListener('keydown', onKey);
  const wrap = h('div.modal-wrap', { onclick: (e) => { if (e.target === wrap) close(); } },
    h('div.modal', { role: 'dialog', 'aria-modal': 'true' },
      h('div.modal-head', h('h3', title), h('button.icon', { onclick: close, 'aria-label': t('close') }, '×')),
      h('div.modal-body', body),
      actions.length ? h('div.modal-actions', actions.map((a) => h('button' + (a.primary ? '.primary' : '') + (a.danger ? '.danger' : ''), {
        onclick: async () => { if ((await a.onclick?.()) !== false) close(); },
      }, a.label))) : null));
  document.body.append(wrap);
  setTimeout(() => wrap.querySelector('input:not([type=checkbox]), textarea, select')?.focus(), 30);
  return close;
}

export function loading() {
  return h('div.loading', t('loading'));
}

export function statusBadge(status) {
  return h('span.badge.st-' + status, t('status_' + status));
}

export function field(label, input, hint) {
  return h('label.field', h('span.label', label), input, hint ? h('span.hint', hint) : null);
}

export function linesToArray(text) {
  return text.split('\n').map((s) => s.trim()).filter(Boolean);
}

// ---------- компоненты интерфейса ----------

export function pageHead(title, ...right) {
  return h('div.page-head', h('h1', title), h('div.spacer'), right);
}

export function stat(iconName, color, value, label, href) {
  return h(href ? 'a.stat' : 'div.stat', href ? { href } : {}, h('div.ico.' + color, icon(iconName)), h('div', h('b', typeof value === 'number' ? fmtNum(value) : value ?? '—'), h('span', label)));
}

export function iconBtn(name, color, title, onclick) {
  return h('button.sq.' + color, { type: 'button', title, 'aria-label': title, onclick: (e) => { e.stopPropagation(); onclick(e); } }, icon(name));
}

/**
 * Таблица с поиском и постраничным выводом.
 * columns: [{title, render(row) → Node|string, text?(row) → string для поиска}]
 */
export function dataTable({ columns, rows, pageSize = 20, onRow, searchable = true, empty = '—' }) {
  let page = 0; let query = '';
  const tbody = h('tbody');
  const pager = h('div.pager');
  const textOf = (r) => columns.map((c) => (c.text ? c.text(r) : typeof c.render(r) === 'string' ? c.render(r) : '')).join(' ').toLowerCase();
  const index = rows.map((r) => [r, textOf(r)]);
  const draw = () => {
    const list = index.filter(([, txt]) => !query || txt.includes(query)).map(([r]) => r);
    const pages = Math.max(1, Math.ceil(list.length / pageSize));
    page = Math.min(page, pages - 1);
    const slice = list.slice(page * pageSize, page * pageSize + pageSize);
    tbody.replaceChildren(...(slice.length ? slice.map((r) => h('tr', onRow ? { class: 'clickable', onclick: () => onRow(r) } : {}, columns.map((c) => h('td', { class: c.cls || '' }, c.render(r)))))
      : [h('tr', h('td', { colSpan: columns.length, class: 'muted' }, empty))]));
    pager.replaceChildren(
      h('span', tFmt(list.length ? page * pageSize + 1 : 0, Math.min(list.length, (page + 1) * pageSize), list.length)),
      h('button', { disabled: page === 0, onclick: () => { page--; draw(); } }, '‹'),
      h('button', { disabled: page >= pages - 1, onclick: () => { page++; draw(); } }, '›'));
  };
  const search = h('label.searchbox', icon('search'), h('input', { type: 'search', placeholder: tKey('search'), oninput: (e) => { query = e.target.value.toLowerCase().trim(); page = 0; draw(); } }));
  draw();
  return h('div',
    searchable ? h('div.table-tools', search) : null,
    h('div.scroll', h('table.table', h('thead', h('tr', columns.map((c) => h('th', c.title)))), tbody)),
    rows.length > pageSize || searchable ? pager : null);
}

function tKey(k) { return t(k); }
function tFmt(a, b, n) { return t('page_of', { a: fmtNum(a), b: fmtNum(b), n: fmtNum(n) }); }
