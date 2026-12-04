/**
 * @file src/lib/context.js
 * @role Оценка занятости контекстного окна по usage последнего шага и окну модели.
 * @exports contextUsed, contextWindowOf, contextLine, isKnownWindow, CONTEXT_WINDOWS
 * @uses —
 * @invariants Только чистая арифметика; неизвестная модель — без процента, а не выдуманное окно.
 */
'use strict';

// Официальные модели DSH объявляют окно 1 048 576 токенов
// (dsh-llm-deepseek: OFFICIAL_CONTEXT_WINDOW). Сторонние — не знаем, процента не будет.
const CONTEXT_WINDOWS = {
  'deepseek-flash': 1048576,
  'deepseek-v4-pro': 1048576,
};

/** Контекст, занятый последним запросом: вход + чтение кэша + запись кэша. */
function contextUsed(usage) {
  const u = usage || {};
  const input = Number(u.inputTokens != null ? u.inputTokens : u.uncachedInputTokens) || 0;
  return input + (Number(u.cacheReadTokens) || 0) + (Number(u.cacheWriteTokens) || 0);
}

/** Окно модели, если оно известно. null — не знаем. */
function contextWindowOf(model) {
  return CONTEXT_WINDOWS[String(model || '')] || null;
}

function isKnownWindow(model) { return contextWindowOf(model) !== null; }

function fmt(n) { return Number(n || 0).toLocaleString('ru-RU'); }

/**
 * Строка для /usage: «контекст: ~X из Y (Z%) · свободно F».
 * Без окна модели — только занятые токены.
 */
function contextLine(usage, model) {
  const used = contextUsed(usage);
  if (!used) return null;
  const window = contextWindowOf(model);
  if (!window) return `контекст: ~${fmt(used)} токенов (окно модели неизвестно)`;
  const pct = Math.min(100, Math.round((used / window) * 100));
  const free = Math.max(0, window - used);
  return `контекст: ~${fmt(used)} из ${fmt(window)} (${pct}%) · свободно ${fmt(free)}`;
}

module.exports = { contextUsed, contextWindowOf, contextLine, isKnownWindow, CONTEXT_WINDOWS };
