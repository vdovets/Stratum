/**
 * @file src/features/topics-index.js
 * @role Каталог тем /topics: разделы (активные, архив, проекты, служебные), поиск,
 *       страницы по 20 и ссылки t.me/c — тема открывается одним тапом.
 * @exports SECTION_ORDER, PER_PAGE, topicUrl, shortTitle, plural, isService, classify,
 *          countsOf, areaOf, areasOf, selectTopics, menuText, menuKeyboard, listText,
 *          listKeyboard, areasText, areasKeyboard, findView, menuView, listView,
 *          areasView, areaView, searchView, parseArg, parseCallback, cbList, cbArea, cbHere
 * @uses lib/topics, lib/areas, config, features/groups
 * @invariants Только чтение: state не меняется, сети и Telegram нет. Счётчики меню и
 *             списки считаются из одного набора записей. Ни одна кнопка не создаёт
 *             и не удаляет тему — каталог ничего не ломает.
 */
'use strict';
const { isServiceTopic } = require('../lib/topics');
const { areaLabel } = require('../lib/areas');
const { WORKDIR, TOPIC_ALIASES } = require('../config');
const { GROUPS, MAIN_LABEL, groupsLine, groupCount } = require('./groups');

const SECTION_ORDER = Object.freeze(['active', 'archive', 'service']);
const PER_PAGE = 20;
const MAX_TITLE = 44;
const NO_AREA = 'без области';

/** Служебная тема: General (threadId 0) и защищённые «Алерты» / «Кросс-тест». */
function isService(rec) {
  if (!rec) return false;
  if (Number(rec.threadId) === 0) return true;
  return isServiceTopic(rec, null, null, TOPIC_ALIASES);
}

/**
 * Раздел темы. Активные и pending — это живые темы (pending ещё ждёт сессию),
 * stale и orphan уходят в архив: в работе их нет, но открыть их нужно.
 * @returns {'active'|'archive'|'service'}
 */
function classify(rec) {
  if (isService(rec)) return 'service';
  if (rec.status === 'active' || rec.status === 'pending') return 'active';
  return 'archive';
}

/** Счётчики каталога: total = active + archive + service. */
function countsOf(recs) {
  const out = { total: 0, active: 0, archive: 0, service: 0 };
  for (const rec of Array.isArray(recs) ? recs : []) {
    if (!rec) continue;
    out.total += 1;
    out[classify(rec)] += 1;
  }
  return out;
}

/** Область темы человеческим именем: «workspace», «crypto», «без области». */
function areaOf(rec) {
  const area = String((rec && rec.area) || '').trim();
  return area ? areaLabel(area) : NO_AREA;
}

/** Области проектов со счётчиками, по алфавиту. Служебные темы не участвуют. */
function areasOf(recs) {
  const map = new Map();
  for (const rec of Array.isArray(recs) ? recs : []) {
    if (!rec || classify(rec) === 'service') continue;
    const label = areaOf(rec);
    map.set(label, (map.get(label) || 0) + 1);
  }
  return [...map.entries()]
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => a.label.localeCompare(b.label, 'ru'));
}

function titleOf(rec) {
  const title = String((rec && (rec.title || rec.topicName)) || '').trim();
  if (title) return title;
  const threadId = Number(rec && rec.threadId);
  return threadId ? `Тема #${threadId}` : 'General';
}

function compareTitle(a, b) {
  return titleOf(a).localeCompare(titleOf(b), 'ru');
}

/**
 * Отобрать темы раздела с поиском и страницами.
 * @param {Array<object>} recs записи привязок (bindings.list())
 * @param {{section?:string, area?:string, query?:string, page?:number, pageSize?:number,
 *          hereChatId?:number}} options
 * @returns {{items:Array<object>, total:number, page:number, pages:number,
 *            section:string, area:string, query:string}}
 */
function selectTopics(recs, options = {}) {
  const all = (Array.isArray(recs) ? recs : []).filter(Boolean);
  const pageSize = Number(options.pageSize) || PER_PAGE;
  const section = String(options.section || (options.query ? 'search' : 'active'));
  const area = String(options.area || '');
  const query = String(options.query || '').trim();
  let pool;
  if (section === 'search') {
    const needle = query.toLowerCase();
    pool = needle
      ? all.filter((rec) => [rec.title, rec.topicName].some(
        (text) => String(text || '').toLowerCase().includes(needle)))
      : [];
  } else if (section === 'projects') {
    pool = all.filter((rec) => classify(rec) !== 'service' && areaOf(rec) === area);
  } else if (section === 'here') {
    // «Эта группа»: темы только того чата, где нажали, включая General и служебные.
    pool = all.filter((rec) => Number(rec.chatId) === Number(options.hereChatId));
  } else {
    pool = all.filter((rec) => classify(rec) === section);
  }
  pool = pool.slice().sort(compareTitle);
  const total = pool.length;
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(Math.max(1, Number(options.page) || 1), pages);
  const items = pool.slice((page - 1) * pageSize, page * pageSize);
  return { items, total, page, pages, section, area, query };
}

/**
 * Ссылка на тему: https://t.me/c/<чат без -100>/<threadId>, General — без threadId.
 * Публичная группа и личка числовой ссылки не имеют — возвращаем null, и кнопка
 * остаётся без url (fallback в listKeyboard), а не ведёт в никуда.
 */
function topicUrl(chatId, threadId) {
  const s = String(chatId == null ? '' : chatId);
  if (!/^-100\d{5,}$/.test(s)) return null;
  const base = `https://t.me/c/${s.slice(4)}`;
  return Number(threadId) ? `${base}/${Number(threadId)}` : base;
}

/** Текст кнопки темы: одна строка, до 44 символов + «…» (лимит Telegram — 64). */
function shortTitle(title, max = MAX_TITLE) {
  const clean = String(title || '').replace(/\s+/g, ' ').trim();
  if (!clean) return 'Тема';
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, Math.max(1, max - 1));
  const space = cut.lastIndexOf(' ');
  const base = space > Math.floor(max * 0.6) ? cut.slice(0, space) : cut;
  return `${base.trimEnd()}…`;
}

/** Русское склонение по числу: plural(2, ['тема','темы','тем']) → 'темы'. */
function plural(n, forms) {
  const abs = Math.abs(Number(n) || 0) % 100;
  const last = abs % 10;
  if (abs > 10 && abs < 20) return forms[2];
  if (last === 1) return forms[0];
  if (last >= 2 && last <= 4) return forms[1];
  return forms[2];
}

function cbList(section, page = 1) {
  return `tp:list:${section}:${Math.max(1, Number(page) || 1)}`;
}

function cbArea(index, page = 1) {
  return `tp:area:${Math.max(0, Number(index) || 0)}:${Math.max(1, Number(page) || 1)}`;
}

function cbHere(page = 1) {
  return `tp:here:${Math.max(1, Number(page) || 1)}`;
}

function sectionLine(counts) {
  return [
    `${counts.active} ${plural(counts.active, ['активная', 'активные', 'активных'])}`,
    `${counts.archive} в архиве`,
  ].join(' · ');
}

function serviceLine(counts) {
  return `${counts.service} ${plural(counts.service, ['служебная', 'служебные', 'служебных'])}`;
}

/** Главное меню каталога (текст как в макете docs/images/topics-mockup.png). */
function menuText(recs) {
  const counts = countsOf(recs);
  const groups = groupsLine(recs);
  return [
    '🗂 Папки тем',
    sectionLine(counts),
    serviceLine(counts),
    ...(groups ? [groups] : []),
    '',
    'Выберите раздел — открою список тем одним сообщением.',
  ].join('\n');
}

function menuKeyboard(recs, chatId = 0) {
  const counts = countsOf(recs);
  const here = Number(chatId)
    ? recs.filter((rec) => Number(rec.chatId) === Number(chatId)).length : 0;
  const rows = [
    [
      { text: `Активные · ${counts.active}`, callback_data: cbList('active', 1) },
      { text: `Архив · ${counts.archive}`, callback_data: cbList('archive', 1) },
    ],
    [
      { text: 'Проекты', callback_data: 'tp:areas' },
      { text: `Служебные · ${counts.service}`, callback_data: cbList('service', 1) },
    ],
    [
      { text: '🏷 Теги', callback_data: 'tp:tags' },
      { text: '📋 Реестр', callback_data: 'tp:registry' },
    ],
    [
      { text: 'Найти тему', callback_data: 'tp:find' },
      { text: 'Обновить', callback_data: 'tp:menu' },
    ],
  ];
  // «Эта группа» нужна, когда групп больше одной: явные из GROUPS + неявная
  // основная. С одной crypto-группой из конфига групп уже две (T-216).
  if (groupCount() > 1 && here) rows.push([{ text: `🗂 Эта группа · ${here}`, callback_data: cbHere(1) }]);
  // «Обновить» уже стоит в ряду с поиском — отдельная строка не нужна.
  return { inline_keyboard: rows };
}

function listHeader(view) {
  const { section, total, area, query } = view;
  if (section === 'search') return `🔎 «${shortTitle(query, 32)}» · ${total}`;
  if (section === 'projects') return `📁 Проекты · ${shortTitle(area, 32)} · ${total}`;
  if (section === 'archive') return `🗂 Архив · ${total}`;
  if (section === 'service') return `🗂 Служебные · ${total}`;
  if (section === 'here') return `🗂 Эта группа · ${total}`;
  return `🗂 Активные · ${total}`;
}

function listHint(view) {
  const { section, total } = view;
  if (section === 'search') return total ? `Нашлось тем: ${total}.` : 'Ничего не нашлось.';
  if (section === 'projects') return 'Темы этой области.';
  if (section === 'archive') return 'Сессии в архиве веба. Темы закрыты; отсюда можно открыть любую.';
  if (section === 'service') return 'General и защищённые темы — только ссылки.';
  if (section === 'here') return 'Темы этой группы; другие группы — в общем каталоге.';
  return 'Темы, в которых идёт работа.';
}

/** Текст списка тем раздела (или результата поиска). */
function listText(view) {
  const lines = [listHeader(view), listHint(view)];
  if (view.total) {
    lines.push('', 'Выберите тему одной кнопкой.');
    if (view.pages > 1) lines.push(`Страница ${view.page} из ${view.pages}.`);
  } else if (view.section !== 'search') {
    lines.push('', 'Пусто. Вернитесь в каталог: /topics');
  } else {
    lines.push('', 'Попробуйте другую часть названия: /topics <подстрока>');
  }
  return lines.join('\n');
}

function topicButton(rec) {
  // Метка группы — только у остальных групп: у основной она очевидна, а место в кнопке дорогое.
  const label = rec && rec.groupLabel && rec.groupLabel !== MAIN_LABEL ? `[${rec.groupLabel}] ` : '';
  const text = shortTitle(label + titleOf(rec));
  const url = topicUrl(rec && rec.chatId, rec && rec.threadId);
  return url ? { text, url } : { text, callback_data: 'tp:nolink' };
}

function pageNav(view, navCb) {
  const row = [{ text: '⬅️ Назад', callback_data: 'tp:menu' }];
  if (view.pages > 1) {
    if (view.page > 1) row.push({ text: '⬅️', callback_data: navCb(view.page - 1) });
    row.push({ text: `${view.page}/${view.pages}`, callback_data: 'tp:page' });
    if (view.page < view.pages) row.push({ text: '➡️', callback_data: navCb(view.page + 1) });
  }
  return row;
}

/**
 * Клавиатура списка: по две темы в ряд, тема — URL-кнопкой (один тап),
 * ниже навигация «Назад» и страницы. Не больше 100 кнопок (20 тем + 4).
 */
function listKeyboard(view, chatId) {
  const rows = [];
  for (let i = 0; i < view.items.length; i += 2) {
    rows.push(view.items.slice(i, i + 2).map((rec) => topicButton(rec)));
  }
  const navCb = view.section === 'projects'
    ? (page) => cbArea(Number(view.areaIndex) || 0, page)
    : view.section === 'here'
      ? (page) => cbHere(page)
      : (page) => cbList(view.section, page);
  rows.push(pageNav(view, navCb));
  return { inline_keyboard: rows };
}

/** Список областей проектов. */
function areasText(recs) {
  const areas = areasOf(recs);
  return [
    '📁 Проекты',
    areas.length ? 'Темы по рабочим областям.' : 'Пока нет тем с областью.',
    '',
    'Выберите область — покажу её темы.',
  ].join('\n');
}

function areasKeyboard(recs) {
  const areas = areasOf(recs);
  const buttons = areas.map((area, index) => ({
    text: `${shortTitle(area.label, 28)} · ${area.count}`,
    callback_data: cbArea(index, 1),
  }));
  const rows = [];
  for (let i = 0; i < buttons.length; i += 2) rows.push(buttons.slice(i, i + 2));
  rows.push([{ text: '⬅️ Назад', callback_data: 'tp:menu' }]);
  return { inline_keyboard: rows };
}

function findView() {
  return {
    kind: 'find',
    text: [
      '🔎 Поиск темы',
      'Напишите: /topics <часть названия>',
      'Например: /topics сверка',
      '',
      'Ищу по названию темы и теме сессии, без учёта регистра, до 20.',
    ].join('\n'),
    keyboard: { inline_keyboard: [[{ text: '⬅️ Назад', callback_data: 'tp:menu' }]] },
  };
}

function menuView(recs, options = {}) {
  return {
    kind: 'menu', text: menuText(recs),
    keyboard: menuKeyboard(recs, options.chatId),
  };
}

function listView(recs, options = {}) {
  const view = selectTopics(recs, options);
  return {
    kind: 'list', text: listText(view),
    keyboard: listKeyboard({ ...view, areaIndex: options.areaIndex }, options.chatId),
    section: view.section, page: view.page, pages: view.pages, total: view.total,
  };
}

function areasView(recs) {
  return { kind: 'areas', text: areasText(recs), keyboard: areasKeyboard(recs) };
}

function areaView(recs, options = {}) {
  const areas = areasOf(recs);
  const index = Number(options.index) || 0;
  const area = areas[index];
  if (!area) return { kind: 'stale' };
  const view = selectTopics(recs, { section: 'projects', area: area.label, page: options.page });
  return {
    kind: 'list', text: listText(view),
    keyboard: listKeyboard({ ...view, areaIndex: index }, options.chatId),
    section: 'projects', page: view.page, pages: view.pages, total: view.total,
  };
}

function searchView(recs, options = {}) {
  // Поиск — одна страница до 20 тем (§2.1): страницы в нём не листаются,
  // иначе кнопка ➡️ вела бы в callback раздела, которого нет.
  const found = selectTopics(recs, { section: 'search', query: options.query, pageSize: PER_PAGE });
  const view = { ...found, total: found.items.length, page: 1, pages: 1 };
  return {
    kind: 'list', text: listText(view),
    keyboard: listKeyboard(view, options.chatId),
    section: 'search', page: 1, pages: 1, total: view.total,
  };
}

/**
 * Разобрать аргумент /topics: пусто — меню, раздел — раздел, проекты — области,
 * остальное — поиск по подстроке. Русские и английские имена разделов равнозначны.
 * @returns {{kind:'menu'|'section'|'projects'|'search', section?:string, query?:string}}
 */
function parseArg(arg) {
  const q = String(arg || '').trim();
  if (!q) return { kind: 'menu' };
  const low = q.toLowerCase();
  const aliases = {
    active: 'active', 'активные': 'active', 'активная': 'active', 'актив': 'active',
    archive: 'archive', 'архив': 'archive', 'архивные': 'archive',
    service: 'service', 'служебные': 'service', 'служебная': 'service', 'служебное': 'service',
    projects: 'projects', project: 'projects', 'проекты': 'projects', 'проект': 'projects',
    projects: 'projects', project: 'projects', 'проекты': 'projects', 'проект': 'projects',
    here: 'here', 'эта': 'here', 'эта группа': 'here', 'эту группу': 'here', 'группа': 'here',
  };
  if (aliases[low] === 'projects') return { kind: 'projects' };
  if (aliases[low] === 'here') return { kind: 'here' };
  if (aliases[low]) return { kind: 'section', section: aliases[low] };
  return { kind: 'search', query: q };
}

/**
 * Разобрать callback_data кнопок каталога (≤ 64 байт).
 * Неизвестный раздел или страница — `stale`: отвечаем «Список устарел — /topics».
 */
function parseCallback(data) {
  const parts = String(data || '').split(':');
  if (parts[0] !== 'tp') return { kind: 'not-topics' };
  const page = Math.max(1, Number(parts[3]) || 1);
  switch (parts[1]) {
    case 'menu':
    case 'refresh':
      return { kind: 'menu' };
    case 'areas':
      return { kind: 'areas' };
    case 'find':
      return { kind: 'find' };
    case 'nolink':
      return { kind: 'nolink' };
    case 'page':
      return { kind: 'page' };
    case 'here':
      return { kind: 'here', page: Math.max(1, Number(parts[2]) || 1) };
    case 'list': {
      const section = parts[2];
      if (!SECTION_ORDER.includes(section)) return { kind: 'stale' };
      return { kind: 'section', section, page };
    }
    case 'area': {
      const index = Number(parts[2]);
      if (!Number.isInteger(index) || index < 0) return { kind: 'stale' };
      return { kind: 'area', index, page };
    }
    default:
      return { kind: 'stale' };
  }
}

module.exports = {
  SECTION_ORDER, PER_PAGE, NO_AREA,
  topicUrl, shortTitle, plural, isService, classify, countsOf, areaOf, areasOf, selectTopics,
  menuText, menuKeyboard, listText, listKeyboard, areasText, areasKeyboard,
  findView, menuView, listView, areasView, areaView, searchView,
  parseArg, parseCallback, cbList, cbArea, cbHere, titleOf,
};
