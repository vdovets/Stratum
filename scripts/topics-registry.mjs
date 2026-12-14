#!/usr/bin/env node
/**
 * @file scripts/topics-registry.mjs
 * @role Реестр тем одной строкой: «папка → тема → номер → сессия → группа» из живых
 *       данных DSH и Plane (не хранит состояние, а переводит его в строку для витрин).
 * @exports areaOf, registryRows
 * @uses scripts/lib/plane-api.mjs, scripts/lib/dsh-api.mjs, scripts/lib/plane-engine-core.mjs,
 *       scripts/plane-reconcile.mjs (loadAliases)
 * @invariants Только чтение: DSH и Plane не меняются. Расхождения (сессия без задачи,
 *             задача без сессии, архив при «В работе») видны флагами в строке.
 *
 * Зачем: у контура три витрины (Telegram, веб, PWA) — им нужна одна и та же строка
 * состояния. Источник строки — этот скрипт (`--json` для витрин, текст для человека).
 *
 * Использование:
 *   node scripts/topics-registry.mjs            # таблица
 *   node scripts/topics-registry.mjs --json     # машинный вид
 *   node scripts/topics-registry.mjs --area crypto
 *   node scripts/topics-registry.mjs --bridge http://tgbridge:8098  # темы живьём
 *   node scripts/topics-registry.mjs --state /path/state.json       # или из копии файла
 */
import { pathToFileURL } from 'node:url';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { planeConfig, planeListAll, mainRoot } from './lib/plane-api.mjs';
import { dshClient, dshSnapshot } from './lib/dsh-api.mjs';
import { parseIdentifiers, resolveAlias, isServiceTitle } from './lib/plane-engine-core.mjs';
import { loadAliases } from './plane-reconcile.mjs';

/** Группа Telegram по области: та же раскладка, что в `docs/groups.md` (GROUPS). */
export const AREA_GROUPS = {
  workspace: 'Stratum chat ai',
  crypto: 'crypto',
  journal: 'journal',
};

/**
 * Область (она же «папка») по рабочему каталогу сессии: самый длинный совпавший путь
 * выигрывает (`/workspace/projects/crypto/…` → crypto, иначе workspace).
 * @param {string} cwd
 * @returns {'workspace'|'crypto'|'journal'}
 */
export function areaOf(cwd = '') {
  const path = String(cwd || '');
  if (path.startsWith('/workspace/projects/crypto')) return 'crypto';
  if (path.startsWith('/workspace/projects/journal')) return 'journal';
  return 'workspace';
}

/**
 * Связи «сессия → тема Telegram» из состояния моста: поток, имя темы и группа.
 * Состояние моста — второй источник темы: имя сессии можно переименовать, а имя
 * темы человек задаёт сам, и оно живёт дольше.
 * @param {object} state состояние моста (state.json)
 * @returns {Map<string,{chatId:number,threadId:number,topicName:string,title:string}>}
 */
export function topicsFromBridge(state = {}) {
  const out = new Map();
  const rankOf = (rec) => {
    const status = String(rec.status || 'active');
    const statusRank = status === 'active' ? 2 : status === 'pending' ? 1 : 0; // stale, orphan — 0
    return (rec.primary ? 2 : 0) + statusRank;
  };
  const bindings = (state && state.bindings) || {};
  for (const key of Object.keys(bindings)) {
    const rec = bindings[key];
    if (!rec || !rec.sessionId) continue;
    const prev = out.get(rec.sessionId);
    // Живая primary-привязка побеждает устаревшую: иначе витрина покажет мёртвый поток.
    if (prev && prev.rank >= rankOf(rec)) continue;
    const [chatId, threadId] = String(key).split(':');
    out.set(rec.sessionId, {
      chatId: Number(rec.chatId != null ? rec.chatId : chatId),
      threadId: Number(rec.threadId != null ? rec.threadId : threadId) || 0,
      topicName: String(rec.topicName || ''),
      title: String(rec.title || ''),
      rank: rankOf(rec),
      status: String(rec.status || 'active'),
    });
  }
  return out;
}

/**
 * Ответ `/topics.json` моста → та же карта, что и из state.json.
 * Живой путь: мост всегда знает текущие привязки, копия файла отстаёт.
 * @param {object} payload ответ моста
 */
export function topicsFromEndpoint(payload = {}) {
  const rows = Array.isArray(payload && payload.topics) ? payload.topics : [];
  return topicsFromBridge({ bindings: rows.reduce((acc, row, i) => {
    if (!row) return acc;
    const key = `${row.chatId}:${row.threadId}`;
    acc[key || 'row-' + i] = row;
    return acc;
  }, {}) });
}

/** Тема из имени Telegram-темы: часть после последней «·», иначе всё имя. */
export function topicTheme(topicName) {
  const raw = String(topicName || '').trim();
  if (!raw) return '';
  // Мост собирает имя как «область · имя сессии»: метку области отбрасываем,
  // остальное — это и есть имя темы, которое видит человек.
  const parts = raw.split('·');
  const tail = (parts.length > 1 ? parts.slice(1).join('·') : parts[0]).trim();
  return tail.length > 30 ? tail.slice(0, 30) : tail;
}

/** Тема из имени сессии: префикс до «·» (та же договорённость, что у меток). */
function themeOf(title) {
  const m = String(title || '').match(/^\s*([^·|—–]{2,30}?)\s*(?:·|\||—|–)/);
  return m ? m[1].trim() : '';
}

/**
 * Строки реестра: одна сессия — одна строка; задача без сессии — отдельная строка
 * с флагом, чтобы расхождение было видно на всех трёх витринах.
 * @param {object} input
 * @returns {Array<object>}
 */
export function registryRows({ sessions = [], archived = new Set(), tasks = new Map(), aliases = null, state = {}, topics = new Map(), folders = new Map() } = {}) {
  const boundState = (state && state.sessions) || {};
  const rows = [];
  const bound = new Set();
  for (const session of sessions) {
    if (!session || !session.id || session.subagent) continue;
    if (isServiceTitle(session.title)) continue;
    const ids = [...new Set([...parseIdentifiers(session.title), ...parseIdentifiers(session.goal)]
      .map((id) => resolveAlias(id, aliases)))];
    // Задачу мог завести движок (сессия без префикса темы — номер в имя не попал):
    // тогда номер берём из состояния, иначе реестр разойдётся с Plane.
    const remembered = (!ids[0] && boundState[session.id] && boundState[session.id].taskId) || null;
    const id = ids[0] || remembered;
    const task = id ? tasks.get(id) : null;
    if (id) bound.add(id);
    const flags = [];
    if (!ids[0] && remembered) flags.push('номер из состояния');
    if (!id) flags.push('нет номера');
    else if (!task) flags.push('нет задачи в Plane');
    const isArchived = archived.has(session.id);
    if (task && isArchived && String(task.state || '').toLowerCase() === 'в работе') flags.push('архив, задача «В работе»');
    const bound2 = topics.get(session.id) || null;
    rows.push({
      area: folders.get(session.id) || areaOf(session.cwd),
      folder: folders.get(session.id) || '',
      theme: themeOf(session.title) || (bound2 ? topicTheme(bound2.topicName) : ''),
      topic: bound2 ? bound2.topicName : '',
      thread: bound2 ? bound2.threadId : null,
      // Чат нужен витринам: без него строку не превратить в ссылку t.me/c/….
      chatId: bound2 ? (bound2.chatId == null ? null : bound2.chatId) : null,
      id,
      session: session.id,
      title: session.title || '',
      status: isArchived ? 'архив' : 'живая',
      task: task ? `${task.id} · ${task.state}` : '',
      labels: (task && task.labels) || [],
      flags,
    });
  }
  for (const [id, task] of tasks) {
    if (bound.has(id)) continue;
    if (String(task.stateGroup || '') !== 'started') continue;
    rows.push({
      area: 'workspace',
      theme: themeOf(task.name),
      topic: '',
      thread: null,
      id,
      session: '',
      title: task.name || '',
      status: 'нет сессии',
      task: `${task.id} · ${task.state}`,
      labels: task.labels || [],
      flags: ['задача без сессии'],
    });
  }
  return rows.sort((a, b) => `${a.area}|${a.id || ''}`.localeCompare(`${b.area}|${b.id || ''}`));
}

/** Строка для человека: папка → тема → номер → сессия → группа. */
export function registryLine(row) {
  const cell = (v, w) => String(v == null ? '' : v).padEnd(w).slice(0, w);
  const flags = row.flags.length ? ` ⚠ ${row.flags.join(', ')}` : '';
  const tg = row.topic ? ` #${row.thread == null ? '?' : row.thread}` : '';
  const mark = row.labels && row.labels.length ? ` [${row.labels.join(', ')}]` : '';
  return `${cell(row.area, 9)} ${cell(row.theme || '—', 10)} ${cell(row.id || '—', 8)} ${cell(row.status, 7)} ${cell(AREA_GROUPS[row.area] || '—', 16)} ${row.title.slice(0, 40)}${tg}${mark}${flags}`;
}

const has = (flag) => process.argv.includes(flag);
const opt = (name, def = '') => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] !== undefined ? process.argv[i + 1] : def;
};

async function main() {
  const base = planeConfig();
  const { api } = await dshClient();
  const snap = await dshSnapshot(api);
  const tasks = new Map();
  for (const slug of ['workspace', 'crypto-project']) {
    const cfg = { ...base, slug };
    let projects;
    try {
      projects = await planeListAll(cfg, '/projects/');
    } catch {
      continue;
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
      } catch {
        continue;
      }
      const byId = new Map(states.map((s) => [s.id, s]));
      const labelName = new Map(labels.map((l) => [l.id, l.name]));
      for (const issue of issues) {
        const state = byId.get(issue.state);
        tasks.set(`${project.identifier}-${issue.sequence_id}`, {
          id: `${project.identifier}-${issue.sequence_id}`,
          name: issue.name || '',
          state: (state && state.name) || '',
          stateGroup: (state && state.group) || '',
          labels: (issue.labels || []).map((id) => labelName.get(id)).filter(Boolean),
        });
      }
    }
  }
  const area = opt('area', '');
  // Состояние движка — чтобы видеть задачи, заведённые движком без переименования.
  let engineState = {};
  try {
    engineState = JSON.parse(readFileSync(join(mainRoot(), 'inbox', 'planner', 'engine-state.json'), 'utf8'));
  } catch { /* нет файла — реестр работает без него */ }
  // Состояние моста: связи сессий с темами Telegram. Файла может не быть — реестр
  // тогда работает как раньше, без колонки темы.
  let bridgeState = {};
  // Живой источник важнее копии: эндпоинт моста отдаёт текущие привязки.
  const bridgeUrl = opt('bridge', process.env.TOPICS_REGISTRY_BRIDGE || '');
  const explicitState = opt('state', process.env.TOPICS_REGISTRY_BRIDGE_STATE || '');
  const statePath = explicitState || join(mainRoot(), 'inbox', 'bridge', 'state.json');
  let bridgeTopics = new Map();
  if (bridgeUrl) {
    try {
      const res = await fetch(bridgeUrl.replace(/\/$/, '') + '/topics.json', { signal: AbortSignal.timeout(8000) });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      bridgeTopics = topicsFromEndpoint(await res.json());
      if (!has('--json')) console.error(`мост: живьём, тем ${bridgeTopics.size}`);
    } catch (e) {
      console.error('мост: эндпоинт недоступен —', e.message, '— беру файл');
    }
  }
  if (bridgeTopics.size === 0 && statePath) {
    try {
      bridgeState = JSON.parse(readFileSync(statePath, 'utf8'));
    } catch (e) {
      // Явно заданный файл — повод сказать; путь по умолчанию может отсутствовать.
      if (explicitState) console.error('мост: состояние не прочитано —', e.code || e.message);
    }
  }
  const topics = bridgeTopics.size ? bridgeTopics : topicsFromBridge(bridgeState);
  // Виртуальные папки DSH: папка становится верхней группой строки (видна в TG, на портале и в PWA).
  const sessionFolders = new Map();
  try {
    const folderFile = process.env.SESSION_FOLDERS_FILE
      || join(process.env.DSH_HOME || join(process.env.HOME || '/root', '.dsh'), 'storages', 'session-folders.json');
    const folderState = JSON.parse(readFileSync(folderFile, 'utf8'));
    const nameById = new Map((folderState.folders || []).map((f) => [f.id, f.name]));
    for (const [sessionId, folderId] of Object.entries(folderState.assignments || {})) {
      const name = nameById.get(folderId);
      if (name) sessionFolders.set(sessionId, name);
    }
  } catch { /* нет реестра папок — работаем по cwd, как раньше */ }
  const rows = registryRows({ sessions: snap.sessions, archived: snap.archived, tasks, aliases: loadAliases(), state: engineState, topics, folders: sessionFolders })
    .filter((row) => !area || row.area === area);

  if (has('--json')) {
    console.log(JSON.stringify({ day: new Date().toISOString().slice(0, 10), areas: AREA_GROUPS, rows }, null, 2));
    return;
  }
  console.log(`Реестр тем · ${new Date().toISOString().slice(0, 10)} · строк ${rows.length}`);
  // Группировка по папкам: человек ищет строку «где это», а не «когда создано».
  for (const area of Object.keys(AREA_GROUPS)) {
    const inArea = rows.filter((r) => r.area === area);
    if (!inArea.length) continue;
    console.log(`\n== ${area} (${AREA_GROUPS[area]}) · ${inArea.length}`);
    console.log('  тема       номер    статус  сессия');
    for (const row of inArea) console.log('  ' + registryLine(row).trim().slice(0, 200));
  }
  const other = rows.filter((r) => !(r.area in AREA_GROUPS));
  if (other.length) {
    console.log(`\n== прочее · ${other.length}`);
    for (const row of other) console.log('  ' + registryLine(row));
  }
  const problems = rows.filter((r) => r.flags.length).length;
  console.log(`с расхождениями: ${problems}; источник строки — DSH + Plane (только чтение)`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e) => {
    console.error('topics-registry:', e.message);
    process.exit(1);
  });
}
