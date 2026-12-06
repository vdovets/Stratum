/**
 * @file src/lib/topics.js
 * @role Защита служебных тем («Алерты», «Кросс-тест отчёт») от переименования, привязки и закрытия.
 * @exports PROTECTED_NAMES, isProtectedTopicName, isProtectedRecord
 * @invariants Служебная тема — это точное имя (с меткой области или без). Вхождение
 *             слова «кросс» в название темы сессии её не защищает.
 */
const PROTECTED_NAMES = ['алерты', 'кросс-тест', 'кросс-тест отчёт'];

function norm(name) {
  return String(name || '').toLowerCase().replace(/\s+/g, ' ').trim();
}

/** «workspace · Кросс-тест отчёт» → «кросс-тест отчёт»: метка области не спасает тему. */
function withoutAreaLabel(n) {
  const i = n.indexOf('·');
  return i >= 0 ? n.slice(i + 1).trim() : n;
}

/**
 * Служебная тема — по точному имени, а не по вхождению: 06.12 подстрочный поиск
 * принял за служебные темы «Кросс-тест ресурсов портала и ИИ-поиск» (сессии не получали тему)
 * и «Продолжение кросс-теста Stratum» (архивная тема не закрывалась).
 */
function isProtectedTopicName(name) {
  const n = norm(name);
  if (!n) return false;
  const bare = withoutAreaLabel(n);
  return PROTECTED_NAMES.includes(n) || PROTECTED_NAMES.includes(bare);
}

function isProtectedRecord(rec) {
  return !!(rec && isProtectedTopicName(rec.topicName));
}

module.exports = { PROTECTED_NAMES, isProtectedTopicName, isProtectedRecord };
