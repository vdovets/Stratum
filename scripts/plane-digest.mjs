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
 *
 * Тема — infra/plane/hook/notify.json (`chat`, `thread`); токен бота —
 * /run/secrets/tgbridge.env. Расписание — schedule_create в DSH (08:00 и 20:00).
 */
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { planeConfig, planeListAll, resolveProject, issueUrl, mainRoot } from './lib/plane-api.mjs';

const argv = process.argv.slice(2);
const ALLOWED = new Set(['morning', 'evening', '--dry-run', '--json']);
const unknown = argv.filter((a) => !ALLOWED.has(a));
if (unknown.length) {
  console.error(`plane-digest: неизвестный аргумент: ${unknown.join(' ')}; допустимо: morning | evening | --dry-run | --json`);
  process.exit(2);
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

async function main() {
  const config = planeConfig();
  const project = await resolveProject(config, process.env.PLANE_PROJECT || '');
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
      lines.push(`⏳ Ждёт меня: ${waiting.map((r) => `#${r.seq}`).join(', ')}`);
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
