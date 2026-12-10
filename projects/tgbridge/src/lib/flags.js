/**
 * @file src/lib/flags.js
 * @role Разбор флагов команд (`/open`, `/rebind`): терпимо к тире и неразрывным пробелам.
 * @exports parseFlags
 * @uses —
 * @invariants Чистая функция без состояния: возвращает флаги, неизвестные флаги и остаток строки.
 *
 * Зачем: флаг понимался только как `--alias` с двумя ASCII-дефисами. Копипаст из
 * документа с тире «–/—» или неразрывным пробелом превращал флаг в часть поиска,
 * и бот отвечал «Не нашёл такую сессию» вместо «флаг не распознан» (прогон Т-149).
 */
'use strict';

// Дефисы, которые браузер/редактор ставит вместо «-»: – — ‒ ― −.
const DASHES = '\\-\u2010\u2011\u2012\u2013\u2014\u2015\u2212';
const KNOWN = new RegExp(`(^|\\s)[${DASHES}]{1,2}(alias|move)\\b`, 'gi');
const FLAG = new RegExp(`(^|\\s)[${DASHES}]{1,2}[A-Za-z][\\w-]*`, 'g');

/**
 * Разобрать аргумент команды.
 * @param {string} raw аргумент после команды
 * @returns {{alias:boolean, move:boolean, unknown:string[], needle:string}}
 */
function parseFlags(raw) {
  const text = String(raw === undefined || raw === null ? '' : raw).replace(/\u00A0/g, ' ');
  const flags = { alias: false, move: false, unknown: [], needle: '' };
  for (const match of text.matchAll(KNOWN)) {
    if (String(match[2]).toLowerCase() === 'alias') flags.alias = true;
    else flags.move = true;
  }
  const rest = text.replace(KNOWN, ' ');
  flags.unknown = [...rest.matchAll(FLAG)].map((m) => m[0].trim());
  flags.needle = rest.replace(FLAG, ' ').replace(/\s+/g, ' ').trim();
  return flags;
}

module.exports = { parseFlags };
