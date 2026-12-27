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
 *   node scripts/plane-engine.mjs --apply --no-create     # не заводить задачи сессиям без номера
 *   node scripts/plane-engine.mjs --apply --no-labels     # не ставить метки тем
 *   node scripts/plane-engine.mjs --apply --max-create 1  # не больше одной новой задачи за прогон
 *   node scripts/plane-engine.mjs --json --dry-run        # машинный отчёт
 *   node scripts/plane-engine.mjs --grace-min 5 --lookback-days 3
 *
 * Коды выхода: 0 — прогон состоялся, 1 — ошибка, 2 — некорректные аргументы.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync, renameSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { planeConfig, planeListAll, planeFetch, mainRoot } from './lib/plane-api.mjs';
import { dshClient, dshSnapshot, dshProjections } from './lib/dsh-api.mjs';
import {
  planActions, planFolderSync, planTaskSessions, mirrorHtml, applyMirrorSection, sectionOf, pruneState, resolveTaskId, narrowState,
  composeSessionTitle, themeForSession, shortNameOfTitle, MAX_CREATE_DEFAULT, CREATE_WINDOW_MS, WORK_STATE, MIRROR_START,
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

const ALLOWED = new Set(['--dry-run', '--apply', '--json', '--no-mirror', '--no-labels', '--no-create',
  '--help', '--grace-min', '--lookback-days', '--state', '--task', '--max-create', '--create-window-hours',
  '--alert-on-error', '--alert-topic', '--alert-state', '--no-folders']);
for (const a of argv) {
  if (a.startsWith('--') && !ALLOWED.has(a)) {
    console.error(`plane-engine: неизвестный аргумент: ${a}; допустимо: ${[...ALLOWED].join(' ')}`);
    process.exit(2);
  }
}

const APPLY = has('--apply') && !has('--dry-run');
const MIRROR = !has('--no-mirror');
/** Метки тем и создание задач — отдельными выключателями (ручной догон, диагностика). */
const LABELS = !has('--no-labels');
const CREATE = !has('--no-create');
const FOLDERS = !has('--no-folders');
const maxCreateRaw = Number(opt('max-create', String(MAX_CREATE_DEFAULT)));
const maxCreate = Number.isFinite(maxCreateRaw) && maxCreateRaw >= 0 ? Math.floor(maxCreateRaw) : MAX_CREATE_DEFAULT;
/** Окно «сессия работала только что»: задачи старым архивным сессиям пачкой не заводим. */
const createWindowMs = Number(opt('create-window-hours', String(CREATE_WINDOW_MS / 3600000))) * 3600000 || CREATE_WINDOW_MS;
const graceMs = Number(opt('grace-min', '5')) * 60 * 1000;
const lookbackMs = Number(opt('lookback-days', '3')) * 24 * 60 * 60 * 1000;
/** Ограничение одним номером задачи: нужен для проверки и ручного догона. */
const onlyTask = opt('task', '').toUpperCase();
const stateFile = opt('state', join(mainRoot(), 'inbox', 'planner', 'engine-state.json'));
/** Реестр виртуальных папок DSH (пишет плагин @stratum/session-folders в контейнере). */
const foldersFile = process.env.SESSION_FOLDERS_FILE
  || join(process.env.DSH_HOME || join(process.env.HOME || '/root', '.dsh'), 'storages', 'session-folders.json');
/** Ошибка прогона → тема «Планер · алерты» (7450), иначе таймер молчит при поломке. */
const ALERT_ON_ERROR = has('--alert-on-error');
const alertTopic = opt('alert-topic', '511');
const alertStateFile = opt('alert-state', join(mainRoot(), 'inbox', 'planner', 'engine-alert.json'));
const BRIDGE_ENV = process.env.BRIDGE_ENV_FILE || '/run/secrets/tgbridge.env';
const NOTIFY_FILE = process.env.PLANE_NOTIFY_FILE || join(mainRoot(), 'infra', 'plane', 'hook', 'notify.json');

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
async function loadTasks(base, slug, notes, ctx) {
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
    let labels;
    try {
      [issues, states, labels] = await Promise.all([
        planeListAll(cfg, `/projects/${project.id}/issues/`),
        planeListAll(cfg, `/projects/${project.id}/states/`),
        planeListAll(cfg, `/projects/${project.id}/labels/`),
      ]);
    } catch (e) {
      notes.push(`проект ${project.identifier} не прочитан: ${String(e.message).slice(0, 100)}`);
      continue;
    }
    const byId = new Map(states.map((s) => [s.id, s]));
    const labelName = new Map(labels.map((l) => [l.id, l.name]));
    // Для создания задач и меток: где проект, какие в нём метки и статусы.
    ctx.projects.set(`${slug}:${project.identifier}`, { id: project.id, identifier: project.identifier, slug, name: project.name || '' });
    ctx.labels.set(project.id, new Map(labels.map((l) => [l.name, l.id])));
    ctx.states.set(project.id, states);
    for (const issue of issues) {
      const state = byId.get(issue.state);
      const labelIds = Array.isArray(issue.labels) ? issue.labels : [];
      index.set(`${project.identifier}-${issue.sequence_id}`, {
        id: `${project.identifier}-${issue.sequence_id}`,
        name: issue.name || '',
        state: (state && state.name) || '',
        stateGroup: (state && state.group) || '',
        projectId: project.id,
        project: project.identifier,
        issueId: issue.id,
        description: issue.description_html || '',
        labels: labelIds.map((id) => labelName.get(id)).filter(Boolean),
        labelIds: [...labelIds],
        slug,
      });
    }
  }
  return index;
}

/** Подобрать статус проекта по имени или смысловой группе (RU/EN названия). */
function pickState(states, to) {
  const list = Array.isArray(states) ? states : [];
  const lower = String(to || '').trim().toLowerCase();
  const exact = list.find((item) => String(item.name || '').trim().toLowerCase() === lower);
  if (exact) return exact;
  const group = lower === WORK_STATE.toLowerCase() || /progress|работа/i.test(lower)
    ? 'started'
    : /готов|done|complete/i.test(lower) ? 'completed'
      : /backlog|бэклог/i.test(lower) ? 'backlog' : '';
  if (group) {
    const byGroup = list.find((item) => String(item.group || '').toLowerCase() === group);
    if (byGroup) return byGroup;
  }
  return null;
}

/** Применить одно действие: PATCH статуса в Plane. */
async function applyAction(base, action, tasks) {
  const task = tasks.get(action.taskId);
  if (!task) return;
  const cfg = { ...base, slug: task.slug };
  const states = await planeListAll(cfg, `/projects/${task.projectId}/states/`);
  const wanted = pickState(states, action.to);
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
  if (action.kind === 'create') {
    const what = action.archived
      ? 'архивная: закроется тем же окном 5 мин'
      : action.rename === false ? 'живая: имя без темы — не переименовываю' : 'живая: задача и переименование сессии';
    return `✚ «${action.name}» → новая задача (${what})${action.label ? ` · метка «${action.label}»` : ''}`;
  }
  if (action.kind === 'rename') return `✎ ${action.taskId}: имя сессии → «${action.title}»`;
  if (action.kind === 'rename-task') return `✎ ${action.taskId}: имя задачи → «${action.name}»`;
  if (action.kind === 'rename-session') return `✎ ${action.sessionId}: имя сессии → «${action.title}»`;
  if (action.kind === 'archive-session') return `🗄 ${action.sessionId}: сессия в архив (задача ${action.taskId} закрыта)`;
  if (action.kind === 'unarchive-session') return `↩ ${action.sessionId}: сессия из архива (задача ${action.taskId} открыта)`;
  if (action.kind === 'label') return `🏷 ${action.taskId} + метка «${action.label}»`;
  if (action.kind === 'pending') {
    const left = Math.max(0, Math.ceil(action.remainsMs / 60000));
    return `· ждём окно: ${action.taskId} ещё ${left} мин (архив)`;
  }
  const label = { start: '→ «В работе»', done: '→ «Готово»', reopen: '→ заново «В работе»' }[action.kind];
  return `✔ ${action.taskId} ${action.from ? `«${action.from}» ` : ''}${label}`;
}

/** Создать задачу сессии без номера и (для живой) переименовать сессию. */
async function createTask(api, base, action, ctx) {
  const project = ctx.projects.get('workspace:SES');
  if (!project) throw new Error('проект SES не найден в пространстве workspace');
  const cfg = { ...base, slug: project.slug };
  const states = ctx.states.get(project.id) || [];
  const state = pickState(states, WORK_STATE);
  const labels = ctx.labels.get(project.id) || new Map();
  const body = { name: action.name };
  if (state) body.state = state.id;
  if (action.label && labels.has(action.label)) body.labels = [labels.get(action.label)];
  const created = await planeFetch(cfg, `/projects/${project.id}/issues/`, { method: 'POST', body });
  const code = `${project.identifier}-${created.sequence_id}`;
  const result = { code, issueId: created.id, renamed: false, projectId: project.id, slug: project.slug, name: action.name };
  if (!action.archived && action.rename !== false) {
    try {
      const title = composeSessionTitle({ theme: action.theme, code, name: action.name });
      await api.call('session/rename', { request: { sessionId: action.sessionId, title } });
      result.renamed = true;
      result.title = title;
    } catch (e) {
      // Задача уже есть: сессию переименует следующий прогон (действие «rename»).
      result.renameError = String(e.message).slice(0, 120);
    }
  }
  return result;
}

/** Переименовать сессию по записи прошлых прогонов. */
async function renameSession(api, action) {
  await api.call('session/rename', { request: { sessionId: action.sessionId, title: action.title } });
}

/** Добавить метку темы — только добавление, чужие метки не снимаются. */
async function applyLabel(base, action, tasks, ctx) {
  const task = tasks.get(action.taskId);
  if (!task) throw new Error(`задачи ${action.taskId} нет в индексе`);
  const labels = ctx.labels.get(task.projectId) || new Map();
  const labelId = labels.get(action.label);
  if (!labelId) throw new Error(`метки «${action.label}» нет в проекте ${task.project}`);
  const next = [...new Set([...(task.labelIds || []), labelId])];
  await planeFetch({ ...base, slug: task.slug }, `/projects/${task.projectId}/issues/${task.issueId}/`, {
    method: 'PATCH',
    body: { labels: next },
  });
  task.labels = [...(task.labels || []), action.label];
  task.labelIds = next;
}


/** Один и тот же сбой не чаще раза в час: таймер не должен заливать тему. */
function alertAllowed(signature, now = Date.now(), ttlMs = 60 * 60 * 1000) {
  try {
    const prev = JSON.parse(readFileSync(alertStateFile, 'utf8'));
    if (prev && prev.signature === signature && now - Number(prev.at || 0) < ttlMs) return false;
  } catch { /* нет файла — можно отправлять */ }
  try {
    mkdirSync(dirname(alertStateFile), { recursive: true });
    writeFileSync(alertStateFile, JSON.stringify({ signature, at: now }));
  } catch { /* не смогли запомнить — отправим, но не упадём */ }
  return true;
}

/** Строка об ошибке в тему: chat из notify.json, токен бота из bridge.env. */
async function sendAlert(text, topic = alertTopic) {
  if (!existsSync(NOTIFY_FILE)) throw new Error(`нет ${NOTIFY_FILE}`);
  if (!existsSync(BRIDGE_ENV)) throw new Error(`нет ${BRIDGE_ENV}`);
  const notify = JSON.parse(readFileSync(NOTIFY_FILE, 'utf8'));
  const token = (readFileSync(BRIDGE_ENV, 'utf8').match(/^BOT_TOKEN=(.+)$/m) || [])[1];
  if (!notify.chat || !token) throw new Error('нет chat или BOT_TOKEN');
  const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ chat_id: notify.chat, message_thread_id: Number(topic), text: text.slice(0, 900), disable_web_page_preview: true }),
    signal: AbortSignal.timeout(15000),
  });
  const json = await res.json().catch(() => ({}));
  if (!json.ok) throw new Error(`Telegram: ${json.description || res.status}`);
}

/** Прочитать реестр виртуальных папок DSH: отсутствие — пусто, битый — заметка. */
function loadFolderState(notes) {
  try {
    const raw = JSON.parse(readFileSync(foldersFile, 'utf8'));
    const folders = Array.isArray(raw.folders)
      ? raw.folders.filter((f) => f && typeof f.id === 'string' && typeof f.name === 'string' && typeof f.workspaceId === 'string')
      : [];
    const assignments = raw.assignments && typeof raw.assignments === 'object' && !Array.isArray(raw.assignments) ? raw.assignments : {};
    return { folders, assignments };
  } catch (e) {
    if (e.code !== 'ENOENT') notes.push(`папки DSH не прочитаны (${foldersFile}): ${String(e.message).slice(0, 100)}`);
    return { folders: [], assignments: {} };
  }
}

/** Модули Plane проекта SES и их задачи: projectId → [{id, name, issueIds}]. */
async function loadModules(base, ctx, notes) {
  const byProject = new Map();
  for (const project of ctx.projects.values()) {
    if (project.identifier !== 'SES') continue;
    const cfg = { ...base, slug: project.slug };
    let mods;
    try {
      mods = await planeListAll(cfg, `/projects/${project.id}/modules/`);
    } catch (e) {
      notes.push(`модули ${project.slug}/${project.identifier} не прочитаны: ${String(e.message).slice(0, 80)}`);
      continue;
    }
    const out = [];
    for (const mod of mods) {
      let issues = [];
      try {
        issues = await planeListAll(cfg, `/projects/${project.id}/modules/${mod.id}/module-issues/`);
      } catch (e) {
        notes.push(`задачи модуля «${mod.name || mod.id}» не прочитаны: ${String(e.message).slice(0, 80)}`);
      }
      out.push({
        id: mod.id,
        name: mod.name || '',
        issueIds: issues.map((i) => (i && (i.issue || i.id || i.issue_id)) || '').filter(Boolean),
      });
    }
    byProject.set(project.id, out);
  }
  return byProject;
}

/** Атомарно записать реестр папок DSH (его читает плагин сайдбара). */
function saveFolderState(folderState, folderFile) {
  if (!folderFile) return;
  mkdirSync(dirname(folderFile), { recursive: true });
  const tmp = `${folderFile}.${process.pid}.${Date.now()}.tmp`;
  writeFileSync(tmp, `${JSON.stringify({ version: 1, folders: folderState.folders, assignments: folderState.assignments }, null, 2)}\n`, 'utf8');
  renameSync(tmp, folderFile);
}

/** Применить план папок: создать/переименовать проекты и перенести задачи (копия + удаление старой). */
async function applyFolders(api, base, plan, ctx, state, tasks, sessions, notes, folderState, folderFile) {
  const applied = [];
  let folderChanged = false;
  const sessionsById = new Map(sessions.map((session) => [session.id, session]));
  for (const action of plan.actions) {
    const cfg = { ...base, slug: action.slug };
    const folder = plan.nextFolders[action.folderId] || {};
    plan.nextFolders[action.folderId] = folder;
    try {
      if (action.folderCreate) {
        if (!folderState.folders.some((item) => item && item.id === action.folderId)) {
          folderState.folders.push({ id: action.folderId, workspaceId: action.workspaceId, name: action.name, createdAt: Date.now() });
          folderChanged = true;
        }
        applied.push({ ...action, op: 'folder-create' });
        continue;
      }
      if (action.folderRename) {
        const existing = folderState.folders.find((item) => item && item.id === action.folderRename.folderId);
        if (existing && existing.name !== action.folderRename.name) {
          existing.name = action.folderRename.name;
          folderChanged = true;
          applied.push({ ...action, op: 'folder-rename' });
        }
        continue;
      }
      let projectId = action.projectId;
      let identifier = action.projectIdentifier;
      if (action.projectAction === 'create') {
        const created = await planeFetch(cfg, '/projects/', {
          method: 'POST',
          body: { name: action.name, identifier, network: 2 },
        });
        projectId = created.id;
        identifier = created.identifier || identifier;
        folder.projectId = projectId;
        folder.identifier = identifier;
        ctx.projects.set(`${action.slug}:${identifier}`, { id: projectId, identifier, slug: action.slug, name: action.name });
        applied.push({ ...action, op: 'project-create', projectId, identifier });
      } else if (action.projectAction === 'rename') {
        if (!projectId) throw new Error('у проекта папки нет id');
        await planeFetch(cfg, `/projects/${projectId}/`, { method: 'PATCH', body: { name: action.name } });
        const old = ctx.projects.get(`${action.slug}:${action.project}`);
        if (old) old.name = action.name;
        applied.push({ ...action, op: 'project-rename', projectId });
      }
      for (const mig of action.migrate || []) {
        if (!projectId) throw new Error('нет проекта папки');
        const oldTask = tasks.get(mig.taskId) || { issueId: mig.fromIssueId, name: '', description: '', state: '' };
        const states = await planeListAll(cfg, `/projects/${projectId}/states/`);
        const wanted = pickState(states, oldTask.state)
          || pickState(states, WORK_STATE)
          || states[0];
        const body = { name: oldTask.name || action.name || 'Сессия', description_html: oldTask.description || '' };
        if (wanted) body.state = wanted.id;
        const created = await planeFetch(cfg, `/projects/${projectId}/issues/`, { method: 'POST', body });
        const newCode = `${folder.identifier}-${created.sequence_id}`;
        try {
          for (const sessionId of mig.sessionIds) {
            const rec = state.sessions[sessionId] || {};
            state.sessions[sessionId] = { ...rec, taskId: newCode, createdTaskId: newCode };
          }
          await planeFetch({ ...base, slug: mig.fromSlug || action.slug }, `/projects/${mig.fromProjectId}/issues/${mig.fromIssueId}/`, { method: 'DELETE' });
          tasks.delete(mig.taskId);
          tasks.set(newCode, {
            id: newCode, taskId: newCode, name: oldTask.name || action.name || 'Сессия',
            state: wanted ? wanted.name : (oldTask.state || ''), stateGroup: wanted ? wanted.group : (oldTask.stateGroup || ''),
            projectId, project: folder.identifier, issueId: created.id, description: oldTask.description || '',
            labels: [], labelIds: [], slug: action.slug,
          });
          applied.push({ ...action, op: 'migrate', fromTaskId: mig.taskId, taskId: newCode, issueId: created.id });
        } catch (error) {
          try { await planeFetch(cfg, `/projects/${projectId}/issues/${created.id}/`, { method: 'DELETE' }); } catch { /* best-effort rollback */ }
          throw error;
        }
      }
    } catch (e) {
      notes.push(`папка «${action.name}» не применена: ${String(e.message).slice(0, 120)}`);
    }
  }
  if (folderChanged) saveFolderState(folderState, folderFile);
  return applied;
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
  const ctx = { projects: new Map(), labels: new Map(), states: new Map() };
  const tasks = new Map();
  for (const ws of WORKSPACES) {
    const index = await loadTasks(base, ws.slug, notes, ctx);
    for (const [id, task] of index) tasks.set(id, task);
  }
  const aliases = loadAliases();
  const prevState = loadState();

  const planned = planActions({
    sessions: mainSessions,
    archived: snap.archived,
    tasks,
    state: prevState,
    now: Date.now(),
    graceMs,
    lookbackMs,
    aliases,
    maxCreate,
    createWindowMs,
  });
  notes.push(...planned.notes);
  const nextState = planned.nextState;
  let actions = planned.actions;

  // Выключатели — отдельно от планирования, чтобы dry-run показывал только то,
  // что прогон правда сделает.
  if (!CREATE) {
    const skipped = actions.filter((a) => a.kind === 'create').length;
    actions = actions.filter((a) => a.kind !== 'create');
    if (skipped) notes.push(`--no-create: создание задач выключено, пропущено ${skipped}`);
  }
  if (!LABELS) {
    const skipped = actions.filter((a) => a.kind === 'label').length;
    const withLabel = actions.filter((a) => a.kind === 'create' && a.label).length;
    actions = actions
      .filter((a) => a.kind !== 'label')
      .map((a) => (a.kind === 'create' && a.label ? { ...a, label: null } : a));
    if (skipped || withLabel) notes.push(`--no-labels: метки выключены, пропущено ${skipped + withLabel}`);
  }

  // Ограничение одним номером (--task SES-15): ручная проверка и догон одной задачи.
  const scoped = onlyTask ? actions.filter((a) => a.taskId === onlyTask) : actions;
  if (onlyTask && !scoped.length) notes.push(`действий по ${onlyTask} нет`);

  // Порядок: сначала задача и имя, потом метка, потом статус (закрытие — последним).
  const order = { create: 0, rename: 1, 'rename-task': 1, 'rename-session': 1, label: 2, start: 3, reopen: 3, done: 3, 'archive-session': 4, 'unarchive-session': 4 };
  const ordered = [...scoped].sort((a, b) => (order[a.kind] ?? 9) - (order[b.kind] ?? 9));

  const applied = [];
  if (APPLY) {
    for (const action of ordered) {
      try {
        if (action.kind === 'pending') continue;
        if (action.kind === 'create') {
          const made = await createTask(api, base, action, ctx);
          const stamp = action.createdAt || Date.now();
          nextState.sessions[action.sessionId] = {
            taskId: made.code,
            createdTaskId: made.code,
            createdAt: stamp,
            ...(action.archived ? { archivedAt: stamp } : {}),
          };
          applied.push({ ...action, taskId: made.code });
          tasks.set(made.code, {
            id: made.code, taskId: made.code, name: action.name, state: WORK_STATE, stateGroup: 'started',
            projectId: made.projectId, project: 'SES', issueId: made.issueId, description: '',
            labels: [], labelIds: [], slug: made.slug,
          });
          if (made.renameError) notes.push(`${made.code}: сессия не переименована — повторю следующим прогоном (${made.renameError})`);
          continue;
        }
        if (action.kind === 'rename') { await renameSession(api, action); applied.push(action); continue; }
        if (action.kind === 'rename-session') { await renameSession(api, action); applied.push(action); continue; }
        if (action.kind === 'rename-task') {
          const task = tasks.get(action.taskId);
          if (!task) throw new Error(`задачи ${action.taskId} нет`);
          await planeFetch({ ...base, slug: task.slug }, `/projects/${task.projectId}/issues/${task.issueId}/`, { method: 'PATCH', body: { name: action.name } });
          task.name = action.name;
          applied.push(action);
          continue;
        }
        if (action.kind === 'archive-session') { await api.call('workspace/archiveSession', { request: { sessionId: action.sessionId } }); applied.push(action); continue; }
        if (action.kind === 'unarchive-session') { await api.call('workspace/unarchiveSession', { request: { sessionId: action.sessionId } }); applied.push(action); continue; }
        if (action.kind === 'label') { await applyLabel(base, action, tasks, ctx); applied.push(action); continue; }
        if (action.kind === 'start' || action.kind === 'done' || action.kind === 'reopen') {
          await applyAction(base, action, tasks);
          applied.push(action);
        }
      } catch (e) {
        if (action.kind === 'archive-session') {
          const rec = nextState.sessions[action.sessionId];
          if (rec) delete rec.archivedByPlane;
        }
        notes.push(`не применилось: ${action.taskId || action.sessionId} ${action.kind} — ${String(e.message).slice(0, 120)}`);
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

  // Виртуальные папки DSH → модули Plane проекта SES.
  let folderActions = [];
  let folderApplied = [];
  let taskSessionActions = [];
  let taskSessionApplied = [];
  if (FOLDERS && !onlyTask) {
    const folderState = loadFolderState(notes);
    const sessionTaskIds = {};
    for (const session of mainSessions) {
      const id = resolveTaskId(session, aliases).id;
      if (id) sessionTaskIds[session.id] = id;
    }
    for (const [sessionId, rec] of Object.entries(nextState.sessions || {})) {
      if (!sessionTaskIds[sessionId] && rec && rec.taskId) sessionTaskIds[sessionId] = rec.taskId;
    }
    const workspaceSlugs = new Map(snap.workspaces.map((w) => [w.workspaceId, slugOf(w.title)]));
    const folderPlan = planFolderSync({
      folders: folderState.folders,
      assignments: folderState.assignments,
      workspaceSlugs,
      projects: ctx.projects,
      tasks,
      sessionTaskIds,
      prevFolders: prevState.folders || {},
      notes,
    });
    notes.push(...folderPlan.notes);
    folderActions = folderPlan.actions;
    nextState.folders = folderPlan.nextFolders;
    if (APPLY) folderApplied = await applyFolders(api, base, folderPlan, ctx, nextState, tasks, mainSessions, notes, folderState, foldersFile);
    nextState.folders = folderPlan.nextFolders;

    // Задача, созданная в Plane в проекте-папке, получает сессию DSH в этой папке.
    const boundTaskIds = new Set(Object.values(sessionTaskIds));
    for (const rec of Object.values(nextState.sessions || {})) if (rec && rec.taskId) boundTaskIds.add(rec.taskId);
    const projectFolders = new Map();
    for (const [folderId, rec] of Object.entries(nextState.folders || {})) {
      if (rec && rec.projectId) projectFolders.set(rec.projectId, folderId);
    }
    nextState.taskSessions = { ...(prevState.taskSessions || {}), ...(nextState.taskSessions || {}) };
    const taskPlan = planTaskSessions({ tasks, boundTaskIds, projectFolders, prevTaskSessions: nextState.taskSessions, notes });
    notes.push(...taskPlan.notes);
    taskSessionActions = taskPlan.actions;
    if (APPLY) {
      const wsPaths = new Map(snap.workspaces.map((w) => [w.workspaceId, w.path]));
      for (const action of taskSessionActions) {
        try {
          const folder = folderState.folders.find((f) => f && f.id === action.folderId);
          const cwd = (folder && wsPaths.get(folder.workspaceId)) || '/workspace';
          // Сессия задачи сразу принадлежит рабочему пространству папки: session/create с cwd
          // членства не создаёт и оставляет сессию в «Разгруппировано»; привязка — через workspaceId.
          const wsId = folder && wsPaths.has(folder.workspaceId)
            ? folder.workspaceId
            : snap.workspaces.find((w) => w.path === cwd)?.workspaceId;
          const existing = mainSessions.find((item) => !snap.archived.has(item.id) && item.title === action.name && item.cwd === cwd);
          let sessionId;
          if (existing) {
            sessionId = existing.id;
          } else {
            const created = await api.call('session/create', { request: wsId ? { workspaceId: wsId } : { cwd } });
            sessionId = created && (created.sessionId || created);
            if (!sessionId) throw new Error('session/create не вернул sessionId');
            await renameSession(api, { sessionId, title: action.name });
          }
          folderState.assignments[sessionId] = action.folderId;
          saveFolderState(folderState, foldersFile);
          nextState.sessions[sessionId] = { taskId: action.taskId, createdTaskId: action.taskId, syncedTitle: action.name };
          nextState.taskSessions[action.taskId] = sessionId;
          taskSessionApplied.push({ ...action, sessionId });
          applied.push({ ...action, sessionId });
        } catch (e) {
          notes.push(`задача ${action.taskId}: сессия не создана — ${String(e.message).slice(0, 120)}`);
        }
      }
    }
  } else if (!FOLDERS) notes.push('--no-folders: синхронизация папок выключена');
  else if (onlyTask) notes.push(`--task: синхронизация папок пропущена (${onlyTask})`);

  if (APPLY) {
    // --task сужает не только Plane, но и состояние: чужие записи не перезаписываются.
    const baseState = onlyTask ? narrowState(prevState, nextState, onlyTask) : nextState;
    const pruned = pruneState(baseState, { sessions: live, now: Date.now() });
    saveState({ ...pruned, updatedAt: new Date().toISOString() });
  }

  const writable = actions.filter((a) => a.kind !== 'pending');
  const result = {
    day: new Date().toISOString().slice(0, 16).replace('T', ' '),
    apply: APPLY,
    sessions: live.length,
    tasks: tasks.size,
    actions: actions.map((a) => ({
      kind: a.kind, sessionId: a.sessionId, taskId: a.taskId || null,
      label: a.label || null, name: a.name || null,
      from: a.from || null, to: a.to || null, remainsMs: a.remainsMs || 0,
    })),
    applied: applied.length,
    created: applied.filter((a) => a.kind === 'create').length,
    labelsAdded: applied.filter((a) => a.kind === 'label').length,
    mirrorChanged: mirrors.filter((m) => m.changed).length,
    mirrorChecked: mirrors.length,
    folders: folderActions.map((f) => ({
      folderId: f.folderId, name: f.name, slug: f.slug, projectId: f.projectId, project: f.project,
      projectAction: f.projectAction, projectId: f.projectId, project: f.project,
      folderCreate: f.folderCreate === true, folderRename: f.folderRename || null,
      migrate: (f.migrate || []).map((m) => ({ taskId: m.taskId, sessions: m.sessionIds })),
    })),
    folderChanges: folderApplied.length,
    taskSessions: taskSessionActions.map((a) => ({ taskId: a.taskId, name: a.name, folderId: a.folderId })),
    createdFromPlane: taskSessionApplied.length,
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
  if (FOLDERS && !onlyTask) {
    for (const f of folderActions) {
      const ops = [];
      if (f.folderCreate) ops.push('создать папку DSH');
      if (f.folderRename) ops.push(`переименовать папку DSH «${f.folderRename.from}» → «${f.folderRename.name}»`);
      if (f.projectAction === 'create') ops.push(`новый проект ${f.projectIdentifier}`);
      if (f.projectAction === 'rename') ops.push(`переименовать проект «${f.renameFrom}»`);
      if ((f.migrate || []).length) ops.push(`перенести ${f.migrate.length} задач (${f.migrate.map((m) => m.taskId).join(', ')})`);
      if (ops.length) console.log(`  📁 «${f.name}» → ${f.slug}/${f.project}: ${ops.join(', ')}`);
    }
    for (const a of taskSessionActions) console.log(`  📥 задача ${a.taskId} → сессия DSH «${a.name}» в папке ${a.folderId}`);
  }
  for (const note of notes) console.log(`  · ${note}`);
  if (!APPLY) console.log('dry-run: Plane не менялся; применить — флагом --apply');
  else console.log(`применено: ${applied.length} из ${writable.length}; папок/связей: ${folderApplied.length}; состояние: ${stateFile}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(async (e) => {
    console.error('plane-engine:', e.message);
    if (ALERT_ON_ERROR && alertAllowed(String(e.message).slice(0, 120))) {
      try { await sendAlert(`🚨 Движок Plane упал: ${String(e.message).slice(0, 400)}`); } catch (alertError) {
        console.error('plane-engine: алерт не ушёл:', alertError.message);
      }
    }
    process.exit(1);
  });
}
