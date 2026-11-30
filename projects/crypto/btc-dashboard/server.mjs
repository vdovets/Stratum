import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import crypto from 'node:crypto';

import { config, sourcesEnabled } from './src/config.mjs';
import { Store } from './src/store.mjs';
import { LiveFeed } from './src/live.mjs';
import { fetchSpot, fetchFutures } from './src/sources/binance.mjs';
import { fetchBybit } from './src/sources/bybit.mjs';
import { fetchFearGreed } from './src/sources/fng.mjs';
import { fetchOnchain } from './src/sources/mempool.mjs';
import { fetchMarket } from './src/sources/market.mjs';
import { fetchNews } from './src/sources/news.mjs';
import { fetchTelegramSignals } from './src/sources/telegram.mjs';
import { parseSignal } from './src/signals.mjs';
import { buildAnalysis } from './src/analysis.mjs';
import { llmSummary, rulesSummary } from './src/summary.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const publicDir = path.join(here, 'public');
const PORT = config.port;

const store = new Store();
const live = new LiveFeed();

const state = {
  generatedAt: null,
  refreshing: false,
  price: null,
  candles: { h1: [], h4: [], d1: [] },
  derivatives: null,
  bybit: null,
  sentiment: null,
  onchain: null,
  market: null,
  news: [],
  signals: [],
  analysis: null,
  summary: null,
  live: live.snapshot(),
  sources: [],
};

const labels = {
  binance: 'Binance Spot',
  futures: 'Binance Futures',
  bybit: 'Bybit Linear',
  fng: 'Fear & Greed',
  onchain: 'mempool.space',
  coingecko: 'CoinGecko',
  news: 'Новости (RSS)',
  telegram: 'Клубы (Telegram)',
  llm: 'Сводка ИИ',
};

function setSource(id, patch) {
  const existing = state.sources.find((item) => item.id === id) ?? {
    id,
    label: labels[id] ?? id,
    status: 'pending',
    updatedAt: null,
    ms: null,
    error: null,
  };
  Object.assign(existing, patch);
  if (!state.sources.includes(existing)) state.sources.push(existing);
}

async function runSource(id, fn, apply) {
  const started = Date.now();
  try {
    const result = await fn();
    apply(result);
    setSource(id, {
      status: 'ok',
      updatedAt: new Date().toISOString(),
      ms: result.ms ?? Date.now() - started,
      error: null,
    });
  } catch (error) {
    console.error(`[source] ${id} failed:`, error.message);
    setSource(id, {
      status: 'error',
      ms: Date.now() - started,
      error: error.message.slice(0, 300),
    });
  }
}

function rebuildAnalysis() {
  if (!state.price || state.candles.d1.length < 60 || state.candles.h4.length < 40) return;
  state.analysis = buildAnalysis({
    candles1d: state.candles.d1,
    candles4h: state.candles.h4,
    price: state.price,
    derivatives: state.derivatives,
    sentiment: state.sentiment,
    onchain: state.onchain,
    market: state.market,
  });
}

async function rebuildSummary() {
  if (!state.analysis || !state.price) return;
  const context = {
    price: state.price,
    derivatives: state.derivatives,
    sentiment: state.sentiment,
    onchain: state.onchain,
    market: state.market,
    analysis: state.analysis,
    news: state.news,
    signals: state.signals,
  };
  const rules = rulesSummary(context);
  state.summary = rules;
  if (!sourcesEnabled.llm) {
    setSource('llm', { status: 'disabled', error: null, ms: 0, updatedAt: null });
    return;
  }
  try {
    const previous = await store.loadSummary();
    const enriched = await llmSummary(context, previous);
    if (enriched) {
      state.summary = enriched;
      await store.saveSummary(enriched);
      setSource('llm', {
        status: 'ok',
        updatedAt: new Date().toISOString(),
        ms: 0,
        error: null,
        note: `модель ${enriched.model ?? ''}${enriched.cached ? ', кэш' : ''}`,
      });
    }
  } catch (error) {
    console.error('[llm] failed:', error.message);
    setSource('llm', {
      status: 'error',
      error: error.message.slice(0, 300),
      updatedAt: new Date().toISOString(),
      ms: 0,
    });
    setSource('llm', { status: 'error', error: `LLM недоступен: ${error.message.slice(0, 200)}` });
  }
}

async function refreshSignals() {
  if (!sourcesEnabled.telegram) {
    setSource('telegram', {
      status: 'disabled',
      note: 'каналы не заданы (TG_CHANNELS)',
      ms: 0,
      error: null,
    });
    state.signals = await store.listSignals({ limit: 60 });
    return;
  }
  const started = Date.now();
  try {
    const { items, errors } = await fetchTelegramSignals();
    const recent = items.filter(
      (item) => Date.now() - Date.parse(item.createdAt) < 30 * 24 * 3600 * 1000,
    );
    const { added } = await store.addSignals(recent);
    state.signals = await store.listSignals({ limit: 60 });
    setSource('telegram', {
      status: errors.length ? 'warning' : 'ok',
      updatedAt: new Date().toISOString(),
      ms: Date.now() - started,
      note: `новых: ${added.length}, каналов: ${config.tgChannels.length}`,
      error: errors.length ? errors.join('; ').slice(0, 300) : null,
    });
  } catch (error) {
    setSource('telegram', { status: 'error', error: error.message.slice(0, 300), ms: Date.now() - started });
  }
}

async function refreshAll() {
  if (state.refreshing) return state;
  state.refreshing = true;
  const started = Date.now();
  try {
    await Promise.all([
      runSource(
        'binance',
        fetchSpot,
        (result) => {
          state.price = result.price;
          state.candles = result.candles;
        },
      ),
      runSource(
        'futures',
        fetchFutures,
        (result) => {
          state.derivatives = result.derivatives;
        },
      ),
      runSource(
        'bybit',
        fetchBybit,
        (result) => {
          state.bybit = result.bybit;
        },
      ),
      runSource(
        'fng',
        fetchFearGreed,
        (result) => {
          state.sentiment = result.sentiment;
        },
      ),
      runSource(
        'onchain',
        fetchOnchain,
        (result) => {
          state.onchain = result.onchain;
        },
      ),
      runSource(
        'coingecko',
        fetchMarket,
        (result) => {
          state.market = result.market;
        },
      ),
      runSource(
        'news',
        fetchNews,
        (result) => {
          state.news = result.news;
        },
      ),
    ]);

    rebuildAnalysis();
    await rebuildSummary();

    state.live = live.snapshot();
    state.generatedAt = new Date().toISOString();
    state.refreshing = false;

    if (state.price && state.derivatives) {
      await store.recordSnapshot({
        ts: state.generatedAt,
        price: state.price.last,
        funding: state.derivatives.fundingAnnualizedPct,
        oi: state.derivatives.openInterestUsd,
        fng: state.sentiment?.value ?? null,
      });
    }
    console.log(`[refresh] ok in ${Date.now() - started} ms`);
  } catch (error) {
    state.refreshing = false;
    console.error('[refresh] fatal:', error);
  }
  return state;
}

function publicState() {
  return state;
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.json': 'application/json; charset=utf-8',
};

async function serveStatic(res, urlPath) {
  const safe = urlPath === '/' ? '/index.html' : urlPath;
  const target = path.normalize(path.join(publicDir, safe));
  if (!target.startsWith(publicDir)) {
    res.writeHead(403).end('forbidden');
    return;
  }
  try {
    const file = await fs.readFile(target);
    res.writeHead(200, {
      'content-type': MIME[path.extname(target)] ?? 'application/octet-stream',
      'cache-control': 'no-cache',
    });
    res.end(file);
  } catch {
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('not found');
  }
}

function json(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
  });
  res.end(body);
}

function authorized(req) {
  if (!config.signalToken) {
    const remote = req.socket.remoteAddress ?? '';
    return remote === '127.0.0.1' || remote === '::1' || remote === '::ffff:127.0.0.1';
  }
  const header = req.headers['x-signal-token'];
  const provided = Buffer.from(String(header ?? ''));
  const expected = Buffer.from(config.signalToken);
  if (provided.length !== expected.length) return false;
  return crypto.timingSafeEqual(provided, expected);
}

async function readBody(req, limit = 64 * 1024) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw new Error('body too large');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);
  const route = url.pathname;

  try {
    if (route === '/healthz') {
      const ageSec = state.generatedAt
        ? Math.round((Date.now() - Date.parse(state.generatedAt)) / 1000)
        : null;
      const failures = state.sources.filter((item) => item.status === 'error');
      json(res, failures.length > 1 ? 503 : 200, {
        status: failures.length > 1 ? 'degraded' : 'ok',
        ageSec,
        refreshing: state.refreshing,
        live: live.snapshot().connected,
        failures: failures.map((item) => item.id),
      });
      return;
    }

    if (route === '/readyz') {
      const ageSec = state.generatedAt
        ? Math.round((Date.now() - Date.parse(state.generatedAt)) / 1000)
        : null;
      const ready = Boolean(state.price) && ageSec !== null && ageSec < config.refreshMs / 1000 + 180;
      json(res, ready ? 200 : 503, { ready, ageSec });
      return;
    }

    if (route === '/api/dashboard') {
      json(res, 200, publicState());
      return;
    }

    if (route === '/api/live') {
      res.writeHead(200, {
        'content-type': 'text/event-stream; charset=utf-8',
        'cache-control': 'no-store',
        connection: 'keep-alive',
        'x-accel-buffering': 'no',
      });
      const unsubscribe = live.subscribe(res);
      req.on('close', unsubscribe);
      return;
    }

    if (route === '/api/signals' && req.method === 'GET') {
      json(res, 200, { signals: await store.listSignals({ limit: 100 }) });
      return;
    }

    if (route === '/api/signals' && req.method === 'POST') {
      if (!authorized(req)) {
        json(res, 403, { error: 'forbidden: signal token required' });
        return;
      }
      const body = JSON.parse(await readBody(req));
      const text = String(body.text ?? '').trim();
      if (text.length < 10 || text.length > 4000) {
        json(res, 400, { error: 'text must be 10..4000 chars' });
        return;
      }
      const parsed = parseSignal(text, {
        source: String(body.source ?? 'manual').slice(0, 60),
        url: body.url ? String(body.url).slice(0, 500) : null,
        createdAt: body.createdAt ? new Date(body.createdAt).toISOString() : null,
      });
      if (!parsed) {
        json(res, 400, { error: 'cannot parse signal' });
        return;
      }
      const { added, total } = await store.addSignals([parsed]);
      state.signals = await store.listSignals({ limit: 60 });
      json(res, 201, { added: added[0] ?? null, total, parsed });
      return;
    }

    const deleteMatch = route.match(/^\/api\/signals\/([a-f0-9]{8,64})$/);
    if (deleteMatch && req.method === 'DELETE') {
      if (!authorized(req)) {
        json(res, 403, { error: 'forbidden: signal token required' });
        return;
      }
      const removed = await store.removeSignal(deleteMatch[1]);
      state.signals = await store.listSignals({ limit: 60 });
      json(res, removed ? 200 : 404, { removed });
      return;
    }

    if (route === '/api/refresh' && req.method === 'POST') {
      if (!authorized(req)) {
        json(res, 403, { error: 'forbidden' });
        return;
      }
      await refreshAll();
      json(res, 200, { generatedAt: state.generatedAt });
      return;
    }

    if (route.startsWith('/api/')) {
      json(res, 404, { error: 'not found' });
      return;
    }

    await serveStatic(res, route);
  } catch (error) {
    console.error('[http]', req.method, route, error.message);
    if (!res.headersSent) json(res, 500, { error: 'internal error' });
    else res.end();
  }
});

async function main() {
  await store.ready;
  await refreshSignals();
  live.start();
  await refreshAll();
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`[btc-dashboard] http://0.0.0.0:${PORT} (TZ=${config.timeZone})`);
  });
  setInterval(() => {
    refreshAll().catch((error) => console.error('[refresh]', error.message));
  }, config.refreshMs);
  setInterval(() => {
    refreshSignals().catch((error) => console.error('[signals]', error.message));
  }, 10 * 60_000);
}

main().catch((error) => {
  console.error('[fatal]', error);
  process.exit(1);
});

const shutdown = () => {
  live.stop();
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 3000).unref();
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
