#!/usr/bin/env node
/**
 * @file scripts/plane-reconcile.mjs
 * @role Индикатор расхождений «Plane ↔ DSH»: сверяет рабочие пространства и сессии
 *       с задачами Plane, отчёт в чат и строку в тему «Алерты».
 * @exports WORKSPACES, parseIdentifiers, isServiceTitle, activeSessions, pairNotes,
 *          findings, alertText, reportText
 * @uses scripts/lib/plane-api.mjs, scripts/lib/dsh-api.mjs
 * @invariants Только чтение Plane (ничего не создаёт и не меняет); DSH — только
 *             `session/list` и `workspace/follow`. Токены не печатаются.
 *
 * Зачем: правило `docs/planedhs.md` §3 — «одна сессия = одна задача». Пока это
 * правило живёт в документе, расхождения копятся молча. Скрипт раз в день
 * смотрит три вещи:
 *   1. пары «рабочее пространство Plane ↔ рабочее пространство DSH»;
 *   2. активные сессии без задачи (`SO-4` и т. п. в названии);
 *   3. задачи «В работе» без сессии.
 *
 * Расписание — только после явного «да» владельца; до этого — ручной прогон
 * и `--dry-run`.
 *
 * Использование:
 *   node scripts/plane-reconcile.mjs [--dry-run] [--json]
 *   node scripts/plane-reconcile.mjs --send [--topic 511]  # строка в тему «Алерты»
 *   node scripts/plane-reconcile.mjs --days 3             # окно «активной сессии»
 *
 * Коды выхода: 0 — прогон состоялся (даже если есть расхождения), 1 — ошибка,
 * 2 — некорректные аргументы.
 */
import { readFileSync, existsSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { planeConfig, planeListAll } from './lib/plane-api.mjs';
import { dshClient, dshSnapshot } from './lib/dsh-api.mjs';

/**
 * Карта пространств: слаг Plane и ожидаемое имя. Пара ищется по имени
 * (`docs/planedhs.md` §2: DSH WorkSpace == Plane WorkSpace); задачи берём
 * из всех проектов этих пространств.
 */
export const WORKSPACES = [
  { slug: 'workspace', name: 'workspace' },
  { slug: 'crypto-project', name: 'Crypto project' },
];

/** Названия сессий, которые задачу не получают: служебные прогоны и промпты роли.
 *  «Ты — Логик…» — бриф страж-субагента; главная сессия с таким именем — редкость,
 *  и её переименовывают по §3.2 (11.12: «Ты — „Spiral Stratum 3“» → `SPIRAL-8`).
 *  «сверк» и «регламент» добавлены 12.12: собственный регламентный прогон сверки
 *  считался нарушителем и шумел в теме «Планер · алерты» каждый день. */
const SERVICE_TITLE = /^(ежедневн|еженедельн|(?:ночн\S*\s+)?пульс|утренний|вечерний|догон|ревью|аудит|крос-?тест|сверк|регламент|test$|·$|workspace · general)/i;

/** Задачи, которые Plane предлагает новому проекту («1. Set up…») — не наши дела. */
const ONBOARDING_TASK = /^\d+\.\s/;

const CHAT_NOTIFY = process.env.PLANE_NOTIFY_FILE || '/workspace/infra/plane/hook/notify.json';
const BRIDGE_ENV = process.env.BRIDGE_ENV_FILE || '/run/secrets/tgbridge.env';

/** Идентификаторы задач в тексте: `SO-4`, `ND-12`, `PR-3`. */
const ALIAS_FILE = new URL('./plane-aliases.json', import.meta.url);

/** Переходные номера: старый номер из имени сессии указывает на новый (12.12). */
export function loadAliases() {
  try {
    const data = JSON.parse(readFileSync(ALIAS_FILE, 'utf8'));
    return new Map(Object.entries(data.map || {}));
  } catch { return new Map(); }
}

/** С учётом карты: старый номер → новый, если задача перенесена. */
export function resolveAlias(id, aliases) {
  return (aliases && aliases.get(id)) || id;
}

export function parseIdentifiers(text) {
  const out = new Set();
  for (const m of String(text || '').matchAll(/\b([A-Z][A-Z0-9]{1,5})-(\d+)\b/g)) out.add(`${m[1]}-${m[2]}`);
  return out;
}

/** Служебная ли сессия (дайджест, страж, аудит) — такие задачи не получают. */
export function isServiceTitle(title) {
  const t = String(title || '').trim();
  return !t || SERVICE_TITLE.test(t);
}

/**
 * Активные сессии: не в архиве, не субагент, обновлялись в окне `days`.
 * @param {{sessions: Array<object>, archived: Set<string>}} snapshot
 * @param {{days?: number, now?: number}} [options]
 */
export function activeSessions(snapshot, { days = 2, now = Date.now() } = {}) {
  const windowMs = days * 24 * 60 * 60 * 1000;
  return (snapshot.sessions || []).filter((s) => !snapshot.archived.has(s.id)
    && !s.subagent
    && s.goalPhase !== 'complete'
    && now - s.updatedAt <= windowMs);
}

/** Пары «Plane ↔ DSH» по имени; лишние с обеих сторон — заметки, не алерты. */
export function pairNotes({ dshWorkspaces, planeNames }) {
  const norm = (s) => String(s || '').trim().toLowerCase();
  const dshByName = new Map(dshWorkspaces.map((w) => [norm(w.title), w]));
  const planeSet = new Set(planeNames.map(norm));
  const notes = [];
  const pairs = [];
  for (const plane of planeNames) {
    const dsh = dshByName.get(norm(plane));
    if (dsh) pairs.push({ plane, dsh: dsh.title, path: dsh.path });
    else notes.push(`Plane «${plane}» — в DSH нет рабочего пространства с таким именем`);
  }
  for (const w of dshWorkspaces) {
    if (!planeSet.has(norm(w.title))) notes.push(`DSH «${w.title}» (${w.path}) — в Plane нет пространства с таким именем`);
  }
  return { pairs, notes };
}

/**
 * Расхождения по сессиям и задачам.
 * @param {object} input
 * @param {Array<object>} input.sessions активные главные сессии (без субагентов)
 * @param {Array<object>} [input.linked] все живые сессии (с субагентами) — по ним видно, что задача уже имеет сессию
 * @param {Array<object>} input.tasks задачи всех проектов
 * @returns {{sessionsWithoutTask: Array<object>, tasksWithoutSession: Array<object>}}
 */
export function findings({ sessions, tasks, linked = [], aliases = new Map() }) {
  const known = new Map(tasks.map((t) => [t.id, t]));
  const mentioned = new Set();
  const idsOf = (s) => [...parseIdentifiers(`${s.title} ${s.goal}`)].map((id) => resolveAlias(id, aliases));
  // Задача «имеет сессию», если её номер есть в любой живой сессии, включая
  // субагентскую: привязка есть, просто не в главной. Так ND-5 не висит сиротой
  // из-за того, что разговор шёл в форке.
  for (const s of linked.length ? linked : sessions) {
    for (const id of idsOf(s)) if (known.has(id)) mentioned.add(id);
  }
  const sessionsWithoutTask = [];
  for (const s of sessions) {
    if (isServiceTitle(s.title)) continue;
    const ids = idsOf(s);
    if (ids.some((id) => known.has(id))) continue;
    sessionsWithoutTask.push({ ...s, ids });
  }
  const tasksWithoutSession = tasks
    .filter((t) => t.inWork && !mentioned.has(t.id) && !ONBOARDING_TASK.test(t.name))
    .map((t) => ({ ...t }));
  return { sessionsWithoutTask, tasksWithoutSession };
}

/** Ключ названия для текстовой пары «сессия — задача»: без темы, кода, даты и пунктуации. */
function titleKey(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/\b[a-z][a-z0-9]{1,5}-\d+\b/g, '')
    .replace(/\s*·\s*\d{4}-\d{2}-\d{2}(?:\s+\d{1,2}:\d{2})?\s*$/, '')
    .replace(/^\s*[^·]+·\s*/, '')
    .replace(/[«»"']/g, '')
    .replace(/[.,:;!?…]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Совпадает ли название сессии с названием задачи по тексту. */
function sameTitle(sessionTitle, taskName) {
  const a = titleKey(sessionTitle);
  const b = titleKey(taskName);
  return Boolean(a && b && a === b);
}

/** Строки списка с остатком «…и ещё N» после первых `limit` строк. */
function appendList(lines, title, items, render, limit = 8) {
  if (!items.length) return;
  lines.push(`${title} (${items.length}):`);
  for (const item of items.slice(0, limit)) lines.push(render(item));
  const more = items.length - limit;
  if (more > 0) lines.push(`…и ещё ${more}`);
}

/** Текст для темы «Алерты»: только то, что требует действия. */
export function alertText({ sessionsWithoutTask, tasksWithoutSession, notes = [] }, { day } = {}) {
  const paired = tasksWithoutSession.filter((t) =>
    sessionsWithoutTask.some((s) => sameTitle(s.title, t.name))).length;
  const total = sessionsWithoutTask.length + tasksWithoutSession.length - paired + notes.length;
  const lines = [`⚠️ Сверка Plane ↔ DSH ${day || ''}`.trim()];
  lines.push(`Расхождений: ${total} (сессии без задачи ${sessionsWithoutTask.length} + задачи без сессии ${tasksWithoutSession.length} − совпали по названию ${paired}${notes.length ? ` + пространства без пары ${notes.length}` : ''})`);
  appendList(lines, 'Сессии без задачи', sessionsWithoutTask, (s) => `· «${s.title || 'без имени'}»`);
  appendList(lines, 'Задачи «В работе» без сессии', tasksWithoutSession, (t) => `· ${t.id} ${t.name}`);
  appendList(lines, 'Пространства без пары', notes, (n) => `· ${n}`);
  lines.push('Правило: одна сессия = одна задача, имя — `<Тема> · <код задачи> <короткое имя>` (`docs/planedhs.md` §3.7).');
  return lines.join('\n');
}

/** Человеческий отчёт для чата. */
export function reportText(result) {
  const out = [`Сверка Plane ↔ DSH · ${result.day}`];
  out.push(`Пространства: ${result.pairs.length} пар`);
  for (const p of result.pairs) out.push(`· ${p.plane} ↔ DSH «${p.dsh}» (${p.path})`);
  for (const n of result.notes) out.push(`· нота: ${n}`);
  out.push(`Активных сессий: ${result.activeCount} (окно ${result.days} дн)`);
  out.push(`Задач в работе: ${result.inWorkCount}`);
  const { sessionsWithoutTask, tasksWithoutSession } = result;
  const paired = tasksWithoutSession.filter((t) =>
    sessionsWithoutTask.some((s) => sameTitle(s.title, t.name))).length;
  const total = sessionsWithoutTask.length + tasksWithoutSession.length - paired + (result.notes || []).length;
  out.push(`Расхождений: ${total} (сессии без задачи ${sessionsWithoutTask.length} + задачи без сессии ${tasksWithoutSession.length} − совпали по названию ${paired}${(result.notes || []).length ? ` + пространства без пары ${result.notes.length}` : ''})`);
  out.push(`Сессии без задачи: ${sessionsWithoutTask.length}`);
  for (const s of sessionsWithoutTask.slice(0, 12)) out.push(`· «${s.title || 'без имени'}»`);
  out.push(`Задачи «В работе» без сессии: ${tasksWithoutSession.length}`);
  for (const t of tasksWithoutSession.slice(0, 12)) out.push(`· ${t.id} ${t.name}`);
  return out.join('\n');
}

/** Задачи всех проектов из карты: `{id, name, state, inWork, project}`. */
async function loadTasks(config) {
  const tasks = [];
  const notes = [];
  const inWorkNames = new Set(['в работе', 'in progress', 'in-progress']);
  for (const ws of WORKSPACES) {
    const cfg = { ...config, slug: ws.slug };
    // Ошибка чтения проекта не проглатывается: слепой прогон сказал бы «чисто».
    // Такой же fail-closed, как у сторожа рестарта (docs/control-and-safety.md).
    let projects;
    try {
      projects = await planeListAll(cfg, '/projects/');
    } catch (e) {
      // Пространство могло быть удалено владельцем (Stratum, 12.12) — это не повод
      // падать каждый день: пишем нотой, остальные пространства проверяем.
      notes.push(`пространство ${ws.slug} недоступно: ${String(e.message).slice(0, 80)}`);
      continue;
    }
    for (const project of projects) {
      const issues = await planeListAll(cfg, `/projects/${project.id}/issues/`);
      const states = await planeListAll(cfg, `/projects/${project.id}/states/`);
      const byId = new Map(states.map((s) => [s.id, s]));
      for (const issue of issues) {
        const state = byId.get(issue.state);
        const stateName = String((state && state.name) || issue.state || '');
        const id = `${project.identifier}-${issue.sequence_id}`;
        tasks.push({
          id,
          name: issue.name || '',
          state: stateName,
          inWork: inWorkNames.has(stateName.toLowerCase()),
          project: project.identifier,
          url: `${config.baseUrl}/${ws.slug}/projects/${project.id}/issues/${issue.id}`,
        });
      }
    }
  }
  return { tasks, notes };
}

const has = (flag) => process.argv.includes(flag);
const opt = (name, def = '') => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] !== undefined ? process.argv[i + 1] : def;
};

/** Отправка в тему: chat из notify.json, токен из bridge.env. */
async function sendAlert(text, topic) {
  if (!existsSync(CHAT_NOTIFY)) throw new Error(`нет ${CHAT_NOTIFY}: некуда слать`);
  const notify = JSON.parse(readFileSync(CHAT_NOTIFY, 'utf8'));
  if (!notify.chat) throw new Error(`в ${CHAT_NOTIFY} нет chat`);
  if (!existsSync(BRIDGE_ENV)) throw new Error(`нет ${BRIDGE_ENV}: нечего взять для отправки`);
  const token = (readFileSync(BRIDGE_ENV, 'utf8').match(/^BOT_TOKEN=(.+)$/m) || [])[1];
  if (!token) throw new Error(`нет BOT_TOKEN в ${BRIDGE_ENV}`);
  const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ chat_id: notify.chat, message_thread_id: Number(topic), text, disable_web_page_preview: true }),
    signal: AbortSignal.timeout(15000),
  });
  const json = await res.json().catch(() => ({}));
  if (!json.ok) throw new Error(`Telegram: ${json.description || res.status}`);
  return json.result.message_id;
}

async function main() {
  const days = Number(opt('days', '2'));
  // Тема «Планер · алерты» в группе Stratum (создана 12.12, id 7450). Раньше писали
  // в общую «Алерты» (511), где живут Kuma и кросс-тест — наши строки там терялись.
  const topic = opt('topic', '224');
  const config = planeConfig();

  const { api } = await dshClient();
  const snapshot = await dshSnapshot(api);
  const loaded = await loadTasks(config);
  const tasks = loaded.tasks;

  const { pairs, notes } = pairNotes({ dshWorkspaces: snapshot.workspaces, planeNames: WORKSPACES.map((w) => w.name) });
  const sessions = activeSessions(snapshot, { days });
  // Все живые сессии, включая субагентские: по ним видно, что у задачи есть привязка.
  const linked = snapshot.sessions.filter((s) => !snapshot.archived.has(s.id) && s.goalPhase !== 'complete');
  const found = findings({ sessions, tasks, linked, aliases: loadAliases() });
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Moscow' }).format(new Date());
  const result = {
    day,
    days,
    pairs,
    notes: [...notes, ...loaded.notes],
    activeCount: sessions.length,
    inWorkCount: tasks.filter((t) => t.inWork).length,
    ...found,
  };

  if (has('--json')) {
    console.log(JSON.stringify({ ...result, sessionsWithoutTask: result.sessionsWithoutTask.map((s) => ({ id: s.id, title: s.title, cwd: s.cwd })) }, null, 2));
    return;
  }

  console.log(reportText(result));
  const dirty = result.sessionsWithoutTask.length + result.tasksWithoutSession.length + result.notes.length > 0;

  if (has('--send')) {
    if (!dirty) {
      console.log('send: расхождений нет — в «Алерты» не пишем');
      return;
    }
    const text = alertText(result, { day });
    const messageId = await sendAlert(text, topic);
    console.log(`send: отправлено в тему ${topic}, message ${messageId}`);
    return;
  }
  console.log(has('--dry-run') || !dirty ? 'dry-run: отправка не выполнялась' : 'dry-run: есть расхождения; отправка — флагом --send');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e) => {
    console.error('plane-reconcile:', e.message);
    process.exit(1);
  });
}
