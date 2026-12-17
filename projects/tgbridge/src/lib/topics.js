/**
 * @file src/lib/topics.js
 * @role Защита служебных тем («Алерты», «Кросс-тест отчёт») от переименования, привязки и закрытия.
 * @exports PROTECTED_NAMES, SERVICE_TOPIC_HINT, SERVICE_TOPIC_BIND_HINT,
 *          isProtectedTopicName, isProtectedRecord, isProtectedThread
 * @invariants Служебная тема — это точное имя (с меткой области или без). Вхождение
 *             слова «кросс» в название темы сессии её не защищает.
 */
// Имена служебных тем. Префикс «Алерт · <роль>» — соглашение 13.12: человек видит
// контекст в списке тем, а бот узнаёт служебную и не привязывает её к сессии.
// Старое «Алерты» оставлено: тема с таким именем могла остаться у кого-то ещё.
const PROTECTED_NAMES = [
  'алерты',
  'алерт · мониторинг',
  'алерт · бэкап',
  'кросс-тест',
  'кросс-тест отчёт',
  'входящие',
  'ждут ответа',
  'алерт · срочно',
  'алерт · сводка',
  'информирования',
];

/**
 * Потоки, занятые алиасом адресата (TOPIC_ALIASES): тема-адресат — служебная,
 * её имя задаёт человек, бот её не переименовывает.
 * В конфиге `TOPIC_ALIASES` — `Map`, в тестах бывает и обычный объект:
 * `Object.values(Map)` всегда пуст, из-за этого защита по алиасу молча не работала (12.12).
 */
function aliasThreads(chatId, aliases) {
  const set = new Set();
  const values = aliases instanceof Map ? [...aliases.values()]
    : aliases && typeof aliases === 'object' ? Object.values(aliases) : [];
  for (const value of values) {
    if (!value) continue;
    const cid = String(value.chatId == null ? '' : value.chatId);
    const tid = Number(value.threadId == null ? 0 : value.threadId);
    if (!tid) continue;
    if (chatId != null && cid && cid !== String(chatId)) continue;
    set.add(tid);
  }
  return set;
}

/** Имя занято другой темой этого чата? Возвращает свободное (… · 2, · 3). */
function freeName(records, chatId, wanted, ownKey) {
  const norm2 = (x) => norm(x);
  const used = new Set();
  for (const rec of records || []) {
    if (!rec || rec.chatId !== chatId) continue;
    if (ownKey && rec.key === ownKey) continue;
    if (rec.topicName) used.add(norm2(rec.topicName));
  }
  const base = String(wanted || '').trim();
  if (!used.has(norm2(base))) return base;
  for (let i = 2; i < 100; i += 1) {
    const candidate = base + ' · ' + i;
    if (!used.has(norm2(candidate))) return candidate;
  }
  return base + ' · ' + Date.now();
}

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

function isProtectedRecord(rec, aliases) {
  if (!rec) return false;
  if (isProtectedTopicName(rec.topicName)) return true;
  if (!rec.threadId) return false;
  return aliasThreads(rec.chatId, aliases).has(Number(rec.threadId));
}

/** Ответ на задачу в служебной теме: сессию здесь не заводим. */
const SERVICE_TOPIC_HINT = 'Это служебная тема: здесь уведомления, а не задачи. '
  + 'Сессию в ней не завожу. Для работы создайте обычную тему — /new.';

/** Отказ привязке: служебная тема не становится темой сессии. */
const SERVICE_TOPIC_BIND_HINT = 'Это служебная тема: здесь уведомления, к сессии её не привязываю. '
  + 'Создайте обычную тему — /new.';

/**
 * Поток служебной темы — по id, когда записи привязки ещё нет и имя неизвестно:
 * адресат «Входящие» задан в `TOPIC_ALIASES`, имя ему дал человек.
 */
function isProtectedThread(chatId, threadId, aliases) {
  if (!threadId) return false;
  return aliasThreads(chatId, aliases).has(Number(threadId));
}

/**
 * Служебная тема целиком — по имени в записи или по потоку-адресату. Одна проверка
 * на все входы (задача, привязка, переименование), чтобы копии условий не расходились:
 * 12.12 копия в `/title` отстала от остальных и пускала правку в поток-адресат.
 */
function isServiceTopic(record, chatId, threadId, aliases) {
  if (isProtectedRecord(record, aliases)) return true;
  const cid = chatId != null ? chatId : record && record.chatId;
  const tid = threadId != null ? threadId : record && record.threadId;
  return isProtectedThread(cid, tid, aliases);
}

/**
 * Служебная тема, созданная самим ботом («Алерты»): её id лежит в состоянии, значит
 * защищать можно по потоку, а не по имени — имя человек вправе сменить (долг P2 12.12).
 * @returns {boolean} добавлен ли адресат в карту алиасов
 */
function registerServiceThread(aliases, name, chatId, threadId) {
  if (!aliases || !name || !threadId || !chatId) return false;
  if (aliases.has(name)) return false;
  aliases.set(name, { chatId: String(chatId), threadId: Number(threadId) });
  return true;
}
module.exports = {
  aliasThreads, freeName, PROTECTED_NAMES, SERVICE_TOPIC_HINT, SERVICE_TOPIC_BIND_HINT,
  isProtectedTopicName, isProtectedRecord, isProtectedThread, isServiceTopic,
  registerServiceThread,
};
