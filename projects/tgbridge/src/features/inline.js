/**
 * @file src/features/inline.js
 * @role Инлайн-режим `@bot <текст>`: поиск тем и сессий, результаты — ссылки
 *       t.me на тему и `?session=` на сессию. Чужие чаты не отдаются.
 * @exports allowInlineUser, inlineResults, handleInlineQuery, MAX_RESULTS
 * @uses config, roles, features/bindings, features/topics-index, features/sessions, lib/areas
 * @invariants Только чтение: ничего не создаёт и не меняет; пустой/неизвестный
 *             пользователь получает пустой список, а не данные. Сети нет, кроме
 *             одного ответа answerInlineQuery.
 */
'use strict';
const { TELEGRAM_INLINE, MINIAPP } = require('../config');
const { roleOf } = require('../roles');
const bindingModel = require('./bindings');
const topicsIndex = require('./topics-index');
const { allSessions } = require('./sessions');
const { areaLabel } = require('../lib/areas');

const MAX_RESULTS = 10;
const MAX_QUERY = 64;

/** Может ли этот человек получить результаты: только из списка доступа. */
function allowInlineUser(userId) {
  return Boolean(roleOf(String(userId || '')));
}

function sessionLink(sessionId) {
  const base = String(MINIAPP || '');
  if (!base || !sessionId) return '';
  return base + (base.includes('?') ? '&' : '?') + 'session=' + encodeURIComponent(sessionId);
}

function matches(text, needle) {
  return String(text || '').toLowerCase().includes(needle);
}

/**
 * Найти темы и сессии без темы по подстроке. Чистая функция: без сети.
 * @param {Array<object>} records привязки (bindings.list())
 * @param {Array<object>} sessions сессии DSH (id/title/cwd)
 * @param {string} query
 * @returns {Array<object>} результаты для answerInlineQuery
 */
function inlineResults(records, sessions, query) {
  const raw = String(query || '').trim();
  // `@bot tag:<тег>` — темы с ручным тегом (задание 5); остальной запрос — поиск по названию.
  const tagMode = /^tag:/i.test(raw);
  const needle = (tagMode ? raw.slice(4) : raw).trim().toLowerCase().slice(0, MAX_QUERY);
  if (!needle) return [];
  const bound = new Set((records || []).filter((r) => r.status === 'active' || r.status === 'pending').map((r) => r.sessionId));
  const items = [];
  for (const rec of records || []) {
    const hit = tagMode
      ? (Array.isArray(rec.tags) && rec.tags.some((t) => String(t).toLowerCase() === needle))
      : (matches(rec.title, needle) || matches(rec.topicName, needle));
    if (!hit) continue;
    const url = topicsIndex.topicUrl(rec.chatId, rec.threadId);
    if (!url) continue;
    const area = rec.area ? areaLabel(rec.area) : 'без области';
    const group = rec.groupLabel || '';
    items.push({
      type: 'article',
      id: `topic:${rec.chatId}:${rec.threadId}`,
      title: topicsIndex.shortTitle(rec.title || rec.topicName || `Тема #${rec.threadId}`, 60),
      description: [group ? `группа ${group}` : '', area, rec.status === 'stale' || rec.status === 'orphan' ? 'архив' : '']
        .filter(Boolean).join(' · '),
      url,
      input_message_content: { message_text: url },
    });
    if (items.length >= MAX_RESULTS) break;
  }
  // Теги — про темы; сессии без темы в режиме tag: не ищем.
  for (const session of tagMode ? [] : (sessions || [])) {
    if (items.length >= MAX_RESULTS) break;
    if (!session || !session.id || bound.has(session.id)) continue;
    if (!matches(session.title, needle)) continue;
    const url = sessionLink(session.id);
    if (!url) continue;
    items.push({
      type: 'article',
      id: `session:${session.id}`,
      title: topicsIndex.shortTitle(session.title || session.id, 60),
      description: 'сессия без темы · открыть в вебе',
      url,
      input_message_content: { message_text: url },
    });
  }
  return items;
}

/**
 * Обработать inline_query: проверка доступа, поиск, один answerInlineQuery.
 * Не бросает: ошибка — результат пустой и строка в лог.
 * @param {object} iq update.inline_query
 * @param {{tg?:Function, log?:object, records?:Array, sessions?:Array}} [deps]
 *   records/sessions — тестовый шов и явная зависимость: без них чтение идёт
 *   из привязок и каталога сессий хоста.
 */
async function handleInlineQuery(iq, deps = {}) {
  // deps.enabled — тестовый шов: проверить поведение при выключенном флаге.
  const enabled = deps.enabled === undefined ? TELEGRAM_INLINE : Boolean(deps.enabled);
  if (!enabled) return { ok: false, skipped: true };
  const tg = deps.tg || require('../lib/telegram').tg;
  const log = deps.log || console;
  const queryId = iq && iq.id;
  const userId = iq && iq.from && iq.from.id;
  if (!queryId) return { ok: false, skipped: true };
  const empty = async (reason) => {
    if (reason) log.log('inline:', reason);
    return tg('answerInlineQuery', { inline_query_id: queryId, results: [], cache_time: 5, is_personal: true });
  };
  if (!allowInlineUser(userId)) return empty(`user ${userId} не в списке доступа`);
  let results = [];
  try {
    const records = Array.isArray(deps.records) ? deps.records : bindingModel.list();
    const sessions = Array.isArray(deps.sessions)
      ? deps.sessions
      : allSessions().map((s) => ({ id: s.id, title: s.title }));
    results = inlineResults(records, sessions, iq.query);
  } catch (e) {
    log.error('inline: поиск:', e.message);
    return empty();
  }
  return tg('answerInlineQuery', {
    inline_query_id: queryId,
    results,
    cache_time: 5,
    is_personal: true,
  });
}

module.exports = { allowInlineUser, inlineResults, handleInlineQuery, sessionLink, MAX_RESULTS };
