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
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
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

export function toast(msg, kind = 'ok') {
  const el = h('div.toast.' + kind, { role: 'status' }, msg);
  document.body.append(el);
  setTimeout(() => el.classList.add('show'), 10);
  setTimeout(() => { el.classList.remove('show'); setTimeout(() => el.remove(), 300); }, 3500);
}

export function errMsg(e) {
  const k = 'err_' + e.message;
  const tr = t(k);
  return tr !== k ? tr : `${t('error')}: ${e.message}${e.details ? ' (' + [].concat(e.details).join(', ') + ')' : ''}`;
}

export function navigate(hash) {
  if (location.hash === hash) window.dispatchEvent(new HashChangeEvent('hashchange'));
  else location.hash = hash;
}

export function fmtDate(d) {
  if (!d) return '';
  return new Date(d).toLocaleDateString(undefined, { day: '2-digit', month: '2-digit', year: 'numeric' });
}

export function modal(title, body, actions = []) {
  const close = () => wrap.remove();
  const wrap = h('div.modal-wrap', { onclick: (e) => { if (e.target === wrap) close(); } },
    h('div.modal', { role: 'dialog', 'aria-modal': 'true' },
      h('div.modal-head', h('h3', title), h('button.icon', { onclick: close, 'aria-label': t('close') }, '×')),
      h('div.modal-body', body),
      actions.length ? h('div.modal-actions', actions.map((a) => h('button' + (a.primary ? '.primary' : ''), {
        onclick: async () => { if ((await a.onclick?.()) !== false) close(); },
      }, a.label))) : null));
  document.body.append(wrap);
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
  return h(href ? 'a.stat' : 'div.stat', href ? { href } : {}, h('div.ico.' + color, icon(iconName)), h('div', h('b', value ?? '—'), h('span', label)));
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
function tFmt(a, b, n) { return t('page_of', { a, b, n }); }
