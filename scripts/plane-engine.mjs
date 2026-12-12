#!/usr/bin/env node
/**
 * @file scripts/plane-engine.mjs
 * @role Движок «сессия DSH ↔ задача Plane»: автостатус по старту и финишу сессии,
 *       архив → «Готово» с окном склейки 5 минут, зеркало плана и цели в задачу.
 * @exports — (CLI)
 * @uses scripts/lib/plane-engine-core.mjs, scripts/lib/plane-api.mjs, scripts/lib/dsh-api.mjs
 * @invariants Только объявленные проекты (`WORKSPACES`); задача берётся по номеру
 *             в имени сессии; описание человека не стирается — зеркало между
 *             маркерами; состояние вне git; ключи не печатаются.
 *
 * Правила — `docs/planedhs.md` §3.4 и §3.7, контракт — `docs/plane-engine.md`.
 *
 * Использование:
 *   node scripts/plane-engine.mjs --dry-run              # что сделал бы (по умолчанию)
 *   node scripts/plane-engine.mjs --apply                # применить и записать состояние
 *   node scripts/plane-engine.mjs --apply --no-mirror     # не трогать описания задач
 *   node scripts/plane-engine.mjs --json --dry-run        # машинный отчёт
 *   node scripts/plane-engine.mjs --grace-min 5 --lookback-days 3
 *
 * Коды выхода: 0 — прогон состоялся, 1 — ошибка, 2 — некорректные аргументы.
 */
import { mkdirSync, readFileSync, writeFileSync, renameSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { planeConfig, planeListAll, planeFetch, mainRoot } from './lib/plane-api.mjs';
import { dshClient, dshSnapshot, dshProjections } from './lib/dsh-api.mjs';
import {
  planActions, mirrorHtml, applyMirrorSection, sectionOf, pruneState, resolveTaskId, narrowState, MIRROR_START,
} from './lib/plane-engine-core.mjs';
import { loadAliases } from './plane-reconcile.mjs';

/** Пространства, которые движок имеет право читать и менять (`docs/planedhs.md` §2). */
export const WORKSPACES = [
  { slug: 'workspace', name: 'workspace' },
  { slug: 'crypto-project', name: 'Crypto project' },
];

const argv = process.argv.slice(2);
const has = (flag) => argv.includes(flag);
const opt = (name, def = '') => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 && argv[i + 1] !== undefined ? argv[i + 1] : def;
};

const ALLOWED = new Set(['--dry-run', '--apply', '--json', '--no-mirror', '--help',
  '--grace-min', '--lookback-days', '--state', '--task']);
for (const a of argv) {
  if (a.startsWith('--') && !ALLOWED.has(a)) {
    console.error(`plane-engine: неизвестный аргумент: ${a}; допустимо: ${[...ALLOWED].join(' ')}`);
    process.exit(2);
  }
}

const APPLY = has('--apply') && !has('--dry-run');
const MIRROR = !has('--no-mirror');
const graceMs = Number(opt('grace-min', '5')) * 60 * 1000;
const lookbackMs = Number(opt('lookback-days', '3')) * 24 * 60 * 60 * 1000;
/** Ограничение одним номером задачи: нужен для проверки и ручного догона. */
const onlyTask = opt('task', '').toUpperCase();
const stateFile = opt('state', join(mainRoot(), 'inbox', 'planner', 'engine-state.json'));

/** Слаг пространства по названию DSH: «Crypto project» → `crypto-project`. */
function slugOf(title) {
  return String(title || '').trim().toLowerCase().replace(/\s+/g, '-');
}

/** Состояние прошлых прогонов; битый файл — не повод падать, а повод начать заново. */
function loadState() {
  try {
    return JSON.parse(readFileSync(stateFile, 'utf8'));
  } catch (e) {
    if (e.code !== 'ENOENT') console.error(`plane-engine: состояние не читается (${e.code || e.message}) — начинаю заново`);
    return { version: 1, sessions: {} };
  }
}

/** Атомарная запись состояния: половина файла хуже отсутствия файла. */
function saveState(state) {
  const dir = dirname(stateFile);
  mkdirSync(dir, { recursive: true });
  const tmp = `${stateFile}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(state, null, 2)}\n`);
  renameSync(tmp, stateFile);
}

/** Задачи пространства: номер (`SES-15`) → статус, группа, проект, описание. */
async function loadTasks(base, slug, notes) {
  const cfg = { ...base, slug };
  const index = new Map();
  let projects;
  try {
    projects = await planeListAll(cfg, '/projects/');
  } catch (e) {
    notes.push(`пространство ${slug} недоступно: ${String(e.message).slice(0, 100)}`);
    return index;
  }
  for (const project of projects) {
    let issues;
    let states;
    try {
      [issues, states] = await Promise.all([
        planeListAll(cfg, `/projects/${project.id}/issues/`),
        planeListAll(cfg, `/projects/${project.id}/states/`),
      ]);
    } catch (e) {
      notes.push(`проект ${project.identifier} не прочитан: ${String(e.message).slice(0, 100)}`);
      continue;
    }
    const byId = new Map(states.map((s) => [s.id, s]));
    for (const issue of issues) {
      const state = byId.get(issue.state);
      index.set(`${project.identifier}-${issue.sequence_id}`, {
        id: `${project.identifier}-${issue.sequence_id}`,
        name: issue.name || '',
        state: (state && state.name) || '',
        stateGroup: (state && state.group) || '',
        projectId: project.id,
        project: project.identifier,
        issueId: issue.id,
        description: issue.description_html || '',
        slug,
      });
    }
  }
  return index;
}

/** Применить одно действие: PATCH статуса в Plane. */
async function applyAction(base, action, tasks) {
  const task = tasks.get(action.taskId);
  if (!task) return;
  const cfg = { ...base, slug: task.slug };
  const states = await planeListAll(cfg, `/projects/${task.projectId}/states/`);
  const wanted = states.find((s) => String(s.name || '').toLowerCase() === String(action.to).toLowerCase());
  if (!wanted) throw new Error(`статус «${action.to}» не найден в проекте ${task.project}`);
  await planeFetch(cfg, `/projects/${task.projectId}/issues/${task.issueId}/`, {
    method: 'PATCH',
    body: { state: wanted.id },
  });
}

/** Зеркало плана и цели: описание задачи обновляется, только если секция изменилась. */
async function mirrorSession(api, base, session, task) {
  const snapshot = await dshProjections(api, session.id);
  const section = mirrorHtml({
    goal: session.goal || '',
    goalPhase: session.goalPhase || '',
    todos: snapshot.todos,
    plan: snapshot.plan,
    day: new Date().toISOString().slice(0, 10),
    sessionId: session.id,
  });
  if (sectionOf(task.description) === section) return { changed: false, taskId: task.id };
  if (String(task.description || '').includes(MIRROR_START) && sectionOf(task.description) === null) {
    return { changed: false, taskId: task.id, broken: true };
  }
  const description = applyMirrorSection(task.description, section);
  if (APPLY) {
    const cfg = { ...base, slug: task.slug };
    await planeFetch(cfg, `/projects/${task.projectId}/issues/${task.issueId}/`, {
      method: 'PATCH',
      body: { description_html: description },
    });
  }
  return { changed: true, taskId: task.id };
}

/** Короткая запись действия для отчёта. */
function describe(action) {
  const label = { start: '→ «В работе»', done: '→ «Готово»', reopen: '→ заново «В работе»' }[action.kind];
  if (action.kind === 'pending') {
    const left = Math.max(0, Math.ceil(action.remainsMs / 60000));
    return `· ждём окно: ${action.taskId} ещё ${left} мин (архив)`;
  }
  return `✔ ${action.taskId} ${action.from ? `«${action.from}» ` : ''}${label}`;
}

async function main() {
  if (has('--help')) {
    console.log(readFileSync(new URL(import.meta.url), 'utf8').split('*/')[0].split('/**')[1].trim());
    return;
  }
  const notes = [];
  const base = planeConfig();
  const { api } = await dshClient();
  const snap = await dshSnapshot(api);

  // Главные сессии: архивные тоже нужны — по ним закрываются задачи, но
  // «живыми» считаются только неархивные.
  const mainSessions = snap.sessions.filter((s) => !s.subagent);
  const live = mainSessions.filter((s) => !snap.archived.has(s.id));
  const tasks = new Map();
  for (const ws of WORKSPACES) {
    const index = await loadTasks(base, ws.slug, notes);
    for (const [id, task] of index) tasks.set(id, task);
  }
  const aliases = loadAliases();

  const { actions, notes: planNotes, nextState } = planActions({
    sessions: mainSessions,
    archived: snap.archived,
    tasks,
    state: loadState(),
    now: Date.now(),
    graceMs,
    lookbackMs,
    aliases,
  });
  notes.push(...planNotes);

  // Ограничение одним номером (`--task SES-15`): ручная проверка и догон одной задачи.
  const scoped = onlyTask ? actions.filter((a) => a.taskId === onlyTask) : actions;
  if (onlyTask && !scoped.length) notes.push(`действий по ${onlyTask} нет`);

  const applied = [];
  if (APPLY) {
    for (const action of scoped) {
      if (action.kind === 'pending') continue;
      if (action.kind !== 'start' && action.kind !== 'done' && action.kind !== 'reopen') continue;
      try {
        await applyAction(base, action, tasks);
        applied.push(action);
      } catch (e) {
        notes.push(`не применилось: ${action.taskId} ${action.kind} — ${String(e.message).slice(0, 120)}`);
      }
    }
  }

  // Зеркало — только для живых сессий с известной задачей.
  const mirrors = [];
  if (MIRROR) {
    // Две живые сессии на одну задачу — редкость; берём меньший id, чтобы хвост
    // секции (id сессии) не чередовался и не рождал PATCH каждый прогон.
    const byTask = new Map();
    for (const session of live) {
      const { id: taskId } = resolveTaskId(session, aliases);
      if (!taskId || !tasks.has(taskId)) continue;
      if (onlyTask && taskId !== onlyTask) continue;
      const kept = byTask.get(taskId);
      if (!kept || session.id < kept.id) byTask.set(taskId, session);
    }
    for (const [taskId, session] of byTask) {
      try {
        const result = await mirrorSession(api, base, session, tasks.get(taskId));
        if (result.broken) notes.push(`зеркало ${taskId}: секция «Зеркало DSH» повреждена — описание не трогаю`);
        mirrors.push(result);
      } catch (e) {
        notes.push(`зеркало ${taskId}: ${String(e.message).slice(0, 120)}`);
      }
    }
  }

  if (APPLY) {
    // --task сужает не только Plane, но и состояние: чужие записи не перезаписываются.
    const baseState = onlyTask ? narrowState(loadState(), nextState, onlyTask) : nextState;
    const pruned = pruneState(baseState, { sessions: live, now: Date.now() });
    saveState({ ...pruned, updatedAt: new Date().toISOString() });
  }

  const writable = actions.filter((a) => a.kind !== 'pending');
  const result = {
    day: new Date().toISOString().slice(0, 16).replace('T', ' '),
    apply: APPLY,
    sessions: live.length,
    tasks: tasks.size,
    actions: actions.map((a) => ({ kind: a.kind, sessionId: a.sessionId, taskId: a.taskId, from: a.from || null, to: a.to || null, remainsMs: a.remainsMs || 0 })),
    applied: applied.length,
    mirrorChanged: mirrors.filter((m) => m.changed).length,
    mirrorChecked: mirrors.length,
    notes,
    stateFile,
  };

  if (has('--json')) {
    console.log(JSON.stringify(result, null, 2));
    return;
  }

  console.log(`Движок Plane ↔ DSH · ${result.day}`);
  console.log(`Живых главных сессий: ${live.length}; задач в индексе: ${tasks.size}`);
  if (!actions.length) console.log('действий нет');
  for (const action of actions) console.log(`  ${describe(action)}`);
  if (MIRROR) console.log(`Зеркало: проверено ${mirrors.length}, обновлено ${mirrors.filter((m) => m.changed).length}${APPLY ? '' : ' (не записано)'}`);
  for (const note of notes) console.log(`  · ${note}`);
  if (!APPLY) console.log('dry-run: Plane не менялся; применить — флагом --apply');
  else console.log(`применено: ${applied.length} из ${writable.length}; состояние: ${stateFile}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e) => {
    console.error('plane-engine:', e.message);
    process.exit(1);
  });
}
