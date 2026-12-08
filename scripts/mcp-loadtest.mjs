#!/usr/bin/env node
// Нагрузочный тест моста stratum-mcp: GET /healthz и POST /mcp с `tools/list`.
// Меряет задержки (min/p50/p95/max) и коды ответа, показывает, уложился ли прогон
// в лимит клиента (по умолчанию 60 запросов в минуту на токен).
//
//   MCP_TOKEN=… node scripts/mcp-loadtest.mjs --health-only
//   MCP_TOKEN=… node scripts/mcp-loadtest.mjs --health-requests 120 --mcp-requests 55
//   MCP_TOKEN=… node scripts/mcp-loadtest.mjs --token-file /run/secrets/… --json
//
// Почему так:
// - GET /healthz — без токена и без лимита: меряем «дверь» моста (NPM + приложение).
// - POST /mcp `tools/list` — с токеном: единственный вызов, который не ходит
//   в источник данных, поэтому им и меряем протокол, не нагружая дашборд.
// - Темп /mcp считается от лимита: по умолчанию интервал 1100 мс при лимите
//   60/мин. Превысить можно только явно (`--allow-over-limit`) — это проверка
//   кода 429, а не «нагрузка»: чужой токен на минуту остаётся без ответа.
// - Токен в вывод не попадает: берётся из env `MCP_TOKEN` или из файла
//   (`--token-file`), в отчёт идёт только длина.
//
// Только чтение: скрипт не вызывает tools/call и ничего не пишет в прод.
import fs from 'node:fs';
import { performance } from 'node:perf_hooks';

const DEFAULT_TARGET = 'https://mcp.offlinenet.io';
const DEFAULT_LIMIT_PER_MIN = 60;
const TOOLS_LIST_BODY = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} });

/** Разбор аргументов командной строки. Неизвестные флаги — ошибка, а не «молча». */
export function parseArgs(argv) {
  const opts = {
    target: DEFAULT_TARGET,
    healthRequests: 120,
    healthConcurrency: 4,
    mcpRequests: 55,
    mcpIntervalMs: 1100,
    limitPerMin: DEFAULT_LIMIT_PER_MIN,
    timeoutMs: 10000,
    tokenFile: null,
    json: false,
    healthOnly: false,
    dryRun: false,
    allowOverLimit: false,
  };
  const numeric = {
    '--health-requests': 'healthRequests',
    '--health-concurrency': 'healthConcurrency',
    '--mcp-requests': 'mcpRequests',
    '--mcp-interval-ms': 'mcpIntervalMs',
    '--limit-per-min': 'limitPerMin',
    '--timeout-ms': 'timeoutMs',
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--target') opts.target = requireValue(argv, ++i, arg);
    else if (arg === '--token-file') opts.tokenFile = requireValue(argv, ++i, arg);
    else if (arg === '--json') opts.json = true;
    else if (arg === '--health-only') opts.healthOnly = true;
    else if (arg === '--dry-run') opts.dryRun = true;
    else if (arg === '--allow-over-limit') opts.allowOverLimit = true;
    else if (numeric[arg]) opts[numeric[arg]] = requireNumber(argv, ++i, arg);
    else if (arg === '--help' || arg === '-h') opts.help = true;
    else throw new Error(`неизвестный аргумент: ${arg}`);
  }
  validate(opts);
  return opts;
}

function requireValue(argv, index, flag) {
  const value = argv[index];
  if (!value || value.startsWith('--')) throw new Error(`${flag} требует значения`);
  return value;
}

function requireNumber(argv, index, flag) {
  const raw = requireValue(argv, index, flag);
  const value = Number(raw);
  if (!Number.isFinite(value)) throw new Error(`${flag}: нужно число, получено «${raw}»`);
  return value;
}

/** Проверки до сети: темп не выше лимита, разумные размеры прогона. */
export function validate(opts) {
  if (opts.help) return opts;
  if (!Number.isInteger(opts.healthRequests) || opts.healthRequests < 1) throw new Error('--health-requests: целое >= 1');
  if (!Number.isInteger(opts.healthConcurrency) || opts.healthConcurrency < 1 || opts.healthConcurrency > 16) {
    throw new Error('--health-concurrency: целое 1..16');
  }
  if (!Number.isInteger(opts.mcpRequests) || opts.mcpRequests < 0) throw new Error('--mcp-requests: целое >= 0');
  if (!Number.isFinite(opts.mcpIntervalMs) || opts.mcpIntervalMs < 0) throw new Error('--mcp-interval-ms: число >= 0');
  if (!Number.isFinite(opts.limitPerMin) || opts.limitPerMin < 1) throw new Error('--limit-per-min: число >= 1');
  if (!Number.isFinite(opts.timeoutMs) || opts.timeoutMs < 1) throw new Error('--timeout-ms: число >= 1');
  const plannedRps = 1000 / Math.max(1, opts.mcpIntervalMs);
  const allowedRps = opts.limitPerMin / 60;
  if (!opts.healthOnly && !opts.allowOverLimit && plannedRps > allowedRps) {
    throw new Error(
      `темп ${plannedRps.toFixed(2)}/с выше лимита ${allowedRps.toFixed(2)}/с ` +
        `(интервал ${opts.mcpIntervalMs} мс при ${opts.limitPerMin}/мин): ` +
        `увеличьте --mcp-interval-ms до ${Math.ceil(60000 / opts.limitPerMin)} или ` +
        `передайте --allow-over-limit, чтобы проверить 429`,
    );
  }
  return opts;
}

/** Процентиль по ближайшему рангу (nearest-rank) на отсортированном массиве. */
export function percentile(sorted, p) {
  if (!sorted.length) return null;
  if (p <= 0) return sorted[0];
  if (p >= 100) return sorted[sorted.length - 1];
  const index = Math.ceil((p / 100) * sorted.length) - 1;
  return sorted[Math.min(Math.max(index, 0), sorted.length - 1)];
}

/** Сводка по замерам: ок/не ок, коды ответа, p50/p95, max. */
export function summarize(samples) {
  const durations = samples.filter((s) => s.ok).map((s) => s.ms).sort((a, b) => a - b);
  const statuses = {};
  for (const sample of samples) statuses[String(sample.status)] = (statuses[String(sample.status)] ?? 0) + 1;
  const ok = samples.filter((s) => s.ok).length;
  const mean = durations.length ? durations.reduce((sum, value) => sum + value, 0) / durations.length : null;
  return {
    total: samples.length,
    ok,
    failed: samples.length - ok,
    statuses,
    min: durations.length ? durations[0] : null,
    p50: percentile(durations, 50),
    p95: percentile(durations, 95),
    max: durations.length ? durations[durations.length - 1] : null,
    mean,
  };
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function timedFetch(url, init, timeoutMs) {
  const started = performance.now();
  try {
    const response = await fetch(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
    await response.arrayBuffer();
    return { ms: performance.now() - started, status: response.status, ok: response.ok };
  } catch (error) {
    return { ms: performance.now() - started, status: 0, ok: false, error: error.name ?? 'Error' };
  }
}

/** Фаза /healthz: пул из `concurrency` воркеров, фиксированное число запросов. */
export async function healthPhase({ target, requests, concurrency, timeoutMs, fetchImpl = timedFetch }) {
  const samples = [];
  let issued = 0;
  async function worker() {
    while (issued < requests) {
      issued += 1;
      samples.push(await fetchImpl(`${target}/healthz`, { method: 'GET' }, timeoutMs));
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, requests) }, worker));
  return samples;
}

/** Фаза /mcp: запросы идут по расписанию, а не «как получится» — иначе лимит. */
export async function mcpPhase({
  target,
  requests,
  intervalMs,
  timeoutMs,
  token,
  fetchImpl = timedFetch,
  now = () => performance.now(),
  wait = sleep,
}) {
  const samples = [];
  const start = now();
  for (let i = 0; i < requests; i += 1) {
    const due = start + i * intervalMs;
    const pause = due - now();
    if (pause > 0) await wait(pause);
    samples.push(
      await fetchImpl(
        `${target}/mcp`,
        {
          method: 'POST',
          headers: {
            authorization: `Bearer ${token}`,
            'content-type': 'application/json',
            accept: 'application/json, text/event-stream',
          },
          body: TOOLS_LIST_BODY,
        },
        timeoutMs,
      ),
    );
  }
  return samples;
}

/** Токен: только из env или файла; в отчёт попадает лишь длина. */
export function readToken({ env = process.env, readFile = (p) => fs.readFileSync(p, 'utf8') } = {}) {
  const fromEnv = env.MCP_TOKEN;
  if (fromEnv && fromEnv.trim()) return { token: fromEnv.trim(), source: 'env MCP_TOKEN' };
  const file = env.MCP_TOKEN_FILE;
  if (file) {
    try {
      const token = readFile(file).trim();
      if (token) return { token, source: `файл ${file}` };
      return { token: null, source: `файл ${file} пуст`, empty: true };
    } catch (error) {
      return { token: null, source: `файл ${file} не читается`, error: error.code ?? 'Error' };
    }
  }
  return { token: null, source: 'нет MCP_TOKEN / MCP_TOKEN_FILE' };
}

const fmt = (value) => (value === null || value === undefined ? '—' : `${value.toFixed(0)} мс`);

function formatLine(label, summary) {
  const codes = Object.entries(summary.statuses)
    .map(([status, count]) => `${status}×${count}`)
    .join(' ');
  return (
    `${label}: ${summary.total} запросов, ок ${summary.ok}, ошибок ${summary.failed} [${codes || '—'}]; ` +
    `min ${fmt(summary.min)}, p50 ${fmt(summary.p50)}, p95 ${fmt(summary.p95)}, max ${fmt(summary.max)}, ` +
    `среднее ${fmt(summary.mean)}`
  );
}

export function formatReport({ target, health, mcp, tokenSource, opts, elapsedMs, tokenUsed = Boolean(mcp) }) {
  const lines = [
    `stratum-mcp нагрузочный тест: ${target}`,
    `лимит клиента: ${opts.limitPerMin}/мин, интервал /mcp: ${opts.mcpIntervalMs} мс, ` +
      `токен: ${tokenSource}${tokenUsed ? ' (значение не выводится)' : ''}`,
    `итого по времени: ${(elapsedMs / 1000).toFixed(1)} с`,
  ];
  if (health) lines.push(formatLine('GET /healthz', summarize(health)));
  if (mcp) lines.push(formatLine('POST /mcp tools/list', summarize(mcp)));
  return lines.join('\n');
}

export function buildResult({ target, health, mcp, opts, tokenSource, elapsedMs }) {
  return {
    target,
    limit_per_min: opts.limitPerMin,
    mcp_interval_ms: opts.mcpIntervalMs,
    token_source: tokenSource,
    elapsed_ms: Math.round(elapsedMs),
    generated_at: new Date().toISOString(),
    healthz: health ? summarize(health) : null,
    mcp_tools_list: mcp ? summarize(mcp) : null,
  };
}

/** Код выхода: 1 — были ошибки HTTP (не 2xx), 2 — не с чем работать (нет токена). */
export function exitCode({ health, mcp, tokenMissing }) {
  if (tokenMissing) return 2;
  const bad = (samples) => (samples ?? []).some((sample) => !sample.ok);
  return bad(health) || bad(mcp) ? 1 : 0;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    console.log('см. шапку scripts/mcp-loadtest.mjs: --health-only, --health-requests, --mcp-requests, --json');
    return 0;
  }
  const target = opts.target.replace(/\/+$/, '');
  const started = performance.now();
  if (opts.dryRun) {
    console.log(
      `dry-run: ${target}; /healthz ${opts.healthRequests}×${opts.healthConcurrency}, ` +
        `/mcp ${opts.mcpRequests} с интервалом ${opts.mcpIntervalMs} мс (≈${Math.round((opts.mcpRequests * opts.mcpIntervalMs) / 1000)} с)`,
    );
    return 0;
  }

  const health = await healthPhase({
    target,
    requests: opts.healthRequests,
    concurrency: opts.healthConcurrency,
    timeoutMs: opts.timeoutMs,
  });

  let mcp = null;
  let token = null;
  if (!opts.healthOnly) {
    const found = readToken({ env: { ...process.env, MCP_TOKEN_FILE: opts.tokenFile ?? process.env.MCP_TOKEN_FILE } });
    token = found.token;
    if (!token) {
      console.error(`/mcp не проверялся: ${found.source}`);
      const elapsedMs = performance.now() - started;
      console.log(formatReport({ target, health, mcp: null, tokenSource: found.source, opts, elapsedMs }));
      return exitCode({ health, mcp: null, tokenMissing: true });
    }
    mcp = await mcpPhase({
      target,
      requests: opts.mcpRequests,
      intervalMs: opts.mcpIntervalMs,
      timeoutMs: opts.timeoutMs,
      token,
    });
  }

  const elapsedMs = performance.now() - started;
  const tokenSource = token ? 'env/файл' : 'не нужен (--health-only)';
  if (opts.json) {
    console.log(JSON.stringify(buildResult({ target, health, mcp, opts, tokenSource, elapsedMs }), null, 2));
  } else {
    console.log(formatReport({ target, health, mcp, tokenSource, opts, elapsedMs }));
  }
  return exitCode({ health, mcp, tokenMissing: false });
}

const isMain = process.argv[1] && import.meta.url === `file://${process.argv[1]}`;
if (isMain) {
  main()
    .then((code) => process.exit(code))
    .catch((error) => {
      console.error(`mcp-loadtest: ${error.message}`);
      process.exit(1);
    });
}
