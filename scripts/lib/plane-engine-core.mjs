/**
 * @file scripts/lib/plane-engine-core.mjs
 * @role Чистое ядро движка «сессия DSH ↔ задача Plane»: какие переходы статусов
 *       и зеркала плана/цели нужны сейчас. Без сети, без файлов, без времени извне.
 * @exports ARCHIVE_GRACE_MS, WORK_STATE, DONE_STATE, MIRROR_START, MIRROR_TAIL,
 *          resolveTaskId, planActions, mirrorHtml, applyMirrorSection, sectionOf,
 *          pruneState
 * @uses —
 * @invariants Одна функция — одна причина; время и состояние приходят аргументами.
 *             Правила живут здесь, а не в CLI: их проверяет `plane-engine.test.mjs`.
 *
 * Контракт (`docs/planedhs.md` §3.4, §3.7):
 *   - живая сессия с номером задачи → задача «В работе»;
 *   - сессия в архиве → через окно склейки 5 минут задача «Готово»;
 *   - сессия вернулась из архива до окна → ничего не меняем (защита от дребезга);
 *   - сессия вернулась после окна → задача открывается заново;
 *   - цель и план сессии — зеркалом в описание задачи, между маркерами;
 *   - служебные сессии, субагенты и сессии без номера — не трогаем.
 */

/** Окно склейки: между событием и действием проходит не меньше пяти минут. */
export const ARCHIVE_GRACE_MS = 5 * 60 * 1000;

/** Окно, в котором архив ещё считается «свежим» (старше — не догоняем). */
export const DEFAULT_LOOKBACK_MS = 3 * 24 * 60 * 60 * 1000;

export const WORK_STATE = 'В работе';
export const DONE_STATE = 'Готово';

/** Начало секции зеркала — видимый заголовок: HTML-комментарии Plane вырезает при сохранении. */
export const MIRROR_START = '<h3>Зеркало DSH</h3>';
/** Хвост секции: по нему находим конец, даже если после зеркала человек дописал своё. */
export const MIRROR_TAIL = 'Зеркало DSH · ';

/** Служебные сессии задачу не получают (`docs/planedhs.md` §3.6). */
const SERVICE_TITLE = /^(ежедневн|еженедельн|пульс|утренний|вечерний|догон|ревью|аудит|крос-?тест|сверк|регламент|test$|·$|workspace · general)/i;

const ALIAS_FILE = new URL('../plane-aliases.json', import.meta.url);

/** Служебная ли сессия: дайджест, страж, аудит, сверка. */
export function isServiceTitle(title) {
  const t = String(title || '').trim();
  return !t || SERVICE_TITLE.test(t);
}

/** Идентификаторы задач в тексте: `SES-15`, `SO-4`, `ND-12`. */
export function parseIdentifiers(text) {
  const out = [];
  for (const m of String(text || '').matchAll(/\b([A-Z][A-Z0-9]{1,5})-(\d+)\b/g)) {
    const id = `${m[1]}-${m[2]}`;
    if (!out.includes(id)) out.push(id);
  }
  return out;
}

/** Старый номер из имени сессии → новый, если задача перенесена (`plane-aliases.json`). */
export function resolveAlias(id, aliases) {
  if (!aliases) return id;
  const get = typeof aliases.get === 'function' ? (k) => aliases.get(k) : (k) => aliases[k];
  return get(id) || id;
}

/**
 * Номер задачи сессии. Правило §3.7 «одна сессия = одна задача»: сначала номер
 * из названия (первый), потом из цели; остальные номера — в `extra` для отчёта,
 * в имя они не попадают.
 * @param {{title?: string, goal?: string}} session
 * @param {Map<string,string>|object} [aliases]
 * @returns {{id: string|null, extra: string[]}}
 */
export function resolveTaskId(session, aliases) {
  const fromTitle = parseIdentifiers(session && session.title).map((id) => resolveAlias(id, aliases));
  const fromGoal = parseIdentifiers(session && session.goal).map((id) => resolveAlias(id, aliases));
  const all = [...new Set([...fromTitle, ...fromGoal])];
  if (!all.length) return { id: null, extra: [] };
  return { id: all[0], extra: all.slice(1) };
}

/** Задача в работе (группа `started`): «В работе», «Ждёт меня» — то, что живо. */
function isStarted(task) {
  if (!task) return false;
  if (task.stateGroup) return task.stateGroup === 'started';
  return String(task.state || '').toLowerCase() === WORK_STATE.toLowerCase();
}

/** Задача закрыта (группа `completed`). */
function isDone(task) {
  if (!task) return false;
  if (task.stateGroup) return task.stateGroup === 'completed';
  return String(task.state || '').toLowerCase() === DONE_STATE.toLowerCase();
}

/** Задача отменена — её не открываем и не закрываем. */
function isCancelled(task) {
  return Boolean(task && task.stateGroup === 'cancelled');
}

/**
 * План действий движка.
 * @param {object} input
 * @param {Array<{id: string, title?: string, goal?: string, goalPhase?: string, subagent?: boolean, updatedAt?: number}>} input.sessions живые сессии
 * @param {Set<string>} input.archived id архивных сессий
 * @param {Map<string, {id: string, name?: string, state?: string, stateGroup?: string}>} input.tasks задачи по номеру
 * @param {object} [input.state] состояние прошлых прогонов (`sessions: {id: {...}}`)
 * @param {number} [input.now]
 * @param {number} [input.graceMs]
 * @param {number} [input.lookbackMs]
 * @param {Map<string,string>|object} [input.aliases]
 * @returns {{actions: Array<object>, notes: string[], nextState: object}}
 */
export function planActions({
  sessions = [], archived = new Set(), tasks = new Map(), state = {},
  now = Date.now(), graceMs = ARCHIVE_GRACE_MS, lookbackMs = DEFAULT_LOOKBACK_MS,
  aliases = null,
} = {}) {
  const actions = [];
  const notes = [];
  const prev = (state && state.sessions) || {};
  const next = JSON.parse(JSON.stringify(prev));

  // Задачи, которые продолжает живая сессия: архив старой сессии их не закрывает
  // (переход «старая в архив — новая работает дальше» — норма, не завершение).
  // Учитываются ВСЕ номера сессии, не только первый: второй номер в цели — тоже
  // привязка (иначе живая задача закрывалась бы по архивной сессии, страж-Логик 12.12).
  const liveTasks = new Map();
  for (const s of sessions) {
    if (!s || !s.id || s.subagent || archived.has(s.id)) continue;
    if (s.title && isServiceTitle(s.title)) continue;
    for (const id of [...new Set([...parseIdentifiers(s.title), ...parseIdentifiers(s.goal)]
      .map((x) => resolveAlias(x, aliases)))]) {
      if (!liveTasks.has(id)) liveTasks.set(id, s.id);
    }
  }

  const all = [...sessions];
  // Архивные сессии не обязаны быть в списке живых — добираем из состояния:
  // прогон мог не застать момент архивации, но запись `archivedAt` осталась.
  for (const id of Object.keys(prev)) {
    if (!all.some((s) => s.id === id) && prev[id] && prev[id].taskId) {
      all.push({ id, title: '', goal: '', archivedOnly: true });
    }
  }

  for (const session of all) {
    if (!session || !session.id) continue;
    if (session.subagent) { delete next[session.id]; continue; }
    // Служебные сессии (дайджест, страж, сверка, регламент) статусов не двигают:
    // иначе их номер в заголовке перекрашивал бы чужую задачу.
    if (!session.archivedOnly && isServiceTitle(session.title)) { delete next[session.id]; continue; }
    const resolved = session.archivedOnly && prev[session.id]
      ? { id: prev[session.id].taskId || null, extra: [] }
      : resolveTaskId(session, aliases);
    const { id: taskId, extra } = resolved;
    const known = taskId ? tasks.get(taskId) : null;
    if (!taskId || !known) {
      // Номер не назван или задача не найдена: запись прошлых прогонов убираем,
      // чтобы не тянуть закрытие по исчезнувшей задаче.
      if (prev[session.id]) delete next[session.id];
      if (taskId && !known && !session.archivedOnly) notes.push(`${session.id}: задачи ${taskId} нет в Plane — пропуск`);
      continue;
    }
    // Второй номер из цели — норма (задача упомянута); в имени должен быть один.
    const titleIds = session.archivedOnly ? [] : [...new Set(parseIdentifiers(session.title).map((id) => resolveAlias(id, aliases)))];
    if (titleIds.length > 1) notes.push(`${session.id}: в имени ${titleIds.length} номера (${titleIds.join(', ')}) — должен быть один (§3.7)`);

    const entry = next[session.id] || { taskId };
    entry.taskId = taskId;
    const isArchived = session.archivedOnly || archived.has(session.id);

    if (!isArchived) {
      delete entry.archivedAt;
      // Вернулась из архива после окна — задача открывается заново (§3.4).
      if (isDone(known) && prev[session.id] && prev[session.id].closedAt) {
        actions.push({ kind: 'reopen', sessionId: session.id, taskId, from: known.state, to: WORK_STATE });
        delete entry.closedAt;
      } else if (!isStarted(known) && !isDone(known) && !isCancelled(known)) {
        delete entry.closedAt;
        actions.push({ kind: 'start', sessionId: session.id, taskId, from: known.state, to: WORK_STATE });
      }
      next[session.id] = entry;
      continue;
    }
    // Сессия в архиве.
    if (!entry.archivedAt) {
      // Догон ограничен: старый архив (последняя активность раньше окна) не
      // «начинает отсчёт сейчас» — иначе первый прогон закрывал бы всё разом.
      const touched = Number(session.updatedAt) || 0;
      if (touched && now - touched > lookbackMs) {
        notes.push(`${session.id}: архив старше окна ${Math.round(lookbackMs / 3600000)} ч — задачу ${taskId} не закрываем`);
        delete next[session.id];
        continue;
      }
      entry.archivedAt = now;
      next[session.id] = entry;
      actions.push({ kind: 'pending', sessionId: session.id, taskId, since: now, remainsMs: graceMs });
      continue;
    }
    const waited = now - entry.archivedAt;
    if (waited < graceMs) {
      actions.push({ kind: 'pending', sessionId: session.id, taskId, since: entry.archivedAt, remainsMs: graceMs - waited });
      next[session.id] = entry;
      continue;
    }
    if (now - entry.archivedAt > lookbackMs) {
      notes.push(`${session.id}: архив старше окна ${Math.round(lookbackMs / 3600000)} ч — задачу ${taskId} не закрываем`);
      next[session.id] = entry;
      continue;
    }
    if (isCancelled(known)) { next[session.id] = entry; continue; }
    if (isDone(known)) { entry.closedAt = entry.closedAt || now; next[session.id] = entry; continue; }
    if (liveTasks.has(taskId) && liveTasks.get(taskId) !== session.id) {
      // Задача продолжается в другой живой сессии — это не завершение.
      notes.push(`${session.id}: задача ${taskId} продолжается в живой сессии ${liveTasks.get(taskId)} — не закрываем`);
      next[session.id] = entry;
      continue;
    }
    if (String(known.state || '').toLowerCase() !== WORK_STATE.toLowerCase()) {
      // Закрываем только то, что сами начали («В работе»): «Ждёт меня» — это
      // человек, а «Бэклог» — работа ещё не начата.
      notes.push(`${session.id}: задача ${taskId} в «${known.state}» — не «${WORK_STATE}», оставляем`);
      next[session.id] = entry;
      continue;
    }
    actions.push({ kind: 'done', sessionId: session.id, taskId, from: known.state, to: DONE_STATE, since: entry.archivedAt });
    entry.closedAt = now;
    next[session.id] = entry;
  }

  return { actions, notes, nextState: { version: 1, sessions: next } };
}

/** Экранирование HTML для зеркала. */
function esc(text) {
  return String(text == null ? '' : text)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

const STATUS_MARK = { completed: '✅', in_progress: '▶️', pending: '⬜' };

/**
 * Секция зеркала: цель, план, счётчики. Между маркерами, чтобы не стирать
 * текст человека в описании задачи.
 * @param {{title?: string, goal?: string, goalPhase?: string, todos?: Array<object>|null, plan?: object|null, day?: string, sessionId?: string}} input
 * @returns {string}
 */
export function mirrorHtml({ title = '', goal = '', goalPhase = '', todos = null, plan = null, day = '', sessionId = '' } = {}) {
  const lines = [MIRROR_START];
  // Фаза цели — по-русски: в задаче читает человек, а не наш код.
  const phase = { active: 'в работе', paused: 'на паузе', blocked: 'заблокирована', complete: 'достигнута' }[goalPhase] || goalPhase;
  if (goal) lines.push(`<p><b>Цель:</b> ${esc(goal)}${phase ? ` <i>(${esc(phase)})</i>` : ''}</p>`);
  else lines.push('<p><b>Цель:</b> —</p>');
  if (Array.isArray(todos) && todos.length) {
    const counts = { completed: 0, in_progress: 0, pending: 0 };
    for (const todo of todos) {
      const st = todo && counts[todo.status] !== undefined ? todo.status : 'pending';
      counts[st] += 1;
    }
    lines.push(`<h3>План (${counts.completed}/${todos.length})</h3>`);
    lines.push(`<ul>${todos.map((todo) => {
      const st = todo && todo.status ? todo.status : 'pending';
      return `<li>${STATUS_MARK[st] || '⬜'} ${esc(todo && todo.content)}</li>`;
    }).join('')}</ul>`);
    if (counts.in_progress) lines.push(`<p><i>Сейчас:</i> ${esc((todos.find((t) => t && t.status === 'in_progress') || {}).content || '')}</p>`);
  } else if (todos === null) {
    lines.push('<p><i>План: неизвестен (хост не отдал проекции)</i></p>');
  } else {
    lines.push('<p><i>План: не задан</i></p>');
  }
  if (plan && plan.active) lines.push('<p><i>Режим: план без выполнения</i></p>');
  lines.push(`<p><i>${MIRROR_TAIL}${esc(day || new Date().toISOString().slice(0, 10))}${sessionId ? ` · сессия ${esc(sessionId.slice(-8))}` : ''}</i></p>`);
  return lines.join('\n');
}

/** Текущая секция зеркала из описания задачи (или null). */
export function sectionOf(description) {
  const text = String(description || '');
  const start = text.indexOf(MIRROR_START);
  if (start < 0) return null;
  const tail = text.indexOf(MIRROR_TAIL, start + MIRROR_START.length);
  if (tail < 0) return null;
  const close = text.indexOf('</p>', tail);
  if (close < 0) return null;
  return text.slice(start, close + 4);
}

/**
 * Новое описание: секция зеркала заменена, остальной текст человека сохранён.
 * Секции нет — добавляем в конец.
 * @param {string} description
 * @param {string} section
 * @returns {string}
 */
export function applyMirrorSection(description, section) {
  const text = String(description || '');
  const current = sectionOf(text);
  if (current === null) {
    // Заголовок зеркала есть, а хвоста нет: секцию испортил человек (или старая
    // версия). Дописывать в конец нельзя — следующий прогон срезал бы текст между
    // заголовком и новым хвостом. Поэтому описание не трогаем вовсе.
    if (text.includes(MIRROR_START)) return text;
    return text ? `${text}\n${section}` : section;
  }
  const start = text.indexOf(MIRROR_START);
  const end = start + current.length;
  return `${text.slice(0, start)}${section}${text.slice(end)}`;
}

/** Убрать записи о сессиях, которых давно нет: состояние не растёт бесконечно. */
export function pruneState(state, { sessions = [], now = Date.now(), maxAgeMs = DEFAULT_LOOKBACK_MS } = {}) {
  const next = JSON.parse(JSON.stringify((state && state.sessions) || {}));
  const live = new Set(sessions.map((s) => s && s.id).filter(Boolean));
  for (const [id, entry] of Object.entries(next)) {
    if (live.has(id)) continue;
    const stamp = (entry && (entry.closedAt || entry.archivedAt)) || 0;
    if (!stamp || now - stamp > maxAgeMs) delete next[id];
  }
  return { version: 1, sessions: next };
}

export { ALIAS_FILE };

/**
 * Сужение состояния при `--task`: меняются только записи этой задачи, чужие
 * остаются как были (иначе `--task` перезаписывал бы состояние всех сессий).
 * @param {object} prev состояние прошлых прогонов
 * @param {object} next результат `planActions`
 * @param {string} taskId номер задачи
 * @returns {object}
 */
export function narrowState(prev, next, taskId) {
  const out = JSON.parse(JSON.stringify((prev && prev.sessions) || {}));
  for (const [id, entry] of Object.entries((next && next.sessions) || {})) {
    if (entry && entry.taskId === taskId) out[id] = entry;
  }
  for (const [id, entry] of Object.entries((prev && prev.sessions) || {})) {
    if (entry && entry.taskId === taskId && !((next && next.sessions) || {})[id]) delete out[id];
  }
  return { version: 1, sessions: out };
}
