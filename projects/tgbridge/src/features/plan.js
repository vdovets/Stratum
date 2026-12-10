/**
 * @file src/features/plan.js
 * @role План, модель и цель сессии в текстах темы: /plan, короткие строки авто-поста.
 * @exports statusMark, todoCounts, todoSummary, todoListLines, todoKey, currentTodo, shortText,
 *          planModeLine, planModeChangeLine, modelLine, goalLine, planCommandText
 * @uses —
 * @invariants Чистые функции: без сети, без состояния, без Telegram; одна строка — один факт.
 *
 * Проекции DSH, из которых это собирается (`session/projections`):
 *   todos          — [{ content, status }] | null, меняется событием `todo/write`;
 *   plan           — { active, pending }, меняется событием `plan/mode`;
 *   modelSelection — { lastUsed, next }, меняется событием `model/selection`;
 *   goal           — { goal: { id, objective, phase, … }, … } | null, `goal/change`.
 */

'use strict';
'use strict';

const { oneLine } = require('../lib/text');
const STATUS_MARK = { completed: '✅', in_progress: '▶️', pending: '⬜' };
const PHASE_TEXT = { active: 'в работе', paused: 'на паузе', blocked: 'заблокирована', complete: 'достигнута' };
// Сколько пунктов показывать в авто-посте: остальное — счётчиком.
const LIST_LIMIT = 20;
// Сколько в /plan: сам ответ человеку, длинный список режется на сообщения `send`.
const PLAN_LIST_LIMIT = 50;

/** Русское склонение после числа: 1 пункт, 2–4 пункта, 5+ пунктов. */
function plural(n, one, few, many) {
  const tail = Math.abs(Number(n) || 0) % 100;
  if (tail >= 11 && tail <= 14) return many;
  const last = tail % 10;
  if (last === 1) return one;
  if (last >= 2 && last <= 4) return few;
  return many;
}

/** Значок статуса пункта плана. */
function statusMark(status) {
  return STATUS_MARK[status] || STATUS_MARK.pending;
}

/** Однострочный текст для темы: пробелы схлопнуты, длинное обрезано. */
function shortText(text, max = 90) {
  return oneLine(text, max);
}

/** Сколько пунктов в каждом статусе. */
function todoCounts(todos) {
  const counts = { completed: 0, in_progress: 0, pending: 0, total: 0 };
  for (const todo of Array.isArray(todos) ? todos : []) {
    if (!todo) continue;
    counts.total += 1;
    if (Object.prototype.hasOwnProperty.call(counts, todo.status)) counts[todo.status] += 1;
    else counts.pending += 1;
  }
  return counts;
}

/** Отпечаток содержимого плана: по нему видно, изменился ли он. */
function todoKey(todos) {
  if (!Array.isArray(todos) || !todos.length) return '';
  return todos.map((todo) => `${todo && todo.status}:${(todo && todo.content) || ''}`).join('\n');
}

/** Пункт в работе (первый), если он есть. */
function currentTodo(todos) {
  return (Array.isArray(todos) ? todos : []).find((todo) => todo && todo.status === 'in_progress') || null;
}

/**
 * Короткая строка плана для авто-поста в тему: счётчики и текущий пункт.
 * @param {Array|null} todos
 * @returns {string} '' — плана нет
 */
function todoSummary(todos) {
  const counts = todoCounts(todos);
  if (!counts.total) return '';
  const marks = [counts.completed ? `✅ ${counts.completed}` : '', counts.in_progress ? `▶️ ${counts.in_progress}` : '',
    counts.pending ? `⬜ ${counts.pending}` : ''].filter(Boolean).join(' · ');
  const now = currentTodo(todos);
  const head = `📋 План: ${counts.total} ${plural(counts.total, 'пункт', 'пункта', 'пунктов')} · ${marks}`;
  return now ? `${head}\n▶️ Сейчас: ${shortText(now.content)}` : `${head}\n▶️ Сейчас ничего не в работе.`;
}

/**
 * Пункты плана списком (для /plan).
 * @param {Array|null} todos
 * @returns {string[]} строки вида «✅ 1. …»
 */
function todoListLines(todos, limit = LIST_LIMIT) {
  const list = (Array.isArray(todos) ? todos : []).filter(Boolean);
  const lines = list.slice(0, limit).map((todo, i) => `${statusMark(todo.status)} ${i + 1}. ${shortText(todo.content, 120)}`);
  if (list.length > limit) lines.push(`… и ещё ${list.length - limit}`);
  return lines;
}

/** Строка о режиме плана; null — режим не включён и не переключается. */
function planModeLine(plan) {
  if (!plan || typeof plan !== 'object') return null;
  if (plan.active) return '🧭 Режим плана: включён (агент сначала согласует план).';
  if (plan.pending) return '🧭 Режим плана: переключение ждёт решения.';
  return null;
}

/** Строка о смене режима плана: включили или выключили. */
function planModeChangeLine(active) {
  return active
    ? '🧭 Режим плана: включён (агент сначала согласует план).'
    : '🧭 Режим плана: выключен — работаю как обычно.';
}

/**
 * Строка о модели сессии; null — выбора ещё нет.
 * Принимает и проекцию `{ lastUsed, next }`, и событие `model/selection` (`{ provider, model }`).
 */
function modelLine(selection) {
  if (!selection || typeof selection !== 'object') return null;
  const sel = selection.next || selection.lastUsed
    || (selection.provider && selection.model ? selection : null);
  if (!sel || !sel.provider || !sel.model) return null;
  const effort = sel.reasoningEffort ? ` · усилие ${sel.reasoningEffort}` : '';
  return `🧠 Модель: ${sel.provider}/${sel.model}${effort}`;
}
/**
 * Строка о цели по событию `goal/change`.
 * @param {{operation?:string, goal?:object, cleared?:object}} change
 * @returns {string|null}
 */
function goalLine(change) {
  if (!change || typeof change !== 'object') return null;
  const goal = change.goal || null;
  const objective = goal ? shortText(goal.objective, 160) : '';
  const phase = goal && PHASE_TEXT[goal.phase] ? PHASE_TEXT[goal.phase] : '';
  switch (change.operation) {
    case 'create': return `🎯 Цель поставлена: ${objective}`;
    case 'edit': return `🎯 Цель обновлена: ${objective}`;
    case 'pause': return '⏸ Цель на паузе.';
    case 'resume': return '▶️ Цель продолжена.';
    case 'complete': return `✅ Цель достигнута: ${objective}`;
    case 'block': return `⛔ Цель заблокирована${goal && goal.blockedReason && goal.blockedReason.message ? ': ' + shortText(goal.blockedReason.message, 120) : '.'}`;
    case 'clear': return '🎯 Цель снята.';
    default: return objective ? `🎯 Цель (${change.operation || 'изменение'})${phase ? ', ' + phase : ''}: ${objective}` : null;
  }
}

/**
 * Текст команды /plan: снимок проекций сессии.
 * @param {{todos?:Array|null, plan?:object|null, goal?:object|null, model?:object|null, title?:string}} snapshot
 * @returns {string}
 */
function planCommandText(snapshot = {}) {
  const { todos, plan, goal, model } = snapshot;
  const lines = ['📋 План сессии'];
  const list = todoListLines(todos, PLAN_LIST_LIMIT);
  if (list.length) {
    const counts = todoCounts(todos);
    lines.push(`Пунктов: ${counts.total}, сделано ${counts.completed}, осталось ${counts.total - counts.completed}.`, '');
    lines.push(...list);
  } else if (snapshot.todosKnown === false) {
    // Отдельный случай: запасной путь через session/list не содержит todos —
    // врать «плана нет» нельзя, это другое утверждение.
    lines.push('Пункты плана недоступны: хост не отдал проекцию `todos`. Обновите DSH или откройте сессию в вебе.');
  } else {
    lines.push('Плана нет: агент ещё не писал тудy (`todo_write`).');
  }
  const mode = planModeLine(plan);
  if (mode) lines.push('', mode);
  const goalValue = goal && (goal.goal || goal);
  if (goalValue && goalValue.objective) {
    const phase = PHASE_TEXT[goalValue.phase] || goalValue.phase || '';
    lines.push('', `🎯 Цель: ${shortText(goalValue.objective, 200)}${phase ? ' (' + phase + ')' : ''}`);
  } else {
    lines.push('', '🎯 Цель не задана — поставьте в вебе или попросите агента.');
  }
  const modelText = modelLine(model);
  if (modelText) lines.push(modelText);
  lines.push('', 'В вебе: панель плана и цель — в правой панели сессии.');
  return lines.join('\n');
}

module.exports = {
  statusMark, todoCounts, todoSummary, todoListLines, todoKey, currentTodo,
  planModeLine, planModeChangeLine, modelLine, goalLine, planCommandText, shortText,
};
