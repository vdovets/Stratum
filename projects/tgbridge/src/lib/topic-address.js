/**
 * @file src/lib/topic-address.js
 * @role Адресат уведомления по имени: строка `TOPIC_ALIASES` → `{chatId, threadId}`.
 *       Нужен приёмнику событий: карточка должна попасть в «Входящие», а не в
 *       «Алерты», даже когда привязки темы к сессии нет.
 * @exports parseTopicAliases, resolveTarget
 * @uses —
 * @invariants Не путать с lib/topics.js (защита служебных тем): здесь только
 *             разбор адреса. Битые записи считаем в `skipped`, а не глотаем молча.
 */

'use strict';

const CHAT_ID = /^-?\d{1,20}$/;

/**
 * Разобрать `TOPIC_ALIASES`: `"inbox=-100123:77, alerts=-100123:0"`.
 * @param {string} raw
 * @returns {{ map: Map<string, {chatId: string, threadId: number}>, skipped: string[] }}
 */
function parseTopicAliases(raw) {
  const map = new Map();
  const skipped = [];
  const text = String(raw || '').trim();
  if (!text) return { map, skipped };
  for (const chunk of text.split(',')) {
    const item = chunk.trim();
    if (!item) continue;
    const eq = item.indexOf('=');
    if (eq <= 0) { skipped.push(item); continue; }
    const name = item.slice(0, eq).trim().toLowerCase();
    const rest = item.slice(eq + 1).trim();
    const colon = rest.lastIndexOf(':');
    const chatId = colon > 0 ? rest.slice(0, colon).trim() : rest;
    const threadId = colon > 0 ? Number(rest.slice(colon + 1)) : 0;
    if (!name || !CHAT_ID.test(chatId) || !Number.isFinite(threadId)) { skipped.push(item); continue; }
    map.set(name, { chatId, threadId });
  }
  return { map, skipped };
}

/**
 * Разрешить адресата.
 * @param {string|{chatId: string|number, threadId?: number, name?: string}|undefined} target
 * @param {Map<string, {chatId: string, threadId: number}>} aliases
 * @returns {{ok: true, topic: null|{chatId: string, threadId: number, name: string|null}}|{ok: false, error: string}}
 */
function resolveTarget(target, aliases) {
  if (!target) return { ok: true, topic: null };
  if (typeof target === 'object') {
    // Контракт из ingress-receiver-1: `{topic:"Входящие"}` — то же, что строка.
    if (target.topic) return resolveTarget(String(target.topic), aliases);
    const chatId = String(target.chatId == null ? '' : target.chatId).trim();
    if (!CHAT_ID.test(chatId)) return { ok: false, error: 'target.chatId обязателен и должен быть числом' };
    const threadId = Number(target.threadId) || 0;
    return { ok: true, topic: { chatId, threadId, name: target.name ? String(target.name) : null } };
  }
  const name = String(target).trim().toLowerCase();
  if (!name) return { ok: true, topic: null };
  const found = aliases && aliases.get(name);
  if (!found) return { ok: false, error: 'неизвестная тема: ' + name };
  return { ok: true, topic: { chatId: found.chatId, threadId: found.threadId, name } };
}

module.exports = { parseTopicAliases, resolveTarget };
