import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseArgs,
  validate,
  percentile,
  summarize,
  readToken,
  healthPhase,
  mcpPhase,
  formatReport,
  buildResult,
  exitCode,
} from './mcp-loadtest.mjs';

const fakeToken = 'Z'.repeat(43);

test('parseArgs: значения по умолчанию укладываются в лимит 60/мин', () => {
  const opts = parseArgs([]);
  assert.equal(opts.target, 'https://mcp.offlinenet.io');
  assert.equal(opts.limitPerMin, 60);
  assert.ok(opts.mcpIntervalMs >= 1000, 'интервал по умолчанию не должен превышать лимит');
  assert.equal(opts.healthOnly, false);
});

test('parseArgs: флаги переопределяют значения, неизвестный флаг — ошибка', () => {
  const opts = parseArgs(['--target', 'http://127.0.0.1:8090/', '--health-requests', '5', '--json']);
  assert.equal(opts.target, 'http://127.0.0.1:8090/');
  assert.equal(opts.healthRequests, 5);
  assert.equal(opts.json, true);
  assert.throws(() => parseArgs(['--nope']), /неизвестный аргумент/);
  assert.throws(() => parseArgs(['--health-requests', 'много']), /нужно число/);
  assert.throws(() => parseArgs(['--target', '--json']), /требует значения/);
});

test('validate: темп выше лимита запрещён, но проверка 429 разрешается явно', () => {
  const base = parseArgs([]);
  assert.throws(() => validate({ ...base, mcpIntervalMs: 100 }), /выше лимита/);
  assert.doesNotThrow(() => validate({ ...base, mcpIntervalMs: 100, allowOverLimit: true }));
  // --health-only лимит не касается: /healthz без токена и без счётчика.
  assert.doesNotThrow(() => validate({ ...base, mcpIntervalMs: 100, healthOnly: true }));
  assert.throws(() => validate({ ...base, healthConcurrency: 99 }), /1\.\.16/);
  assert.throws(() => validate({ ...base, healthRequests: 0 }), />= 1/);
});

test('percentile: ближайший ранг, крайние случаи', () => {
  const sorted = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
  assert.equal(percentile(sorted, 0), 1);
  assert.equal(percentile(sorted, 50), 5);
  assert.equal(percentile(sorted, 95), 10);
  assert.equal(percentile(sorted, 100), 10);
  assert.equal(percentile([], 50), null);
  assert.equal(percentile([42], 95), 42);
});

test('summarize: p50/p95 считаются по успешным, ошибки видны в кодах', () => {
  const samples = [
    { ms: 10, status: 200, ok: true },
    { ms: 20, status: 200, ok: true },
    { ms: 30, status: 200, ok: true },
    { ms: 40, status: 200, ok: true },
    { ms: 500, status: 429, ok: false },
  ];
  const summary = summarize(samples);
  assert.equal(summary.total, 5);
  assert.equal(summary.ok, 4);
  assert.equal(summary.failed, 1);
  assert.deepEqual(summary.statuses, { 200: 4, 429: 1 });
  assert.equal(summary.min, 10);
  assert.equal(summary.p50, 20);
  assert.equal(summary.p95, 40);
  assert.equal(summary.max, 40);
  assert.equal(summary.mean, 25);
});

test('healthPhase: пул не превышает concurrency и выдаёт все запросы', async () => {
  let inFlight = 0;
  let maxInFlight = 0;
  const urls = [];
  const fetchImpl = async (url) => {
    urls.push(url);
    inFlight += 1;
    maxInFlight = Math.max(maxInFlight, inFlight);
    await new Promise((resolve) => setTimeout(resolve, 5));
    inFlight -= 1;
    return { ms: 5, status: 200, ok: true };
  };
  const samples = await healthPhase({ target: 'http://x', requests: 12, concurrency: 3, timeoutMs: 1000, fetchImpl });
  assert.equal(samples.length, 12);
  assert.ok(maxInFlight <= 3, `параллельных запросов больше лимита: ${maxInFlight}`);
  assert.ok(urls.every((url) => url === 'http://x/healthz'));
});

test('mcpPhase: запросы идут по расписанию с Bearer, токен не попадает в замеры', async () => {
  const waits = [];
  const calls = [];
  let clock = 0;
  const fetchImpl = async (url, init) => {
    calls.push({ url, init });
    clock += 5;
    return { ms: 5, status: 200, ok: true };
  };
  const samples = await mcpPhase({
    target: 'http://x',
    requests: 4,
    intervalMs: 1000,
    timeoutMs: 1000,
    token: fakeToken,
    fetchImpl,
    now: () => clock,
    wait: async (ms) => {
      waits.push(ms);
      clock += ms;
    },
  });
  assert.equal(samples.length, 4);
  assert.equal(calls[0].url, 'http://x/mcp');
  assert.equal(calls[0].init.method, 'POST');
  assert.equal(calls[0].init.headers.authorization, `Bearer ${fakeToken}`);
  assert.match(calls[0].init.headers.accept, /application\/json/);
  assert.deepEqual(JSON.parse(calls[0].init.body), { jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} });
  // Ждать приходится после каждого запроса, кроме первого: расписание, а не «как получится».
  assert.equal(waits.length, 3);
  assert.ok(waits.every((ms) => ms > 900 && ms <= 1000), `пауза вне окна расписания: ${waits}`);
  assert.ok(!JSON.stringify(samples).includes(fakeToken), 'токен не должен попадать в замеры');
});

test('readToken: env приоритетнее файла, пустой файл — честный отказ', () => {
  assert.deepEqual(readToken({ env: { MCP_TOKEN: fakeToken } }), { token: fakeToken, source: 'env MCP_TOKEN' });
  const fromFile = readToken({ env: { MCP_TOKEN_FILE: '/tmp/tok' }, readFile: () => `${fakeToken}\n` });
  assert.equal(fromFile.token, fakeToken);
  assert.match(fromFile.source, /\/tmp\/tok/);
  const empty = readToken({ env: { MCP_TOKEN_FILE: '/tmp/tok' }, readFile: () => '  \n' });
  assert.equal(empty.token, null);
  assert.match(empty.source, /пуст/);
  const missing = readToken({ env: {} });
  assert.equal(missing.token, null);
  assert.match(missing.source, /нет MCP_TOKEN/);
});

test('отчёт: p50/p95 на месте, значения токена в выводе нет', () => {
  const opts = parseArgs(['--health-requests', '2', '--mcp-requests', '1']);
  const health = [
    { ms: 10, status: 200, ok: true },
    { ms: 20, status: 200, ok: true },
  ];
  const mcp = [{ ms: 120, status: 200, ok: true }];
  const text = formatReport({ target: 'http://x', health, mcp, tokenSource: 'env MCP_TOKEN', opts, elapsedMs: 1500 });
  assert.match(text, /GET \/healthz: 2 запросов/);
  assert.match(text, /POST \/mcp tools\/list: 1 запросов/);
  assert.match(text, /p95/);
  assert.ok(!text.includes(fakeToken));
  const json = JSON.stringify(buildResult({ target: 'http://x', health, mcp, opts, tokenSource: 'env', elapsedMs: 1500 }));
  assert.ok(!json.includes(fakeToken));
  assert.match(json, /"p95"/);
});

test('exitCode: 0 при всех 2xx, 1 при ошибке, 2 без токена', () => {
  const ok = [{ ok: true }];
  assert.equal(exitCode({ health: ok, mcp: ok }), 0);
  assert.equal(exitCode({ health: [{ ok: false }], mcp: ok }), 1);
  assert.equal(exitCode({ health: ok, mcp: [{ ok: false }] }), 1);
  assert.equal(exitCode({ health: ok, mcp: null, tokenMissing: true }), 2);
});
