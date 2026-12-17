/**
 * @file src/features/tags.js
 * @role Магазин тегов: нормализация, реестр, ручные теги темы, право owner/grant
 *       и авто-теги из DSH (область, статус, источник, события журнала).
 * @exports MAX_MANUAL, MAX_LEN, RESERVED, normalize, isReserved, manualTags, allManualTags,
 *          tagCounts, autoCounts, areaTagOf, statusTagOf, eventTags, autoTagsFor,
 *          addTags, removeTag, grant, revoke, grants, canTag, canUntag,
 *          topicsWithTag, registryText, cloudText, topicTagsText, topicTagsKeyboard,
 *          registryKeyboard, tagRef, resolveTagRef, lastSourceOf, EVENT_TAG_RULES
 * @uses store, bindings, lib/areas
 * @invariants Ручные теги лежат только в binding.tags (≤ 10) и не хранятся для
 *             авто-тегов; авто-теги вычисляются при чтении; право ставить теги —
 *             owner или запись state.tagAccess для этой темы; изменение тегов
 *             всегда пишет state и аудит (tag-audit).
 */
'use strict';
const { state, save } = require('../store');
const bindingModel = require('./bindings');
const { areaLabel } = require('../lib/areas');

const MAX_MANUAL = 10;
const MAX_LEN = 32;

/**
 * Имена, которые бот вычисляет сам (группы из docs/tags.md §4): ставить их
 * вручную нельзя, иначе в облаке будет две метки с одним именем.
 */
const RESERVED = Object.freeze(new Set([
  'актив', 'архив', 'web', 'tg',
  'tool', 'approval', 'question', 'plan', 'goal', 'model', 'file',
  'mcp', 'plugin',
  // Области, которые встречаются в этом контуре; остальные слаги областей
  // остаются обычными ручными тегами и совпадают с авто-меткой редко.
  'workspace', 'crypto', 'journal',
]));

/**
 * Привести тег к канону: `#`, регистр и пробелы не важны, «Проект» = «проект».
 * Разрешены буквы (RU/EN), цифры, `_` и `-`, длина 1–32.
 * @param {string} raw
 * @returns {{ok:boolean, tag:string, error?:string}}
 */
function normalize(raw) {
  const text = String(raw == null ? '' : raw).trim();
  if (!text) return { ok: false, tag: '', error: 'пустой тег' };
  const tag = text.replace(/^#+/, '').trim().toLowerCase().replace(/\s+/g, '_');
  if (!tag) return { ok: false, tag: '', error: 'пустой тег' };
  if (tag.length > MAX_LEN) return { ok: false, tag, error: `тег длиннее ${MAX_LEN} символов` };
  if (!/^[\p{L}\p{N}_-]+$/u.test(tag)) {
    return { ok: false, tag, error: 'в теге допустимы буквы, цифры, _ и -' };
  }
  return { ok: true, tag };
}

function isReserved(tag) {
  const norm = normalize(tag);
  return norm.ok && RESERVED.has(norm.tag);
}

/** Ручные теги записи привязки (пустой массив, если их нет). */
function manualTags(rec) {
  return Array.isArray(rec && rec.tags) ? rec.tags : [];
}

/** Все ручные теги всех тем: `[{tag, chatId, threadId, sessionId}]`. */
function allManualTags(recs) {
  const out = [];
  for (const rec of Array.isArray(recs) ? recs : []) {
    for (const tag of manualTags(rec)) out.push({ tag, chatId: rec.chatId, threadId: rec.threadId, sessionId: rec.sessionId || '' });
  }
  return out;
}

/** Сколько раз каждый ручной тег стоит на темах: `{проект: 5}`. */
function tagCounts(recs) {
  const counts = {};
  for (const item of allManualTags(recs)) counts[item.tag] = (counts[item.tag] || 0) + 1;
  return counts;
}

// --- авто-теги --------------------------------------------------------------

/** Тег области: `/workspace/projects/crypto` → `crypto`, корень → `workspace`. */
function areaTagOf(rec) {
  const label = areaLabel((rec && rec.area) || '');
  const norm = normalize(label);
  return norm.ok ? norm.tag : '';
}

/** Статус темы: закрытая тема и stale/orphan — архив, остальное — актив. */
function statusTagOf(rec) {
  const archived = Boolean(rec && (rec.topicClosed === true
    || rec.status === 'stale' || rec.status === 'orphan'
    || String(rec.lastError || '') === 'archived'));
  return archived ? 'архив' : 'актив';
}

/**
 * Правила «событие журнала → авто-тег» (docs/tags.md §4). Одна таблица,
 * чтобы бот, API и тесты считали одинаково.
 */
const EVENT_TAG_RULES = Object.freeze([
  { type: 'tool/call', tag: 'tool', when: () => true },
  { type: 'tool/call', tag: 'mcp', when: (data) => /^mcp__|^mcp[-_]/i.test(String((data && data.name) || '')) },
  { type: 'tool/call', tag: 'plugin', when: (data) => /plugin/i.test(String((data && data.name) || '')) },
  { type: 'tool/call', tag: 'question', when: (data) => /ask_user_question|question/i.test(String((data && data.name) || '')) },
  { type: 'tool/call', tag: 'file', when: (data) => String((data && data.name) || '') === 'present' },
  { type: 'approval/asked', tag: 'approval', when: () => true },
  { type: 'todo/write', tag: 'plan', when: () => true },
  { type: 'plan/mode', tag: 'plan', when: () => true },
  { type: 'goal/change', tag: 'goal', when: () => true },
  { type: 'model/selection', tag: 'model', when: () => true },
  { type: 'session/attachment', tag: 'file', when: () => true },
]);

/**
 * Авто-теги по событиям журнала: последний eventSeq на тег.
 * @param {Array<{type:string, seq?:number, data?:object}>} events
 * @returns {Array<{tag:string, auto:boolean, group:string, source:string, eventSeq:number}>}
 */
function eventTags(events) {
  const found = new Map();
  for (const ev of Array.isArray(events) ? events : []) {
    if (!ev || !ev.type) continue;
    const data = ev.data || {};
    for (const rule of EVENT_TAG_RULES) {
      if (rule.type !== ev.type) continue;
      let hit = false;
      try { hit = rule.when(data); } catch { hit = false; }
      if (!hit) continue;
      const seq = Number(ev.seq) || 0;
      const prev = found.get(rule.tag);
      if (!prev || seq >= prev.eventSeq) {
        found.set(rule.tag, { tag: rule.tag, auto: true, group: 'event', source: 'journal', eventSeq: seq });
      }
    }
  }
  return [...found.values()];
}

/**
 * Все авто-теги темы: область, статус, последний источник и события журнала.
 * Дубли по имени схлопываются, порядок групп стабилен.
 * @param {object} rec запись привязки
 * @param {{events?:Array<object>, lastSource?:string}} [options]
 */
function autoTagsFor(rec, options = {}) {
  const out = [];
  const seen = new Set();
  const push = (item) => {
    if (!item || !item.tag || seen.has(item.tag)) return;
    seen.add(item.tag);
    out.push(item);
  };
  const area = areaTagOf(rec);
  if (area) push({ tag: area, auto: true, group: 'area', source: 'binding.area' });
  push({ tag: statusTagOf(rec), auto: true, group: 'status', source: 'binding.status' });
  const lastSource = String(options.lastSource || '');
  if (lastSource === 'web' || lastSource === 'tg') {
    push({ tag: lastSource, auto: true, group: 'source', source: 'last-message' });
  }
  for (const item of eventTags(options.events)) push(item);
  return out;
}

/** Сводка авто-тегов по темам: статусы, области и источники. */
function autoCounts(recs, lastSourceOf = () => '') {
  const out = { 'актив': 0, 'архив': 0, areas: {}, sources: { web: 0, tg: 0 }, events: {} };
  for (const rec of Array.isArray(recs) ? recs : []) {
    out[statusTagOf(rec)] += 1;
    const area = areaTagOf(rec);
    if (area) out.areas[area] = (out.areas[area] || 0) + 1;
    const source = String(lastSourceOf(rec) || '');
    if (out.sources[source] !== undefined) out.sources[source] += 1;
  }
  return out;
}

// --- ручные теги: изменение -------------------------------------------------

function recordAudit(input) {
  try { require('./tag-audit').record(input); } catch (e) { console.error('tag-audit:', e.message); }
}

function ensureRegistry(tag, by) {
  state.tagRegistry = state.tagRegistry && typeof state.tagRegistry === 'object' ? state.tagRegistry : {};
  if (!state.tagRegistry[tag]) {
    state.tagRegistry[tag] = { createdAt: Date.now(), by: String(by || ''), color: null, description: '' };
  }
  return state.tagRegistry[tag];
}

/**
 * Добавить теги теме. Право проверяет вызывающий (команда/API): здесь — только
 * правила магазина (нормализация, резерв, лимит, дубли).
 * @param {number} chatId
 * @param {number} threadId
 * @param {string[]} rawList
 * @param {{by?:string, source?:string, reason?:string}} [meta]
 */
function addTags(chatId, threadId, rawList, meta = {}) {
  const rec = bindingModel.get(chatId, threadId);
  if (!rec) {
    return { ok: false, error: 'not-topic', message: 'Это не тема бота — сначала /open.', added: [], tags: [], errors: [] };
  }
  const tags = manualTags(rec).slice();
  const added = [];
  const errors = [];
  const duplicates = [];
  for (const raw of (Array.isArray(rawList) ? rawList : [rawList])) {
    const norm = normalize(raw);
    if (!norm.ok) { errors.push({ tag: String(raw || ''), error: norm.error }); continue; }
    if (RESERVED.has(norm.tag)) { errors.push({ tag: norm.tag, error: 'это авто-тег' }); continue; }
    if (tags.includes(norm.tag)) { duplicates.push(norm.tag); continue; }
    if (tags.length >= MAX_MANUAL) { errors.push({ tag: norm.tag, error: `у темы уже ${MAX_MANUAL} тегов` }); continue; }
    tags.push(norm.tag);
    added.push(norm.tag);
  }
  if (!added.length) {
    return { ok: false, error: 'nothing-added', message: addFailureText(errors, duplicates), added: [], tags, errors };
  }
  bindingModel.touch(rec.key, { tags });
  for (const tag of added) ensureRegistry(tag, meta.by);
  save();
  for (const tag of added) {
    recordAudit({
      action: 'add', tag, target: 'topic', chatId: Number(chatId), threadId: Number(threadId) || 0,
      sessionId: rec.sessionId || '', by: meta.by || '', source: meta.source || 'tg',
      reason: meta.reason || 'command',
    });
  }
  return {
    ok: true, added, tags, errors,
    message: `🏷 Добавил: ${added.map((t) => '#' + t).join(' ')}. Теги темы: ${tags.map((t) => '#' + t).join(' ')}`,
  };
}

function addFailureText(errors, duplicates) {
  const first = errors[0];
  if (first && /авто-тег/.test(first.error)) return `#${first.tag} — это авто-тег, вручную его не поставить.`;
  if (first && /10 тегов/.test(first.error)) return `У темы уже ${MAX_MANUAL} тегов — сначала /untag лишний.`;
  if (first) return `Не смог поставить #${first.tag}: ${first.error}.`;
  return duplicates.length
    ? `Уже стоит: ${duplicates.map((t) => '#' + t).join(' ')}`
    : 'Укажите тег: /tag <тег>';
}

/**
 * Снять тег с темы. Повторный /untag — no-op, а не ошибка.
 * @returns {{ok:boolean, removed:boolean, tags:string[], message:string, error?:string}}
 */
function removeTag(chatId, threadId, raw, meta = {}) {
  const rec = bindingModel.get(chatId, threadId);
  if (!rec) return { ok: false, error: 'not-topic', removed: false, tags: [], message: 'Это не тема бота — сначала /open.' };
  const norm = normalize(raw);
  if (!norm.ok) return { ok: false, error: 'bad-tag', removed: false, tags: manualTags(rec), message: 'Не понял тег: ' + norm.error };
  if (RESERVED.has(norm.tag)) {
    return { ok: false, error: 'reserved', removed: false, tags: manualTags(rec), message: `#${norm.tag} — авто-тег, снять его нельзя.` };
  }
  const tags = manualTags(rec);
  if (!tags.includes(norm.tag)) {
    return { ok: true, removed: false, tags, message: tags.length
      ? `#${norm.tag} и так не стоит. Теги темы: ${tags.map((t) => '#' + t).join(' ')}`
      : `#${norm.tag} и так не стоит — у темы нет тегов.` };
  }
  const next = tags.filter((t) => t !== norm.tag);
  bindingModel.touch(rec.key, { tags: next });
  save();
  recordAudit({
    action: 'remove', tag: norm.tag, target: 'topic', chatId: Number(chatId), threadId: Number(threadId) || 0,
    sessionId: rec.sessionId || '', by: meta.by || '', source: meta.source || 'tg',
    reason: meta.reason || 'command',
  });
  return {
    ok: true, removed: true, tags: next,
    message: `🏷 Снял #${norm.tag}. ` + (next.length ? `Остались: ${next.map((t) => '#' + t).join(' ')}` : 'Тегов у темы не осталось.'),
  };
}

// --- право ставить теги (owner выдаёт на конкретную тему) --------------------

function accessModel() {
  state.tagAccess = state.tagAccess && typeof state.tagAccess === 'object' ? state.tagAccess : {};
  return state.tagAccess;
}

function keyOf(chatId, threadId) {
  return bindingModel.keyOf(chatId, threadId);
}

/**
 * Выдать право ставить и снимать теги в этой теме конкретному пользователю.
 * Зовётся только после проверки роли владельца.
 */
function grant(chatId, threadId, userId, meta = {}) {
  const id = String(userId || '').trim();
  if (!/^\d+$/.test(id)) return { ok: false, message: 'Нужен числовой Telegram user id (узнать: /id).' };
  if (!bindingModel.get(chatId, threadId)) return { ok: false, message: 'Это не тема бота — сначала /open.' };
  const model = accessModel();
  const key = keyOf(chatId, threadId);
  model[key] = model[key] || {};
  model[key][id] = ['tag', 'untag'];
  // Имя — необязательное украшение: право действует и без него (P2 из бэклога).
  if (meta.name) {
    state.tagNames = state.tagNames && typeof state.tagNames === 'object' ? state.tagNames : {};
    state.tagNames[id] = String(meta.name).slice(0, 64);
  }
  save();
  recordAudit({
    action: 'grant', tag: '', target: 'topic', chatId: Number(chatId), threadId: Number(threadId) || 0,
    sessionId: '', by: meta.by || '', source: meta.source || 'tg', reason: 'grant', snippet: id,
  });
  return { ok: true, message: `🔑 Право ставить и снимать теги в этой теме выдано пользователю ${id}.` };
}

function revoke(chatId, threadId, userId, meta = {}) {
  const id = String(userId || '').trim();
  if (!/^\d+$/.test(id)) return { ok: false, message: 'Нужен числовой Telegram user id (узнать: /id).' };
  const model = accessModel();
  const key = keyOf(chatId, threadId);
  const had = !!(model[key] && model[key][id]);
  if (model[key]) delete model[key][id];
  if (model[key] && !Object.keys(model[key]).length) delete model[key];
  if (!had) return { ok: true, message: `У пользователя ${id} и так нет права в этой теме.` };
  save();
  recordAudit({
    action: 'revoke', tag: '', target: 'topic', chatId: Number(chatId), threadId: Number(threadId) || 0,
    sessionId: '', by: meta.by || '', source: meta.source || 'tg', reason: 'revoke', snippet: id,
  });
  return { ok: true, message: `🔒 Право ставить теги в этой теме у пользователя ${id} снято.` };
}

/** Кому и где выдано право: `[{key, chatId, threadId, userId, actions}]`. */
function grants() {
  const model = accessModel();
  const out = [];
  for (const [key, users] of Object.entries(model)) {
    const { chatId, threadId } = bindingModel.parseKey(key);
    for (const [userId, actions] of Object.entries(users || {})) {
      out.push({ key, chatId, threadId, userId, actions: Array.isArray(actions) ? actions : [] });
    }
  }
  return out.sort((a, b) => a.key.localeCompare(b.key) || a.userId.localeCompare(b.userId));
}

function hasGrant(chatId, threadId, userId, action) {
  const id = String(userId || '');
  if (!id) return false;
  const users = accessModel()[keyOf(chatId, threadId)];
  const actions = users && users[id];
  return Array.isArray(actions) && actions.includes(action);
}
/** Может ли пользователь ставить теги в этой теме (viewer без права — нет). */
function canTag(chatId, threadId, userId) { return hasGrant(chatId, threadId, userId, 'tag'); }
function canUntag(chatId, threadId, userId) { return hasGrant(chatId, threadId, userId, 'untag'); }

/** Имя из state.tagNames для «кому выдано»: «Анна (60148637)» или просто id. */
function userLabel(userId) {
  const id = String(userId || '').trim();
  const names = state.tagNames && typeof state.tagNames === 'object' ? state.tagNames : {};
  const name = String(names[id] || '').trim();
  return name ? `${name} (${id})` : id;
}

/**
 * Имя сотрудника для /tag_access: один getChat в момент выдачи права.
 * Пустая строка — Telegram такого id не знает; выдача права от этого не страдает.
 * Транспорт подключается лениво: модель тегов не тянет сеть при обычной работе.
 */
async function lookupName(userId) {
  const id = String(userId || '').trim();
  if (!/^\d+$/.test(id)) return '';
  try {
    const { tg } = require('../lib/telegram');
    const res = await tg('getChat', { chat_id: Number(id) });
    if (!res || !res.ok || !res.result) return '';
    const full = [res.result.first_name, res.result.last_name].filter(Boolean).join(' ').trim();
    if (full) return full.slice(0, 64);
    return res.result.username ? '@' + String(res.result.username).slice(0, 60) : '';
  } catch { return ''; }
}

/** Не чаще раза в 10 минут на id: /tag_access не дёргает Telegram на каждый показ. */
const NAME_TTL_MS = 10 * 60 * 1000;
const nameCheckedAt = new Map();

/**
 * Лениво обновить имена сотрудников в state.tagNames (долг P3 «имена не обновляются»).
 * Переименовался в Telegram — /tag_access покажет новое имя после TTL.
 * @param {string[]} [onlyIds] ограничить список id
 * @returns {Promise<string[]>} id, чьё имя изменилось
 */
async function refreshNames(onlyIds) {
  const ids = [...new Set((Array.isArray(onlyIds) && onlyIds.length ? onlyIds : grants().map((g) => g.userId))
    .map((id) => String(id || '').trim()).filter(Boolean))];
  const changed = [];
  for (const id of ids) {
    const at = nameCheckedAt.get(id) || 0;
    if (Date.now() - at < NAME_TTL_MS) continue;
    nameCheckedAt.set(id, Date.now());
    const name = await lookupName(id);
    if (!name) continue;
    state.tagNames = state.tagNames && typeof state.tagNames === 'object' ? state.tagNames : {};
    if (state.tagNames[id] !== name) {
      state.tagNames[id] = name;
      changed.push(id);
    }
  }
  if (changed.length) save();
  return changed;
}

/** Сброс троттлинга имён (тесты). */
function resetNameCache() { nameCheckedAt.clear(); }

/**
 * Убрать из state.tagRegistry имена, которых нет ни в одной теме (count 0).
 * Зовётся после /untag: реестр не копит нулевые имена (долг P3).
 * @param {Array<object>} recs все привязки
 * @returns {string[]} удалённые теги
 */
function pruneRegistry(recs) {
  const registry = state.tagRegistry && typeof state.tagRegistry === 'object' ? state.tagRegistry : null;
  if (!registry) return [];
  const counts = tagCounts(recs);
  const removed = [];
  for (const tag of Object.keys(registry)) {
    if (!counts[tag]) { delete registry[tag]; removed.push(tag); }
  }
  if (removed.length) save();
  return removed;
}

// --- выборки и тексты -------------------------------------------------------

/** Темы, у которых стоит ручной тег. */
function topicsWithTag(recs, raw) {
  const norm = normalize(raw);
  if (!norm.ok) return [];
  return (Array.isArray(recs) ? recs : []).filter((rec) => manualTags(rec).includes(norm.tag));
}

/**
 * Последний источник реплик темы: память процесса (любая реплика), затем индекс
 * (сообщения с хэштегами). После рестарта остаётся только индекс — это честно.
 */
const lastSources = new Map();

function noteSource(chatId, threadId, source) {
  const value = source === 'web' ? 'web' : source === 'tg' ? 'tg' : '';
  if (!value) return;
  lastSources.set(bindingModel.keyOf(chatId, threadId), value);
  if (lastSources.size > 2000) lastSources.delete(lastSources.keys().next().value);
}

function lastSourceOf(rec, index) {
  if (!rec) return '';
  const remembered = lastSources.get(bindingModel.keyOf(rec.chatId, rec.threadId));
  if (remembered) return remembered;
  try {
    const reader = index || require('./tag-index');
    return reader.lastSource(rec.chatId, rec.threadId);
  } catch { return ''; }
}

function sortCounts(counts) {
  return Object.entries(counts || {})
    .sort((a, b) => (b[1] - a[1]) || a[0].localeCompare(b[0], 'ru'));
}

function shortHash(text) {
  let hash = 5381;
  for (const ch of String(text)) hash = ((hash * 33) ^ ch.codePointAt(0)) >>> 0;
  return hash.toString(36).slice(-4);
}

/** Короткая ссылка на тег для кнопки: индекс + контрольные 4 символа (≤ 64 байт). */
function tagRef(tags, index) {
  const tag = (Array.isArray(tags) ? tags : [])[index];
  return tag ? `${index}:${shortHash(tag)}` : '';
}

/** Разобрать callback-ссылку; null — теги успели измениться. */
function resolveTagRef(tags, ref) {
  const m = /^(\d+):([a-z0-9]{1,8})$/i.exec(String(ref || ''));
  if (!m) return null;
  const index = Number(m[1]);
  const tag = (Array.isArray(tags) ? tags : [])[index];
  if (!tag || shortHash(tag) !== m[2]) return null;
  return tag;
}

/** Облако тегов в General: ручные с counts + авто-сводка. */
function cloudText(recs, options = {}) {
  const counts = tagCounts(recs);
  const auto = autoCounts(recs, (rec) => lastSourceOf(rec, options.index));
  const chips = sortCounts(counts).slice(0, 40).map(([tag, n]) => `#${tag} · ${n}`);
  const areas = sortCounts(auto.areas).map(([tag, n]) => `#${tag} ${n}`);
  const autoLine = [`#актив ${auto['актив']}`, `#архив ${auto['архив']}`]
    .concat(areas)
    .concat(auto.sources.web || auto.sources.tg ? [`#web ${auto.sources.web}`, `#tg ${auto.sources.tg}`] : []);
  return [
    '🏷 Теги',
    chips.length ? chips.join('  ') : 'Ручных тегов пока нет — /tag <тег> в теме.',
    '',
    `Авто: ${autoLine.join(' · ')}`,
    `Ручных меток: ${allManualTags(recs).length}; тем в каталоге: ${(Array.isArray(recs) ? recs : []).length}.`,
    'Ставят владелец и те, кому выдано право в теме: /tag_grant <id>.',
  ].join('\n');
}

/** Реестр тегов с counts (для /tag list и API). */
function registryText(recs, options = {}) {
  const counts = tagCounts(recs);
  const total = allManualTags(recs).length;
  const auto = autoCounts(recs, (rec) => lastSourceOf(rec, options.index));
  const chips = sortCounts(counts).slice(0, 60).map(([tag, n]) => `#${tag} · ${n}`);
  const areas = sortCounts(auto.areas).map(([tag, n]) => `#${tag} ${n}`);
  return [
    '🏷 Реестр тегов',
    chips.length ? chips.join('  ') : 'Ручных тегов пока нет — /tag <тег> в теме.',
    `Ручных меток: ${total}. Авто: #актив ${auto['актив']} · #архив ${auto['архив']}` + (areas.length ? ' · ' + areas.join(' · ') : ''),
    '',
    'Поставить: /tag <тег> · снять: /untag <тег> · темы с тегом: /tags <тег>',
    'Право в теме: /tag_grant <id> (владелец) · /tag_access — кому выдано.',
  ].join('\n');
}

/** Текст тегов одной темы: ручные + авто. */
function topicTagsText(rec, options = {}) {
  const manual = manualTags(rec);
  const auto = autoTagsFor(rec, { lastSource: options.lastSource === undefined
    ? lastSourceOf(rec, options.index) : options.lastSource, events: options.events });
  const chapter = (label, list) => (list.length ? `${label} ${list.map((t) => '#' + (typeof t === 'string' ? t : t.tag)).join(' ')}` : `${label} нет`);
  return [
    `🏷 Теги темы: ${manual.length ? manual.map((t) => '#' + t).join(' ') : 'нет'}`,
    chapter('Авто:', auto),
    manual.length ? 'Снять: /untag <тег> · все теги: /tag list' : 'Поставить: /tag <тег> · все теги: /tag list',
  ].join('\n');
}

/** Клавиатура тегов темы: «Снять» на каждый тег, ниже — все теги. */
function topicTagsKeyboard(chatId, threadId, rec) {
  const tags = manualTags(rec);
  const rows = tags.slice(0, MAX_MANUAL).map((tag, index) => ([{
    text: `Снять #${tag}`.slice(0, 60),
    callback_data: `tag:rm:${tagRef(tags, index)}`,
  }]));
  rows.push([{ text: '🏷 Все теги', callback_data: 'tag:menu' }]);
  return { inline_keyboard: rows };
}

/** Клавиатура реестра: назад к тегам темы. */
function registryKeyboard() {
  return { inline_keyboard: [[{ text: '⬅️ К тегам темы', callback_data: 'tag:back' }]] };
}

module.exports = {
  MAX_MANUAL, MAX_LEN, RESERVED,
  normalize, isReserved, manualTags, allManualTags, tagCounts,
  autoCounts, areaTagOf, statusTagOf, eventTags, autoTagsFor, EVENT_TAG_RULES,
  addTags, removeTag, grant, revoke, grants, canTag, canUntag, userLabel, lookupName,
  refreshNames, resetNameCache, pruneRegistry,
  topicsWithTag, registryText, cloudText, topicTagsText, topicTagsKeyboard,
  registryKeyboard, tagRef, resolveTagRef, lastSourceOf, noteSource,
};
