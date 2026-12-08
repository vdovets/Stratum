/**
 * @file src/features/tags-view.js
 * @role Окно тегов: страница тега (`/tags <тег> [область|статус]`), поиск `/find`
 *       по названиям тем и сниппетам индекса, облако General с кнопками.
 * @exports PER_PAGE, SNIPPETS, FIND_LIMIT, FIND_MESSAGES, MAX_CLOUD_TAGS, KEY_LEN,
 *          hashOf, tagKey, allTagNames, resolveTagKey, messageUrl, portalTagUrl,
 *          topicMessages, tagPageView, findView, cloudView, cloudKeyboard,
 *          cbTagView, cbTagPage, cbTagCloud, parseTagCallback, filterLabel, parseFilter
 * @uses tags, topics-index, tag-index, lib/deeplink, config
 * @invariants Только чтение: state, индекс и аудит не меняются. Ссылки строятся
 *             одним источником (`topicUrl`, `sessionUrl`), имена тегов в callback
 *             не пишутся — только короткий ключ (≤ 64 байт на весь callback).
 *             Сниппеты — то, что бот видел сам; полный текст остаётся в сессии.
 */
'use strict';
const tags = require('./tags');
const topicsIndex = require('./topics-index');
const { PORTAL_URL } = require('../config');

/** Тем на странице тега: 8 тем + фильтры + навигация влезают в 100 кнопок. */
const PER_PAGE = 8;
/** Последних сообщений индекса в странице тега. */
const SNIPPETS = 5;
/** Тем в результатах `/find` (как в `/topics`). */
const FIND_LIMIT = 20;
/** Сообщений индекса в результатах `/find`. */
const FIND_MESSAGES = 8;
/** Ручных тегов-кнопок в облаке General. */
const MAX_CLOUD_TAGS = 18;
/** Длина короткого ключа тега в callback: 36^6 — коллизии на сотнях тегов редки. */
const KEY_LEN = 6;
/** Верхняя граница одного прохода по индексу: 10 страниц по 200 = cap 2000. */
const INDEX_PAGES = 10;

/**
 * Короткий ключ имени тега. В callback_data пишется только он: русский тег
 * в 32 символа — это 64 байта, весь лимит Telegram без служебной части.
 */
function hashOf(text, len = KEY_LEN) {
  let hash = 5381;
  for (const ch of String(text || '')) hash = ((hash * 33) ^ ch.codePointAt(0)) >>> 0;
  return hash.toString(36).padStart(len, '0').slice(-len);
}

function tagKey(tag) {
  return hashOf(tag);
}

function areaTag(rec) {
  return tags.areaTagOf(rec);
}

function statusTag(rec) {
  return tags.statusTagOf(rec);
}

function titleOf(rec) {
  return topicsIndex.titleOf(rec);
}

function chatThread(rec) {
  return `${Number(rec.chatId)}:${Number(rec.threadId) || 0}`;
}

/** Источник последней реплики темы: память процесса, затем индекс. */
function sourceOf(rec, options = {}) {
  try { return tags.lastSourceOf(rec, options.index); } catch { return ''; }
}

/** Свежесть темы для сортировки: сверка, затем привязка, затем заголовок. */
function freshness(rec) {
  return Number(rec.checkedAt || rec.boundAt || 0);
}

function compareFresh(a, b) {
  return (freshness(b) - freshness(a)) || titleOf(a).localeCompare(titleOf(b), 'ru');
}

/**
 * Сообщение индекса со ссылкой: числовой id открывается в Telegram, у записей
 * из веба id строковый (`legacy-message:…`) — ссылки нет, и это честно.
 */
function messageUrl(entry) {
  if (!entry || !/^\d+$/.test(String(entry.messageId || ''))) return '';
  const base = topicsIndex.topicUrl(entry.chatId, entry.threadId);
  return base ? `${base}/${entry.messageId}` : '';
}

/** Страница портала с открытым тегом: там полный вид, фильтры и аудит. */
function portalTagUrl(tag) {
  return `${String(PORTAL_URL || '').replace(/\/+$/, '')}/tags.html#tag=${encodeURIComponent(String(tag || ''))}`;
}

/** Все имена тегов каталога: ручные и авто (область, статус, источник). */
function allTagNames(recs, options = {}) {
  const set = new Set();
  for (const rec of Array.isArray(recs) ? recs : []) {
    if (!rec) continue;
    for (const tag of tags.manualTags(rec)) set.add(tag);
    const area = areaTag(rec);
    if (area) set.add(area);
    set.add(statusTag(rec));
    const source = sourceOf(rec, options);
    if (source) set.add(source);
  }
  return [...set].sort((a, b) => a.localeCompare(b, 'ru'));
}

/**
 * Найти тег по короткому ключу из callback. `null` — тегов стало больше или
 * меньше, ссылка устарела: отвечаем «теги обновились», а не угадываем.
 * @returns {{tag:string}|{ambiguous:true}|null}
 */
function resolveTagKey(recs, key, options = {}) {
  const wanted = String(key || '');
  if (!/^[a-z0-9]+$/.test(wanted)) return null;
  const found = allTagNames(recs, options).filter((tag) => tagKey(tag) === wanted);
  if (found.length === 1) return { tag: found[0] };
  if (found.length > 1) return { ambiguous: true };
  return null;
}

/** Список сообщений индекса по тегу (свежие сверху), без сети. */
function indexMessages(options = {}) {
  const index = options.index || require('./tag-index');
  const query = { pageSize: 200 };
  if (options.tag) query.tag = options.tag;
  if (options.chatId !== undefined) query.chatId = Number(options.chatId);
  return index.list(query).items;
}

/** Сколько сообщений с тегом в каждой теме: `chat:thread` → N. */
function topicMessages(entries) {
  const counts = new Map();
  for (const entry of Array.isArray(entries) ? entries : []) {
    const key = `${Number(entry.chatId)}:${Number(entry.threadId) || 0}`;
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  return counts;
}

function formatStamp(ts) {
  const date = new Date(Number(ts) || 0);
  if (!Number.isFinite(date.getTime()) || !ts) return '';
  return date.toLocaleString('ru-RU', {
    day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Moscow',
  }).replace(',', '');
}

function clip(text, max = 60) {
  const clean = String(text == null ? '' : text).replace(/\s+/g, ' ').trim();
  return clean.length > max ? clean.slice(0, max - 1) + '…' : clean;
}

/**
 * Фильтр страницы тега: `актив|архив` — статус, иначе имя области.
 * @returns {{kind:'status'|'area'|'', value:string, label:string}}
 */
function parseFilter(raw) {
  const text = String(raw || '').trim().toLowerCase();
  if (!text) return { kind: '', value: '', label: '' };
  if (['актив', 'активные', 'активная', 'active'].includes(text)) {
    return { kind: 'status', value: 'active', label: 'активные' };
  }
  if (['архив', 'архивные', 'архивная', 'archive'].includes(text)) {
    return { kind: 'status', value: 'archive', label: 'архив' };
  }
  if (['все', 'всё', 'all', 'любые'].includes(text)) return { kind: '', value: '', label: '' };
  const norm = tags.normalize(text);
  return norm.ok ? { kind: 'area', value: norm.tag, label: norm.tag } : { kind: '', value: '', label: '' };
}

function filterLabel(filter) {
  if (!filter || !filter.kind) return '';
  return filter.kind === 'status' ? filter.label : `область ${filter.label}`;
}

/** Попадает ли тема под фильтр страницы (по области или статусу). */
function matchesFilter(rec, filter) {
  if (!filter || !filter.kind) return true;
  if (filter.kind === 'area') return areaTag(rec) === filter.value;
  return topicsIndex.classify(rec) === filter.value;
}

/** Разбор аргументов `/tags <тег> [область|статус]`. */
function parseTagArg(arg) {
  const parts = String(arg || '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return { tag: '', filter: parseFilter('') };
  const norm = tags.normalize(parts[0]);
  return {
    tag: norm.ok ? norm.tag : '',
    rawTag: parts[0],
    error: norm.ok ? '' : norm.error,
    filter: parseFilter(parts.slice(1).join(' ')),
  };
}

// --- кнопки и callback -------------------------------------------------------

/**
 * Кнопка «открыть тег»: `tag:h:<ключ>[:<страница>[:<статус>[:<область>]]]`.
 * Фильтр едет вместе с номером страницы — иначе ➡️ терял бы область.
 * Худший случай: 6+1+6+1+4+1+1+1+32 = 53 байт — влезает в лимит 64.
 * @param {{status?:string, area?:string}} [filter]
 */
function cbTagView(tag, page = 1, filter = {}) {
  const key = tagKey(tag);
  const p = Math.max(1, Number(page) || 1);
  const status = filter.status === 'active' ? 'a' : filter.status === 'archive' ? 'r' : '';
  const area = filter.area ? String(filter.area) : '';
  if (!status && !area) return p > 1 ? `tag:h:${key}:${p}` : `tag:h:${key}`;
  return `tag:h:${key}:${p}:${status || '-'}:${area}`;
}

function cbTagPage(tag, page, filter) {
  return cbTagView(tag, page, filter);
}

function cbTagCloud() {
  return 'tag:cloud';
}

/**
 * Разобрать callback окна тегов.
 * @returns {{kind:string, key?:string, page?:number, status?:string, area?:string}}
 */
function parseTagCallback(data) {
  const parts = String(data || '').split(':');
  if (parts[0] !== 'tag') return { kind: 'not-tag' };
  switch (parts[1]) {
    case 'menu': return { kind: 'menu' };
    case 'back': return { kind: 'back' };
    case 'cloud': return { kind: 'cloud' };
    case 'page': return { kind: 'page' };
    case 'rm':
      return { kind: 'remove', ref: parts.slice(2).join(':') };
    case 'h': {
      const page = Math.max(1, Number(parts[3]) || 1);
      const status = parts[4] === 'a' ? 'active' : parts[4] === 'r' ? 'archive' : '';
      const area = parts[5] && parts[5] !== '-' ? String(parts[5]) : '';
      return { kind: 'view', key: String(parts[2] || ''), page, status, area };
    }
    default:
      return { kind: 'unknown' };
  }
}

// --- страница тега -----------------------------------------------------------

/**
 * Страница тега: активные, архив и последние сообщения индекса с counts.
 * @param {Array<object>} recs записи привязок этого чата
 * @param {string} rawTag тег как его написали
 * @param {{filter?:{kind:string,value:string,label:string}, page?:number, chatId?:number,
 *          index?:object, lastSource?:Function}} [options]
 */
function tagPageView(recs, rawTag, options = {}) {
  const norm = tags.normalize(rawTag);
  if (!norm.ok) {
    return {
      kind: 'bad-tag', tag: '',
      text: `Не понял тег: ${norm.error}. Все теги: /tag list`,
      keyboard: null,
    };
  }
  const tag = norm.tag;
  const filter = options.filter || parseFilter('');
  const indexMessagesList = indexMessages({ tag: norm.tag, chatId: options.chatId, index: options.index });
  const counts = topicMessages(indexMessagesList);

  const manual = [];
  const auto = [];
  for (const rec of Array.isArray(recs) ? recs : []) {
    if (!rec) continue;
    if (tags.manualTags(rec).includes(tag)) { manual.push(rec); continue; }
    const isAuto = areaTag(rec) === tag || statusTag(rec) === tag || sourceOf(rec, options) === tag;
    if (isAuto) auto.push(rec);
  }
  const all = [...manual, ...auto].sort(compareFresh);
  const groups = { active: 0, archive: 0 };
  for (const rec of all) {
    // Служебные темы (General, «Алерты») в счётчиках идут в архив: они не работа.
    groups[topicsIndex.classify(rec) === 'active' ? 'active' : 'archive'] += 1;
  }
  const filtered = all.filter((rec) => matchesFilter(rec, filter));
  const pageSize = Number(options.pageSize) || PER_PAGE;
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const page = Math.min(Math.max(1, Number(options.page) || 1), pages);
  const items = filtered.slice((page - 1) * pageSize, page * pageSize);
  const filteredKeys = new Set(filtered.map(chatThread));
  const messages = filter.kind
    ? indexMessagesList.filter((entry) => filteredKeys.has(`${Number(entry.chatId)}:${Number(entry.threadId) || 0}`))
    : indexMessagesList;
  const snippets = messages.slice(0, SNIPPETS);

  if (!all.length) {
    return {
      kind: 'empty', tag, filter,
      total: 0, active: 0, archive: 0, messages: indexMessagesList.length,
      text: [
        `🏷 #${tag} — тем нет`,
        '',
        `Ручной тег ставится в теме: /tag ${tag}. Все теги: /tag list.`,
        indexMessagesList.length ? `Сообщений с #${tag} в индексе: ${indexMessagesList.length}.` : '',
      ].filter((line) => line !== null).join('\n'),
      keyboard: cloudKeyboard(recs, options),
    };
  }

  const lines = [
    `🏷 #${tag} · ${all.length} ${topicsIndex.plural(all.length, ['тема', 'темы', 'тем'])}`
      + ` · ${indexMessagesList.length} ${topicsIndex.plural(indexMessagesList.length, ['сообщение', 'сообщения', 'сообщений'])}`,
    `Активные: ${groups.active || 0} · Архив: ${groups.archive || 0}`,
  ];
  if (tags.isReserved(tag) && !manual.length) {
    lines.push('Авто-тег: ставит бот по области, статусу или событиям — вручную не ставится.');
  }
  if (filter.kind) {
    lines.push(`Фильтр: ${filterLabel(filter)} — показано ${filtered.length} из ${all.length} тем, ${messages.length} из ${indexMessagesList.length} сообщений; /tags ${tag} — сбросить.`);
  }
  lines.push('', 'Открыть тему — кнопкой ниже.');
  if (pages > 1) lines.push(`Страница ${page} из ${pages}.`);

  let groupNow = '';
  for (const rec of items) {
    const group = topicsIndex.classify(rec) === 'active' ? 'Активные' : 'Архив';
    if (group !== groupNow) {
      lines.push('', group);
      groupNow = group;
    }
    const count = counts.get(chatThread(rec)) || 0;
    const mark = Number(rec.threadId) ? `#${rec.threadId}` : 'General';
    lines.push(`• ${mark} ${clip(titleOf(rec), 44)}${count ? ` — ${count} ${topicsIndex.plural(count, ['сообщение', 'сообщения', 'сообщений'])}` : ''}`);
  }

  if (snippets.length) {
    lines.push('', 'Последние сообщения');
    for (const entry of snippets) {
      const mark = Number(entry.threadId) ? `#${entry.threadId}` : 'General';
      lines.push(`• ${formatStamp(entry.ts)} · ${mark} · «${clip(entry.snippet, 70)}»`);
    }
  } else {
    lines.push('', 'В индексе сообщений с этим тегом пока нет (хэштег в тексте индексируется сам).');
  }

  return {
    kind: 'page', tag, filter, text: lines.join('\n'),
    keyboard: tagPageKeyboard(items, { chatId: options.chatId, tag, page, pages, filter, groups, messages: snippets }),
    total: all.length, active: groups.active || 0, archive: groups.archive || 0,
    messages: messages.length, page, pages, shown: filtered.length,
  };
}

/** Клавиатура страницы тега: темы, сообщения, фильтр статуса, навигация. */
function tagPageKeyboard(items, options = {}) {
  const chatId = options.chatId;
  const tag = options.tag || '';
  const filter = options.filter || parseFilter('');
  const page = Number(options.page) || 1;
  const pages = Number(options.pages) || 1;
  const rows = [];

  for (let i = 0; i < items.length; i += 2) {
    rows.push(items.slice(i, i + 2).map((rec) => {
      const text = topicsIndex.shortTitle(titleOf(rec), 28);
      const url = topicsIndex.topicUrl(chatId, rec.threadId);
      return url ? { text, url } : { text, callback_data: 'tp:nolink' };
    }));
  }

  for (const entry of (options.messages || []).slice(0, 3)) {
    const url = messageUrl(entry);
    if (!url) continue;
    rows.push([{ text: `💬 ${formatStamp(entry.ts)} · ${clip(entry.snippet, 24)}`, url }]);
  }

  const groups = options.groups || {};
  // Текущий фильтр: статус и область едут вместе — иначе ➡️ терял бы область.
  const activeStatus = filter.kind === 'status' ? filter.value : '';
  const activeArea = filter.kind === 'area' ? filter.value : '';
  const keep = { area: activeArea };
  const filters = [];
  if (groups.active) {
    filters.push({ text: `Активные · ${groups.active}`, callback_data: cbTagView(tag, 1, { ...keep, status: 'active' }) });
  }
  if (groups.archive) {
    filters.push({ text: `Архив · ${groups.archive}`, callback_data: cbTagView(tag, 1, { ...keep, status: 'archive' }) });
  }
  if (filter.kind) filters.push({ text: 'Все', callback_data: cbTagView(tag, 1, {}) });
  if (filters.length) rows.push(filters.slice(0, 3));

  if (pages > 1) {
    const nav = [];
    const navFilter = { status: activeStatus, area: activeArea };
    if (page > 1) nav.push({ text: '⬅️', callback_data: cbTagPage(tag, page - 1, navFilter) });
    nav.push({ text: `${page}/${pages}`, callback_data: 'tag:page' });
    if (page < pages) nav.push({ text: '➡️', callback_data: cbTagPage(tag, page + 1, navFilter) });
    rows.push(nav);
  }

  rows.push([{ text: '🏷 Все теги', callback_data: cbTagCloud() }]);
  rows.push([{ text: '🌐 Открыть в вебе', url: portalTagUrl(tag) }]);
  return { inline_keyboard: rows };
}

// --- /find ------------------------------------------------------------------

/** Все записи индекса (не больше cap), страницами: list отдаёт ≤ 200 за раз. */
function scanIndex(options = {}) {
  const index = options.index || require('./tag-index');
  const out = [];
  for (let page = 1; page <= INDEX_PAGES; page += 1) {
    const slice = index.list({ page, pageSize: 200 });
    out.push(...slice.items);
    if (page >= slice.pages || !slice.items.length) break;
  }
  return out;
}

/**
 * `/find <текст>`: поиск по названиям тем и сниппетам индекса сообщений.
 * Полный текст сообщений не читается — только то, что бот видел сам.
 */
function findView(recs, options = {}) {
  const query = String(options.query || '').trim();
  if (!query) {
    return {
      kind: 'hint',
      text: [
        '🔎 Поиск',
        'Напишите: /find <часть названия темы или слово из сообщения>',
        'Пример: /find сверка',
        '',
        'Ищу по названиям тем и сниппетам индекса, без учёта регистра.',
        'Тег — сразу страница тега: /find #проект',
      ].join('\n'),
      keyboard: null,
    };
  }
  const needle = query.toLowerCase();
  const found = (Array.isArray(recs) ? recs : [])
    .filter((rec) => [rec.title, rec.topicName, rec.sessionId].some(
      (text) => String(text || '').toLowerCase().includes(needle)))
    .sort(compareFresh)
    .slice(0, FIND_LIMIT);

  const byKey = new Map((Array.isArray(recs) ? recs : []).map((rec) => [chatThread(rec), rec]));
  const messages = scanIndex(options)
    .filter((entry) => String(entry.snippet || '').toLowerCase().includes(needle))
    .slice(0, FIND_MESSAGES);

  const lines = [`🔎 «${clip(query, 40)}» · ${found.length} ${topicsIndex.plural(found.length, ['тема', 'темы', 'тем'])}`
    + ` · ${messages.length} ${topicsIndex.plural(messages.length, ['сообщение', 'сообщения', 'сообщений'])}`];
  if (!found.length && !messages.length) {
    lines.push('', 'Ничего не нашлось. Попробуйте другую часть названия.');
    lines.push('Тег ищется страницей: /tags <тег>; все теги: /tag list.');
    return { kind: 'empty', text: lines.join('\n'), keyboard: null, topics: [], messages: [] };
  }

  if (found.length) {
    lines.push('', 'Темы');
    found.forEach((rec, i) => {
      lines.push(`${i + 1}. ${clip(titleOf(rec), 60)}${Number(rec.threadId) ? ` (#${rec.threadId})` : ' (General)'}`);
    });
  }
  if (messages.length) {
    lines.push('', 'Сообщения (сниппеты индекса)');
    for (const entry of messages) {
      const rec = byKey.get(`${Number(entry.chatId)}:${Number(entry.threadId) || 0}`);
      const topic = rec ? clip(titleOf(rec), 30) : (Number(entry.threadId) ? `#${entry.threadId}` : 'General');
      lines.push(`• ${formatStamp(entry.ts)} · ${topic} · «${clip(entry.snippet, 70)}»`);
    }
  }
  lines.push('', 'Открыть — кнопкой ниже; полный текст сообщения — в сессии.');

  const rows = [];
  for (let i = 0; i < found.length; i += 2) {
    rows.push(found.slice(i, i + 2).map((rec) => {
      const text = topicsIndex.shortTitle(titleOf(rec), 28);
      const url = topicsIndex.topicUrl(options.chatId, rec.threadId);
      return url ? { text, url } : { text, callback_data: 'tp:nolink' };
    }));
  }
  for (const entry of messages.slice(0, 3)) {
    const url = messageUrl(entry);
    if (url) rows.push([{ text: `💬 ${formatStamp(entry.ts)} · ${clip(entry.snippet, 24)}`, url }]);
  }
  rows.push([{ text: '🏷 Все теги', callback_data: cbTagCloud() }]);
  if (options.chatId !== undefined) {
    rows.push([{ text: '🌐 Все теги в вебе', url: `${String(PORTAL_URL || '').replace(/\/+$/, '')}/tags.html` }]);
  }
  return { kind: 'results', text: lines.join('\n'), keyboard: { inline_keyboard: rows }, topics: found, messages };
}

// --- облако General ---------------------------------------------------------

function sortedCounts(counts) {
  return Object.entries(counts || {})
    .sort((a, b) => (b[1] - a[1]) || a[0].localeCompare(b[0], 'ru'));
}

/**
 * Облако тегов в General: counts, топ, авто-сводка и кнопки на страницы тегов.
 * Текст — здесь, кнопки — `cloudKeyboard`; реестр (`/tag list`) остаётся в `tags.js`.
 */
function cloudView(recs, options = {}) {
  const index = options.index || require('./tag-index');
  const counts = tags.tagCounts(recs);
  const auto = tags.autoCounts(recs, (rec) => sourceOf(rec, options));
  const manualTotal = Object.values(counts).reduce((sum, n) => sum + n, 0);
  const topicTotal = (Array.isArray(recs) ? recs : []).length;
  const messageTotal = index.size();
  const top = sortedCounts(counts).slice(0, 5).map(([tag, n]) => `#${tag} ${n}`);
  const areas = sortedCounts(auto.areas).map(([tag, n]) => `#${tag} ${n}`);

  const lines = [
    '🏷 Теги',
    `Ручных меток: ${manualTotal} · тем в каталоге: ${topicTotal} · сообщений в индексе: ${messageTotal}`,
    top.length ? `Топ: ${top.join(' · ')}` : 'Ручных тегов пока нет — /tag <тег> в теме.',
    `Авто: #актив ${auto['актив'] || 0} · #архив ${auto['архив'] || 0}`
      + (areas.length ? ' · ' + areas.join(' · ') : '')
      + (auto.sources.web || auto.sources.tg ? ` · #web ${auto.sources.web} · #tg ${auto.sources.tg}` : ''),
    '',
    'Тег — кнопкой: темы с тегом, счётчики и последние сообщения.',
    '/find <текст> — поиск по темам и сообщениям · /tag list — реестр.',
    'Ставят владелец и те, кому выдано право в теме: /tag_grant <id>.',
  ];
  // Кнопок не больше 18: об остальных честно говорим, а не молчим.
  const hiddenManual = sortedCounts(counts).length - MAX_CLOUD_TAGS;
  if (hiddenManual > 0) lines.splice(4, 0, `и ещё ${hiddenManual} — /tag list или /find <текст>.`);
  return { kind: 'cloud', text: lines.join('\n'), keyboard: cloudKeyboard(recs, options), counts, auto, messageTotal };
}

/** Клавиатура облака: ручные теги с counts, авто-теги, реестр и веб. */
function cloudKeyboard(recs, options = {}) {
  const counts = tags.tagCounts(recs);
  const auto = tags.autoCounts(recs, (rec) => sourceOf(rec, options));
  const rows = [];
  const manual = sortedCounts(counts).slice(0, MAX_CLOUD_TAGS)
    .map(([tag, n]) => ({ text: `#${tag} · ${n}`, callback_data: cbTagView(tag) }));
  for (let i = 0; i < manual.length; i += 2) rows.push(manual.slice(i, i + 2));

  const autoButtons = [
    { tag: 'актив', count: auto['актив'] || 0 },
    { tag: 'архив', count: auto['архив'] || 0 },
    ...sortedCounts(auto.areas).map(([tag, n]) => ({ tag, count: n })),
  ].filter((item) => item.count > 0)
    .map((item) => ({ text: `#${item.tag} · ${item.count}`, callback_data: cbTagView(item.tag) }));
  for (let i = 0; i < autoButtons.length; i += 2) rows.push(autoButtons.slice(i, i + 2));

  rows.push([
    { text: '🏷 Реестр', callback_data: 'tag:menu' },
    { text: '🔄 Обновить', callback_data: 'tag:cloud' },
  ]);
  rows.push([{ text: '🌐 Все теги в вебе', url: `${String(PORTAL_URL || '').replace(/\/+$/, '')}/tags.html` }]);
  return { inline_keyboard: rows };
}

module.exports = {
  PER_PAGE, SNIPPETS, FIND_LIMIT, FIND_MESSAGES, MAX_CLOUD_TAGS, KEY_LEN,
  hashOf, tagKey, allTagNames, resolveTagKey, messageUrl, portalTagUrl,
  topicMessages, tagPageView, tagPageKeyboard, findView, cloudView, cloudKeyboard,
  cbTagView, cbTagPage, cbTagCloud, parseTagCallback, parseTagArg, parseFilter, filterLabel,
  matchesFilter, scanIndex, formatStamp, clip,
};
