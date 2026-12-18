#!/usr/bin/env node
/**
 * @file scripts/plane-digest.mjs
 * @role Дайджест Plane в тему Telegram: утренний (что в работе/просрочено/сегодня) и вечерний (закрыто/осталось).
 * @exports — (CLI)
 * @uses scripts/lib/plane-api.mjs
 * @invariants Токен Plane и токен бота читаются из секретов и в вывод не попадают.
 *
 * Использование:
 *   node scripts/plane-digest.mjs            # утренний дайджест
 *   node scripts/plane-digest.mjs evening    # вечерний
 *   node scripts/plane-digest.mjs --dry-run  # напечатать текст, в Telegram не отправлять
 *   node scripts/plane-digest.mjs --json     # машинный формат (без отправки)
 *   node scripts/plane-digest.mjs --project ND  # проект, когда в воркспейсе их несколько
 *
 * Проект — первый из: `--project <имя|id>` (argv), `PLANE_PROJECT`, `project` из
 * notify.json. Без проекта и при нескольких проектах — ошибка, а не догадка.
 * Тема — infra/plane/hook/notify.json (`chat`, `thread`); токен бота —
 * /run/secrets/tgbridge.env. Расписание — schedule_create в DSH (08:00 и 20:00).
 */
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { planeConfig, planeListAll, resolveProject, issueUrl, mainRoot } from './lib/plane-api.mjs';

const argv = process.argv.slice(2);
const ALLOWED = new Set(['morning', 'evening', '--dry-run', '--json', '--project']);
// `--project <имя>` и `--project=<имя>` — argv главнее переменной окружения.
const unknown = argv.filter((a, i) => !ALLOWED.has(a)
  && !a.startsWith('--project=')
  && argv[i - 1] !== '--project');
if (unknown.length) {
  console.error(`plane-digest: неизвестный аргумент: ${unknown.join(' ')}; допустимо: morning | evening | --dry-run | --json | --project <имя>`);
  process.exit(2);
}

function projectArg() {
  const eq = argv.find((a) => a.startsWith('--project='));
  if (eq) return eq.slice('--project='.length);
  const i = argv.indexOf('--project');
  return i >= 0 ? argv[i + 1] || '' : '';
}
if (argv.includes('--project') && !projectArg()) {
  console.error('plane-digest: --project без имени; допустимо: --project <имя|id>');
  process.exit(2);
}

/**
 * Значения по умолчанию из notify.json: проект дайджеста и slug воркспейса.
 * Нужны расписанию, у которого нет ни флагов, ни переменных окружения:
 * slug живёт в репозитории, а не в секретном файле, и правится видимым диффом.
 */
export function notifyDefaults(file = NOTIFY_FILE) {
  try {
    const notify = JSON.parse(readFileSync(file, 'utf8'));
    return {
      project: String(notify.project || ''),
      slug: String(notify.workspaceSlug || ''),
    };
  } catch (e) {
    // Файл есть, но битый — молчать нельзя: дайджест уйдёт на старый slug из секрета.
    log(`notify.json не прочитан (${file}): ${e.message}`);
    return { project: '', slug: '' };
  }
}

const has = (flag) => argv.includes(flag);
const mode = argv.find((a) => a === 'evening' || a === 'morning') || 'morning';
const DRY = has('--dry-run');
const JSON_OUT = has('--json');

const TZ = 'Europe/Moscow';
/**
 * Где лежит notify.json. Основной путь — main-дерево; пока PR не влит, файл есть
 * только в рабочем дереве, а расписание ходит из /workspace — поэтому ищем и там.
 * Экспортируется ради теста: путь без файла = беззвучный провал в 08:00.
 */
export function findNotifyFile(root = '/workspace', override = process.env.PLANE_NOTIFY_FILE) {
  if (override) return override;
  const candidates = [join(root, 'infra', 'plane', 'hook', 'notify.json')];
  try {
    for (const name of readdirSync(join(root, '.worktrees'))) {
      candidates.push(join(root, '.worktrees', name, 'infra', 'plane', 'hook', 'notify.json'));
    }
  } catch {
    // .worktrees нет — это нормально для чистого дерева
  }
  return candidates.find((p) => existsSync(p)) || candidates[0];
}

const NOTIFY_FILE = findNotifyFile();
const BRIDGE_ENV = process.env.BRIDGE_ENV_FILE || '/run/secrets/tgbridge.env';
const LIMIT = 8;

function log(message) {
  console.error('plane-digest:', message);
}

/** Сегодняшняя дата в московском поясе — как её видит владелец. */
function today() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' })
    .format(new Date());
}

/** Дата в московском поясе из ISO-времени: `completed_at` приходит в UTC. */
function moscowDay(value) {
  if (!value) return '';
  const when = new Date(value);
  if (Number.isNaN(when.getTime())) return String(value).slice(0, 10);
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' })
    .format(when);
}

/** Дата из поля вида `2026-12-09` — уже без времени, пересчёт пояса не нужен. */
function dayOf(value) {
  return value ? String(value).slice(0, 10) : '';
}

function countLabel(n, one, few, many) {
  const abs = Math.abs(n) % 100;
  const last = abs % 10;
  if (abs > 10 && abs < 20) return `${n} ${many}`;
  if (last === 1) return `${n} ${one}`;
  if (last >= 2 && last <= 4) return `${n} ${few}`;
  return `${n} ${many}`;
}

/** HTML комментария → читаемый текст (в вебхуке `comment_stripped` нет, в API бывает). */
function plainComment(text) {
  return String(text || '')
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&lt;/gi, '<').replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"').replace(/&#0?39;|&apos;|&#x27;/gi, "'")
    .replace(/&amp;/gi, '&')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Задачи, где последнее слово — вопрос и ответа нет.
 *
 * Зачем не по статусу: сценарий C — «комментарий-вопрос в задаче → ждёт меня»;
 * статус при этом может остаться «В работе». Поэтому смотрим последний комментарий
 * и считаем задачу ждущей, если он заканчивается знаком вопроса.
 * Ограничения: не больше `limit` задач (лимит API — 60 запросов в минуту) и
 * только открытые задачи, обновлённые за последние `days` дней.
 */
async function findWaitingComments(config, projectId, openRows, options = {}) {
  // Ноль — законное значение (не проверять комментарии вовсе), поэтому не `|| 12`.
  const envLimit = process.env.PLANE_DIGEST_COMMENT_LIMIT;
  const envDays = process.env.PLANE_DIGEST_COMMENT_DAYS;
  const pick = (value, envValue, fallback) => {
    if (value !== undefined && value !== null) return Number(value);
    if (envValue !== undefined && envValue !== "") return Number(envValue);
    return fallback;
  };
  const limit = pick(options.limit, envLimit, 12);
  const days = pick(options.days, envDays, 14);
  const since = new Date(Date.now() - days * 24 * 3600 * 1000);
  const candidates = openRows
    .filter((r) => {
      const at = r.issue.updated_at ? new Date(r.issue.updated_at) : null;
      return !at || Number.isNaN(at.getTime()) || at >= since;
    })
    .sort((a, b) => String(b.issue.updated_at || '').localeCompare(String(a.issue.updated_at || '')))
    .slice(0, limit);
  const waiting = [];
  for (const row of candidates) {
    try {
      const comments = await planeListAll(config, `/projects/${projectId}/issues/${row.issue.id}/comments/`);
      const last = comments[comments.length - 1];
      if (!last) continue;
      const text = plainComment(last.comment_stripped || last.comment_html || last.comment || '');
      if (!/\?\s*$/.test(text)) continue;
      const author = last.actor_detail?.display_name || last.actor_name || '';
      waiting.push({ seq: row.seq, name: row.name, author, text: text.slice(0, 120) });
    } catch {
      // один недоступный комментарий не должен ломать весь дайджест
    }
  }
  return waiting;
}

async function main() {
  const defaults = notifyDefaults();
  // Slug воркспейса из notify.json главнее файла секретов: после миграции 12.12
  // пространство `stratum` удалено, а файл секретов ещё может помнить старое имя.
  const base = planeConfig();
  const config = { ...base, slug: defaults.slug || base.slug };
  // «Дела» — проект SES (решение владельца 16.12); argv `--project` главнее, затем
  // PLANE_PROJECT, затем поле project в notify.json, затем 'SES'.
  const wanted = projectArg() || process.env.PLANE_PROJECT || defaults.project || 'SES';
  const project = await resolveProject(config, wanted);
  const [issues, states] = await Promise.all([
    planeListAll(config, `/projects/${project.id}/issues/`),
    planeListAll(config, `/projects/${project.id}/states/`),
  ]);
  const stateById = new Map(states.map((s) => [s.id, s]));
  const stateOf = (issue) => stateById.get(issue.state_id) || stateById.get(issue.state) || {};
  const groupOf = (issue) => String(stateOf(issue).group || '');
  const open = (issue) => !['completed', 'cancelled'].includes(groupOf(issue));
  const day = today();

  const rows = issues.map((issue) => ({
    issue,
    name: issue.name,
    seq: issue.sequence_id,
    state: stateOf(issue).name || '—',
    group: groupOf(issue),
    due: dayOf(issue.target_date),
    completedAt: moscowDay(issue.completed_at),
    assignees: (issue.assignees || []).map((a) => a.display_name).filter(Boolean),
    url: issueUrl(config, issue),
  }));

  const inWork = rows.filter((r) => r.group === 'started');
  const overdue = rows.filter((r) => open(r.issue) && r.due && r.due < day);
  const dueToday = rows.filter((r) => open(r.issue) && r.due === day);
  const waiting = rows.filter((r) => /ждёт|wait/i.test(r.state));
  // «Ждёт ответа» — не только по названию статуса, но и по последнему комментарию-вопросу.
  const waitingByComment = await findWaitingComments(config, project.id, rows.filter((r) => open(r.issue)));
  const closedToday = rows.filter((r) => r.completedAt === day);
  const restOpen = rows.filter((r) => open(r.issue));

  const lines = [];
  const head = mode === 'evening' ? '🌙 Plane, вечер' : '☀️ Plane, утро';
  lines.push(`${head} · ${project.name}`);

  if (mode === 'morning') {
    lines.push('');
    lines.push(`В работе: ${inWork.length ? countLabel(inWork.length, 'задача', 'задачи', 'задач') : 'пусто'}`);
    if (inWork.length) {
      for (const r of inWork.slice(0, LIMIT)) lines.push(`• #${r.seq} ${r.name}${r.assignees.length ? ` — ${r.assignees.join(', ')}` : ''}`);
      if (inWork.length > LIMIT) lines.push(`… и ещё ${inWork.length - LIMIT}`);
    }
    lines.push('');
    lines.push(overdue.length ? `⚠️ Просрочено: ${countLabel(overdue.length, 'задача', 'задачи', 'задач')}` : 'Просроченного нет');
    for (const r of overdue.slice(0, LIMIT)) lines.push(`• #${r.seq} ${r.name} — до ${r.due}`);
    if (overdue.length > LIMIT) lines.push(`… и ещё ${overdue.length - LIMIT}`);
    lines.push('');
    lines.push(dueToday.length ? `📅 Сегодня срок: ${dueToday.map((r) => `#${r.seq}`).join(', ')}` : 'На сегодня сроков нет');
    if (waiting.length) {
      lines.push('');
      lines.push(`⏳ Ждёт меня (статус): ${waiting.map((r) => `#${r.seq}`).join(', ')}`);
    }
    if (waitingByComment.length) {
      lines.push('');
      lines.push(`❓ Вопрос без ответа: ${waitingByComment.map((w) => `#${w.seq}`).join(', ')}`);
      for (const w of waitingByComment.slice(0, LIMIT)) {
        lines.push(`• #${w.seq} ${w.name}${w.author ? ` — ${w.author}` : ''}: ${w.text}`);
      }
    }
  } else {
    lines.push('');
    lines.push(`Закрыто сегодня: ${closedToday.length ? countLabel(closedToday.length, 'задача', 'задачи', 'задач') : 'ничего'}`);
    for (const r of closedToday.slice(0, LIMIT)) lines.push(`• #${r.seq} ${r.name}`);
    if (closedToday.length > LIMIT) lines.push(`… и ещё ${closedToday.length - LIMIT}`);
    lines.push('');
    lines.push(`Осталось открытых: ${countLabel(restOpen.length, 'задача', 'задачи', 'задач')}`);
    for (const r of restOpen.slice(0, LIMIT)) {
      lines.push(`• #${r.seq} ${r.name} — ${r.state}${r.due ? `, до ${r.due}` : ''}`);
    }
    if (restOpen.length > LIMIT) lines.push(`… и ещё ${restOpen.length - LIMIT}`);
    if (overdue.length) {
      lines.push('');
      lines.push(`⚠️ Просрочено: ${overdue.map((r) => `#${r.seq}`).join(', ')}`);
    }
  }

  lines.push('');
  lines.push(`${config.baseUrl}/${config.slug}/projects/${project.id}`);
  const text = lines.join('\n').slice(0, 3800);

  if (JSON_OUT) {
    console.log(JSON.stringify({
      mode, day, project: project.name,
      inWork: inWork.map((r) => r.seq),
      overdue: overdue.map((r) => r.seq),
      dueToday: dueToday.map((r) => r.seq),
      closedToday: closedToday.map((r) => r.seq),
      open: restOpen.length,
      text,
    }, null, 2));
    return;
  }

  if (DRY) {
    console.log(text);
    return;
  }

  const notify = JSON.parse(readFileSync(NOTIFY_FILE, 'utf8'));
  if (!notify.thread) {
    log(`в ${NOTIFY_FILE} нет thread — сначала завести тему и вписать её id`);
    process.exit(2);
  }
  const env = readFileSync(BRIDGE_ENV, 'utf8');
  const token = (env.match(/^BOT_TOKEN=(.+)$/m) || [])[1];
  if (!token) {
    log(`нет BOT_TOKEN в ${BRIDGE_ENV}`);
    process.exit(2);
  }
  const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      chat_id: notify.chat,
      message_thread_id: Number(notify.thread),
      text,
      disable_web_page_preview: true,
    }),
    signal: AbortSignal.timeout(15000),
  });
  const json = await res.json().catch(() => ({}));
  if (!json.ok) {
    log(`Telegram: ${json.description || res.status}`);
    process.exit(1);
  }
  console.log(`${mode}: отправлено в тему ${notify.thread} · message ${json.result.message_id}`);
}

// Запуск — только когда файл исполняют: импорт ради findNotifyFile не должен слать дайджест.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e) => {
    log(e.message);
    process.exit(1);
  });
}
