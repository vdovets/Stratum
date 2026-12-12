#!/usr/bin/env node
/**
 * @file scripts/plane-migrate.mjs
 * @role Перенос открытых задач из пространства `stratum` в проект-список
 *       «Сессии» пространства `workspace` (решение владельца 2026-12-12).
 * @exports — (CLI)
 * @uses scripts/lib/plane-api.mjs
 * @invariants Только через API Plane (без базы); сначала `--dry-run`, запись —
 *             `--apply`; исходные задачи закрываются, а не удаляются.
 *
 * Почему пересоздание, а не перенос: в Plane задача живёт внутри проекта
 * внутри пространства, «перенести между пространствами» нельзя — только
 * создать заново. Номера в новом проекте начнутся с 1; старые остаются историей.
 *
 * Использование:
 *   node scripts/plane-migrate.mjs                     # dry-run: таблица «было → станет»
 *   node scripts/plane-migrate.mjs --apply             # создать, связать, закрыть исходные
 *   node scripts/plane-migrate.mjs --apply --keep-source  # создать и связать, исходные не закрывать
 *
 * Коды выхода: 0 — ок, 1 — ошибка.
 */
import { planeConfig, planeFetch, planeListAll } from './lib/plane-api.mjs';

const SOURCE_SLUG = 'stratum';
const TARGET_SLUG = 'workspace';
const TARGET_PROJECT = 'Сессии';
const TARGET_IDENTIFIER = 'SES';
const SOURCE_PROJECTS = ['SO', 'SPIRAL', 'ND'];

const argv = process.argv.slice(2);
const has = (f) => argv.includes(f);
const opt = (name, def = '') => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 && argv[i + 1] !== undefined ? argv[i + 1] : def;
};

const STATES = [
  { name: 'Бэклог', group: 'backlog', color: '#60646C' },
  { name: 'В работе', group: 'started', color: '#F59E0B' },
  { name: 'Ждёт меня', group: 'started', color: '#3B82F6' },
  { name: 'Готово', group: 'completed', color: '#46A758' },
];

function die(message) {
  console.error('plane-migrate:', message);
  process.exit(1);
}

/** Проект-цель: найти по имени или создать. */
async function ensureProject(cfg) {
  const projects = await planeListAll(cfg, '/projects/');
  const found = projects.find((p) => p.name.toLowerCase() === TARGET_PROJECT.toLowerCase());
  if (found) return { project: found, created: false };
  if (!has('--apply')) return { project: { name: TARGET_PROJECT, identifier: TARGET_IDENTIFIER, id: '(будет создан)' }, created: true };
  const project = await planeFetch(cfg, '/projects/', {
    method: 'POST',
    body: {
      name: TARGET_PROJECT,
      identifier: TARGET_IDENTIFIER,
      description: 'Список задач-сессий: одна задача = одна сессия DSH. Тема — метка. Пока в DSH нет папок, проект один.',
    },
  });
  return { project, created: true };
}

/** Состояния: создать недостающие, вернуть карту «имя → id». */
async function ensureStates(cfg, projectId) {
  if (String(projectId).startsWith("(")) return new Map();
  const states = await planeListAll(cfg, `/projects/${projectId}/states/`);
  const byName = new Map(states.map((s) => [s.name.toLowerCase(), s]));
  for (const want of STATES) {
    if (byName.has(want.name.toLowerCase())) continue;
    if (!has('--apply')) continue;
    const created = await planeFetch(cfg, `/projects/${projectId}/states/`, {
      method: 'POST',
      body: { name: want.name, group: want.group, color: want.color },
    });
    byName.set(want.name.toLowerCase(), created);
  }
  return byName;
}

/** Открытые задачи источника: группа состояния backlog/unstarted/started. */
async function openIssues(cfg, identifiers) {
  const out = [];
  for (const project of await planeListAll(cfg, '/projects/')) {
    if (!identifiers.includes(project.identifier)) continue;
    const states = await planeListAll(cfg, `/projects/${project.id}/states/`);
    const groupOf = new Map(states.map((s) => [s.id, s.group]));
    const issues = await planeListAll(cfg, `/projects/${project.id}/issues/`);
    for (const issue of issues) {
      const group = groupOf.get(issue.state);
      if (!['backlog', 'unstarted', 'started'].includes(group)) continue;
      out.push({ ...issue, ref: `${project.identifier}-${issue.sequence_id}`, project, group });
    }
  }
  return out;
}

/** Куда ляжет задача: состояние по группе, родитель — по ref. */
function targetStateName(group) {
  return group === 'started' ? 'В работе' : 'Бэклог';
}

async function main() {
  const source = planeConfig();
  const cfgSource = { ...source, slug: SOURCE_SLUG };
  const cfgTarget = { ...source, slug: TARGET_SLUG };

  const { project, created } = await ensureProject(cfgTarget);
  console.log(`проект-цель: ${project.name} (${project.identifier})${created ? ' — будет создан' : ''}`);
  const states = await ensureStates(cfgTarget, project.id);
  const issues = await openIssues(cfgSource, SOURCE_PROJECTS);
  if (!issues.length) {
    console.log('открытых задач в источнике нет');
    return;
  }

  const byRef = new Map(issues.map((i) => [i.ref, i]));
  const plan = issues.map((issue, index) => ({
    source: issue.ref,
    sourceId: issue.id,
    name: issue.name,
    state: targetStateName(issue.group),
    priority: issue.priority,
    target: `${project.identifier}-${index + 1}`,
    parentRef: issue.parent ? (issues.find((x) => x.id === issue.parent) || {}).ref : undefined,
  }));

  console.log('\nбыло → станет:');
  for (const row of plan) {
    console.log(`  ${row.source.padEnd(10)} → ${row.target.padEnd(8)} [${row.state}] ${row.name.slice(0, 60)}${row.parentRef ? ` (под ${row.parentRef})` : ''}`);
  }
  if (!has('--apply')) {
    console.log('\ndry-run: ничего не изменено. Запись — флагом --apply');
    return;
  }

  // 1. Создать задачи, запомнить соответствие.
  const createdMap = new Map();
  for (const issue of issues) {
    const state = states.get(targetStateName(issue.group).toLowerCase());
    const body = {
      name: issue.name,
      description_html: issue.description_html || '<p></p>',
      priority: issue.priority || 'none',
    };
    if (state) body.state = state.id;
    if (issue.target_date) body.target_date = String(issue.target_date).slice(0, 10);
    const fresh = await planeFetch(cfgTarget, `/projects/${project.id}/issues/`, { method: 'POST', body });
    createdMap.set(issue.ref, fresh);
    console.log(`создана ${project.identifier}-${fresh.sequence_id} ← ${issue.ref}`);
  }

  // 2. Родительские связи (второй проход: родитель уже создан).
  for (const issue of issues) {
    if (!issue.parent) continue;
    const parentSrc = issues.find((x) => x.id === issue.parent);
    if (!parentSrc) continue;
    const child = createdMap.get(issue.ref);
    const parent = createdMap.get(parentSrc.ref);
    if (!child || !parent) continue;
    await planeFetch(cfgTarget, `/projects/${project.id}/issues/${child.id}/`, { method: 'PATCH', body: { parent: parent.id } });
    console.log(`родитель: ${project.identifier}-${child.sequence_id} → ${project.identifier}-${parent.sequence_id}`);
  }

  // 3. Комментарий-след и закрытие исходной.
  for (const issue of issues) {
    const fresh = createdMap.get(issue.ref);
    const url = `${source.baseUrl}/${SOURCE_SLUG}/projects/${issue.project.id}/issues/${issue.id}`;
    await planeFetch(cfgTarget, `/projects/${project.id}/issues/${fresh.id}/comments/`, {
      method: 'POST',
      body: { comment_html: `<p>Перенесено из <a href="${url}">${issue.ref}</a> 2026-12-12.</p>` },
    });
    if (has('--keep-source')) continue;
    const doneStates = await planeListAll(cfgSource, `/projects/${issue.project.id}/states/`);
    const done = doneStates.find((s) => s.group === 'completed');
    if (done) {
      await planeFetch(cfgSource, `/projects/${issue.project.id}/issues/${issue.id}/`, { method: 'PATCH', body: { state: done.id } });
    }
    await planeFetch(cfgSource, `/projects/${issue.project.id}/issues/${issue.id}/comments/`, {
      method: 'POST',
      body: { comment_html: `<p>Перенесено в ${TARGET_SLUG}/${TARGET_PROJECT}: ${project.identifier}-${fresh.sequence_id} (12.12). История остаётся здесь.</p>` },
    });
    console.log(`закрыта ${issue.ref} → ${project.identifier}-${fresh.sequence_id}`);
  }
  console.log('\nготово');
}

main().catch((e) => die(e.message));
