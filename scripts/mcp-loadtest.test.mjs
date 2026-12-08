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
  inspectHealthz,
  inspectToolsList,
  formatReport,
  buildResult,
  exitCode,
} from './mcp-loadtest.mjs';

const fakeToken = 'Z'.repeat(43);
const okResponse = { ok: true, status: 200 };
const healthBody = JSON.stringify({ ok: true, service: 'stratum-mcp', version: '0.1.0' });
const toolsBody = JSON.stringify({ jsonrpc: '2.0', id: 1, result: { tools: [{ name: 'recent_signals' }] } });

test('parseArgs: значения по умолчанию укладываются в бюджет 60/мин', () => {
  const opts = parseArgs([]);
  assert.equal(opts.target, 'https://mcp.offlinenet.io');
  assert.equal(opts.limitPerMin, 60);
  assert.ok(opts.mcpRequests <= opts.limitPerMin, 'пачка по умолчанию должна влезать в одно окно');
  assert.equal(opts.mcpConcurrency, 1);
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
  assert.equal(parseArgs(['--mcp-concurrency', '5']).mcpConcurrency, 5);
});

test('validate: пачка в одно окно разрешена, выход за бюджет — только явно', () => {
  const base = parseArgs([]);
  // 55 запросов с интервалом 100 мс влезают в окно 60 — это законная короткая пачка.
  assert.doesNotThrow(() => validate({ ...base, mcpRequests: 55, mcpIntervalMs: 100 }));
  // 65 запросов с интервалом 100 мс — уже перебор: темп выше лимита.
  assert.throws(() => validate({ ...base, mcpRequests: 65, mcpIntervalMs: 100 }), /выше лимита/);
  // 65 запросов с интервалом 1100 мс растянуты на 71 с — лимит не нарушен.
  assert.doesNotThrow(() => validate({ ...base, mcpRequests: 65, mcpIntervalMs: 1100 }));
  // Проверка 429 разрешается только флагом.
  assert.doesNotThrow(() => validate({ ...base, mcpRequests: 65, mcpIntervalMs: 100, allowOverLimit: true }));
  // --health-only бюджет /mcp не касается: /healthz без токена и без счётчика.
  assert.doesNotThrow(() => validate({ ...base, mcpRequests: 65, mcpIntervalMs: 100, healthOnly: true }));
  // Параллельная пачка больше окна не укладывается ни при каком интервале.
  assert.throws(() => validate({ ...base, mcpRequests: 65, mcpConcurrency: 5 }), /параллельный прогон/);
  assert.doesNotThrow(() => validate({ ...base, mcpRequests: 10, mcpConcurrency: 5 }));
  assert.throws(() => validate({ ...base, healthConcurrency: 99 }), /1\.\.16/);
  assert.throws(() => validate({ ...base, mcpConcurrency: 99 }), /1\.\.10/);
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

test('inspectHealthz: ok:true — успех, мусор в теле — нет', () => {
  assert.equal(inspectHealthz(healthBody, okResponse).ok, true);
  assert.equal(inspectHealthz('<html>502</html>', okResponse).ok, false);
  assert.equal(inspectHealthz(JSON.stringify({ ok: false }), okResponse).ok, false);
  assert.equal(inspectHealthz(healthBody, { ok: false, status: 500 }).ok, false);
});

test('inspectToolsList: JSON, SSE и JSON-RPC error', () => {
  assert.equal(inspectToolsList(toolsBody, okResponse).ok, true);
  const sse = `event: message\ndata: ${toolsBody}\n\n`;
  assert.equal(inspectToolsList(sse, okResponse).ok, true);
  const rpcError = JSON.stringify({ jsonrpc: '2.0', id: 1, error: { code: -32602, message: 'нет' } });
  const verdict = inspectToolsList(rpcError, okResponse);
  assert.equal(verdict.ok, false);
  assert.match(verdict.reason, /JSON-RPC error/);
  assert.equal(inspectToolsList(JSON.stringify({ result: {} }), okResponse).ok, false);
  assert.equal(inspectToolsList('', okResponse).ok, false);
});

test('healthPhase: пул не превышает concurrency и выдаёт все запросы', async () => {
  let inFlight = 0;
  let maxInFlight = 0;
  const urls = [];
  const fetchImpl = async (url, init, timeoutMs, inspect) => {
    urls.push(url);
    assert.equal(typeof inspect, 'function', 'фазе нужен валидатор тела');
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

test('mcpPhase: последовательный режим идёт по расписанию с Bearer, токен не попадает в замеры', async () => {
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
  // Пауза перед каждым запросом, кроме первого: расписание, а не «как получится».
  assert.equal(waits.length, 3);
  assert.ok(waits.every((ms) => ms > 900 && ms <= 1000), `пауза вне окна расписания: ${waits}`);
  assert.ok(!JSON.stringify(samples).includes(fakeToken), 'токен не должен попадать в замеры');
});

test('mcpPhase: параллельный режим держит пул и выдаёт ровно requests запросов', async () => {
  let inFlight = 0;
  let maxInFlight = 0;
  let sent = 0;
  const fetchImpl = async () => {
    sent += 1;
    inFlight += 1;
    maxInFlight = Math.max(maxInFlight, inFlight);
    await new Promise((resolve) => setTimeout(resolve, 5));
    inFlight -= 1;
    return { ms: 5, status: 200, ok: true };
  };
  const samples = await mcpPhase({
    target: 'http://x',
    requests: 10,
    concurrency: 5,
    intervalMs: 1100,
    timeoutMs: 1000,
    token: fakeToken,
    fetchImpl,
    now: () => 0,
    wait: async () => {},
  });
  assert.equal(samples.length, 10);
  assert.equal(sent, 10);
  assert.ok(maxInFlight <= 5, `параллельных запросов больше лимита: ${maxInFlight}`);
});

test('readToken: явный файл сильнее окружения, пустой файл — честный отказ', () => {
  assert.deepEqual(readToken({ env: { MCP_TOKEN: fakeToken } }), { token: fakeToken, source: 'env MCP_TOKEN' });
  const fromFile = readToken({ file: '/tmp/dsh-secrets/tok', env: {}, readFile: () => `${fakeToken}\n` });
  assert.equal(fromFile.token, fakeToken);
  assert.match(fromFile.source, /\/tmp\/dsh-secrets\/tok/);
  // Флаг важнее переменной: иначе замер уйдёт «чужим» токеном.
  const explicit = readToken({
    file: '/tmp/dsh-secrets/tok',
    env: { MCP_TOKEN: 'другой-токен-из-окружения' },
    readFile: () => `${fakeToken}\n`,
  });
  assert.equal(explicit.token, fakeToken);
  const empty = readToken({ file: '/tmp/tok', env: {}, readFile: () => '  \n' });
  assert.equal(empty.token, null);
  assert.match(empty.source, /пуст/);
  const missing = readToken({ env: {} });
  assert.equal(missing.token, null);
  assert.match(missing.source, /нет --token-file и MCP_TOKEN/);
});

test('отчёт: p50/p95 и режим на месте, значения токена в выводе нет', () => {
  const opts = parseArgs(['--health-requests', '2', '--mcp-requests', '1']);
  const health = [
    { ms: 10, status: 200, ok: true },
    { ms: 20, status: 200, ok: true },
  ];
  const mcp = [{ ms: 120, status: 200, ok: true }];
  const result = buildResult({ target: 'http://x', health, mcp, opts, tokenSource: 'env MCP_TOKEN', elapsedMs: 1500 });
  const text = formatReport(result);
  assert.match(text, /GET \/healthz: 2 запросов/);
  assert.match(text, /POST \/mcp tools\/list: 1 запросов/);
  assert.match(text, /p95/);
  assert.match(text, /интервал 1100 мс/);
  assert.ok(!text.includes(fakeToken));
  const parallel = formatReport(
    buildResult({ target: 'http://x', health, mcp, opts: { ...opts, mcpConcurrency: 5 }, tokenSource: 'env', elapsedMs: 900 }),
  );
  assert.match(parallel, /параллельно 5/);
  const json = JSON.stringify(result);
  assert.ok(!json.includes(fakeToken));
  assert.match(json, /"p95"/);
});

test('exitCode: 0 при всех успешных, 1 при ошибке, 2 без токена', () => {
  const ok = [{ ok: true }];
  assert.equal(exitCode({ health: ok, mcp: ok }), 0);
  assert.equal(exitCode({ health: [{ ok: false }], mcp: ok }), 1);
  assert.equal(exitCode({ health: ok, mcp: [{ ok: false }] }), 1);
  assert.equal(exitCode({ health: ok, mcp: null, tokenMissing: true }), 2);
});
