#!/usr/bin/env node
/**
 * @file scripts/plane-laws.mjs
 * @role Текст страниц-зеркал «Законы» для Plane: заголовки, дата, хеш коммита, ссылки.
 * @exports — (CLI)
 * @uses git (только чтение; сеть не нужна)
 * @invariants Полного текста документов не копируем; хеш и дата — из git, не из головы.
 *
 * Зачем: в этой сборке Plane страницы есть только в интерфейсе (API v1 — 404),
 * поэтому текст собирает скрипт, а в UI он вставляется вручную. Хеш — последний
 * коммит канонических документов проекта: страница показывает, какая редакция
 * правил в ней отражена, и после правки документов пересобирается.
 *
 * Использование:
 *   node scripts/plane-laws.mjs                    # страница «Законы» (одна)
 *   node scripts/plane-laws.mjs --project SES      # одна страница
 *   node scripts/plane-laws.mjs --out /tmp/laws    # WORKS.txt, SES.txt, …
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..');
const GIT_BLOB = 'https://github.com/vdovets/Stratum/blob/main';
const PLANE = 'https://plane.offlinenet.io';

const argv = process.argv.slice(2);
const opt = (name, def = '') => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 && argv[i + 1] !== undefined ? argv[i + 1] : def;
};

/** Проект Plane, в котором живёт страница «Законы». Один: канон 12.12 — */
/** пространство workspace и проект-список «Сессии»; задачи = сессии DSH. */
const PROJECTS = [
  {
    id: 'SES',
    space: 'workspace',
    projectId: '31f67cdb-b140-4217-87e4-de29fa3bee28',
    name: 'Сессии',
    files: ['AGENTS.md', 'docs/spiral/protocol.md', 'docs/planedhs.md', 'docs/plane-sessions.md', 'docs/plane-engine.md'],
    links: [
      ['Менять в git', `${GIT_BLOB}/AGENTS.md`],
      ['Протокол сессии', `${GIT_BLOB}/docs/spiral/protocol.md`],
      ['Движок сессий', `${GIT_BLOB}/docs/planedhs.md`],
      ['Контракт сессии', `${GIT_BLOB}/docs/plane-sessions.md`],
    ],
    body: [
      'Git — источник правды, Plane — зеркало: правила, код и документы живут в репозитории; правка в Plane без git остаётся пометкой.',
      'Рамка: сессия начинается с цели и плана; каждый блок кончается строкой «Простыми словами».',
      'Одна сессия = одна задача: в имени один номер (SES-12); второй номер — в описании и комментарии, не в имени.',
      'Имя сессии: «<Тема> · <код задачи> <короткое имя>»; имя ≤ 40 символов, вся строка ≤ 60.',
      'Тема — метка (Labels) в задаче Plane, не текст описания; DSH хранит тему префиксом в имени.',
      'Статусы: Входящие → Бэклог → В работе → Ждёт меня → Готово; старт сессии — «В работе», финиш — «Готово».',
      'Архив закрывает задачу с окном склейки 5 минут.',
      'Три стража: Логик и Навигатор параллельно, Методист форком; отчёт кончается строкой «стражи: логик N, навигатор M, методист K».',
      'Журнал: инциденты — docs/spiral/incidents/, уроки и плейбуки — docs/spiral/, прогоны — docs/reports/spiral/.',
      'Сверка: node scripts/plane-reconcile.mjs --dry-run — «задача без сессии», «сессия без задачи», пара WorkSpace.',
      'Границы: удаление, прод, DNS, сертификаты и платные ресурсы — только с «да» владельца.',
    ],
  },
];
/** Последний коммит файла: `{ sha, date }`. Нет файла — ошибка, а не молчание. */
function lastCommit(file) {
  const out = execFileSync('git', ['-C', ROOT, 'log', '-1', '--format=%h|%ad|%ct', '--date=short', '--', file], {
    encoding: 'utf8',
  }).trim();
  if (!out) throw new Error(`git log не нашёл коммитов для ${file}`);
  const [sha, date, ts] = out.split('|');
  return { sha, date, ts: Number(ts) };
}

/** Каноническая редакция проекта: самый свежий коммит его документов. */
function edition(files) {
  const commits = files.map(lastCommit).sort((a, b) => b.ts - a.ts);
  return commits[0];
}

/** Сегодняшняя дата в Москве: дата снимка в странице. */
function today() {
  const parts = new Intl.DateTimeFormat('ru-RU', {
    timeZone: 'Europe/Moscow', day: '2-digit', month: '2-digit', year: 'numeric',
  }).formatToParts(new Date());
  const get = (t) => parts.find((p) => p.type === t)?.value || '';
  return `${get('day')}.${get('month')}.${get('year')}`;
}

/** `2026-12-11` → `11.12.2026`. */
function ruDate(iso) {
  const [y, m, d] = String(iso).split('-');
  return `${d}.${m}.${y}`;
}

/** Полный текст страницы проекта: шапка, ссылки, тело. */
function render(project) {
  const ed = edition(project.files);
  const lines = [
    'Зеркало правил. Источник правды — git; здесь заголовки и ссылки, без полного текста.',
    `Обновлено: ${today()} · правила в редакции ${ed.sha} (${ruDate(ed.date)})`,
    ...project.links.map(([label, url]) => `${label}: ${url}`),
    `Как обновлять: ${GIT_BLOB}/docs/plane-laws.md`,
    '',
    ...project.body,
  ];
  return `${lines.join('\n')}\n`;
}

/** URL раздела Pages проекта — для отчёта и документа. */
function pagesUrl(project) {
  return `${PLANE}/${project.space}/projects/${project.projectId}/pages/`;
}

const wanted = opt('project').toUpperCase();
const outDir = opt('out');
const selected = wanted ? PROJECTS.filter((p) => p.id === wanted) : PROJECTS;
if (!selected.length) {
  console.error(`plane-laws: нет проекта «${wanted}»; есть: ${PROJECTS.map((p) => p.id).join(', ')}`);
  process.exit(1);
}

if (outDir) {
  mkdirSync(outDir, { recursive: true });
  for (const p of selected) {
    const file = join(outDir, `${p.id}.txt`);
    writeFileSync(file, render(p), 'utf8');
    console.log(`${file}  ${pagesUrl(p)}`);
  }
} else if (wanted) {
  process.stdout.write(render(selected[0]));
} else {
  for (const p of selected) {
    console.log(`=== ${p.id} · ${pagesUrl(p)} ===`);
    process.stdout.write(render(p));
    console.log('');
  }
}
