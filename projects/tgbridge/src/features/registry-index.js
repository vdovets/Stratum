/**
 * @file src/features/registry-index.js
 * @role Витрина реестра тем в боте: читает снимок `inbox/registry/registry.json`
 *       (таймер пишет его раз в 5 минут) и показывает строку
 *       «папка → тема → номер задачи → сессия» с флагами расхождений.
 * @exports SNAPSHOT_REL, PER_PAGE, MAX_AGE_MS, snapshotPath, readSnapshot, summarize,
 *          rowLine, parseArg, parseCallback, menuView, listView, viewFor
 * @uses node:fs, node:path, config, features/topics-index
 * @invariants Только чтение: файл снимка не пишется, state.json не трогается, сети нет.
 *             Реестр отвечает отдельно от каталога /topics — тот живёт как раньше.
 */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { WORKDIR } = require('../config');
const { shortTitle, plural, topicUrl } = require('./topics-index');

const SNAPSHOT_REL = path.join('inbox', 'registry', 'registry.json');
const PER_PAGE = 10;
/** Снимок старше 15 минут — таймер (5 мин) молчит минимум трижды: данные несвежие. */
const MAX_AGE_MS = 15 * 60 * 1000;
const AREA_ORDER = ['workspace', 'crypto', 'journal'];
const AREA_LABELS = { workspace: 'Stratum chat ai', crypto: 'crypto', journal: 'journal' };
/** Порядок флагов в сводке: от частого к редкому, как в docs/topics-registry.md. */
const FLAG_ORDER = ['нет номера', 'номер из состояния', 'нет задачи в Plane', 'архив, задача «В работе»', 'задача без сессии'];
/** Флаги, где нужно действие человека; остальные — неполные данные (номер/связь). */
const ACTION_FLAGS = ['задача без сессии', 'архив, задача «В работе»', 'нет задачи в Plane'];

/** Путь к снимку реестра: внутри рабочей папки бота, её же видит таймер. */
function snapshotPath(workdir = WORKDIR) {
  return path.join(workdir, SNAPSHOT_REL);
}

/**
 * Прочитать снимок реестра. Нет файла или битый JSON — `ok: false` с причиной,
 * а не исключение: витрина должна честно сказать «снимка нет», не падая.
 * @param {string} [file]
 * @param {{now?:number}} [options]
 * @returns {{ok:boolean, file:string, day:string, areas:object, rows:Array<object>,
 *            mtimeMs:number, ageMs:number, error:string}}
 */
function readSnapshot(file = snapshotPath(), { now = Date.now() } = {}) {
  const out = { ok: false, file, day: '', areas: {}, rows: [], mtimeMs: 0, ageMs: 0, error: '' };
  let stat;
  try {
    stat = fs.statSync(file);
  } catch (e) {
    out.error = e.code || e.message || 'не прочитан';
    return out;
  }
  try {
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    out.day = String((data && data.day) || '');
    out.areas = data && data.areas && typeof data.areas === 'object' ? data.areas : {};
    out.rows = Array.isArray(data && data.rows) ? data.rows.filter(Boolean) : [];
    out.mtimeMs = Number(stat.mtimeMs) || 0;
    out.ageMs = out.mtimeMs ? Math.max(0, now - out.mtimeMs) : 0;
    out.ok = true;
  } catch (e) {
    out.error = e.code || e.message || 'битый JSON';
  }
  return out;
}

/** Подписи папок: снимок мог расширить их, но только строками. */
function labelsOf(areas) {
  const out = { ...AREA_LABELS };
  for (const [key, value] of Object.entries(areas && typeof areas === 'object' ? areas : {})) {
    if (typeof value === 'string' && value.trim()) out[key] = value.trim();
  }
  return out;
}

/**
 * Счётчики реестра: строки, темы, живые/архив и расхождения по папкам и флагам.
 * Считаются из одного набора строк, чтобы меню и списки не разошлись.
 * @param {Array<object>} rows строки снимка
 * @param {object} [areas] карта «папка → подпись» из снимка
 * @returns {{counts:object, areas:Array<object>}}
 */
function summarize(rows, areas = {}) {
  const labels = labelsOf(areas);
  const byArea = new Map();
  const counts = { total: 0, withTopic: 0, alive: 0, archive: 0, problems: 0, actionable: 0, incomplete: 0, flags: {} };
  for (const row of Array.isArray(rows) ? rows : []) {
    if (!row) continue;
    const area = row.area || 'workspace';
    if (!byArea.has(area)) {
      byArea.set(area, { area, label: labels[area] || area, total: 0, withTopic: 0, problems: 0 });
    }
    const box = byArea.get(area);
    counts.total += 1;
    box.total += 1;
    if (row.thread != null) {
      counts.withTopic += 1;
      box.withTopic += 1;
    }
    if (row.status === 'живая') counts.alive += 1;
    else if (row.status === 'архив') counts.archive += 1;
    const flags = Array.isArray(row.flags) ? row.flags : [];
    if (flags.length) {
      counts.problems += 1;
      box.problems += 1;
      // «Требует действия» и «неполные данные» — разный вес: владелец читает первое.
      // Строка может быть и «действием», и «неполной»: счётчики — две оси, не доли.
      if (flags.some((flag) => ACTION_FLAGS.includes(flag))) counts.actionable += 1;
      if (flags.some((flag) => !ACTION_FLAGS.includes(flag))) counts.incomplete += 1;
    }
    for (const flag of flags) counts.flags[flag] = (counts.flags[flag] || 0) + 1;
  }
  const known = AREA_ORDER.filter((area) => byArea.has(area));
  const other = [...byArea.keys()].filter((area) => !AREA_ORDER.includes(area)).sort();
  return { counts, areas: [...known, ...other].map((area) => byArea.get(area)) };
}

function two(n) {
  return String(n).padStart(2, '0');
}

/** Часы в МСК: контейнер живёт в UTC, владелец читает время в Москве. */
function clockText(ms) {
  const text = new Intl.DateTimeFormat('ru-RU', {
    timeZone: 'Europe/Moscow', hour: '2-digit', minute: '2-digit', hour12: false,
  }).format(new Date(ms));
  return `${text} МСК`;
}

function agoText(ms) {
  const minutes = Math.floor(ms / 60000);
  if (minutes < 1) return 'только что';
  if (minutes < 60) return `${minutes} ${plural(minutes, ['минуту', 'минуты', 'минут'])} назад`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest
    ? `${hours} ч ${rest} мин назад`
    : `${hours} ${plural(hours, ['час', 'часа', 'часов'])} назад`;
}

function dayOf(ms) {
  const d = new Date(ms);
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
}

/** Честная строка о свежести снимка: старый файл и чужой день видны в тексте. */
function staleNote(snap, now = Date.now()) {
  const lines = [];
  const ageMs = snap && snap.mtimeMs ? Math.max(0, now - snap.mtimeMs) : Number((snap && snap.ageMs) || 0);
  if (ageMs > MAX_AGE_MS) {
    lines.push(`⚠ Снимок ${clockText(snap.mtimeMs)} (${agoText(ageMs)}) — таймер молчит, данные могут быть неполными.`);
  }
  const day = String((snap && snap.day) || '');
  const today = dayOf(now);
  if (day && day !== today) lines.push(`⚠ Снимок за ${day}, а сегодня ${today}.`);
  return lines;
}

/**
 * Одна строка реестра для человека: тема → номер задачи → поток → сессия, флаги в конце.
 * @param {object} row строка снимка
 */
function rowLine(row) {
  const item = row || {};
  // Тема — ссылка в тему (t.me/c), когда в снимке есть чат: один тап из витрины.
  const label = shortTitle(item.theme || item.title || 'без темы', 26).replace(/[[\]]/g, ' ').replace(/\s+/g, ' ').trim();
  const url = item.chatId != null ? topicUrl(item.chatId, item.thread) : null;
  const theme = url ? `[${label}](${url})` : label;
  const id = item.id || 'без номера';
  const thread = item.thread == null ? '—' : '#' + item.thread;
  const state = item.session ? (item.status || 'живая') : 'нет сессии';
  // Короткий id сессии: по нему её находят в вебе (полный id — в вебе и в /link).
  const session = item.session ? ` (${String(item.session).replace(/^session-/, '').slice(0, 8)})` : '';
  const flags = Array.isArray(item.flags) && item.flags.length ? ' ⚠ ' + item.flags.join(', ') : '';
  return `${theme} — ${id} · ${thread} · ${state}${session}${flags}`;
}

function cbArea(area, page = 1) {
  return `rg:a:${area}:${Math.max(1, Number(page) || 1)}`;
}

function cbProblems(page = 1) {
  return `rg:p:${Math.max(1, Number(page) || 1)}`;
}

function navRows(page, navCb) {
  const row = [{ text: '⬅️ Назад', callback_data: 'rg:menu' }];
  if (page.pages > 1) {
    if (page.page > 1) row.push({ text: '⬅️', callback_data: navCb(page.page - 1) });
    row.push({ text: `${page.page}/${page.pages}`, callback_data: 'rg:page' });
    if (page.page < page.pages) row.push({ text: '➡️', callback_data: navCb(page.page + 1) });
  }
  return row;
}

function footerRows() {
  return [
    { text: '🔄 Обновить', callback_data: 'rg:menu' },
    { text: '🗂 Каталог тем', callback_data: 'tp:menu' },
  ];
}

/** Снимка нет (или он битый): честный ответ без падения и кнопка «Обновить». */
function missingView(snap) {
  const error = String((snap && snap.error) || '');
  const why = error && error !== 'ENOENT'
    ? `Файл не читается (${shortTitle(error, 40)}).`
    : 'Таймер ещё не записал первый снимок.';
  return {
    kind: 'missing',
    text: [
      '📋 Реестр тем',
      `Снимка нет: ${SNAPSHOT_REL}.`,
      why,
      'Таймер обновляет его раз в 5 минут — попробуйте позже.',
      '',
      'Каталог тем — /topics.',
    ].join('\n'),
    keyboard: { inline_keyboard: [footerRows()] },
  };
}

/** Главный экран реестра: счётчики по папкам и кнопка расхождений. */
function menuView(snap) {
  if (!snap || !snap.ok) return missingView(snap);
  const { counts, areas } = summarize(snap.rows, snap.areas);
  const actions = FLAG_ORDER.filter((flag) => ACTION_FLAGS.includes(flag) && counts.flags[flag])
    .map((flag) => `${flag} ${counts.flags[flag]}`);
  const incomplete = FLAG_ORDER.filter((flag) => !ACTION_FLAGS.includes(flag) && counts.flags[flag])
    .map((flag) => `${flag} ${counts.flags[flag]}`);
  const lines = [
    `📋 Реестр тем · снимок ${clockText(snap.mtimeMs)} (${agoText(snap.ageMs)})`,
    `строк ${counts.total} · с темами ${counts.withTopic} · живых ${counts.alive} · архив ${counts.archive}`,
  ];
  if (counts.problems) {
    const tail = incomplete.length ? ' (' + incomplete.join(', ') + ')' : '';
    lines.push(`⚠ действия: ${counts.actionable}${actions.length ? ' — ' + actions.join(' · ') : ''} · неполные данные: ${counts.incomplete}${tail}`);
  } else {
    lines.push('⚠ расхождений нет');
  }
  lines.push(...staleNote(snap));
  lines.push('', 'Откройте папку — тема в строке открывает тему одним тапом.');
  const keyboard = [];
  for (let i = 0; i < areas.length; i += 2) {
    keyboard.push(areas.slice(i, i + 2).map((area) => ({
      text: `📁 ${shortTitle(area.label, 28)} · ${area.total}`,
      callback_data: cbArea(area.area, 1),
    })));
  }
  keyboard.push([{ text: `⚠ Расхождения · ${counts.problems}`, callback_data: cbProblems(1) }]);
  keyboard.push(footerRows());
  return { kind: 'menu', text: lines.join('\n'), keyboard: { inline_keyboard: keyboard } };
}

/**
 * Список строк: папка, расхождения или поиск. Страницы по 10 строк — текст
 * влезает в одно сообщение и остаётся читаемым.
 * @param {{rows:Array<object>, areas?:object, day?:string, ok?:boolean}} snap
 * @param {{kind?:string, area?:string, page?:number, query?:string, now?:number}} [options]
 */
function listView(snap, options = {}) {
  const kind = options.kind === 'problems' ? 'problems' : options.kind === 'search' ? 'search' : 'area';
  const labels = labelsOf(snap && snap.areas);
  let pool = snap && Array.isArray(snap.rows) ? snap.rows : [];
  let title;
  let prefixArea = false;
  if (kind === 'problems') {
    pool = pool.filter((row) => Array.isArray(row && row.flags) && row.flags.length > 0);
    // Действия — первыми: «задача без сессии» важнее сотни «нет номера».
    const actionable = (row) => (Array.isArray(row.flags) ? row.flags : []).some((flag) => ACTION_FLAGS.includes(flag));
    const actionCount = pool.filter(actionable).length;
    pool = pool.slice().sort((a, b) => Number(actionable(b)) - Number(actionable(a)));
    title = `⚠ Расхождения · ${pool.length} · действий ${actionCount}`;
    prefixArea = true;
  } else if (kind === 'search') {
    const needle = String(options.query || '').trim().toLowerCase();
    pool = needle
      ? pool.filter((row) => [row.theme, row.title, row.topic, row.id, row.task, row.session]
        .some((value) => String(value || '').toLowerCase().includes(needle)))
      : [];
    title = `🔎 «${shortTitle(options.query, 28)}» · ${pool.length}`;
    prefixArea = true;
  } else {
    const area = String(options.area || 'workspace');
    pool = pool.filter((row) => (row.area || 'workspace') === area);
    title = `📁 ${shortTitle(labels[area] || area, 28)} · ${pool.length} ${plural(pool.length, ['строка', 'строки', 'строк'])}`;
  }
  const total = pool.length;
  const pages = kind === 'search' ? 1 : Math.max(1, Math.ceil(total / PER_PAGE));
  const page = { total, pages, page: Math.min(Math.max(1, Number(options.page) || 1), pages) };
  // Поиск — одна страница: callback «➡️» без запроса не восстановить (как в /topics).
  page.items = kind === 'search'
    ? pool.slice(0, PER_PAGE)
    : pool.slice((page.page - 1) * PER_PAGE, page.page * PER_PAGE);
  const lines = [title];
  if (total) {
    lines.push(kind === 'problems'
      ? 'Сначала строки, где нужно действие; ⚠ — флаг, тема — ссылка.'
      : 'Тема — ссылка; строка: тема — номер · поток · сессия (id); ⚠ — флаг.');
    for (const row of page.items) {
      const prefix = prefixArea ? `[${shortTitle(labels[(row && row.area) || 'workspace'] || '', 16)}] ` : '';
      lines.push('• ' + prefix + rowLine(row));
    }
    if (kind === 'search' && total > PER_PAGE) lines.push(`Показаны первые ${PER_PAGE} из ${total}.`);
    else if (page.pages > 1) lines.push(`Страница ${page.page} из ${page.pages}.`);
  } else {
    lines.push(kind === 'search' ? 'Ничего не нашлось.' : 'Пусто.');
  }
  lines.push(...staleNote(snap, options.now));
  const navCb = kind === 'problems'
    ? (target) => cbProblems(target)
    : (target) => cbArea(options.area, target);
  const keyboard = kind === 'search' ? [footerRows()] : [navRows(page, navCb), footerRows()];
  return {
    kind,
    text: lines.join('\n'),
    keyboard: { inline_keyboard: keyboard },
    page: page.page,
    pages: page.pages,
    total,
  };
}

/**
 * Разобрать аргумент /registry: пусто — меню; папка — её строки; «расхождения» —
 * флаги; остальное — поиск по теме/названию/номеру.
 * @returns {{kind:'menu'|'area'|'problems'|'search', area?:string, page?:number, query?:string}}
 */
function parseArg(arg) {
  const q = String(arg || '').trim();
  if (!q) return { kind: 'menu' };
  const low = q.toLowerCase();
  const areas = {
    workspace: 'workspace', stratum: 'workspace', 'стратум': 'workspace', 'основная': 'workspace',
    crypto: 'crypto', 'крипта': 'crypto', 'крипто': 'crypto',
    journal: 'journal', 'журнал': 'journal',
  };
  if (areas[low]) return { kind: 'area', area: areas[low], page: 1 };
  if (['проблемы', 'расхождения', 'флаги', 'problems', 'flags'].includes(low)) return { kind: 'problems', page: 1 };
  return { kind: 'search', query: q };
}

/** Разобрать callback_data витрины (≤ 64 байт); неизвестное — `stale`. */
function parseCallback(data) {
  const parts = String(data || '').split(':');
  if (parts[0] !== 'rg') return { kind: 'not-registry' };
  switch (parts[1]) {
    case 'menu':
      return { kind: 'menu' };
    case 'page':
      return { kind: 'page' };
    case 'a': {
      const area = parts[2] || '';
      if (!/^[a-z][a-z0-9_-]*$/.test(area)) return { kind: 'stale' };
      return { kind: 'area', area, page: Math.max(1, Number(parts[3]) || 1) };
    }
    case 'p':
      return { kind: 'problems', page: Math.max(1, Number(parts[2]) || 1) };
    default:
      return { kind: 'stale' };
  }
}

/**
 * Экран витрины по разобранному аргументу или callback — один рендер для
 * команды и кнопок. Снимка нет — missingView; неизвестная папка — stale.
 * @param {object} snap результат readSnapshot
 * @param {{kind:string, area?:string, page?:number, query?:string}} [parsed]
 */
function viewFor(snap, parsed = { kind: 'menu' }) {
  if (!snap || !snap.ok) return missingView(snap);
  const { areas } = summarize(snap.rows, snap.areas);
  if (parsed.kind === 'area') {
    const area = String(parsed.area || '');
    // Папка известна, но строк в ней нет — это «Пусто», а не «Список устарел»:
    // stale оставляем только для папки, которой в снимке нет вовсе.
    const known = areas.some((item) => item.area === area)
      || Object.prototype.hasOwnProperty.call(labelsOf(snap.areas), area);
    if (!known) return { kind: 'stale' };
    return listView(snap, { kind: 'area', area, page: parsed.page });
  }
  if (parsed.kind === 'problems') return listView(snap, { kind: 'problems', page: parsed.page });
  if (parsed.kind === 'search') return listView(snap, { kind: 'search', query: parsed.query });
  return menuView(snap);
}

module.exports = {
  SNAPSHOT_REL, PER_PAGE, MAX_AGE_MS, AREA_LABELS, ACTION_FLAGS,
  snapshotPath, readSnapshot, summarize, rowLine, parseArg, parseCallback,
  menuView, listView, viewFor, cbArea, cbProblems, agoText, staleNote,
};
