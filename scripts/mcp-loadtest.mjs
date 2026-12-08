#!/usr/bin/env node
// Нагрузочный тест моста stratum-mcp: GET /healthz и POST /mcp с `tools/list`.
// Меряет задержки (min/p50/p95/max), коды ответа и валидность тела, следит,
// чтобы прогон не вылез за лимит клиента (по умолчанию 60 запросов в минуту на токен).
//
//   node scripts/mcp-loadtest.mjs --health-only
//   node scripts/mcp-loadtest.mjs --token-file /tmp/dsh-secrets/stratum-mcp-token
//   node scripts/mcp-loadtest.mjs --token-file /tmp/dsh-secrets/stratum-mcp-token --mcp-requests 10 --mcp-concurrency 5
//   node scripts/mcp-loadtest.mjs --health-requests 120 --health-concurrency 4 --json
//
// Почему так:
// - GET /healthz — без токена и без лимита: меряем «дверь» моста (NPM + приложение).
// - POST /mcp `tools/list` — с токеном: единственный вызов, который не ходит
//   в источник данных, поэтому им и меряем протокол, не нагружая дашборд.
// - Два режима /mcp: последовательный по расписанию (`--mcp-interval-ms`) — держит
//   темп ниже лимита; параллельный (`--mcp-concurrency N`) — короткая пачка внутри
//   одного окна, чтобы увидеть поведение под одновременными запросами.
// - Бюджет клиента: пачка не больше `--limit-per-min` запросов за окно, а если
//   запросов больше — интервал обязан уложиться в лимит. Иначе скрипт отказывается
//   стартовать и просит `--allow-over-limit` — это проверка 429, а не «нагрузка».
// - Успех — это 2xx и правильное тело: `{ok:true}` для /healthz и JSON-RPC-ответ
//   с массивом `result.tools` (или SSE с ним) для `tools/list`. Ошибка в теле
//   считается ошибкой прогона, даже если код 200.
// - Токен: сначала `--token-file` (файл 600, например из `/tmp/dsh-secrets/`),
//   потом переменная `MCP_TOKEN`. Значение не печатается никогда — в отчёт идёт
//   только источник. Токен в командной строке не передаём: он виден в `ps` и в истории.
//
// Безопасность: скрипт не вызывает `tools/call` и ничего не меняет в данных сервиса.
// Единственный след — строки аудита, которые сервер пишет на каждый запрос.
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
    mcpConcurrency: 1,
    mcpIntervalMs: 1100,
    limitPerMin: DEFAULT_LIMIT_PER_MIN,
    timeoutMs: 10000,
    tokenFile: null,
    json: false,
    healthOnly: false,
    dryRun: false,
    allowOverLimit: false,
    help: false,
  };
  const numeric = {
    '--health-requests': 'healthRequests',
    '--health-concurrency': 'healthConcurrency',
    '--mcp-requests': 'mcpRequests',
    '--mcp-concurrency': 'mcpConcurrency',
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

/**
 * Проверки до сети: прогон не должен выйти за бюджет клиента.
 * Бюджет = `--limit-per-min` запросов в окно 60 с; лимит сервера — фиксированное окно.
 */
export function validate(opts) {
  if (opts.help) return opts;
  if (!Number.isInteger(opts.healthRequests) || opts.healthRequests < 1) throw new Error('--health-requests: целое >= 1');
  if (!Number.isInteger(opts.healthConcurrency) || opts.healthConcurrency < 1 || opts.healthConcurrency > 16) {
    throw new Error('--health-concurrency: целое 1..16');
  }
  if (!Number.isInteger(opts.mcpRequests) || opts.mcpRequests < 0) throw new Error('--mcp-requests: целое >= 0');
  if (!Number.isInteger(opts.mcpConcurrency) || opts.mcpConcurrency < 1 || opts.mcpConcurrency > 10) {
    throw new Error('--mcp-concurrency: целое 1..10');
  }
  if (!Number.isFinite(opts.mcpIntervalMs) || opts.mcpIntervalMs < 0) throw new Error('--mcp-interval-ms: число >= 0');
  if (!Number.isFinite(opts.limitPerMin) || opts.limitPerMin < 1) throw new Error('--limit-per-min: число >= 1');
  if (!Number.isFinite(opts.timeoutMs) || opts.timeoutMs < 1) throw new Error('--timeout-ms: число >= 1');
  if (opts.healthOnly || opts.allowOverLimit) return opts;

  const fitsOneWindow = opts.mcpRequests <= opts.limitPerMin;
  const allowedRps = opts.limitPerMin / 60;
  if (opts.mcpConcurrency > 1 && !fitsOneWindow) {
    throw new Error(
      `параллельный прогон (--mcp-concurrency ${opts.mcpConcurrency}) на ${opts.mcpRequests} запросов ` +
        `не уложить в ${opts.limitPerMin}/мин: уменьшите --mcp-requests до ${opts.limitPerMin} ` +
        `или передайте --allow-over-limit, если проверяете именно 429`,
    );
  }
  const plannedRps = 1000 / Math.max(1, opts.mcpIntervalMs);
  if (!fitsOneWindow && plannedRps > allowedRps) {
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

/**
 * Сводка по замерам: ок/не ок, коды ответа, p50/p95 и max.
 * Процентили считаются только по успешным ответам; число ошибок и коды видны рядом.
 */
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

/**
 * Один запрос с замером. `inspect(bodyText, response)` решает, считать ли ответ
 * успешным: кода 200 мало — проверяем, что тело то, о котором договаривались.
 */
async function timedFetch(url, init, timeoutMs, inspect) {
  const started = performance.now();
  try {
    const response = await fetch(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
    const text = await response.text();
    const ms = performance.now() - started;
    const verdict = inspect ? inspect(text, response) : { ok: true };
    return {
      ms,
      status: response.status,
      ok: response.ok && verdict.ok,
      ...(verdict.reason ? { error: verdict.reason } : {}),
    };
  } catch (error) {
    return { ms: performance.now() - started, status: 0, ok: false, error: error.name ?? 'Error' };
  }
}

/** Тело /healthz: `{ok:true, service, version}`. */
export function inspectHealthz(text, response) {
  if (!response.ok) return { ok: false };
  try {
    const body = JSON.parse(text);
    return body && body.ok === true ? { ok: true } : { ok: false, reason: 'нет ok:true' };
  } catch {
    return { ok: false, reason: 'тело не JSON' };
  }
}

/** Тело `tools/list`: JSON-RPC с массивом `result.tools`, либо SSE с тем же ответом. */
export function inspectToolsList(text, response) {
  if (!response.ok) return { ok: false };
  const raw = text.trim();
  const candidates =
    raw.startsWith('event:') || raw.startsWith('data:')
      ? raw
          .split('\n')
          .filter((line) => line.startsWith('data:'))
          .map((line) => line.slice(5).trim())
      : [raw];
  for (const candidate of candidates) {
    try {
      const body = JSON.parse(candidate);
      if (body?.error) return { ok: false, reason: `JSON-RPC error ${body.error.code ?? ''}`.trim() };
      if (Array.isArray(body?.result?.tools)) return { ok: true };
      if (Array.isArray(body) && body.some((item) => Array.isArray(item?.result?.tools))) return { ok: true };
    } catch {
      // не JSON — пробуем следующий кандидат
    }
  }
  return { ok: false, reason: 'в ответе нет result.tools' };
}

/** Фаза /healthz: пул из `concurrency` воркеров, фиксированное число запросов. */
export async function healthPhase({ target, requests, concurrency, timeoutMs, fetchImpl = timedFetch }) {
  const samples = [];
  let issued = 0;
  async function worker() {
    while (issued < requests) {
      issued += 1;
      samples.push(await fetchImpl(`${target}/healthz`, { method: 'GET' }, timeoutMs, inspectHealthz));
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, requests) }, worker));
  return samples;
}

/**
 * Фаза /mcp. `concurrency === 1` — расписание по `intervalMs` (темп ниже лимита),
 * `concurrency > 1` — короткая пачка: пул воркеров без паузы, бюджет проверен в validate.
 */
export async function mcpPhase({
  target,
  requests,
  concurrency = 1,
  intervalMs,
  timeoutMs,
  token,
  fetchImpl = timedFetch,
  now = () => performance.now(),
  wait = sleep,
}) {
  const samples = [];
  const call = () =>
    fetchImpl(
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
      inspectToolsList,
    );

  if (concurrency > 1) {
    let issued = 0;
    async function worker() {
      while (issued < requests) {
        issued += 1;
        samples.push(await call());
      }
    }
    await Promise.all(Array.from({ length: Math.min(concurrency, requests) }, worker));
    return samples;
  }

  const start = now();
  for (let i = 0; i < requests; i += 1) {
    const due = start + i * intervalMs;
    const pause = due - now();
    if (pause > 0) await wait(pause);
    samples.push(await call());
  }
  return samples;
}

/**
 * Токен: сначала явный файл (`--token-file`), потом переменная `MCP_TOKEN`.
 * Явный флаг сильнее окружения — иначе случайная переменная в оболочке
 * подменит клиента и замер пойдёт «чужим» токеном.
 */
export function readToken({ file = null, env = process.env, readFile = (p) => fs.readFileSync(p, 'utf8') } = {}) {
  if (file) {
    try {
      const token = readFile(file).trim();
      if (token) return { token, source: `файл ${file}` };
      return { token: null, source: `файл ${file} пуст`, empty: true };
    } catch (error) {
      return { token: null, source: `файл ${file} не читается`, error: error.code ?? 'Error' };
    }
  }
  const fromEnv = env.MCP_TOKEN;
  if (fromEnv && fromEnv.trim()) return { token: fromEnv.trim(), source: 'env MCP_TOKEN' };
  return { token: null, source: 'нет --token-file и MCP_TOKEN' };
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

/** Один отчёт: `buildResult` — данные для `--json`, `formatReport` — строки для человека. */
export function buildResult({ target, health, mcp, opts, tokenSource, elapsedMs }) {
  return {
    target,
    limit_per_min: opts.limitPerMin,
    mcp_concurrency: opts.mcpConcurrency,
    mcp_interval_ms: opts.mcpIntervalMs,
    token_source: tokenSource,
    elapsed_ms: Math.round(elapsedMs),
    generated_at: new Date().toISOString(),
    healthz: health ? summarize(health) : null,
    mcp_tools_list: mcp ? summarize(mcp) : null,
  };
}

export function formatReport(result) {
  const mode =
    result.mcp_concurrency > 1 ? `параллельно ${result.mcp_concurrency}` : `интервал ${result.mcp_interval_ms} мс`;
  const tokenNote = result.mcp_tools_list ? ' (значение не выводится)' : '';
  const lines = [
    `stratum-mcp нагрузочный тест: ${result.target}`,
    `лимит клиента: ${result.limit_per_min}/мин, /mcp: ${mode}, токен: ${result.token_source}${tokenNote}`,
    `итого по времени: ${(result.elapsed_ms / 1000).toFixed(1)} с`,
  ];
  if (result.healthz) lines.push(formatLine('GET /healthz', result.healthz));
  if (result.mcp_tools_list) lines.push(formatLine('POST /mcp tools/list', result.mcp_tools_list));
  return lines.join('\n');
}

/** Код выхода: 1 — были ошибки запросов, 2 — не с чем работать (нет токена). */
export function exitCode({ health, mcp, tokenMissing }) {
  if (tokenMissing) return 2;
  const bad = (samples) => (samples ?? []).some((sample) => !sample.ok);
  return bad(health) || bad(mcp) ? 1 : 0;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    console.log(
      'см. шапку scripts/mcp-loadtest.mjs: --health-only, --health-requests, --mcp-requests, ' +
        '--mcp-concurrency, --mcp-interval-ms, --token-file, --json, --dry-run',
    );
    return 0;
  }
  const target = opts.target.replace(/\/+$/, '');
  const started = performance.now();
  const mode =
    opts.mcpConcurrency > 1 ? `параллельно ${opts.mcpConcurrency}` : `интервал ${opts.mcpIntervalMs} мс`;
  if (opts.dryRun) {
    console.log(
      `dry-run: ${target}; /healthz ${opts.healthRequests}×${opts.healthConcurrency}, ` +
        `/mcp ${opts.mcpRequests} (${mode})`,
    );
    return 0;
  }
  if (opts.allowOverLimit) {
    console.error(
      'внимание: --allow-over-limit израсходует окно клиента — соседние вызовы того же токена ' +
        'получат 429 до конца окна (до 60 с). Следующий прогон запускайте после паузы ≥ 60 с.',
    );
  }

  const health = await healthPhase({
    target,
    requests: opts.healthRequests,
    concurrency: opts.healthConcurrency,
    timeoutMs: opts.timeoutMs,
  });

  let mcp = null;
  let tokenSource = 'не нужен (--health-only)';
  if (!opts.healthOnly) {
    const found = readToken({ file: opts.tokenFile, env: process.env });
    tokenSource = found.source;
    if (!found.token) console.error(`/mcp не проверялся: ${found.source}`);
    else
      mcp = await mcpPhase({
        target,
        requests: opts.mcpRequests,
        concurrency: opts.mcpConcurrency,
        intervalMs: opts.mcpIntervalMs,
        timeoutMs: opts.timeoutMs,
        token: found.token,
      });
  }

  const result = buildResult({ target, health, mcp, opts, tokenSource, elapsedMs: performance.now() - started });
  console.log(opts.json ? JSON.stringify(result, null, 2) : formatReport(result));
  if (!opts.healthOnly && !mcp) return exitCode({ health, mcp: null, tokenMissing: true });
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
