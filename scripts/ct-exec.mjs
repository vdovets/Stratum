#!/usr/bin/env node
// ct-exec — выполнить shell-скрипт внутри контейнера через Portainer API.
//
// Зачем: у агента нет SSH-доступа к хосту, но есть API-токен Portainer в /run/secrets/portainer-token.
// Docker API через Portainer позволяет запускать одноразовые команды внутри контейнеров:
// диагностика, чтение конфигов, вызов внутренних API (NPM, Kuma) без паролей в чате.
//
// Использование:
//   node scripts/ct-exec.mjs <container> [wait_ms] <<'SH'
//   ...команды...
//   SH
//
// Пример:
//   node scripts/ct-exec.mjs npm 5000 <<'SH'
//   ls /data
//   SH
//
// Ограничения: это диагностика и разовые операции. Сервисы поднимаются только стеками
// в Portainer, а не через exec.

import fs from 'node:fs';
import { execSync } from 'node:child_process';

const PORTAINER = process.env.PORTAINER_URL || 'https://infra.offlinenet.io';
const ENDPOINT = process.env.PORTAINER_ENDPOINT || '3';
const TOKEN_FILE = process.env.PORTAINER_TOKEN_FILE || '/run/secrets/portainer-token';

const base = `${PORTAINER}/api/endpoints/${ENDPOINT}/docker`;
const token = fs.readFileSync(TOKEN_FILE, 'utf8').trim();
const HEADERS = { 'X-API-Key': token, 'Content-Type': 'application/json' };

const container = process.argv[2];
const waitMs = Number(process.argv[3] || 5000);
if (!container) {
  console.error('usage: node scripts/ct-exec.mjs <container> [wait_ms] < script.sh');
  process.exit(2);
}

const script = fs.readFileSync(0, 'utf8');
const marker = '/tmp/ct-exec.txt';

const call = (url, opts = {}) =>
  fetch(url, { ...opts, signal: AbortSignal.timeout(30000) }).then(async (r) => {
    if (!r.ok) throw new Error(`${opts.method || 'GET'} ${url} -> ${r.status}`);
    return r;
  });

try {
  const created = await call(`${base}/containers/${container}/exec`, {
    method: 'POST',
    headers: HEADERS,
    body: JSON.stringify({
      AttachStdout: false,
      AttachStderr: false,
      Cmd: ['sh', '-c', `{ ${script}\n} > ${marker} 2>&1; echo "EXIT=$?" >> ${marker}`],
    }),
  });
  const { Id } = await created.json();

  await call(`${base}/exec/${Id}/start`, {
    method: 'POST',
    headers: HEADERS,
    body: JSON.stringify({ Detach: true, Tty: false }),
  });

  await new Promise((r) => setTimeout(r, waitMs));

  const archive = await call(`${base}/containers/${container}/archive?path=${marker}`, { headers: HEADERS });
  const tar = Buffer.from(await archive.arrayBuffer());
  fs.writeFileSync('/tmp/ct-exec.tar', tar);
  fs.rmSync('/tmp/ct-exec-out', { recursive: true, force: true });
  execSync('mkdir -p /tmp/ct-exec-out && tar -xf /tmp/ct-exec.tar -C /tmp/ct-exec-out', { stdio: 'ignore' });

  const out = fs.readFileSync('/tmp/ct-exec-out/ct-exec.txt', 'utf8');
  process.stdout.write(out);
  process.exit(/EXIT=0/.test(out) ? 0 : 1);
} catch (e) {
  console.error('ct-exec failed:', e.message);
  process.exit(1);
}
