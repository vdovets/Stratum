/**
 * @file src/features/groups.js
 * @role Группы чатов по областям: парсинг GROUPS, выбор целевой группы для новой темы,
 *       метка группы для каталога /topics и проекция `state.groups`.
 * @exports parseGroups, GROUPS, primaryChatId, primaryGroup, groupCount, groupForArea, groupOfChat,
 *          groupLabelOfChat, groupsLine, syncGroupsState, applyGroupsToAllowed
 * @uses config, store, lib/areas
 * @invariants Без GROUPS поведение прежнее: одна основная группа (GROUP_ID). Область →
 *             группа выбирается самым длинным совпавшим путём; иначе — основная.
 *             Community и папки чатов бот не создаёт и не меняет.
 */
'use strict';
const path = require('node:path');
const { ALLOWED, WORKDIR, GROUP_ID, GROUPS_RAW } = require('../config');
const { state, save } = require('../store');
const { areaMatches } = require('../lib/areas');

/** Служебное имя основной группы в метках и фильтрах. */
const MAIN_LABEL = 'основная';

const NAME_RE = /^[a-z0-9][a-z0-9_-]{0,23}$/;
const CHAT_RE = /^-\d{5,}$/;

/**
 * Разобрать строку GROUPS: `name=chatId` или `name=chatId:area` через `;`.
 * Область по умолчанию: `workspace` → WORKDIR, иначе `<WORKDIR>/projects/<name>`.
 * Некорректная запись отбрасывается целиком, а не превращается в группу-призрак.
 * @param {string} raw
 * @param {{workdir?:string}} [options]
 * @returns {Array<{name:string, chatId:number, areas:string[], primary:boolean}>}
 */
function parseGroups(raw, options = {}) {
  const workdir = String(options.workdir || WORKDIR || '/workspace').replace(/\/+$/, '');
  const out = [];
  const seenChats = new Set();
  for (const chunk of String(raw || '').split(';')) {
    const entry = chunk.trim();
    if (!entry) continue;
    const eq = entry.indexOf('=');
    if (eq <= 0) continue;
    const name = entry.slice(0, eq).trim().toLowerCase();
    const rest = entry.slice(eq + 1).trim();
    if (!NAME_RE.test(name)) continue;
    const colon = rest.indexOf(':');
    const rawChat = (colon >= 0 ? rest.slice(0, colon) : rest).trim();
    if (!CHAT_RE.test(rawChat) || seenChats.has(rawChat)) continue;
    const rawArea = colon >= 0 ? rest.slice(colon + 1).trim() : '';
    let area = '';
    if (rawArea) {
      area = rawArea.startsWith('/') ? rawArea : path.posix.join(workdir, rawArea);
      area = path.posix.normalize(area).replace(/\/+$/, '');
      if (area !== workdir && !area.startsWith(workdir + '/')) continue;
    } else {
      area = name === 'workspace' ? workdir : path.posix.join(workdir, 'projects', name);
    }
    seenChats.add(rawChat);
    out.push({ name, chatId: Number(rawChat), areas: [area], primary: false });
  }
  // Основная группа — та, чья область ровно WORKDIR. Если её нет в GROUPS,
  // основной остаётся GROUP_ID из ALLOWED_CHATS: конфиг групп не должен
  // превращать в «основную» первую попавшуюся группу.
  const main = out.find((g) => g.areas.includes(workdir));
  if (main) main.primary = true;
  return out;
}

/** Группы из конфига (`GROUPS` в env/секретах); пусто — только основная группа. */
const GROUPS = parseGroups(GROUPS_RAW, { workdir: WORKDIR });

/** chat_id основной группы: из GROUPS, иначе GROUP_ID из ALLOWED_CHATS. */
function primaryChatId() {
  const main = GROUPS.find((g) => g.primary);
  if (main) return main.chatId;
  return Number(GROUP_ID) || 0;
}

/** Основная группа как запись — даже если GROUPS не задан. */
/**
 * Сколько групп у бота: явные из GROUPS плюс неявная основная, если её нет в конфиге.
 * Нужно каталогу: кнопка «Эта группа» имеет смысл, когда групп больше одной.
 * @param {Array<object>} [groups]
 */
function groupCount(groups = GROUPS) {
  const list = Array.isArray(groups) ? groups : [];
  return list.length + (list.some((g) => g && g.primary) ? 0 : 1);
}

function primaryGroup() {
  const main = GROUPS.find((g) => g.primary);
  if (main) return { ...main, areas: main.areas.slice() };
  return { name: 'workspace', chatId: Number(GROUP_ID) || 0, areas: [WORKDIR], primary: true };
}

/**
 * Целевая группа для области: самое длинное совпавшее префиксное совпадение,
 * иначе основная группа. Чистая функция — по списку групп или конфигу.
 * @param {string} area абсолютный путь рабочей области
 * @param {Array<object>} [groups]
 * @returns {{name:string, chatId:number, areas:string[], primary:boolean}}
 */
function groupForArea(area, groups = GROUPS) {
  const list = Array.isArray(groups) ? groups.filter((g) => g && g.chatId) : [];
  const dir = String(area || '').replace(/\/+$/, '');
  let best = null;
  let bestLen = -1;
  for (const group of list) {
    for (const candidate of group.areas || []) {
      if (!candidate) continue;
      if (!areaMatches(dir, candidate)) continue;
      if (candidate.length > bestLen) { best = group; bestLen = candidate.length; }
    }
  }
  if (best) return best;
  const main = list.find((g) => g.primary);
  return main || primaryGroup();
}

/** Группа чата по chatId (без сети): из конфига; null — чат не из GROUPS. */
function groupOfChat(chatId) {
  const id = Number(chatId);
  if (!id) return null;
  return GROUPS.find((g) => g.chatId === id) || null;
}

/** Метка группы для каталога и сообщений: имя группы или «основная». */
function groupLabelOfChat(chatId) {
  const group = groupOfChat(chatId);
  if (group) return group.primary ? MAIN_LABEL : group.name;
  if (Number(chatId) === primaryChatId()) return MAIN_LABEL;
  return '';
}

/**
 * Допустить чаты групп к работе: сообщения из GROUPS проходят проверку ALLOWED.
 * Валидирует тот же parseGroups — невалидная запись не превращается в «чат без имени».
 * @returns {number} сколько чатов добавлено
 */
function applyGroupsToAllowed() {
  let added = 0;
  for (const group of GROUPS) {
    const id = String(group.chatId);
    if (!ALLOWED.includes(id)) { ALLOWED.push(id); added += 1; }
  }
  return added;
}

/**
 * Строка «Группы: основная (N) · crypto (M)» для /topics; пусто без GROUPS.
 * @param {Array<object>} recs записи привязок всех чатов
 */
function groupsLine(recs) {
  if (!GROUPS.length) return '';
  const counts = new Map();
  for (const rec of Array.isArray(recs) ? recs : []) {
    if (!rec || Number(rec.threadId) === 0) continue;
    const label = groupLabelOfChat(rec.chatId) || `чат ${rec.chatId}`;
    counts.set(label, (counts.get(label) || 0) + 1);
  }
  const main = groupLabelOfChat(primaryChatId()) || MAIN_LABEL;
  const order = [main, ...GROUPS.map((g) => (g.primary ? MAIN_LABEL : g.name))];
  const seen = new Set();
  const parts = [];
  for (const label of order) {
    if (!label || seen.has(label)) continue;
    seen.add(label);
    parts.push(`${label} (${counts.get(label) || 0})`);
  }
  return parts.length ? `Группы: ${parts.join(' · ')}` : '';
}

/**
 * Записать проекцию групп в state (`state.groups`): источник истины — конфиг,
 * state нужен порталу и отладке. Идемпотентно, без сети.
 * @returns {number} сколько записей изменилось
 */
function syncGroupsState() {
  const next = {};
  for (const group of GROUPS) {
    next[String(group.chatId)] = {
      name: group.name,
      areas: group.areas.slice(),
      primary: !!group.primary,
    };
  }
  // Основной группы нет в конфиге — в проекцию попадает GROUP_ID (откат без GROUPS
  // или конфиг только с новыми группами).
  if (!Object.values(next).some((g) => g.primary) && GROUP_ID) {
    next[String(GROUP_ID)] = { name: 'workspace', areas: [WORKDIR], primary: true };
  }
  const current = state.groups && typeof state.groups === 'object' ? state.groups : {};
  const same = JSON.stringify(current) === JSON.stringify(next);
  if (same) return 0;
  state.groups = next;
  save();
  return Object.keys(next).length;
}

module.exports = {
  parseGroups, GROUPS, MAIN_LABEL, primaryChatId, primaryGroup, groupCount, groupForArea, groupOfChat,
  groupLabelOfChat, groupsLine, syncGroupsState, applyGroupsToAllowed,
};
