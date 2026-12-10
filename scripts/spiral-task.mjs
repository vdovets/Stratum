#!/usr/bin/env node
/**
 * @file scripts/spiral-task.mjs
 * @role Сессия ↔ задача Spiral: старт по SPIRAL-N, комментарии [шаг]/[итог],
 *       статус из PR (мерж → «Готово», открыт → «Ждёт меня»).
 * @exports — (CLI)
 * @uses scripts/lib/plane-api.mjs, secrets/gh-token (только чтение PR)
 * @invariants Токены не печатаются. Задачу без «Цель»/«Готово, когда» в работу
 *             не переводим: это гейт §12, а не пожелание.
 *
 * Использование:
 *   node scripts/spiral-task.mjs start SPIRAL-7 --session "Spiral Stratum 2"
 *   node scripts/spiral-task.mjs finish SPIRAL-7 --session "Spiral Stratum 2" --pr 392
 *   node scripts/spiral-task.mjs sync SPIRAL-7 --pr 392
 *   node scripts/spiral-task.mjs status SPIRAL-7
 */
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import {
  planeConfig, planeFetch, resolveProject, resolveIssue, resolveState,
  issueUrl, mainRoot,
} from './lib/plane-api.mjs';

const argv = process.argv.slice(2);
const cmd = argv[0];
const opt = (name, def = '') => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 && argv[i + 1] !== undefined ? argv[i + 1] : def;
};
const dry = argv.includes('--dry-run');

function die(message) {
  console.error('ОШИБКА:', message);
  process.exit(1);
}

function escapeHtml(text) {
  return String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** SPIRAL-7 → проект SPIRAL и ссылка #7; #7 — проект из --project. */
function splitRef(ref) {
  const full = String(ref || '').trim();
  const match = full.match(/^([A-Za-z][A-Za-z0-9_]*)-(\d+)$/);
  if (match) return { project: match[1], issue: `#${match[2]}` };
  if (/^#\d+$/.test(full)) return { project: opt('project'), issue: full };
  die(`ссылка на задачу: SPIRAL-7 или #7 (для #7 нужен --project)`);
}

async function openTask() {
  const { project: projectRef, issue: issueRef } = splitRef(argv[1]);
  const config = planeConfig();
  const project = await resolveProject(config, projectRef);
  const issue = await resolveIssue(config, project.id, issueRef);
  return { config, project, issue };
}

async function setState(config, project, issue, name) {
  const state = await resolveState(config, project.id, name);
  await planeFetch(config, `/projects/${project.id}/issues/${issue.id}/`, {
    method: 'PATCH',
    body: { state: state.id },
  });
  return state.name;
}

async function comment(config, project, issue, text) {
  await planeFetch(config, `/projects/${project.id}/issues/${issue.id}/comments/`, {
    method: 'POST',
    body: { comment_html: `<p>${escapeHtml(text)}</p>` },
  });
}

/** Состояние PR из GitHub; без токена или сети — null, решение остаётся за сессией. */
async function pullState(number) {
  const tokenFile = join(mainRoot(), 'secrets', 'gh-token');
  if (!number || !existsSync(tokenFile)) return null;
  try {
    const token = readFileSync(tokenFile, 'utf8').trim();
    const res = await fetch(
      `https://api.github.com/repos/vdovets/Stratum/pulls/${encodeURIComponent(number)}`,
      { headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json' },
        signal: AbortSignal.timeout(15000) });
    if (!res.ok) return null;
    const pr = await res.json();
    return { number: pr.number, state: pr.state, merged: Boolean(pr.merged), url: pr.html_url };
  } catch {
    return null;
  }
}

function summary(issue) {
  return `#${issue.sequence_id} ${issue.name}`;
}

async function start() {
  const { config, project, issue } = await openTask();
  const description = (issue.description_html || '').replace(/<[^>]+>/g, ' ');
  const missing = ['Цель', 'Готово, когда'].filter((part) => !description.includes(part));
  if (missing.length) {
    die(`${summary(issue)}: нет «${missing.join('», «')}» — в работу не берём (§12)`);
  }
  const session = opt('session', 'сессия DSH');
  if (dry) {
    console.log(`${summary(issue)}: будет «В работе» и комментарий [шаг] (${session})`);
    console.log(issueUrl(config, { ...issue, project: project.id }));
    return;
  }
  const state = await setState(config, project, issue, 'В работе');
  await comment(config, project, issue,
    `[шаг] ${session}: задача взята в работу. Цель и приёмка на месте.`);
  console.log(`${summary(issue)} → «${state}»`);
  console.log(issueUrl(config, { ...issue, project: project.id }));
}

async function finish(withComment) {
  const { config, project, issue } = await openTask();
  const pr = await pullState(opt('pr'));
  if (opt('pr') && !pr) {
    console.error(`ВНИМАНИЕ: PR #${opt('pr')} не прочитан (нет токена, сети или доступ) — статус «Ждёт меня»`);
  }
  const requested = opt('state');
  const target = requested || (pr ? (pr.merged ? 'Готово' : 'Ждёт меня') : 'Ждёт меня');
  if (dry) {
    console.log(`${summary(issue)}: будет «${target}»${withComment ? ' и комментарий [итог]' : ''}`);
    console.log(issueUrl(config, { ...issue, project: project.id }));
    return;
  }
  const state = await setState(config, project, issue, target);
  if (withComment) {
    const session = opt('session', 'сессия DSH');
    const link = pr ? ` PR ${pr.url} (${pr.merged ? 'влит' : 'открыт'})` : '';
    const note = opt('note');
    await comment(config, project, issue,
      `[итог] ${session}: задача закрыта или передана.${link}${note ? ' ' + note : ''}`);
  }
  console.log(`${summary(issue)} → «${state}»${pr ? ` (PR #${pr.number})` : ''}`);
  console.log(issueUrl(config, { ...issue, project: project.id }));
}

async function status() {
  const { config, project, issue } = await openTask();
  const states = await planeFetch(config, `/projects/${project.id}/states/`);
  const state = (states.results || states).find((item) => item.id === issue.state);
  console.log(`${summary(issue)} — «${state ? state.name : '—'}»`);
  console.log(issueUrl(config, { ...issue, project: project.id }));
}

async function main() {
  if (cmd === 'start') return start();
  if (cmd === 'finish') return finish(true);
  if (cmd === 'sync') return finish(false);
  if (cmd === 'status') return status();
  die('команда: start|finish|sync|status <SPIRAL-N> [--session …] [--pr N] [--state …] [--note …]');
}

main().catch((error) => die(error.message));
