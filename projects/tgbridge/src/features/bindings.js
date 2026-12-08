/**
 * @file src/features/bindings.js
 * @role Модель привязок «тема Telegram → сессия DSH»: статусы, инвариант одной primary и миграция старых threads.
 * @exports STATUSES, STATUS_LABEL, keyOf, parseKey, migrate, list, get, getByKey, forSession, primaryForSession,
 *          activeTargets, ensureTopic, bind, unbind, setStatus, touch, markSessionStale, counts, projection
 * @uses store
 * @invariants Один источник истины — state.bindings; stale и orphan не считаются привязанными;
 *             state.threads — совместимая проекция для отката на предыдущую версию.
 */
'use strict';
const { state, save } = require('../store');

const STATUSES = Object.freeze(['pending', 'active', 'stale', 'orphan']);
const STATUS_LABEL = Object.freeze({ pending: 'ожидает', active: 'активна', stale: 'устарела', orphan: 'осиротела' });

let migrated = false;

/** Ключ темы: всегда `<chatId>:<threadId|0>`; General — валидная тема с threadId=0. */
function keyOf(chatId, threadId) {
  return `${chatId}:${Number(threadId) || 0}`;
}

/** Разобрать ключ обратно; отрицательные chatId не ломаются (последний «:»). */
function parseKey(key) {
  const s = String(key || '');
  const i = s.lastIndexOf(':');
  if (i < 0) return { chatId: 0, threadId: 0 };
  return { chatId: Number(s.slice(0, i)) || 0, threadId: Number(s.slice(i + 1)) || 0 };
}

function ensureModel() {
  if (!state.bindings || typeof state.bindings !== 'object' || Array.isArray(state.bindings)) state.bindings = {};
  if (!migrated) { migrated = true; migrateLegacy(); }
}

/** Совместимая проекция для старого кода (откат деплоя): только живые привязки. */
function projection() {
  const out = {};
  for (const [key, b] of Object.entries(state.bindings || {})) {
    if (!b || !b.sessionId) continue;
    if (b.status === 'orphan' || b.status === 'stale') continue;
    out[key] = {
      sessionId: b.sessionId,
      title: b.title || '',
      area: b.area || '',
      topicName: b.topicName || '',
    };
  }
  return out;
}

function persist() {
  state.threads = projection();
  save();
}

function legacyBinding(rec) {
  return {
    sessionId: rec.sessionId || '',
    title: rec.title || '',
    area: rec.area || '',
    topicName: rec.topicName || '',
    status: rec.sessionId ? 'active' : 'pending',
    primary: true,
    boundAt: Number(rec.boundAt) || 0,
    checkedAt: 0,
    lastError: '',
    notifiedAt: 0,
    // Ручные теги живут в привязке; старые записи без поля читаются как пустые (tags.js).
    tags: [],
  };
}

/** Перенести старые `state.threads` в `state.bindings`; повторный вызов безопасен. */
function migrateLegacy() {
  const threads = state.threads && typeof state.threads === 'object' ? state.threads : {};
  let moved = 0;
  for (const [key, rec] of Object.entries(threads)) {
    if (!rec || typeof rec !== 'object' || !String(key).includes(':')) continue;
    const known = state.bindings[key];
    if (!known) {
      state.bindings[key] = legacyBinding(rec);
      moved += 1;
      continue;
    }
    // Старый код во время отката мог перепривязать тему: threads новее bindings.
    if (rec.sessionId && rec.sessionId !== known.sessionId) {
      known.sessionId = rec.sessionId;
      known.title = rec.title || known.title;
      known.area = rec.area || known.area;
      known.topicName = rec.topicName || known.topicName;
      known.status = 'active';
      known.lastError = '';
      moved += 1;
    }
  }
  if (moved) persist();
  return moved;
}

/** Публичная миграция: вызывается на старте процесса. */
function migrate() {
  ensureModel();
  return migrateLegacy();
}

function rows() {
  ensureModel();
  return Object.entries(state.bindings).map(([key, b]) => {
    const { chatId, threadId } = parseKey(key);
    return { key, chatId, threadId, ...b };
  });
}

function list() {
  return rows().sort((a, b) => (a.chatId - b.chatId) || (a.threadId - b.threadId));
}

function getByKey(key) {
  ensureModel();
  const b = state.bindings[key];
  if (!b) return null;
  const { chatId, threadId } = parseKey(key);
  return { key, chatId, threadId, ...b };
}

function get(chatId, threadId) {
  return getByKey(keyOf(chatId, threadId));
}

function forSession(sessionId) {
  if (!sessionId) return [];
  return rows().filter((b) => b.sessionId === sessionId && b.status !== 'orphan');
}

/** Живая primary-привязка сессии: на неё смотрит /sync, /bindings и watcher. */
function primaryForSession(sessionId) {
  return forSession(sessionId).find((b) => b.primary && (b.status === 'active' || b.status === 'pending')) || null;
}

/** Ключи тем, в которые нужно зеркалить события сессии. */
function activeTargets(sessionId) {
  return rows().filter((b) => b.sessionId === sessionId && b.status === 'active').map((b) => b.key);
}

/** Завести pending-запись для новой темы (сессии ещё нет). */
function ensureTopic(chatId, threadId, area = '') {
  ensureModel();
  const key = keyOf(chatId, threadId);
  const current = state.bindings[key];
  if (current) {
    if (!current.sessionId && area && current.area !== area) { current.area = area; persist(); }
    return getByKey(key);
  }
  state.bindings[key] = {
    sessionId: '', title: '', area: area || '', topicName: '', status: 'pending', primary: true,
    boundAt: Date.now(), checkedAt: 0, lastError: '', notifiedAt: 0, tags: [],
  };
  persist();
  return getByKey(key);
}

/**
 * Привязать тему к сессии.
 * @param {{chatId:number, threadId:number, sessionId:string, title?:string, area?:string,
 *          topicName?:string, alias?:boolean, move?:boolean}} options
 * @returns {{ok:boolean, error?:string, conflicts?:string[], binding?:object, previousSession?:string, alias?:boolean}}
 */
function bind({ chatId, threadId, sessionId, title = '', area = '', topicName = '', alias = false, move = false } = {}) {
  ensureModel();
  if (!sessionId) return { ok: false, error: 'no-session' };
  const key = keyOf(chatId, threadId);
  const current = state.bindings[key] || null;

  const conflicts = [];
  let primary = true;
  if (!alias) {
    for (const b of rows()) {
      if (b.key === key || b.sessionId !== sessionId || Number(b.chatId) !== Number(chatId)) continue;
      if (b.status === 'active' || b.status === 'pending') conflicts.push(b);
    }
    if (conflicts.length) {
      if (!move) return { ok: false, error: 'already-bound', conflicts: conflicts.map((b) => b.key) };
      for (const c of conflicts) setStatus(c.key, 'orphan', { lastError: `moved to ${key}`, primary: false });
    }
  } else {
    // Алиас: тема становится второй целью того же watcher, primary остаётся у первой.
    primary = !rows().some((b) => b.key !== key && b.sessionId === sessionId
      && Number(b.chatId) === Number(chatId) && b.primary
      && (b.status === 'active' || b.status === 'pending'));
  }

  const previousSession = current && current.sessionId && current.sessionId !== sessionId
    ? current.sessionId : '';
  const next = {
    sessionId,
    title: title || (current && current.title) || '',
    area: area || (current && current.area) || '',
    topicName: topicName || (current && current.topicName) || '',
    status: 'active',
    primary,
    boundAt: (current && current.boundAt) || Date.now(),
    checkedAt: Date.now(),
    lastError: '',
    notifiedAt: 0,
    // Перепривязка не должна терять теги темы: они про тему, а не про сессию.
    tags: (current && Array.isArray(current.tags)) ? current.tags : [],
  };
  state.bindings[key] = next;
  persist();
  return {
    ok: true, key, binding: getByKey(key), previousSession, alias: !!alias,
    conflicts: conflicts.map((b) => b.key),
  };
}

/** Снять привязку с темы; сессию не трогаем. */
function unbind(chatId, threadId) {
  ensureModel();
  const key = keyOf(chatId, threadId);
  const old = state.bindings[key];
  if (!old) return null;
  delete state.bindings[key];
  persist();
  return { key, ...old };
}

function setStatus(key, status, patch = {}) {
  ensureModel();
  if (!STATUSES.includes(status)) throw new Error(`неизвестный статус привязки: ${status}`);
  const b = state.bindings[key];
  if (!b) return null;
  Object.assign(b, patch, { status });
  if (!('checkedAt' in patch)) b.checkedAt = Date.now();
  persist();
  return getByKey(key);
}

/** Обновить поля живой привязки, не меняя статус. */
function touch(key, patch = {}) {
  ensureModel();
  const b = state.bindings[key];
  if (!b) return null;
  Object.assign(b, patch);
  persist();
  return getByKey(key);
}

/**
 * Пометить все живые привязки сессии как stale.
 * @returns {Array<{key:string, chatId:number, threadId:number}>} только изменившиеся — по ним шлём одно уведомление.
 */
function markSessionStale(sessionId, reason) {
  ensureModel();
  const changed = [];
  for (const b of rows()) {
    if (b.sessionId !== sessionId) continue;
    if (b.status !== 'active' && b.status !== 'pending') continue;
    setStatus(b.key, 'stale', { lastError: String(reason || 'session-not-found'), notifiedAt: Date.now() });
    changed.push({ key: b.key, chatId: b.chatId, threadId: b.threadId });
  }
  return changed;
}

function counts() {
  const out = { total: 0, pending: 0, active: 0, stale: 0, orphan: 0 };
  for (const b of rows()) {
    out.total += 1;
    if (out[b.status] !== undefined) out[b.status] += 1;
  }
  return out;
}

module.exports = {
  STATUSES, STATUS_LABEL, keyOf, parseKey, migrate, projection,
  list, get, getByKey, forSession, primaryForSession, activeTargets,
  ensureTopic, bind, unbind, setStatus, touch, markSessionStale, counts,
};
