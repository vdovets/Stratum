#!/usr/bin/env node
/**
 * @file scripts/portainer-stack.mjs
 * @role Стеки Portainer через API: список, развёртывание, удаление, логи контейнера.
 * @exports — (CLI)
 * @uses fetch, fs
 * @invariants Токен читается из файла и в вывод не попадает; секреты не печатаются.
 *
 * Зачем: стеки поднимаются в Portainer (видно и можно открыть в UI), но агенту удобнее
 * повторяемая команда, чем ручные клики. Скрипт делает ровно то же, что «Add stack →
 * Web editor → Deploy» либо «Update the stack».
 *
 * Использование:
 *   node scripts/portainer-stack.mjs list
 *   node scripts/portainer-stack.mjs deploy <name> <compose.yml>
 *   node scripts/portainer-stack.mjs export <name> <dir>
 *   node scripts/portainer-stack.mjs delete <name> --backup <dir>
 *   node scripts/portainer-stack.mjs status <name>
 *   node scripts/portainer-stack.mjs logs <container> [tail]
 */
import fs from 'node:fs';
import { join } from 'node:path';
import { maskYaml } from './lib/secret-mask.mjs';

const PORTAINER = process.env.PORTAINER_URL || 'https://infra.offlinenet.io';
const ENDPOINT = String(process.env.PORTAINER_ENDPOINT || '3');
const TOKEN_FILE = process.env.PORTAINER_TOKEN_FILE || '/run/secrets/portainer-token';
const token = fs.readFileSync(TOKEN_FILE, 'utf8').trim();
const HEADERS = { 'X-API-Key': token, 'Content-Type': 'application/json' };

async function call(path, opts = {}) {
  const res = await fetch(`${PORTAINER}${path}`, {
    ...opts,
    headers: { ...HEADERS, ...(opts.headers || {}) },
    signal: AbortSignal.timeout(30000),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${opts.method || 'GET'} ${path} -> ${res.status}: ${text.slice(0, 300)}`);
  try { return text ? JSON.parse(text) : null; } catch { return text; }
}

async function stacks() {
  return (await call('/api/stacks')) || [];
}

async function findStack(name) {
  return (await stacks()).find((s) => s.Name === name && Number(s.EndpointId) === Number(ENDPOINT)) || null;
}

/** Развернуть compose-файл: создать стек или обновить существующий (Update the stack). */
async function deploy(name, file) {
  const stackFileContent = fs.readFileSync(file, 'utf8');
  if (!stackFileContent.includes('services:')) throw new Error(`${file}: нет секции services`);
  const existing = await findStack(name);
  if (existing) {
    // Обновление не должно терять переменные стека (например, GEMINI_API_KEY):
    // Portainer хранит их в Env, и PUT с пустым массивом их затирает.
    const detail = await call(`/api/stacks/${existing.Id}`);
    const env = (detail && Array.isArray(detail.Env)) ? detail.Env : [];
    // Portainer может вернуть 409, пока шло предыдущее обновление стека
    // (наблюдалось 22.12 при пересоздании dsh). Повторяем PUT с паузой,
    // чтобы авто-откат/переподключение не теряли обновление.
    for (let attempt = 1; ; attempt += 1) {
      try {
        await call(`/api/stacks/${existing.Id}?endpointId=${ENDPOINT}`, {
          method: 'PUT',
          body: JSON.stringify({ stackFileContent, env, prune: false }),
        });
        break;
      } catch (err) {
        const conflict = String(err && err.message ? err.message : err).includes('-> 409');
        if (!conflict || attempt >= 12) throw err;
        console.log(`стек ${name}: 409 (обновление ещё идёт), повтор ${attempt}/11`);
        await new Promise((resolve) => setTimeout(resolve, 5000));
      }
    }
    console.log(`стек ${name}: обновлён (id ${existing.Id})`);
    return existing.Id;
  }
  // Portainer 2.45: создание стека — /api/stacks/create/standalone/string.
  // Старый /api/stacks?type=…&method=… на POST отвечает 405 (только GET).
  const created = await call(`/api/stacks/create/standalone/string?endpointId=${ENDPOINT}`, {
    method: 'POST',
    body: JSON.stringify({ name, stackFileContent, env: [] }),
  });
  console.log(`стек ${name}: создан (id ${created && created.Id})`);
  return created && created.Id;
}

/** Сохранить compose стека и имена env (без значений) в каталог; режим файлов 600. */
async function exportStack(name, dir) {
  const s = await findStack(name);
  if (!s) throw new Error(`стек ${name} не найден — сохранять нечего`);
  const detail = await call(`/api/stacks/${s.Id}`);
  const env = (detail && Array.isArray(detail.Env)) ? detail.Env : [];
  const res = await fetch(`${PORTAINER}/api/stacks/${s.Id}/file`, {
    headers: HEADERS,
    signal: AbortSignal.timeout(30000),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`файл стека ${s.Id} -> ${res.status}: ${text.slice(0, 200)}`);
  let compose;
  try { compose = JSON.parse(text).StackFileContent; } catch { compose = text; }
  if (typeof compose !== 'string' || !compose.includes('services:')) {
    throw new Error(`стек ${name}: пустой или нечитаемый compose`);
  }
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const composePath = join(dir, 'compose.yml');
  const envPath = join(dir, 'env-names.txt');
  fs.writeFileSync(composePath, compose, { mode: 0o600 });
  fs.writeFileSync(envPath, env.map((e) => e.name).join('\n') + (env.length ? '\n' : ''), { mode: 0o600 });
  fs.chmodSync(composePath, 0o600);
  fs.chmodSync(envPath, 0o600);
  console.log(`стек ${name}: сохранён в ${dir} (compose.yml, env-names.txt; значений env нет)`);
  return { id: s.Id, composePath, envPath };
}

/**
 * Перезапустить контейнер стека по имени. Зачем: файлы приложения подменяются
 * на хосте (каталог app), но bind-mount держит старый inode — код обновится
 * только после перезапуска контейнера. Цена: несколько секунд без службы.
 */
/**
 * Показать файл стека с масками. Сырой файл печатать нельзя: в нём пароль БД
 * и ключи (инцидент 13.12). Значения → «***» + длина, адреса и имена остаются.
 */
async function stackFile(name) {
  const stack = (await stacks()).find((s) => s.Name === name && Number(s.EndpointId) === Number(ENDPOINT));
  if (!stack) throw new Error(`стек ${name} не найден`);
  const res = await fetch(`${PORTAINER}/api/stacks/${stack.Id}/file`, { headers: HEADERS, signal: AbortSignal.timeout(30000) });
  if (!res.ok) throw new Error(`file ${name} -> ${res.status}`);
  const data = await res.json();
  console.log(maskYaml(data.StackFileContent || ''));
}

async function restart(name) {
  const list = await (await fetch(`${PORTAINER}/api/endpoints/${ENDPOINT}/docker/containers/json`, { headers: HEADERS })).json();
  const found = list.find((c) => (c.Names || []).some((n) => n.includes(`/${name}`)));
  if (!found) throw new Error(`контейнер ${name} не найден`);
  const res = await fetch(`${PORTAINER}/api/endpoints/${ENDPOINT}/docker/containers/${found.Id}/restart`, { method: 'POST', headers: HEADERS, signal: AbortSignal.timeout(40000) });
  if (!res.ok) throw new Error(`restart ${name} -> ${res.status}`);
  console.log(`контейнер ${name}: перезапущен (${found.Id.slice(0, 12)})`);
}

async function logs(container, tail = 40) {
  const res = await fetch(
    `${PORTAINER}/api/endpoints/${ENDPOINT}/docker/containers/${container}/logs?stdout=1&stderr=1&tail=${tail}`,
    { headers: HEADERS, signal: AbortSignal.timeout(30000) },
  );
  const text = await res.text();
  if (!res.ok) throw new Error(`logs ${container} -> ${res.status}: ${text.slice(0, 200)}`);
  // Docker отдаёт мультиплексированный поток: заголовки кадров — непечатаемые байты.
  process.stdout.write(text.replace(/[\u0000-\u0008\u000b-\u001f]/g, ''));
}

const [cmd, ...args] = process.argv.slice(2);
try {
  if (cmd === 'list') {
    for (const s of await stacks()) console.log(`${s.Id}\t${s.Name}\tendpoint ${s.EndpointId}\tstatus ${s.Status}`);
  } else if (cmd === 'deploy') {
    const [name, file] = args;
    if (!name || !file) throw new Error('usage: deploy <name> <compose.yml>');
    await deploy(name, file);
  } else if (cmd === 'status') {
    const s = await findStack(args[0]);
    if (!s) throw new Error(`стек ${args[0]} не найден`);
    console.log(JSON.stringify({ id: s.Id, name: s.Name, status: s.Status, endpoint: s.EndpointId }));
  } else if (cmd === 'export') {
    const [name, dir] = args;
    if (!name || !dir) throw new Error('usage: export <name> <dir>');
    await exportStack(name, dir);
  } else if (cmd === 'delete') {
    const name = args[0];
    const i = args.indexOf('--backup');
    const dir = i >= 0 ? args[i + 1] : '';
    if (!name || !dir) throw new Error('usage: delete <name> --backup <dir>');
    await exportStack(name, dir);
    const s = await findStack(name);
    if (!s) throw new Error(`стек ${name} не найден`);
    await call(`/api/stacks/${s.Id}?endpointId=${ENDPOINT}`, { method: 'DELETE' });
    if (await findStack(name)) throw new Error(`стек ${name} всё ещё существует после удаления`);
    console.log(`стек ${name}: удалён (id ${s.Id}); бэкап — ${dir}`);
  } else if (cmd === 'file') {
    if (!args[0]) throw new Error('usage: file <stack>');
    await stackFile(args[0]);
  } else if (cmd === 'restart') {
    if (!args[0]) throw new Error('usage: restart <container>');
    await restart(args[0]);
  } else if (cmd === 'logs') {
    if (!args[0]) throw new Error('usage: logs <container> [tail]');
    await logs(args[0], Number(args[1] || 40));
  } else {
    throw new Error('usage: node scripts/portainer-stack.mjs list|deploy|export|delete|status|file|restart|logs');
  }
} catch (e) {
  console.error('portainer:', e.message);
  process.exit(1);
}
