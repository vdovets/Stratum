/**
 * @file src/lib/topics.js
 * @role Защита служебных тем («Алерты», «Кросс-тест …») от переименования и привязки.
 * @exports PROTECTED_NAMES, isProtectedTopicName, isProtectedRecord
 * @invariants Служебные темы не переименовываются автоматически и не получают сессию.
 */
const PROTECTED_NAMES = ['алерты', 'кросс-тест'];

function norm(name) {
  return String(name || '').toLowerCase().replace(/\s+/g, ' ').trim();
}

function isProtectedTopicName(name) {
  const n = norm(name);
  if (!n) return false;
  return PROTECTED_NAMES.some((p) => n === p || n.startsWith(p + ' ') || n.includes(p));
}

function isProtectedRecord(rec) {
  return !!(rec && isProtectedTopicName(rec.topicName));
}

module.exports = { PROTECTED_NAMES, isProtectedTopicName, isProtectedRecord };
