#!/usr/bin/env node
/**
 * @file scripts/authelia-user.mjs
 * Создаёт/обновляет пользователя Authelia (TOTP-вход в Portainer).
 *
 * Как работает:
 *   1. Пароль берётся из файла, который положил scripts/ask-secret.sh
 *      (/tmp/dsh-secrets/authelia-pass) — в чат и в контейнер он не попадает.
 *   2. Хеш argon2id считается ЛОКАЛЬНО (hash-wasm в /tmp/deps, ставится при
 *      первом запуске). В контейнер уходит только хеш.
 *   3. Файл /data/users_database.yml пишется через Portainer exec
 *      (scripts/ct-exec.mjs), контейнер `auth`.
 *
 * Запуск (одна строка для владельца):
 *   bash scripts/ask-secret.sh authelia-pass --pattern '.{12,}'
 *   node scripts/authelia-user.mjs --user stratum
 */
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';

const USER = (process.argv.includes('--user')
  ? process.argv[process.argv.indexOf('--user') + 1]
  : process.env.AUTHELIA_USER || 'stratum');
const EMAIL = process.env.AUTHELIA_EMAIL || 'stratum@stratum.is';
const DISPLAY = process.env.AUTHELIA_DISPLAY || 'Stratum';
const PASS_FILE = process.env.AUTHELIA_PASS_FILE || '/tmp/dsh-secrets/authelia-pass';
const CONTAINER = process.env.AUTHELIA_CONTAINER || 'auth';
const DEPS = '/tmp/deps';

function loadHashWasm() {
  const entry = `${DEPS}/node_modules/hash-wasm/dist/index.mjs`;
  if (!existsSync(entry)) {
    mkdirSync(DEPS, { recursive: true });
    const r = spawnSync('npm', ['i', '--prefix', DEPS, '--no-audit', '--no-fund', 'hash-wasm@4'], { stdio: 'inherit' });
    if (r.status !== 0) throw new Error('не удалось поставить hash-wasm в /tmp/deps');
  }
  return import(entry);
}

const b64 = (buf) => Buffer.from(buf).toString('base64').replace(/=+$/, '');

const password = readFileSync(PASS_FILE, 'utf8').replace(/\r?\n$/, '');
if (password.length < 12) throw new Error('пароль короче 12 символов — так нельзя');

const { argon2id } = await loadHashWasm();
const salt = randomBytes(16);
const digest = await argon2id({
  password,
  salt,
  parallelism: 4,
  iterations: 3,
  memorySize: 65536,
  hashLength: 32,
  outputType: 'binary',
});
const hash = `$argon2id$v=19$m=65536,t=3,p=4$${b64(salt)}$${b64(digest)}`;

const yaml = `# Пользователи Authelia. Хеши argon2id; пароли здесь не хранятся.
# Файл создан scripts/authelia-user.mjs ${new Date().toISOString()}
users:
  ${USER}:
    displayname: '${DISPLAY}'
    password: '${hash}'
    email: '${EMAIL}'
`;
writeFileSync(`${DEPS}/users_database.yml`, yaml, { mode: 0o600 });

const b64yaml = Buffer.from(yaml, 'utf8').toString('base64');
const remote = [
  'mkdir -p /data',
  `echo '${b64yaml}' | base64 -d > /data/users_database.yml`,
  'chmod 600 /data/users_database.yml',
  'chown 1000:1000 /data/users_database.yml 2>/dev/null || true',
  'grep -c "^  ' + USER + ':" /data/users_database.yml',
].join(' && ');

const r = spawnSync('node', ['scripts/ct-exec.mjs', CONTAINER, '4000'], {
  input: remote,
  encoding: 'utf8',
  stdio: ['pipe', 'pipe', 'inherit'],
});
if (r.status !== 0) throw new Error(`ct-exec вернул ${r.status}`);

console.log(`ok: пользователь ${USER} записан в /data/users_database.yml контейнера ${CONTAINER}`);
console.log('   пароль в вывод не попадал; хеш argon2id (m=65536,t=3,p=4)');
console.log('   дальше: открыть https://auth.offlinenet.io, войти и отсканировать QR в Google Authenticator');
