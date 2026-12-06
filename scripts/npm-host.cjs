#!/usr/bin/env node
/**
 * @file scripts/npm-host.cjs
 * @role Создание proxy-host в Nginx Proxy Manager через API из контейнера `npm`.
 * @exports — (CLI)
 * @invariants JWT читается из /data/keys.json и не печатается; хост виден в UI NPM.
 *
 * Запуск (внутри контейнера npm, рядом с npm-cert.mjs):
 *   sudo docker cp scripts/npm-host.cjs npm:/tmp/npm-host.cjs
 *   sudo docker exec npm node /tmp/npm-host.cjs \
 *     --domains mcp.offlinenet.io --forward-host stratum-mcp --forward-port 8090
 *
 * Потом — сертификат: scripts/npm-cert.mjs --domains … --host-id <id>.
 * Идемпотентность: если хост с таким доменом уже есть, печатает его id и выходит 0.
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
  console.error('npm-host:', message);
  process.exit(1);
}

const domains = arg('domains').split(',').map((s) => s.trim()).filter(Boolean);
if (!domains.length) fail('usage: --domains a.example.com[,www.a.example.com] --forward-host HOST --forward-port PORT');
const forwardHost = arg('forward-host');
const forwardPort = Number(arg('forward-port', '0'));
if (!forwardHost || !forwardPort) fail('нужны --forward-host и --forward-port');
const scheme = arg('forward-scheme', 'http');
const accessList = Number(arg('access-list', '0'));

const keys = JSON.parse(fs.readFileSync('/data/keys.json', 'utf8'));
const token = jwt.sign({ attrs: { id: USER_ID }, scope: ['user'] }, keys.key,
  { algorithm: 'RS256', expiresIn: '10m' });

async function call(method, path, body) {
  const res = await fetch(BASE + path, {
    method,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(60000),
  });
  const text = await res.text();
  let data;
  try { data = JSON.parse(text); } catch { data = text; }
  return { status: res.status, data };
}

(async () => {
  const list = await call('GET', '/proxy-hosts');
  if (list.status !== 200) fail(`GET /proxy-hosts -> ${list.status} ${JSON.stringify(list.data).slice(0, 300)}`);
  const existing = (Array.isArray(list.data) ? list.data : []).find((host) =>
    domains.every((domain) => (host.domain_names || []).includes(domain)),
  );
  if (existing) {
    console.log(`proxy-host уже есть: id ${existing.id} -> ${existing.forward_scheme}://${existing.forward_host}:${existing.forward_port}`);
    return;
  }

  const created = await call('POST', '/proxy-hosts', {
    domain_names: domains,
    forward_scheme: scheme,
    forward_host: forwardHost,
    forward_port: forwardPort,
    advanced_config: '',
    block_exploits: true,
    caching_enabled: false,
    allow_websocket_upgrade: false,
    access_list_id: accessList,
    certificate_id: 0,
    meta: { letsencrypt_agree: false, dns_challenge: false },
    locations: [],
    http2_support: false,
    ssl_forced: false,
    forward_host_https: false,
  });
  if (created.status >= 400) fail(`POST /proxy-hosts -> ${created.status} ${JSON.stringify(created.data).slice(0, 500)}`);
  console.log(`proxy-host создан: id ${created.data.id} ${domains.join(', ')} -> ${scheme}://${forwardHost}:${forwardPort}`);
})().catch((error) => fail(error.message));
