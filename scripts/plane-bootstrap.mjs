#!/usr/bin/env node
/**
 * @file scripts/plane-bootstrap.mjs
 * @role Разовая настройка проекта в Plane: «Наши дела» и доска Бэклог / В работе / Ждёт меня / Готово.
 * @exports — (CLI)
 * @uses scripts/lib/plane-api.mjs
 * @invariants Токен читается из секрета и в вывод не попадает; повторный запуск ничего не ломает.
 *
 * Зачем: после первого входа владельца нужно завести проект и статусы. Руками это
 * шесть кликов по канбану, скриптом — одна команда и запись в docs о том, что создано.
 * Операция идемпотентна: проект и статусы ищутся по имени, лишнее не дублируется.
 *
 * Использование:
 *   node scripts/plane-bootstrap.mjs                # создать/дополнить проект «Наши дела»
 *   node scripts/plane-bootstrap.mjs --dry-run      # только показать, что будет сделано
 *   node scripts/plane-bootstrap.mjs --name «…» --identifier ND
 */
import { planeConfig, planeFetch, planeListAll } from './lib/plane-api.mjs';

const argv = process.argv.slice(2);
const has = (flag) => argv.includes(flag);
const opt = (name, def = '') => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 && argv[i + 1] !== undefined ? argv[i + 1] : def;
};

const PROJECT_NAME = opt('name', 'Наши дела');
const IDENTIFIER = (opt('identifier', 'ND') || 'ND').toUpperCase();
const DRY = has('--dry-run');

/** Доска: порядок и цвета как в решении владельца. */
const BOARD = [
  { name: 'Бэклог', group: 'backlog', color: '#6b7280' },
  { name: 'В работе', group: 'started', color: '#3b82f6' },
  { name: 'Ждёт меня', group: 'started', color: '#f59e0b' },
  { name: 'Готово', group: 'completed', color: '#16a34a' },
];

function log(message) {
  console.log(message);
}

async function ensureProject(config) {
  const projects = await planeListAll(config, '/projects/');
  const existing = projects.find((p) =>
    String(p.name || '').toLowerCase() === PROJECT_NAME.toLowerCase()
    || String(p.identifier || '').toUpperCase() === IDENTIFIER);
  if (existing) {
    log(`проект уже есть: ${existing.name} (${existing.identifier}, ${existing.id})`);
    return { project: existing, created: false };
  }
  if (DRY) {
    log(`[dry-run] создать проект «${PROJECT_NAME}» (${IDENTIFIER})`);
    return { project: null, created: true };
  }
  const project = await planeFetch(config, '/projects/', {
    method: 'POST',
    body: { name: PROJECT_NAME, identifier: IDENTIFIER },
  });
  log(`проект создан: ${project.name} (${project.identifier}, ${project.id})`);
  return { project, created: true };
}

async function ensureStates(config, projectId) {
  const existing = await planeListAll(config, `/projects/${projectId}/states/`);
  const byName = new Map(existing.map((s) => [String(s.name || '').toLowerCase(), s]));
  const added = [];
  for (const want of BOARD) {
    const hit = byName.get(want.name.toLowerCase());
    if (hit) {
      log(`статус на месте: ${want.name} (${hit.group})`);
      continue;
    }
    if (DRY) {
      log(`[dry-run] добавить статус «${want.name}» (${want.group})`);
      continue;
    }
    const created = await planeFetch(config, `/projects/${projectId}/states/`, {
      method: 'POST',
      body: { name: want.name, group: want.group, color: want.color },
    });
    added.push(created.name);
    log(`статус создан: ${created.name} (${created.group})`);
  }
  return added;
}

async function main() {
  const config = planeConfig();
  log(`воркспейс: ${config.slug} · ${config.baseUrl}`);
  const { project, created } = await ensureProject(config);
  if (!project) {
    log('дальше — после реального создания проекта (dry-run)');
    return;
  }
  const added = await ensureStates(config, project.id);

  if (!created && added.length === 0) log('доска уже собрана — ничего не меняли');
  log('');
  log(`проект: ${config.baseUrl}/${config.slug}/projects/${project.id}`);
  log(`статусов в проекте: ${(await planeListAll(config, `/projects/${project.id}/states/`)).length}`);
}

main().catch((e) => {
  console.error('plane-bootstrap:', e.message);
  process.exit(1);
});
