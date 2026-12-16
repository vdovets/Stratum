/**
 * @file src/features/scripts-api.js
 * @role HTTP API выключателей скриптов для портала: состояние и переключение.
 * @exports handle, getState, toggle, readState, writeState, stateFile, registryPath
 * @invariants Запись — только POST с x-stratum-scripts:1 и своим Origin; id только из
 *   docs/scripts/registry.json; состояние — var/script-switches.json (общий с dsh).
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { readJson } = require('../lib/http-json');
const { originAllowed } = require('./inventory-api');

const DEFAULT_WORKSPACE = process.env.SCRIPTS_WORKSPACE || '/workspace';

function workspaceOf(opts = {}) {
  return opts.workspace || DEFAULT_WORKSPACE;
}

function registryPath(opts = {}) {
  return path.join(workspaceOf(opts), 'docs', 'scripts', 'registry.json');
}

function stateFile(opts = {}) {
  return path.join(workspaceOf(opts), 'var', 'script-switches.json');
}

function readRegistry(opts = {}) {
  let raw;
  try {
    raw = JSON.parse(fs.readFileSync(registryPath(opts), 'utf8'));
  } catch (error) {
    throw new Error('не читается реестр скриптов: ' + error.message);
  }
  if (!raw || !Array.isArray(raw.switches)) throw new Error('реестр скриптов без switches');
  return raw.switches;
}

function readState(opts = {}) {
  const file = stateFile(opts);
  if (!fs.existsSync(file)) return {};
  let raw;
  try {
    raw = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    throw new Error('состояние выключателей повреждено');
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('состояние выключателей повреждено');
  if (raw.switches === undefined) return {};
  if (!raw.switches || typeof raw.switches !== 'object' || Array.isArray(raw.switches)) throw new Error('состояние выключателей повреждено');
  return raw.switches;
}

function writeState(switches, opts = {}) {
  const file = stateFile(opts);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp-${process.pid}-${Date.now()}`;
  try {
    fs.writeFileSync(tmp, JSON.stringify({ switches }, null, 2) + '\n', { mode: 0o644 });
    fs.renameSync(tmp, file);
  } catch (error) {
    try { fs.unlinkSync(tmp); } catch { /* временный файл мог не создаться */ }
    throw error;
  }
  return switches;
}

function getState(opts = {}) {
  return { ok: true, switches: readRegistry(opts), state: readState(opts) };
}

function toggle(body, opts = {}) {
  const id = String(body && body.id || '');
  const allowed = readRegistry(opts).some((s) => s && s.id === id);
  if (!allowed) throw new Error('неизвестный выключатель: ' + id);
  if (typeof body.enabled !== 'boolean') throw new Error('enabled должен быть boolean');
  const next = { ...readState(opts), [id]: body.enabled };
  writeState(next, opts);
  return { ok: true, id, enabled: body.enabled, state: next };
}

function send(res, code, payload) {
  const text = JSON.stringify(payload);
  res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(text);
}

function handle(req, res, opts = {}) {
  const url = String(req.url || '').split('?')[0];
  if (!url.startsWith('/scripts')) return false;
  const method = req.method || 'GET';
  if (method === 'GET' && url === '/scripts/state') {
    try {
      send(res, 200, getState(opts));
    } catch (error) {
      send(res, 500, { ok: false, error: error.message });
    }
    return true;
  }
  if (method === 'POST' && url === '/scripts/toggle') {
    const marker = req.headers && req.headers['x-stratum-scripts'];
    if (marker !== '1' || !originAllowed(req, opts)) {
      send(res, 403, { ok: false, error: 'forbidden' });
      return true;
    }
    readJson(req).then((body) => {
      try {
        send(res, 200, toggle(body, opts));
      } catch (error) {
        send(res, 400, { ok: false, error: error.message });
      }
    }).catch((error) => send(res, 400, { ok: false, error: error.message }));
    return true;
  }
  send(res, 404, { ok: false, error: 'not found' });
  return true;
}

module.exports = { handle, getState, toggle, readState, writeState, stateFile, registryPath, readRegistry };
