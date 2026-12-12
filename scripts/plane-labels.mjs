#!/usr/bin/env node
/**
 * @file scripts/plane-labels.mjs
 * @role Метки тем в проекте Plane: фиксированный список из 8–10 штук и создание
 *       недостающих (решение 12.12 — метки не выдумываем руками, а держим списком).
 * @exports PLAN_LABELS, planLabels (чистая часть для тестов)
 * @uses scripts/lib/plane-api.mjs
 * @invariants Ничего не удаляет и не перекрашивает: только создаёт недостающие,
 *             повторный прогон печатает «уже есть». Ключи не печатаются.
 *
 * Список — тот же, что у движка (`scripts/lib/plane-engine-core.mjs`, TOPIC_LABELS):
 * движок ставит метку по префиксу имени сессии, а этот скрипт держит метки в Plane.
 *
 * Использование:
 *   node scripts/plane-labels.mjs --dry-run [--project SES] [--slug workspace]
 *   node scripts/plane-labels.mjs --apply
 */
import { pathToFileURL } from 'node:url';
import { planeConfig, planeListAll, planeFetch, resolveProject } from './lib/plane-api.mjs';

/** Фиксированный список меток: имя → цвет (HEX). Порядок — порядок в списке Plane. */
export const PLAN_LABELS = [
  { name: 'Планер', color: '#0F62FE' },
  { name: 'Спираль', color: '#8A3FFC' },
  { name: 'Бот', color: '#1192E8' },
  { name: 'Портал', color: '#198038' },
  { name: 'Журнал', color: '#EE538B' },
  { name: 'Почта', color: '#BA4E00' },
  { name: 'Сервер', color: '#525252' },
  { name: 'Память', color: '#A56EFF' },
  { name: 'Плагины', color: '#007D79' },
  { name: 'GitHub', color: '#24292F' },
];

/**
 * Что создать и что уже есть. Чистая функция — тесты без сети.
 * @param {Array<{id?: string, name?: string}>} existing метки проекта из Plane
 * @param {Array<{name: string, color: string}>} [wanted]
 * @returns {{create: Array<{name: string, color: string}>, present: string[]}}
 */
export function planLabels(existing = [], wanted = PLAN_LABELS) {
  const have = new Set((existing || []).map((l) => String((l && l.name) || '').trim().toLowerCase()));
  const create = [];
  const present = [];
  for (const label of wanted) {
    if (have.has(label.name.toLowerCase())) present.push(label.name);
    else create.push(label);
  }
  return { create, present };
}

const argv = process.argv.slice(2);
const has = (flag) => argv.includes(flag);
const opt = (name, def = '') => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 && argv[i + 1] !== undefined ? argv[i + 1] : def;
};

async function main() {
  if (has('--help') || (!has('--apply') && !has('--dry-run'))) {
    console.log('метки тем: node scripts/plane-labels.mjs --dry-run | --apply [--project SES] [--slug workspace]');
    return;
  }
  const apply = has('--apply');
  const config = { ...planeConfig(), slug: opt('slug', process.env.PLANE_WORKSPACE_SLUG || 'workspace') };
  const project = await resolveProject(config, opt('project', 'SES'));
  const existing = await planeListAll(config, `/projects/${project.id}/labels/`);
  const { create, present } = planLabels(existing);

  console.log(`Метки проекта ${project.identifier}: есть ${present.length}, создать ${create.length}`);
  for (const name of present) console.log(`  = ${name}`);
  for (const label of create) console.log(`  + ${label.name} ${label.color}`);
  if (!apply) {
    console.log('dry-run: Plane не менялся; применить — флагом --apply');
    return;
  }
  let made = 0;
  for (const label of create) {
    try {
      await planeFetch(config, `/projects/${project.id}/labels/`, { method: 'POST', body: label });
      made += 1;
      console.log(`  ✔ создана метка ${label.name}`);
    } catch (e) {
      console.log(`  · метка ${label.name} не создалась: ${String(e.message).slice(0, 120)}`);
    }
  }
  console.log(`итог: создано ${made} из ${create.length}; повторный прогон покажет «есть ${present.length + made}»`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e) => {
    console.error('plane-labels:', e.message);
    process.exit(1);
  });
}
