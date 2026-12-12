#!/usr/bin/env node
/**
 * @file scripts/session-name.mjs
 * @role Имя сессии по правилу `<Тема> · <код задачи> <короткое имя>`: предложение
 *       темы и имени, проверка границ и применение (создать задачу, переименовать сессию).
 * @exports THEMES, themeOf, shortName, compose, validate, suggest
 * @uses scripts/lib/plane-api.mjs, scripts/lib/dsh-api.mjs
 * @invariants Границы правила (`docs/planedhs.md` §3.7): имя ≤ 40, вся строка ≤ 60,
 *             в строке ровно один номер задачи. Ключи не печатаются.
 *
 * Диалог на старте (`SES-17`): агент показывает окно с предложенной темой и именем,
 * человек правит только название — дальше задача создаётся, номер ставится в имя.
 *
 * Использование:
 *   node scripts/session-name.mjs suggest --title "…" [--goal "…"] [--json]
 *   node scripts/session-name.mjs check --name "Планер · SES-15 Движок"
 *   node scripts/session-name.mjs apply --session <id> --name "Планер · SES-15 Движок"
 *   node scripts/session-name.mjs apply --session <id> --name "Планер · Движок" --create-task
 */
import { pathToFileURL } from 'node:url';
import { planeConfig, planeListAll, planeFetch, resolveProject, resolveState, resolveMember } from './lib/plane-api.mjs';
import { dshClient } from './lib/dsh-api.mjs';

/** Темы: ключевые слова → название темы. Расширять списком, а не правкой кода ветвлений. */
export const THEMES = [
  { theme: 'Планер', words: ['планер', 'plane', 'движок', 'сверк', 'сесси', 'задач'] },
  { theme: 'Спираль', words: ['спирал', 'страж', 'виток', 'логик', 'методист', 'навигатор'] },
  { theme: 'Бот', words: ['бот', 'tgbridge', 'telegram', 'телеграм', 'тема', 'топик', 'топик'] },
  { theme: 'Портал', words: ['портал', 'core.', 'страниц', 'ui', 'интерфейс'] },
  { theme: 'Журнал', words: ['журнал', 'journal', 'пост', 'editorial'] },
  { theme: 'Почта', words: ['почт', 'mail', 'smtp', 'dkim', 'dmarc', 'письм'] },
  { theme: 'Сервер', words: ['сервер', 'хост', 'host', 'portainer', 'docker', 'стек', 'nginx', 'kuma'] },
  { theme: 'Экономия', words: ['токен', 'token', 'контекст', 'сжати', 'расход'] },
  { theme: 'Память', words: ['памят', 'карта', 'knowledge', 'recall', 'истори', 'сессион'] },
  { theme: 'Долги', words: ['долг', 'ledger', 'backlog', 'бэклог', 'очеред'] },
  { theme: 'GitHub', words: ['github', 'pr ', 'pull request', 'ci ', 'actions'] },
  { theme: 'Аналитика', words: ['аналитик', 'analytics', 'график', 'метрик'] },
  { theme: 'Плагины', words: ['плагин', 'plugin', 'скилл', 'skill'] },
];

/** Тема по префиксу `[Тема]` / «Тема:», затем по ключевым словам, иначе «Разное». */
export function themeOf({ title = '', goal = '' } = {}) {
  const text = `${title} ${goal}`.toLowerCase();
  const prefix = String(title || '').match(/^\s*(?:\[([^\]]{2,30})\]|Тема\s*[::]\s*([^—–|·,«»"]{2,30}))/);
  if (prefix) {
    const raw = (prefix[1] || prefix[2] || '').trim();
    if (raw) return raw.charAt(0).toUpperCase() + raw.slice(1);
  }
  const scored = THEMES.map((t) => ({ theme: t.theme, hits: t.words.filter((w) => text.includes(w)).length }))
    .filter((t) => t.hits > 0)
    .sort((a, b) => b.hits - a.hits);
  return scored.length ? scored[0].theme : 'Разное';
}

/** Короткое имя: без темы, номеров задач и служебных фигур, до `max` символов по слову. */
export function shortName(title, { theme = '', max = 40 } = {}) {
  let text = String(title || '')
    .replace(/^\s*(?:\[[^\]]{2,30}\]|Тема\s*[::]\s*)/, ' ')
    .replace(/\b[A-Z][A-Z0-9]{1,5}-\d+\b/g, ' ')
    .replace(/\s*[·|—–-]\s*/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (theme && text.toLowerCase().startsWith(theme.toLowerCase())) text = text.slice(theme.length).trim();
  if (!text) return '';
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const space = cut.lastIndexOf(' ');
  return (space > max * 0.5 ? cut.slice(0, space) : cut).trim();
}

/** Итоговая строка правила: `<Тема> · [<код>] <имя>`. */
export function compose({ theme = 'Разное', code = '', name = '' } = {}) {
  const head = code ? `${theme} · ${code}` : `${theme} ·`;
  return `${head} ${name}`.trim().replace(/\s+/g, ' ');
}

/**
 * Проверка границ правила. Замечания — списком; `ok` — пусто.
 * @param {string} full
 * @returns {{ok: boolean, problems: string[], ids: string[], theme: string, name: string}}
 */
export function validate(full) {
  const text = String(full || '').trim();
  const problems = [];
  const ids = [...text.matchAll(/\b([A-Z][A-Z0-9]{1,5}-\d+)\b/g)].map((m) => m[1]);
  const [themePart, ...rest] = text.split('·');
  const theme = (themePart || '').trim();
  const tail = rest.join('·').trim();
  const name = tail.replace(/^[A-Z][A-Z0-9]{1,5}-\d+\s*/, '').trim();
  if (!text) problems.push('пустое имя');
  if (!theme) problems.push('нет темы до «·»');
  if (ids.length > 1) problems.push(`в имени ${ids.length} номера (${ids.join(', ')}) — должен быть один (§3.7)`);
  if (name.length > 40) problems.push(`имя ${name.length} символов — предел 40`);
  if (text.length > 60) problems.push(`вся строка ${text.length} символов — предел 60`);
  return { ok: problems.length === 0, problems, ids, theme, name };
}

/**
 * Предложение для окна на старте: тема, короткое имя, итоговая строка.
 * @param {{title?: string, goal?: string, code?: string}} input
 * @returns {{theme: string, name: string, full: string, check: object}}
 */
export function suggest({ title = '', goal = '', code = '' } = {}) {
  const theme = themeOf({ title, goal });
  const room = Math.max(12, 60 - theme.length - code.length - 6);
  const name = shortName(title || goal, { theme, max: Math.min(40, room) });
  const full = compose({ theme, code, name });
  return { theme, name, full, check: validate(full) };
}

const argv = process.argv.slice(2);
const cmd = argv[0];
const has = (flag) => argv.includes(flag);
const opt = (name, def = '') => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 && argv[i + 1] !== undefined ? argv[i + 1] : def;
};

async function main() {
  if (!cmd || cmd === 'help') {
    console.log('команды: suggest | check | apply');
    return;
  }
  if (cmd === 'suggest') {
    const result = suggest({ title: opt('title'), goal: opt('goal'), code: opt('code') });
    if (has('--json')) { console.log(JSON.stringify(result, null, 2)); return; }
    console.log(`тема:   ${result.theme}`);
    console.log(`имя:    ${result.name}`);
    console.log(`строка: ${result.full}`);
    for (const p of result.check.problems) console.log(`  · ${p}`);
    return;
  }
  if (cmd === 'check') {
    const result = validate(opt('name'));
    if (has('--json')) { console.log(JSON.stringify(result, null, 2)); return; }
    console.log(result.ok ? `ок: ${result.theme} · ${result.name}` : `нет: ${result.problems.join('; ')}`);
    process.exit(result.ok ? 0 : 1);
  }
  if (cmd === 'apply') {
    const sessionId = opt('session');
    const name = opt('name');
    if (!sessionId || !name) { console.error('plane-session-name: нужны --session и --name'); process.exit(2); }
    const check = validate(name);
    if (!check.ok) { console.error(`plane-session-name: ${check.problems.join('; ')}`); process.exit(2); }

    let code = check.ids[0] || '';
    if (!code && has('--create-task')) {
      const config = { ...planeConfig(), slug: opt('slug', process.env.PLANE_WORKSPACE_SLUG || 'workspace') };
      const project = await resolveProject(config, opt('project', 'SES'));
      const state = await resolveState(config, project.id, opt('state', 'В работе'));
      const body = { name: check.name, priority: opt('priority', 'high') };
      if (state) body.state = state.id;
      try {
        body.assignees = [(await resolveMember(config, project.id, opt('assignee', 'DSH Агент'))).id];
      } catch { /* исполнителя нет — задача всё равно создаётся */ }
      const created = await planeFetch(config, `/projects/${project.id}/issues/`, { method: 'POST', body });
      code = `${project.identifier}-${created.sequence_id}`;
      console.log(`задача: ${code} ${created.name}`);
    }
    const finalName = code && !name.includes(code) ? compose({ theme: check.theme, code, name: check.name }) : name;
    const finalCheck = validate(finalName);
    if (!finalCheck.ok) { console.error(`plane-session-name: ${finalCheck.problems.join('; ')}`); process.exit(2); }
    const { api } = await dshClient();
    await api.call('session/rename', { request: { sessionId, title: finalName } });
    console.log(`сессия переименована: ${finalName}`);
    if (code) {
      const config = { ...planeConfig(), slug: opt('slug', process.env.PLANE_WORKSPACE_SLUG || 'workspace') };
      const projects = await planeListAll(config, '/projects/');
      const project = projects.find((p) => p.identifier === code.split('-')[0]);
      if (project) console.log(`${config.baseUrl}/${config.slug}/projects/${project.id}`);
    }
    return;
  }
  console.error(`plane-session-name: неизвестная команда: ${cmd}`);
  process.exit(2);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e) => { console.error('plane-session-name:', e.message); process.exit(1); });
}
