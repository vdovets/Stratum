import path from 'node:path';

const env = process.env;

function num(name, fallback) {
  const raw = env[name];
  if (raw === undefined || raw === '') return fallback;
  const value = Number(raw);
  return Number.isFinite(value) ? value : fallback;
}

function list(name) {
  return String(env[name] ?? '')
    .split(',')
    .map((item) => item.trim().replace(/^@/, ''))
    .filter(Boolean);
}

export const config = {
  port: num('PORT', 8099),
  refreshMs: Math.max(15_000, num('REFRESH_MS', 60_000)),
  dataDir: path.resolve(env.DATA_DIR || './data'),
  signalToken: String(env.SIGNAL_TOKEN ?? ''),
  tgChannels: list('TG_CHANNELS'),
  llm: {
    baseUrl: String(env.LLM_BASE_URL ?? '').replace(/\/+$/, ''),
    apiKey: String(env.LLM_API_KEY ?? ''),
    model: String(env.LLM_MODEL ?? ''),
    timeoutMs: num('LLM_TIMEOUT_MS', 45_000),
  },
  timeZone: env.TZ || 'Europe/Moscow',
  userAgent: 'btc-dashboard/0.1 (+https://btc.offlinenet.io)',
};

export const sourcesEnabled = {
  llm: Boolean(config.llm.baseUrl && config.llm.apiKey && config.llm.model),
  telegram: config.tgChannels.length > 0,
};
