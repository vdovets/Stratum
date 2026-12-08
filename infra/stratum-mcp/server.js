#!/usr/bin/env node
// stratum-mcp: read-only MCP-сервер журнала Stratum.
// Ядро не знает про рынки: модули включаются env MODULES, инструменты фильтруются
// по allow-списку клиента. Транспорт: streamable-http, POST /mcp; GET /healthz.
import { config } from './src/config.js';
import { createTokenStore } from './src/tokens-store.js';
import { createRateLimiter } from './src/ratelimit.js';
import { createAudit } from './src/audit.js';
import { createBtcDashboardSource } from './src/sources/btc-dashboard.js';
import { createRegistry, AVAILABLE_MODULES } from './src/modules/index.js';
import { createRpcHandler } from './src/mcp.js';
import { createApp } from './src/app.js';

// Токены читаются из файла и перечитываются на лету: ротация по расписанию
// не требует перезапуска контейнера, а битый файл не роняет работающий сервис.
const tokenStore = createTokenStore(config.tokensFile, {
  onError: (error) => console.error(`stratum-mcp: токены не перечитаны: ${error.message}`),
});

let tokens;
try {
  tokens = tokenStore.get();
} catch (error) {
  console.error(`stratum-mcp: не удалось прочитать токены (${config.tokensFile}): ${error.message}`);
  process.exit(1);
}

const enabled = [...new Set(config.modules)];
const unknown = enabled.filter((id) => !AVAILABLE_MODULES.includes(id));
if (unknown.length > 0) {
  console.error(`stratum-mcp: неизвестные модули: ${unknown.join(', ')}; доступны: ${AVAILABLE_MODULES.join(', ')}`);
  process.exit(1);
}
if (enabled.length === 0) {
  console.error('stratum-mcp: MODULES пуст — включать нечего; укажите хотя бы один модуль');
  process.exit(1);
}

const source = createBtcDashboardSource({
  baseUrl: config.btcDashboardUrl,
  timeoutMs: config.sourceTimeoutMs,
  cacheMs: config.sourceCacheMs,
});
const registry = createRegistry({ modules: enabled, btcDashboard: source });

for (const [client, record] of tokens) {
  if (registry.list(record.allow).length === 0) {
    console.warn(`stratum-mcp: клиент "${client}" не получает ни одного инструмента — проверьте allow: ${record.allow.join(',')}`);
  }
}

const audit = createAudit({ file: config.auditFile, maxBytes: config.auditMaxBytes, keep: config.auditKeep });
const limiter = createRateLimiter({ limit: config.rateLimit, windowMs: config.rateWindowMs });
const rpc = createRpcHandler({ registry, audit, maxResponseBytes: config.maxResponseBytes, version: config.version });

const server = createApp({
  tokens: () => tokenStore.get(),
  limiter,
  audit,
  rpc,
  maxRequestBytes: config.maxRequestBytes,
  version: config.version,
});

server.listen(config.port, '0.0.0.0', () => {
  console.log(
    `stratum-mcp ${config.version}: :${config.port}, модули ${registry.summary()}, клиенты: ${[...tokens.keys()].join(', ')}`,
  );
});

function shutdown(signal) {
  console.log(`stratum-mcp: ${signal}, останавливаюсь`);
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 5000).unref();
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
