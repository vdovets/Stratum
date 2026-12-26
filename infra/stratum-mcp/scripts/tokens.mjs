#!/usr/bin/env node
// Токены stratum-mcp: токены выдаются по клиентам, в tokens.json лежат только
// sha256-хеши. Плейнтекст пишется в отдельный файл 600 и печатается только путь.
//
//   node scripts/tokens.mjs allow <client> --allow <список>  — сузить allow без смены токена/окна
//   node scripts/tokens.mjs issue <client> --allow <список>  — новый токен (старый сразу мёртв)
//   node scripts/tokens.mjs rotate <client>  — новый токен, старый остаётся рабочим до confirm
//   node scripts/tokens.mjs confirm <client> — закрыть окно: предыдущий токен отозван
//   node scripts/tokens.mjs revoke <client>  — отозвать клиента целиком
//   node scripts/tokens.mjs list             — список клиентов (без секретов)
//
// Файлы: $TOKENS_FILE (по умолчанию ./secrets/tokens.json),
//        плейнтекст: $TOKENS_DIR/<client>.token (по умолчанию ./secrets).
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { ALLOW_RE } from '../src/auth.js';

const dir = path.resolve(process.env.TOKENS_DIR || './secrets');
const file = path.resolve(process.env.TOKENS_FILE || path.join(dir, 'tokens.json'));
const NAME_RE = /^[a-z0-9][a-z0-9_-]{0,39}$/;

function load() {
  try {
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    return data?.clients && typeof data.clients === 'object' ? { ...data.clients } : {};
  } catch (error) {
    if (error.code === 'ENOENT') return {};
    throw error;
  }
}

function save(clients) {
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  fs.writeFileSync(file, `${JSON.stringify({ clients }, null, 2)}\n`, { mode: 0o600 });
  fs.chmodSync(file, 0o600);
}

function sha256(value) {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

function newToken() {
  return crypto.randomBytes(32).toString('base64url');
}

const argv = process.argv.slice(2);
const [command, client] = argv;
const allowIndex = argv.indexOf('--allow');
const allow = allowIndex >= 0 && argv[allowIndex + 1] ? argv[allowIndex + 1].split(',').map((s) => s.trim()).filter(Boolean) : null;

if (command === 'list') {
  const clients = load();
  const names = Object.keys(clients);
  if (names.length === 0) console.log(`клиентов нет: ${file}`);
  else console.log(`клиенты (${file}):\n${names.map((name) => {
    const record = typeof clients[name] === 'string' ? { hash: clients[name], allow: ['*'] } : clients[name];
    const window = record.prev ? '  окно ротации: новый токен выдан, старый ещё работает (confirm)' : '';
    return `  ${name}  sha256:${record.hash.slice(0, 8)}…  allow: ${(record.allow ?? ['*']).join(',')}${window}`;
  }).join('\n')}`);
  process.exit(0);
}

/** Плейнтекст — только в secrets/<client>.token (600); в чат и логи значение не идёт. */
function writePlaintext(clientName, token) {
  const tokenFile = path.join(dir, `${clientName}.token`);
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  fs.writeFileSync(tokenFile, `${token}\n`, { mode: 0o600 });
  fs.chmodSync(tokenFile, 0o600);
  return tokenFile;
}

if (command === 'rotate' || command === 'confirm') {
  if (!client || !NAME_RE.test(client)) {
    console.error(`укажите имя клиента: ${command} <perplexity|dsh>`);
    process.exit(2);
  }
  const clients = load();
  const record = clients[client];
  if (!record) {
    console.error(`клиента "${client}" нет: сначала issue`);
    process.exit(1);
  }
  const current = typeof record === 'string' ? { hash: record, allow: ['*'] } : record;

  if (command === 'confirm') {
    if (!current.prev) {
      console.error(`у клиента "${client}" нет предыдущего токена: окно ротации не открыто`);
      process.exit(1);
    }
    const { prev, ...rest } = current;
    clients[client] = rest;
    save(clients);
    console.log(`клиент "${client}": окно ротации закрыто, предыдущий токен отозван`);
    process.exit(0);
  }

  if (current.prev) {
    // Иначе владелец не успеет заменить токен, а старый потеряется молча.
    console.error(
      `у клиента "${client}" уже есть предыдущий токен: сначала confirm (или revoke), потом rotate`,
    );
    process.exit(1);
  }
  const token = newToken();
  clients[client] = {
    hash: sha256(token),
    prev: current.hash,
    allow: current.allow ?? ['*'],
    rotatedAt: new Date().toISOString(),
  };
  save(clients);
  const tokenFile = writePlaintext(client, token);
  console.log(
    `клиент "${client}": новый токен sha256:${clients[client].hash.slice(0, 8)}…, старый работает до confirm`,
  );
  console.log(`плейнтекст: ${tokenFile} (600) — замените в клиенте и удалите файл`);
  console.log(`затем: node scripts/tokens.mjs confirm ${client}`);
  process.exit(0);
}

if (command === 'revoke') {
  if (!client || !NAME_RE.test(client)) {
    console.error('укажите имя клиента: revoke <perplexity|dsh>');
    process.exit(2);
  }
  const clients = load();
  if (!clients[client]) {
    console.error(`клиента "${client}" нет`);
    process.exit(1);
  }
  delete clients[client];
  save(clients);
  console.log(`клиент "${client}" отозван, осталось: ${Object.keys(clients).join(', ') || '—'}`);
  process.exit(0);
}
if (command === 'allow') {
  if (!client || !NAME_RE.test(client)) {
    console.error('укажите имя клиента: allow <perplexity|dsh> --allow <список>');
    process.exit(2);
  }
  if (!allow || !allow.length || allow.some((entry) => !ALLOW_RE.test(entry))) {
    console.error('укажите корректный --allow (список инструментов/модулей)');
    process.exit(2);
  }
  const clients = load();
  const record = clients[client];
  if (!record) {
    console.error(`клиента "${client}" нет: сначала issue`);
    process.exit(1);
  }
  const current = typeof record === 'string' ? { hash: record, allow: ['*'] } : record;
  clients[client] = { ...current, allow };
  save(clients);
  console.log(`клиент "${client}": allow ${allow.join(',')} (токен/окно не менялись)`);
  process.exit(0);
}

if (command === 'issue') {
  if (!client || !NAME_RE.test(client)) {
    console.error('укажите имя клиента: issue <perplexity|dsh>');
    process.exit(2);
  }
  if (!allow || !allow.length || allow.some((entry) => !ALLOW_RE.test(entry))) {
    console.error('укажите корректный --allow (список инструментов/модулей; полный доступ — --allow "*"');
    process.exit(2);
  }
  const token = newToken();
  const clients = load();
  clients[client] = { hash: sha256(token), allow };
  save(clients);
  const tokenFile = writePlaintext(client, token);
  console.log(`токен клиента "${client}" выдан: sha256:${clients[client].hash.slice(0, 8)}…, allow: ${allow.join(',')}`);
  console.log(`плейнтекст: ${tokenFile} (600) — вставьте в коннектор и удалите файл`);
  console.log(`клиенты: ${Object.keys(clients).join(', ')}`);
  process.exit(0);
}

console.error('команды: issue <client> --allow <список> | allow <client> --allow <список> | rotate <client> | confirm <client> | revoke <client> | list');
process.exit(2);
