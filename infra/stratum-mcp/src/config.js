import path from 'node:path';

const env = process.env;

function num(name, fallback, { min = -Infinity, max = Infinity } = {}) {
  const raw = env[name];
  if (raw === undefined || raw === '') return fallback;
  const value = Number(raw);
  if (!Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

export const config = {
  name: 'stratum-mcp',
  version: '0.1.0',
  port: num('PORT', 8090, { min: 1, max: 65535 }),
  btcDashboardUrl: String(env.BTC_DASHBOARD_URL ?? 'http://btc-dashboard:8099').replace(/\/+$/, ''),
  tokensFile: path.resolve(env.TOKENS_FILE || '/run/secrets/tokens.json'),
  auditFile: env.AUDIT_FILE || '/data/audit.jsonl',
  auditMaxBytes: num('AUDIT_MAX_BYTES', 20 * 1024 * 1024),
  auditKeep: num('AUDIT_KEEP', 5),
  rateLimit: num('RATE_LIMIT', 60, { min: 1 }),
  rateWindowMs: num('RATE_WINDOW_MS', 60_000, { min: 1000 }),
  maxResponseBytes: num('MAX_RESPONSE_BYTES', 256 * 1024, { min: 1024 }),
  maxRequestBytes: num('MAX_REQUEST_BYTES', 64 * 1024, { min: 1024 }),
  sourceTimeoutMs: num('SOURCE_TIMEOUT_MS', 5000, { min: 500 }),
  sourceCacheMs: num('SOURCE_CACHE_MS', 10_000, { min: 0 }),
  modules: String(env.MODULES ?? 'btc')
    .split(',')
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean),
};
