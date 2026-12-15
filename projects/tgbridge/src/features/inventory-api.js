/**
 * @file src/features/inventory-api.js
 * @role HTTP API инвентаризации для портала: состояние, запуск, регламент.
 * @exports handle, getState, saveSchedule, runInventory, tick, startScheduler, ALLOWED_INTERVALS
 * @invariants Запись — только POST с x-stratum-inventory:1 и своим Origin;
 *   мост запускает фиксированные скрипты, путь из запроса не принимает; токенов
 *   в браузере нет; частота ручного запуска — не чаще раза в 5 минут.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const { readJson } = require('../lib/http-json');

const DEFAULT_WORKSPACE = process.env.INVENTORY_WORKSPACE || '/workspace';
const DEFAULT_DATA_DIR = process.env.INVENTORY_DATA_DIR || '/data/inventory';
const ALLOWED_INTERVALS = [60, 360, 1440, 10080];
const RUN_COOLDOWN_MS = 5 * 60 * 1000;
let running = false;

function stateFile(opts = {}) {
  return path.join(opts.dataDir || DEFAULT_DATA_DIR, 'state.json');
}

function defaultSchedule() {
  return { enabled: false, intervalMinutes: 1440 };
}

function readState(opts = {}) {
  try {
    const raw = JSON.parse(fs.readFileSync(stateFile(opts), 'utf8'));
    if (!raw || typeof raw !== 'object') return { lastRun: null, lastReport: null, schedule: defaultSchedule() };
    const schedule = raw.schedule && ALLOWED_INTERVALS.includes(Number(raw.schedule.intervalMinutes))
      ? { enabled: raw.schedule.enabled === true, intervalMinutes: Number(raw.schedule.intervalMinutes) }
      : defaultSchedule();
    return { lastRun: raw.lastRun || null, lastReport: raw.lastReport || null, schedule };
  } catch {
    return { lastRun: null, lastReport: null, schedule: defaultSchedule() };
  }
}

function writeState(state, opts = {}) {
  const file = stateFile(opts);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(state, null, 2) + '\n');
}

function readSnapshot(opts = {}) {
  try {
    return JSON.parse(fs.readFileSync(path.join(opts.workspace || DEFAULT_WORKSPACE, 'docs/recon/inventory.json'), 'utf8'));
  } catch {
    return null;
  }
}

function summaryOf(snapshot) {
  if (!snapshot || !snapshot.totals) return null;
  const t = snapshot.totals;
  return { files: t.files || 0, bytes: t.bytes || 0, modules: t.modules || 0, pages: t.pages || 0, entities: t.entities || 0, hash: t.hash || '' };
}

function getState(opts = {}, now = Date.now()) {
  const stored = readState(opts);
  const snapshot = readSnapshot(opts);
  const lastRun = stored.lastRun || (snapshot && snapshot.generatedAt) || null;
  const schedule = stored.schedule || defaultSchedule();
  const lastMs = Date.parse(lastRun || '');
  const nextRun = schedule.enabled && Number.isFinite(lastMs)
    ? new Date(Math.max(now, lastMs + schedule.intervalMinutes * 60000)).toISOString()
    : null;
  return {
    ok: true,
    snapshot: !!snapshot,
    lastRun,
    commit: (snapshot && snapshot.commit) || '',
    schedule,
    nextRun,
    running,
    summary: summaryOf(snapshot),
    modules: (snapshot && Array.isArray(snapshot.modules)) ? snapshot.modules : [],
    report: stored.lastReport || null,
  };
}

function validateSchedule(body) {
  if (!body || typeof body !== 'object') throw new Error('нужен объект настроек');
  const intervalMinutes = Number(body.intervalMinutes);
  if (!Number.isInteger(intervalMinutes) || !ALLOWED_INTERVALS.includes(intervalMinutes)) {
    throw new Error('intervalMinutes должен быть 60, 360, 1440 или 10080');
  }
  return { enabled: body.enabled === true, intervalMinutes };
}

function saveSchedule(body, opts = {}, now = Date.now()) {
  const schedule = validateSchedule(body);
  const stored = readState(opts);
  writeState({ ...stored, schedule }, opts);
  return getState(opts, now);
}

function defaultExec(file, args, options = {}) {
  return new Promise((resolve, reject) => {
    execFile(file, args, { timeout: 120000, ...options }, (error, stdout, stderr) => {
      if (error) {
        error.stdout = stdout;
        error.stderr = stderr;
        reject(error);
        return;
      }
      resolve({ stdout, stderr });
    });
  });
}

function originAllowed(req, opts = {}) {
  const origin = String(req.headers && req.headers.origin || '');
  if (!origin) return false;
  if (opts.portalUrl && origin === opts.portalUrl) return true;
  if (origin === 'https://core.offlinenet.io') return true;
  return /^https?:\/\/(localhost|127\.0\.0\.1)(:\d{1,5})?$/.test(origin);
}

async function runInventory(opts = {}, now = Date.now()) {
  const workspace = opts.workspace || DEFAULT_WORKSPACE;
  const exec = opts.exec || defaultExec;
  if (running) return { ok: false, error: 'инвентаризация уже идёт', state: getState(opts, now) };
  const stored = readState(opts);
  if (!opts.force && stored.lastRun && now - Date.parse(stored.lastRun) < RUN_COOLDOWN_MS) {
    return { ok: false, error: 'не чаще раза в 5 минут', state: getState(opts, now) };
  }
  running = true;
  try {
    await exec(process.execPath, [path.join(workspace, 'scripts/inventory.mjs'), '--write'], { cwd: workspace, env: process.env });
    const reportPath = path.join(workspace, 'docs/recon/inventory-report.md');
    const report = {};
    try {
      await exec(process.execPath, [path.join(workspace, 'scripts/recon-tg.mjs'), '--report', reportPath, '--no-alert'], { cwd: workspace, env: process.env });
      report.telegram = 'ok';
    } catch (error) {
      report.telegram = 'failed: ' + String(error && error.message ? error.message : error).slice(0, 160);
    }
    try {
      await exec(process.execPath, [path.join(workspace, 'scripts/recon-mail.mjs'), '--report', reportPath], { cwd: workspace, env: process.env });
      report.mail = 'ok';
    } catch (error) {
      report.mail = 'failed: ' + String(error && error.message ? error.message : error).slice(0, 160);
    }
    writeState({
      lastRun: new Date(now).toISOString(),
      lastReport: report,
      schedule: stored.schedule || defaultSchedule(),
    }, opts);
    return { ok: true, state: getState(opts, now), report };
  } catch (error) {
    return { ok: false, error: String(error && error.message ? error.message : error), state: getState(opts, now) };
  } finally {
    running = false;
  }
}

async function tick(opts = {}, now = Date.now(), run = runInventory) {
  const stored = readState(opts);
  if (!stored.schedule || !stored.schedule.enabled) return { ran: false, reason: 'disabled' };
  const state = getState(opts, now);
  const lastMs = Date.parse(state.lastRun || '');
  if (Number.isFinite(lastMs) && now < lastMs + stored.schedule.intervalMinutes * 60000) {
    return { ran: false, reason: 'not-due' };
  }
  const result = await run({ ...opts, force: true }, now);
  return { ran: true, result };
}

function startScheduler(opts = {}) {
  const timer = setInterval(() => {
    tick(opts).catch((error) => console.error('inventory scheduler:', error.message));
  }, 60000);
  if (typeof timer.unref === 'function') timer.unref();
  return timer;
}

function send(res, code, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(body);
}

function handle(req, res, opts = {}) {
  const url = String(req.url || '').split('?')[0];
  if (!url.startsWith('/inventory')) return false;
  const method = req.method || 'GET';
  if (method === 'GET' && url === '/inventory/state') {
    send(res, 200, getState(opts));
    return true;
  }
  if (method === 'POST' && (url === '/inventory/run' || url === '/inventory/schedule')) {
    const marker = req.headers && req.headers['x-stratum-inventory'];
    if (marker !== '1' || !originAllowed(req, opts)) {
      send(res, 403, { ok: false, error: 'forbidden' });
      return true;
    }
    if (url === '/inventory/run') {
      runInventory(opts).then((result) => {
        if (result.ok) {
          send(res, 200, result);
        } else if (/5 минут|уже идёт/.test(result.error || '')) {
          send(res, 429, result);
        } else {
          send(res, 500, result);
        }
      }).catch((error) => send(res, 500, { ok: false, error: error.message }));
      return true;
    }
    readJson(req).then((body) => {
      try {
        const state = saveSchedule(body, opts);
        send(res, 200, { ok: true, state });
      } catch (error) {
        send(res, 400, { ok: false, error: error.message });
      }
    }).catch((error) => send(res, 400, { ok: false, error: error.message }));
    return true;
  }
  send(res, 404, { ok: false, error: 'not found' });
  return true;
}

module.exports = {
  handle, getState, saveSchedule, runInventory, tick, startScheduler, originAllowed,
  ALLOWED_INTERVALS, readState, writeState, validateSchedule,
};
