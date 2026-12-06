#!/usr/bin/env node
// stratum-mcp: read-only MCP-сервер журнала Stratum.
// Транспорт: streamable-http, JSON-RPC 2.0 на POST /mcp; GET /healthz без данных.
import { config } from './src/config.js';
import { loadTokens } from './src/auth.js';
import { createRateLimiter } from './src/ratelimit.js';
import { createAudit } from './src/audit.js';
import { createBtcDashboardSource } from './src/sources/btc-dashboard.js';
import { createRpcHandler } from './src/mcp.js';
import { createApp } from './src/app.js';

let tokens;
try {
  tokens = loadTokens(config.tokensFile);
} catch (error) {
  console.error(`stratum-mcp: не удалось прочитать токены (${config.tokensFile}): ${error.message}`);
  process.exit(1);
}

const audit = createAudit({ file: config.auditFile, maxBytes: config.auditMaxBytes, keep: config.auditKeep });
const limiter = createRateLimiter({ limit: config.rateLimit, windowMs: config.rateWindowMs });
const source = createBtcDashboardSource({
  baseUrl: config.btcDashboardUrl,
  timeoutMs: config.sourceTimeoutMs,
  cacheMs: config.sourceCacheMs,
});
const rpc = createRpcHandler({ source, audit, maxResponseBytes: config.maxResponseBytes });

const server = createApp({ tokens, limiter, audit, rpc, maxRequestBytes: config.maxRequestBytes, version: config.version });

server.listen(config.port, '0.0.0.0', () => {
  console.log(
    `stratum-mcp ${config.version}: :${config.port}, btc-dashboard ${config.btcDashboardUrl}, клиенты: ${[...tokens.keys()].join(', ')}`,
  );
});

function shutdown(signal) {
  console.log(`stratum-mcp: ${signal}, останавливаюсь`);
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 5000).unref();
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
