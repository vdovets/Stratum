#!/usr/bin/env node
/**
 * @file scripts/npm-cert.mjs
 * @role Выпуск Let's Encrypt и привязка к хосту через API NPM из контейнера `npm`.
 * @exports — (CLI)
 * @invariants Ключ JWT читается из /data/keys.json и не печатается; сертификат виден в UI NPM.
 *
 * Запуск (внутри контейнера npm, там есть jsonwebtoken и ключ инсталляции):
 *   sudo docker cp scripts/npm-cert.mjs npm:/tmp/npm-cert.mjs
 *   sudo docker exec npm node /tmp/npm-cert.mjs \
 *     --domains stratumuniverse.com,www.stratumuniverse.com --host-id 10
 *
 * Без --host-id только выпускает сертификат. NPM показывает его в UI:
 * Certificates → Let's Encrypt.
 */
const fs = require('node:fs');
const { createRequire } = require('node:module');
const req = createRequire('/app/package.json');
const jwt = req('jsonwebtoken');

const BASE = process.env.NPM_API || 'http://127.0.0.1:81/api/nginx';
const USER_ID = Number(process.env.NPM_USER_ID || 1);
const args = process.argv.slice(2);

function arg(name, fallback = '') {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
}

function fail(message) {
  console.error('npm-cert:', message);
  process.exit(1);
}

const domains = arg('domains').split(',').map((s) => s.trim()).filter(Boolean);
if (!domains.length) fail('usage: --domains a.example.com[,www.a.example.com] [--host-id N]');
const hostId = Number(arg('host-id', '0')) || 0;
const niceName = arg('nice-name', domains[0]);

const keys = JSON.parse(fs.readFileSync('/data/keys.json', 'utf8'));
const token = jwt.sign({ attrs: { id: USER_ID }, scope: ['user'] }, keys.key,
  { algorithm: 'RS256', expiresIn: '10m' });

async function call(method, path, body) {
  const res = await fetch(BASE + path, {
    method,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(180000),
  });
  const text = await res.text();
  let data;
  try { data = JSON.parse(text); } catch { data = text; }
  return { status: res.status, data };
}

(async () => {
  // Идемпотентность: если сертификат на эти имена уже есть, не выпускаем второй.
  let cert = null;
  const list = await call('GET', '/certificates');
  if (list.status === 200 && Array.isArray(list.data)) {
    cert = list.data.find((c) => c.provider === 'letsencrypt' &&
      domains.every((d) => (c.domain_names || []).includes(d))) || null;
    if (cert) console.log(`certificate ${cert.id}: уже есть (${domains.join(', ')}), expires ${cert.expires_on}`);
  }
  if (!cert) {
    const created = await call('POST', '/certificates', {
      provider: 'letsencrypt',
      nice_name: niceName,
      domain_names: domains,
      meta: { dns_challenge: false },
    });
    if (created.status >= 400) fail(`certificate: ${created.status} ${JSON.stringify(created.data).slice(0, 500)}`);
    cert = created.data;
    console.log(`certificate ${cert.id}: ${domains.join(', ')}; expires ${cert.expires_on}`);
  }

  if (!hostId) return;
  const host = await call('PUT', `/proxy-hosts/${hostId}`, {
    certificate_id: cert.id,
    ssl_forced: true,
    http2_support: true,
  });
  if (host.status >= 400) fail(`proxy-host ${hostId}: ${host.status} ${JSON.stringify(host.data).slice(0, 500)}`);
  console.log(`proxy-host ${hostId}: certificate ${host.data.certificate_id}, ssl ${host.data.ssl_forced}, http2 ${host.data.http2_support}`);
})();
