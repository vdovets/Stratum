#!/usr/bin/env node
// Токены stratum-mcp: токены выдаются по клиентам, в tokens.json лежат только
// sha256-хеши. Плейнтекст пишется в отдельный файл 600 и печатается только путь.
//
//   node scripts/tokens.mjs issue <client>   — новый токен клиента (или замена)
//   node scripts/tokens.mjs revoke <client>  — отозвать клиента
//   node scripts/tokens.mjs list             — список клиентов (без секретов)
//
// Файлы: $TOKENS_FILE (по умолчанию ./secrets/tokens.json),
//        плейнтекст: $TOKENS_DIR/<client>.token (по умолчанию ./secrets).
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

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
    return `  ${name}  sha256:${record.hash.slice(0, 8)}…  allow: ${(record.allow ?? ['*']).join(',')}`;
  }).join('\n')}`);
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

if (command === 'issue') {
  if (!client || !NAME_RE.test(client)) {
    console.error('укажите имя клиента: issue <perplexity|dsh>');
    process.exit(2);
  }
  if (!allow) {
    console.error('укажите --allow (список инструментов/модулей; полный доступ — --allow "*"');
    process.exit(2);
  }
  const token = newToken();
  const clients = load();
  clients[client] = { hash: sha256(token), allow };
  save(clients);
  const tokenFile = path.join(dir, `${client}.token`);
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  fs.writeFileSync(tokenFile, `${token}\n`, { mode: 0o600 });
  fs.chmodSync(tokenFile, 0o600);
  console.log(`токен клиента "${client}" выдан: sha256:${clients[client].hash.slice(0, 8)}…, allow: ${allow.join(',')}`);
  console.log(`плейнтекст: ${tokenFile} (600) — вставьте в коннектор и удалите файл`);
  console.log(`клиенты: ${Object.keys(clients).join(', ')}`);
  process.exit(0);
}

console.error('команды: issue <client> | revoke <client> | list');
process.exit(2);
