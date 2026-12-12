// Общий клиент Plane API для скриптов: настройка из секретов, запросы, пагинация.
//
// Настройка — файл secrets/plane.env основного дерева (в git не попадает):
//   PLANE_BASE_URL=https://plane.offlinenet.io
//   PLANE_WORKSPACE_SLUG=stratum
//   PLANE_API_KEY=<PAT из Workspace settings → API tokens>
//
// Переменные окружения с теми же именами главнее файла (удобно для разового прогона).
// Slug может переопределить потребитель: дайджест берёт `workspaceSlug` из
// infra/plane/hook/notify.json, потому что после миграции 12.12 файл секретов
// ещё помнит удалённое пространство `stratum`.
import { readFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const HERE = dirname(fileURLToPath(import.meta.url));

/** Каталог основного дерева: в worktree секреты лежат там, а не рядом. */
export function mainRoot() {
  try {
    const common = execFileSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], {
      cwd: join(HERE, '..'),
      encoding: 'utf8',
    }).trim();
    return dirname(common);
  } catch {
    return join(HERE, '..', '..');
  }
}

function parseEnv(text) {
  const out = {};
  for (const line of text.split('\n')) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
    if (m) out[m[1]] = m[2].trim().replace(/^["']|["']$/g, '');
  }
  return out;
}

/** Настройка: файл секретов + переменные окружения. Ключ наружу не печатается. */
export function planeConfig() {
  // Порядок: явный PLANE_ENV_FILE → /run/secrets/plane.env (как у MCP) → secrets/ дерева.
  const candidates = [
    process.env.PLANE_ENV_FILE,
    '/run/secrets/plane.env',
    join(mainRoot(), 'secrets', 'plane.env'),
  ].filter(Boolean);
  const file = candidates.find((p) => existsSync(p)) || candidates[candidates.length - 1];
  const fromFile = existsSync(file) ? parseEnv(readFileSync(file, 'utf8')) : {};
  const config = {
    baseUrl: (process.env.PLANE_BASE_URL || fromFile.PLANE_BASE_URL || '').replace(/\/+$/, ''),
    slug: process.env.PLANE_WORKSPACE_SLUG || fromFile.PLANE_WORKSPACE_SLUG || '',
    apiKey: process.env.PLANE_API_KEY || fromFile.PLANE_API_KEY || '',
  };
  if (!config.baseUrl || !config.slug || !config.apiKey) {
    throw new Error(
      `нет настройки Plane (${file}): нужны PLANE_BASE_URL, PLANE_WORKSPACE_SLUG, PLANE_API_KEY`,
    );
  }
  return config;
}

/** Один запрос к API Plane. Кидает Error с кодом и телом при ошибке. */
/** Один запрос к API Plane. Кидает Error с кодом и телом при ошибке.
 *
 * 429 — лимит 60 запросов в минуту на токен: не ошибка контура, а пауза.
 * Ждём и повторяем, иначе первый же полный список валит скрипт.
 */
export async function planeFetch(config, path, { method = 'GET', body, retries = 2 } = {}) {
  const url = `${config.baseUrl}/api/v1/workspaces/${encodeURIComponent(config.slug)}${path}`;
  const res = await fetch(url, {
    method,
    headers: {
      'X-API-Key': config.apiKey,
      'content-type': 'application/json',
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(30000),
  });
  const text = await res.text();
  let data;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  if (res.status === 429 && retries > 0) {
    const after = Number(res.headers.get('retry-after') || 0);
    const waitMs = Math.min(Math.max(after * 1000, 3000), 65000);
    await new Promise((r) => setTimeout(r, waitMs));
    return planeFetch(config, path, { method, body, retries: retries - 1 });
  }
  if (!res.ok) {
    const detail = typeof data === 'string' ? data : JSON.stringify(data);
    throw new Error(`${method} ${path} → ${res.status}: ${String(detail).slice(0, 400)}`);
  }
  return data;
}

/** Все страницы списка (`results` + `next_cursor`). */
export async function planeListAll(config, path) {
  const out = [];
  let cursor = '';
  for (let page = 0; page < 50; page += 1) {
    const sep = path.includes('?') ? '&' : '?';
    const data = await planeFetch(config, `${path}${sep}per_page=100${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`);
    if (Array.isArray(data)) return out.concat(data);
    const page = data.results || [];
    out.push(...page);
    // Пустая страница — конец списка, даже если API отдал next_cursor:
    // иначе цикл ходит по кругу и упирается в лимит 60 запросов в минуту.
    if (!data.next_cursor || page.length === 0) break;
    cursor = data.next_cursor;
  }
  return out;
}

/** Проект по имени или id: без аргумента — единственный проект воркспейса. */
export async function resolveProject(config, wanted) {
  const projects = await planeListAll(config, '/projects/');
  if (!projects.length) throw new Error('в воркспейсе нет проектов');
  if (!wanted) {
    if (projects.length === 1) return projects[0];
    const names = projects.map((p) => `${p.name} (${p.identifier}, ${p.id})`).join('; ');
    throw new Error(`проектов несколько — укажите --project: ${names}`);
  }
  const needle = String(wanted).toLowerCase();
  // Сначала точное совпадение (id, имя, идентификатор), затем подстрока.
  // Подстрока без проверки на несколько совпадений уводила бы задачи в чужой проект.
  const exact = projects.filter((p) =>
    p.id === wanted
    || String(p.name || '').toLowerCase() === needle
    || String(p.identifier || '').toLowerCase() === needle);
  if (exact.length === 1) return exact[0];
  const partial = projects.filter((p) => String(p.name || '').toLowerCase().includes(needle));
  if (partial.length === 1) return partial[0];
  if (partial.length > 1) {
    throw new Error(
      `под «${wanted}» подходит ${partial.length} проекта — уточните: `
      + partial.map((p) => `${p.name} (${p.identifier}, ${p.id})`).join('; '),
    );
  }
  throw new Error(`проект «${wanted}» не найден; есть: ${projects.map((p) => p.name).join(', ')}`);
}

/** Состояния проекта по имени. */
export async function resolveState(config, projectId, wanted) {
  if (!wanted) return null;
  const states = await planeListAll(config, `/projects/${projectId}/states/`);
  const needle = String(wanted).toLowerCase();
  const found = states.find((s) => s.id === wanted || String(s.name || '').toLowerCase() === needle);
  if (!found) throw new Error(`статус «${wanted}» не найден; есть: ${states.map((s) => s.name).join(', ')}`);
  return found;
}

/** Участник проекта по имени или почте — для исполнителя. */
export async function resolveMember(config, projectId, wanted) {
  if (!wanted) return null;
  const members = await planeListAll(config, `/projects/${projectId}/members/`);
  const needle = String(wanted).toLowerCase();
  const found = members.find((m) => m.id === wanted
    || String(m.display_name || '').toLowerCase().includes(needle)
    || String(m.email || '').toLowerCase() === needle);
  if (!found) {
    throw new Error(`участник «${wanted}» не найден; есть: ${members.map((m) => m.display_name).join(', ')}`);
  }
  return found;
}

/** Задача по `#12`, по id или по UUID — в пределах проекта. */
export async function resolveIssue(config, projectId, ref) {
  const raw = String(ref || '').trim();
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(raw)) return { id: raw };
  const seq = raw.replace(/^#/, '');
  if (!/^\d+$/.test(seq)) throw new Error(`непонятная ссылка на задачу: ${ref} (нужно #12 или id)`);
  const issues = await planeListAll(config, `/projects/${projectId}/issues/`);
  const found = issues.find((i) => String(i.sequence_id) === seq);
  if (!found) throw new Error(`задача #${seq} не найдена в проекте`);
  return found;
}

/** Ссылка на задачу в интерфейсе Plane. */
export function issueUrl(config, issue) {
  const project = issue.project || issue.project_id;
  return `${config.baseUrl}/${config.slug}/projects/${project}/issues/${issue.id}`;
}
