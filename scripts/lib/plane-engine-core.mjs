/**
 * @file scripts/lib/plane-engine-core.mjs
 * @role Чистое ядро движка «сессия DSH ↔ задача Plane»: какие переходы статусов
 *       и зеркала плана/цели нужны сейчас. Без сети, без файлов, без времени извне.
 * @exports ARCHIVE_GRACE_MS, WORK_STATE, DONE_STATE, MIRROR_START, MIRROR_TAIL,
 *          TOPIC_LABELS, THEME_TO_LABEL, MAX_CREATE_DEFAULT, themeOfTitle, labelForTitle,
 *          shortNameOfTitle, composeSessionTitle, findTaskByName, planCreate,
 *          resolveTaskId, planActions, mirrorHtml, applyMirrorSection, sectionOf,
 *          pruneState, narrowState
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
 *   - служебные сессии, субагенты — не трогаем;
 *   - сессия без номера → задача заводится сама (живая — с переименованием,
 *     архивная — закрывается тем же окном 5 минут);
 *   - метка темы ставится по префиксу имени из фиксированного списка.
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
const SERVICE_TITLE = /^(ежедневн|еженедельн|(?:ночн\S*\s+)?пульс|утренний|вечерний|догон|ревью|аудит|крос-?тест|сверк|регламент|test$|·$|workspace · general)/i;
const ALIAS_FILE = new URL('../plane-aliases.json', import.meta.url);

/**
 * Метки тем: фиксированный список (решение 12.12 — 8–10 меток, руками новые не
 * выдумываем). Метка ставится по префиксу имени сессии: `Планер · SES-5 …` → «Планер».
 * Ядро только решает, какую метку поставить; сами метки в Plane создаёт
 * `scripts/plane-labels.mjs` (идемпотентно).
 */
export const TOPIC_LABELS = ['Планер', 'Спираль', 'Бот', 'Портал', 'Журнал', 'Почта', 'Сервер', 'Память', 'Плагины', 'GitHub'];

/** Тема имени → метка из фиксированного списка (близкие темы сведены, а не выдуманы). */
export const THEME_TO_LABEL = {
  'Планер': 'Планер',
  'Долги': 'Планер',
  'Спираль': 'Спираль',
  'Бот': 'Бот',
  'Портал': 'Портал',
  'Аналитика': 'Портал',
  'Журнал': 'Журнал',
  'Почта': 'Почта',
  'Сервер': 'Сервер',
  'Память': 'Память',
  'Экономия': 'Память',
  'Плагины': 'Плагины',
  'GitHub': 'GitHub',
};

/**
 * Свежесть для создания задачи: только сессия, которая работала последние сутки.
 * Окно догона (3 дня) — про закрытие архива; заводить задачи всему старому
 * архиву сразу нельзя — SES утонет в исторических задачах.
 */
export const CREATE_WINDOW_MS = 24 * 60 * 60 * 1000;

/** Сколько задач за один прогон движок заводит сам (защита от массового создания). */
export const MAX_CREATE_DEFAULT = 3;

/** Префикс темы в имени: `Планер · SES-5 …` → «Планер»; без разделителя — пусто. */
export function themeOfTitle(title) {
  const m = String(title || '').match(/^\s*([^·|—–]{2,30}?)\s*(?:·|\||—|–)/);
  return m ? m[1].trim() : '';
}

/** Метка для имени сессии: по префиксу, только из фиксированного списка (иначе null). */
export function labelForTitle(title) {
  const theme = themeOfTitle(title);
  if (!theme) return null;
  const label = THEME_TO_LABEL[theme] || (TOPIC_LABELS.includes(theme) ? theme : '');
  return label || null;
}

/** Короткое имя задачи из имени сессии: без темы, номеров и служебных фигур, ≤ 40. */
/** Ключевые слова темы для автонейминга (запасной путь, если префикса в имени нет). */
export const THEME_KEYWORDS = {
  'Планер': ['планер', 'plane', 'движок', 'сверк', 'сесси', 'задач'],
  'Спираль': ['спирал', 'страж', 'виток', 'логик', 'методист', 'навигатор'],
  'Бот': ['бот', 'tgbridge', 'telegram', 'телеграм', 'топик'],
  'Портал': ['портал', 'core.', 'страниц', 'ui', 'интерфейс'],
  'Журнал': ['журнал', 'journal', 'пост', 'editorial'],
  'Почта': ['почт', 'mail', 'smtp', 'dkim', 'dmarc', 'письм'],
  'Сервер': ['сервер', 'хост', 'host', 'portainer', 'docker', 'стек', 'nginx', 'kuma'],
  'Экономия': ['токен', 'token', 'контекст', 'сжати', 'расход'],
  'Память': ['памят', 'карта', 'knowledge', 'recall', 'истори', 'сессион'],
  'Долги': ['долг', 'ledger', 'backlog', 'бэклог', 'очеред'],
  'GitHub': ['github', 'pr ', 'pull request', 'ci ', 'actions'],
  'Аналитика': ['аналитик', 'analytics', 'график', 'метрик'],
  'Плагины': ['плагин', 'plugin', 'скилл', 'skill'],
};

/** Тема для автонейминга: префикс имени, затем ключевые слова, иначе «Разное». */
export function themeForSession(title, goal = '') {
  const prefix = themeOfTitle(title);
  if (prefix) return prefix;
  const text = `${title || ''} ${goal || ''}`.toLowerCase();
  let best = '';
  let bestHits = 0;
  for (const [theme, words] of Object.entries(THEME_KEYWORDS)) {
    const hits = words.filter((word) => text.includes(word)).length;
    if (hits > bestHits) { bestHits = hits; best = theme; }
  }
  return best || 'Разное';
}

/** Метка по названию темы (таблица THEME_TO_LABEL + фиксированный список), иначе null. */
export function labelForTheme(theme) {
  const key = String(theme || '').trim();
  if (!key) return null;
  const label = THEME_TO_LABEL[key] || (TOPIC_LABELS.includes(key) ? key : '');
  return label || null;
}

/** Идентификатор проекта Plane для папки: инициалы слов или первые буквы, 2–5 символов. */
export function folderIdentifier(name, used = new Set()) {
  const map = { а:'a', б:'b', в:'v', г:'g', д:'d', е:'e', ё:'e', ж:'zh', з:'z', и:'i', й:'y', к:'k', л:'l', м:'m', н:'n', о:'o', п:'p', р:'r', с:'s', т:'t', у:'u', ф:'f', х:'h', ц:'c', ч:'ch', ш:'sh', щ:'sh', ъ:'', ы:'y', ь:'', э:'e', ю:'yu', я:'ya' };
  let latin = '';
  for (const ch of String(name || '').toLowerCase()) {
    if (map[ch] !== undefined) latin += map[ch];
    else if (/[a-z0-9]/.test(ch)) latin += ch;
    else if (/\s/.test(ch)) latin += ' ';
  }
  const words = latin.split(/\s+/).filter(Boolean);
  let base = words.length > 1 ? words.map((w) => w[0]).join('') : (words[0] || '');
  base = base.replace(/[^a-z0-9]/g, '').toUpperCase().slice(0, 5);
  if (base.length < 2) base = (base + 'FLD').slice(0, 3);
  let candidate = base;
  let i = 2;
  while (used && used.has(candidate)) {
    const suffix = String(i++);
    candidate = (base.slice(0, Math.max(1, 5 - suffix.length)) + suffix).toUpperCase();
  }
  return candidate;
}

export function shortNameOfTitle(title, max = 40) {
  let text = String(title || '')
    .replace(/^\s*#+\s*/, '')
    .replace(/^\s*Тема\s*[::]\s*/i, '')
    .replace(/^\s*[«"']+|[»"',;:.!?]+\s*$/g, '')
    .replace(/^\s*[^·|—–]{2,30}\s*[·|—–]\s*/, ' ')
    .replace(/\b[A-Z][A-Z0-9]{1,5}-\d+\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!text) return '';
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const space = cut.lastIndexOf(' ');
  return (space > max * 0.5 ? cut.slice(0, space) : cut).trim();
}

/** Итоговое имя сессии при переименовании: `<Тема> · <код> <имя>` в границах правила. */
export function composeSessionTitle({ theme = '', code = '', name = '' } = {}) {
  const room = Math.max(12, 60 - String(theme).length - String(code).length - 5);
  const short = shortNameOfTitle(name, Math.min(40, room));
  const head = [theme, code].filter(Boolean).join(' · ');
  return head ? `${head} ${short}`.trim() : short;
}

/** Задача с таким же именем уже есть (чтобы не заводить дубль вручную). */
export function findTaskByName(tasks, name) {
  const wanted = String(name || '').trim().toLowerCase();
  if (!wanted) return null;
  for (const task of tasks.values()) {
    if (String(task && task.name || '').trim().toLowerCase() === wanted) return task;
  }
  return null;
}
/**
 * Задача для сессии без номера: заводим сами (живая — и переименуем; архивная —
 * закроется тем же окном 5 минут). Защиты от массового создания:
 *   - только свежая активность (окно догона), иначе первый прогон завёл бы задачи
 *     всем старым живым сессиям;
 *   - не больше `maxCreate` за прогон;
 *   - не дублируем задачу с тем же именем.
 * @returns {{action: object, name: string}|null}
 */
export function planCreate({ session, prev, isArchived, now, lookbackMs, createWindowMs = CREATE_WINDOW_MS, tasks, notes, plannedNames, createCount, maxCreate }) {
  const title = String((session && session.title) || '').trim();
  if (!title || session.archivedOnly) return null;
  // Служебные сессии (дайджест, страж, сверка) задач не получают.
  if (isServiceTitle(title)) return null;
  const name = shortNameOfTitle(title);
  if (name.length < 3) return null;
  const touched = Number(session.updatedAt) || 0;
  const windowMs = Math.min(lookbackMs, createWindowMs);
  if (!touched || now - touched > windowMs) return null;
  if (plannedNames.has(name.toLowerCase())) return null;
  const same = findTaskByName(tasks, name);
  if (same) {
    notes.push(`${session.id}: задача «${name}» уже есть (${same.id}) — новую не завожу`);
    return null;
  }
  if (createCount >= maxCreate) {
    const limitNote = `лимит создания задач за прогон (${maxCreate}) — остальные сессии без номера ждут`;
    if (!notes.includes(limitNote)) notes.push(limitNote);
    return null;
  }
  return {
    name,
    action: {
      kind: 'create',
      sessionId: session.id,
      title,
      name,
      theme: themeOfTitle(title),
      label: labelForTitle(title),
      archived: Boolean(isArchived),
      // Без префикса темы имя по правилу не собрать — задачу заводим, имя не меняем.
      rename: false,
      to: WORK_STATE,
      createdAt: now,
    },
  };
}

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
 * @param {number} [input.maxCreate] сколько задач заводить самому за прогон
 * @returns {{actions: Array<object>, notes: string[], nextState: object}}
 */
export function planActions({
  sessions = [], archived = new Set(), tasks = new Map(), state = {},
  now = Date.now(), graceMs = ARCHIVE_GRACE_MS, lookbackMs = DEFAULT_LOOKBACK_MS,
  aliases = null, maxCreate = MAX_CREATE_DEFAULT, createWindowMs = CREATE_WINDOW_MS,
} = {}) {
  const actions = [];
  const notes = [];
  const prev = (state && state.sessions) || {};
  const next = JSON.parse(JSON.stringify(prev));
  const plannedNames = new Set();
  let createCount = 0;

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

  // Живые сессии — первыми: лимит создания задач должен доставаться им, а не
  // старым архивным записям, которые просто ещё в окне догона.
  const all = [...sessions].sort((a, b) => Number(archived.has(a.id)) - Number(archived.has(b.id)));
  // Архивные сессии не обязаны быть в списке живых — добираем из состояния:
  // прогон мог не застать момент архивации, но запись `archivedAt` осталась.
  for (const id of Object.keys(prev)) {
    if (!all.some((s) => s.id === id) && prev[id] && prev[id].taskId) {
      all.push({ id, title: '', goal: '', archivedOnly: true });
    }
  }

  // Задачи, у которых хоть одна архивная сессия ещё в окне: закрывать такую
  // задачу по другой сессии нельзя — окно ещё не истекло (находка Логика 13.12).
  const waiting = new Set();
  // Задачу в одном прогоне закрываем один раз: две архивные сессии одной задачи
  // давали два PATCH «Готово» (находка 13.12 по логу таймера).
  const closingTasks = new Set();
  for (const s of all) {
    if (!s || !s.id || s.archivedOnly || !archived.has(s.id)) continue;
    const rec = prev[s.id] || {};
    // Сессию могли впервые увидеть в архиве именно сейчас — тогда окно
    // начинается в этом прогоне, и закрывать задачу по другой сессии нельзя.
    const windowStart = rec.archivedAt || now;
    if (now - windowStart >= graceMs) continue;
    const touched = Number(s.updatedAt) || 0;
    if (touched && now - touched > lookbackMs) continue;
    const waitingId = rec.taskId || resolveTaskId(s, aliases).id;
    if (waitingId) waiting.add(waitingId);
  }

  for (const session of all) {
    if (!session || !session.id) continue;
    if (session.subagent) { delete next[session.id]; continue; }
    // Служебные сессии (дайджест, страж, сверка, регламент) статусов не двигают:
    // иначе их номер в заголовке перекрашивал бы чужую задачу.
    if (!session.archivedOnly && isServiceTitle(session.title)) { delete next[session.id]; continue; }
    // Запись прошлых прогонов сильнее имени: задачу мог создать сам движок
    // (сессия без номера), и тогда имя меняется только после успешного переименования.
    const remembered = prev[session.id] && prev[session.id].taskId ? prev[session.id].taskId : null;
    const resolved = session.archivedOnly && prev[session.id]
      ? { id: prev[session.id].taskId || null, extra: [] }
      : resolveTaskId(session, aliases);
    let { id: taskId, extra } = resolved;
    // Имя без номера, но задачу уже завёл движок — держимся за запись (идемпотентность).
    if (!taskId && remembered && !session.archivedOnly) { taskId = remembered; extra = []; }
    const label = session.archivedOnly ? null : labelForTitle(session.title);
    // Сессия без номера: движок сам заводит задачу (контракт контура §13.4).
    if (!taskId) {
      const created = planCreate({ session, prev, isArchived: archived.has(session.id), now, lookbackMs, createWindowMs, tasks, notes, plannedNames, createCount, maxCreate });
      if (created) {
        actions.push(created.action);
        plannedNames.add(created.name.toLowerCase());
        createCount += 1;
      }
      continue;
    }
    const known = taskId ? tasks.get(taskId) : null;
    if (!known) {
      // Задача исчезла или номер чужой: запись прошлых прогонов убираем,
      // чтобы не тянуть закрытие по исчезнувшей задаче.
      if (prev[session.id]) delete next[session.id];
      if (!session.archivedOnly) notes.push(`${session.id}: задачи ${taskId} нет в Plane — пропуск`);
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
      const prevRec = prev[session.id] || {};
      if (isDone(known) && (prevRec.closedAt || prevRec.archivedByPlane)) {
        actions.push({ kind: 'reopen', sessionId: session.id, taskId, from: known.state, to: WORK_STATE });
        delete entry.closedAt;
        delete entry.archivedByPlane;
      } else if (isDone(known)) {
        // Задачу закрыли в Plane — сессию в архив DSH (без удаления).
        actions.push({ kind: 'archive-session', sessionId: session.id, taskId, from: known.state });
        entry.archivedByPlane = true;
      } else if (!isStarted(known) && !isCancelled(known)) {
        delete entry.closedAt;
        delete entry.archivedByPlane;
        actions.push({ kind: 'start', sessionId: session.id, taskId, from: known.state, to: WORK_STATE });
      }
      if (label && Array.isArray(known.labels) && !known.labels.includes(label)) {
        actions.push({ kind: 'label', sessionId: session.id, taskId, label });
      }
      // Имя сессии = имя задачи, синхронизация в обе стороны (без «Тема · код»).
      const liveTitle = String(session.title || '');
      const taskTitle = String(known.name || '');
      if (liveTitle && taskTitle && liveTitle !== taskTitle) {
        const synced = prevRec.syncedTitle;
        if (synced === taskTitle) {
          actions.push({ kind: 'rename-task', sessionId: session.id, taskId, name: liveTitle });
          entry.syncedTitle = liveTitle;
        } else {
          actions.push({ kind: 'rename-session', sessionId: session.id, taskId, title: taskTitle });
          entry.syncedTitle = taskTitle;
        }
      } else if (liveTitle) {
        entry.syncedTitle = liveTitle;
      }
      next[session.id] = entry;
      continue;
    }
    // Сессия в архиве.
    if (entry.archivedByPlane && !isDone(known) && !isCancelled(known)) {
      actions.push({ kind: 'unarchive-session', sessionId: session.id, taskId });
      delete entry.archivedByPlane;
      delete entry.archivedAt;
      next[session.id] = entry;
      continue;
    }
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
    if (waiting.has(taskId)) {
      notes.push(`${session.id}: задача ${taskId} ещё ждёт окна в другой сессии — не закрываем`);
      next[session.id] = entry;
      continue;
    }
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
    if (closingTasks.has(taskId)) {
      notes.push(`${session.id}: задачу ${taskId} уже закрываем в этом прогоне — второй раз не трогаю`);
      entry.closedAt = entry.closedAt || now;
      next[session.id] = entry;
      continue;
    }
    closingTasks.add(taskId);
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

/**
 * План синхронизации виртуальных папок DSH (`session-folders.json`) в модули Plane
 * проекта SES. Папка — это модуль; назначенные ей сессии кладут свои задачи в модуль.
 * Снимаем только те задачи, которые движок сам туда положил (`managedIssueIds`),
 * чужие задачи человека в модуле не трогаем.
 * @param {object} input
 * @param {Array<{id:string,name:string,workspaceId:string}>} [input.folders]
 * @param {Object<string,string>} [input.assignments] sessionId → folderId
 * @param {Map<string,string>} [input.workspaceSlugs] workspaceId → slug пространства Plane
 * @param {Map<string,object>} [input.projects] `${slug}:SES` → проект
 * @param {Map<string,object>} [input.tasks] taskId → задача с issueId/projectId
 * @param {Object<string,string>} [input.sessionTaskIds] sessionId → taskId
 * @param {Map<string,Array<{id:string,name:string,issueIds:string[]}>>} [input.modulesByProject]
 * @param {object} [input.prevFolders] прошлое состояние `folders`
 * @param {string[]} [input.notes]
 * @returns {{actions: Array<object>, nextFolders: object, notes: string[]}}
 */
export function planFolderSync({
  folders = [], assignments = {}, workspaceSlugs = new Map(), projects = new Map(),
  tasks = new Map(), sessionTaskIds = {}, prevFolders = {}, notes = [],
} = {}) {
  const actions = [];
  const nextFolders = JSON.parse(JSON.stringify(prevFolders || {}));
  const allProjects = [...projects.values()].filter(Boolean);
  const usedBySlug = new Map();
  for (const project of allProjects) {
    if (!project.slug) continue;
    if (!usedBySlug.has(project.slug)) usedBySlug.set(project.slug, new Set());
    if (project.identifier) usedBySlug.get(project.slug).add(String(project.identifier).toUpperCase());
  }
  const slugWorkspaces = new Map();
  for (const [workspaceId, slug] of workspaceSlugs.entries()) slugWorkspaces.set(slug, workspaceId);
  const matchedProjects = new Set();
  for (const folder of folders) {
    if (!folder || !folder.id || !folder.name) continue;
    const slug = workspaceSlugs.get(folder.workspaceId) || '';
    if (!slug) {
      notes.push(`папка «${folder.name}»: рабочая область ${folder.workspaceId || '?'} не найдена — пропуск`);
      continue;
    }
    const slugProjects = allProjects.filter((project) => project.slug === slug);
    const prev = (prevFolders && prevFolders[folder.id]) || {};
    let project = slugProjects.find((item) => item.id === prev.projectId);
    if (!project) {
      project = slugProjects.find((item) => String(item.name || '').trim().toLowerCase() === String(folder.name).trim().toLowerCase());
    }
    if (project) matchedProjects.add(project.id);
    let projectAction = 'exists';
    let identifier = project ? project.identifier : '';
    let effectiveName = folder.name;
    let folderRename = null;
    if (!project) {
      projectAction = 'create';
      const used = usedBySlug.get(slug) || new Set();
      identifier = folderIdentifier(folder.name, used);
      used.add(identifier);
      usedBySlug.set(slug, used);
    } else if (project.name !== folder.name) {
      // Кто менял имя: если изменился проект Plane, переименовываем папку DSH;
      // если папка (или оба) — переименовываем проект.
      if (prev.name && folder.name === prev.name && project.name !== prev.name) {
        effectiveName = project.name;
        folderRename = { folderId: folder.id, name: project.name, from: folder.name };
      } else {
        projectAction = 'rename';
      }
    }
    const migrations = new Map();
    for (const [sessionId, folderId] of Object.entries(assignments || {})) {
      if (folderId !== folder.id) continue;
      const taskId = sessionTaskIds[sessionId];
      if (!taskId) continue;
      const task = tasks.get(taskId);
      if (!task || !task.issueId) continue;
      if (project && task.projectId === project.id) continue;
      if (!migrations.has(taskId)) {
        migrations.set(taskId, {
          taskId, fromTaskId: taskId, fromProjectId: task.projectId, fromIssueId: task.issueId,
          fromProject: task.project, fromSlug: task.slug, sessionIds: [],
        });
      }
      migrations.get(taskId).sessionIds.push(sessionId);
    }
    actions.push({
      kind: 'folder', folderId: folder.id, name: effectiveName, workspaceId: folder.workspaceId,
      slug, projectId: project ? project.id : null, project: project ? project.identifier : identifier,
      projectIdentifier: identifier, projectAction, renameFrom: project ? project.name : null,
      folderRename, migrate: [...migrations.values()],
    });
    nextFolders[folder.id] = {
      projectId: project ? project.id : null, identifier, slug, name: effectiveName,
    };
  }
  // Обратная сторона: проект в Plane без пары в DSH → создать папку DSH
  // (служебный проект SES — контейнер сессий без папки, его не зеркалим).
  for (const project of allProjects) {
    if (!project.slug || !project.name) continue;
    if (String(project.identifier || '').toUpperCase() === 'SES') continue;
    if (matchedProjects.has(project.id)) continue;
    if (Object.values(prevFolders || {}).some((f) => f && f.projectId === project.id)) continue;
    const workspaceId = slugWorkspaces.get(project.slug);
    if (!workspaceId) continue;
    const folderId = `f-plane-${project.id}`;
    actions.push({
      kind: 'folder', folderId, folderIdNew: folderId, name: project.name, workspaceId,
      slug: project.slug, projectId: project.id, project: project.identifier, projectIdentifier: project.identifier,
      projectAction: 'exists', folderCreate: true, renameFrom: null, folderRename: null, migrate: [],
    });
    nextFolders[folderId] = { projectId: project.id, identifier: project.identifier, slug: project.slug, name: project.name };
  }
  return { actions, nextFolders, notes };
}

/** Задачи в проектах-папках без сессии DSH → создать сессию и назначить папке. */
export function planTaskSessions({ tasks = new Map(), boundTaskIds = new Set(), projectFolders = new Map(), prevTaskSessions = {}, notes = [] } = {}) {
  const actions = [];
  for (const [taskId, task] of tasks) {
    if (!task || !task.issueId) continue;
    if (boundTaskIds.has(taskId)) continue;
    if (prevTaskSessions && prevTaskSessions[taskId]) continue;
    const folderId = projectFolders.get(task.projectId);
    if (!folderId) continue;
    if (task.stateGroup === 'completed' || task.stateGroup === 'cancelled') continue;
    actions.push({
      kind: 'create-session', taskId, projectId: task.projectId, project: task.project,
      slug: task.slug, name: task.name || taskId, folderId, issueId: task.issueId,
    });
  }
  return { actions, notes };
}

/** Убрать записи о сессиях, которых давно нет: состояние не растёт бесконечно. */
export function pruneState(state, { sessions = [], now = Date.now(), maxAgeMs = DEFAULT_LOOKBACK_MS } = {}) {
  const next = JSON.parse(JSON.stringify((state && state.sessions) || {}));
  const live = new Set(sessions.map((s) => s && s.id).filter(Boolean));
  for (const [id, entry] of Object.entries(next)) {
    if (live.has(id)) continue;
    // createdAt держит запись о только что созданной задаче: иначе полное имя
    // (задача + переименование) терялось бы между прогонами.
    const stamp = (entry && (entry.closedAt || entry.archivedAt || entry.createdAt)) || 0;
    if (!stamp || now - stamp > maxAgeMs) delete next[id];
  }
  const result = { version: 1, sessions: next };
  if (state && state.folders && typeof state.folders === 'object') result.folders = state.folders;
  if (state && state.taskSessions && typeof state.taskSessions === 'object') result.taskSessions = state.taskSessions;
  return result;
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
  const result = { version: 1, sessions: out };
  if (prev && prev.folders && typeof prev.folders === 'object') result.folders = prev.folders;
  if (prev && prev.taskSessions && typeof prev.taskSessions === 'object') result.taskSessions = prev.taskSessions;
  return result;
}
