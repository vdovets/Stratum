import { createPool } from './db.js';
import { loadConfig } from './config.js';
import { log, setLevel } from './logger.js';
import { createState } from './state.js';
import { RateLimiter } from './rate-limiter.js';
import { BinanceKlineStream, BinanceSpot } from './venues/binance-spot.js';
import { loadLatestUniverse, refreshUniverse } from './universe.js';
import { KlineWriter } from './writer.js';
import { HealthServer } from './health.js';
import { reconcileGaps } from './reconcile.js';
import type { Pool } from 'pg';
import type { Config } from './config.js';

const VERSION = '0.1.0';
const STREAM = 'kline_1m';
const RECONCILE_INTERVAL_MS = 60_000;

function sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForDb(pool: Pool): Promise<void> {
    let lastError: unknown = null;
    for (let attempt = 1; attempt <= 30; attempt += 1) {
        try {
            await pool.query('SELECT 1');
            return;
        } catch (error) {
            lastError = error;
            log.warn('db is not ready yet', { attempt });
            await sleep(2_000);
        }
    }
    throw new Error(`db is not reachable: ${(lastError as Error)?.message ?? 'unknown error'}`);
}

async function assertSchema(pool: Pool): Promise<void> {
    try {
        await pool.query('SELECT 1 FROM schema_migrations LIMIT 1');
    } catch {
        throw new Error('schema is missing: run the migrate service (node dist/migrate.js) first');
    }
}

async function loadLastClosed(pool: Pool, config: Config, state: ReturnType<typeof createState>): Promise<void> {
    const { rows } = await pool.query<{ symbol: string; last: Date }>(
        `SELECT symbol, max(ts) AS last FROM klines_1m WHERE venue = $1 AND kind = $2 GROUP BY symbol`,
        [config.venue.id, config.venue.kind],
    );
    for (const row of rows) {
        state.lastClosed.set(row.symbol, new Date(row.last).getTime());
    }
}

async function resolveUniverse(
    pool: Pool,
    config: Config,
    binance: BinanceSpot,
): Promise<{ symbols: string[] }> {
    try {
        return await refreshUniverse(pool, config, binance);
    } catch (error) {
        log.error('universe refresh failed, falling back to the last snapshot', { error });
        const symbols = await loadLatestUniverse(pool, config.venue.id);
        if (symbols.length === 0) throw error;
        return { symbols };
    }
}

async function main(): Promise<void> {
    const config = loadConfig();
    setLevel(config.logLevel);

    const state = createState();
    const pool = createPool();
    const binance = new BinanceSpot(config.venue.restUrl);
    const limiter = new RateLimiter(config.backfill.requestsPerMinute);

    log.info('starting collector', {
        version: VERSION,
        venue: config.venue.id,
        kind: config.venue.kind,
        staleAfterSeconds: config.health.staleAfterSeconds,
    });

    await waitForDb(pool);
    await assertSchema(pool);

    const universe = await resolveUniverse(pool, config, binance);
    state.symbols = universe.symbols;
    state.dbOk = true;
    await loadLastClosed(pool, config, state);

    const writer = new KlineWriter(pool, config.venue.id, config.venue.kind, STREAM, state);
    writer.start();

    const health = new HealthServer({
        port: config.health.port,
        staleAfterMs: config.health.staleAfterSeconds * 1000,
        state,
        version: VERSION,
        venue: config.venue.id,
    });
    await health.start();

    let stream: BinanceKlineStream | null = null;
    const startStream = (symbols: string[]): void => {
        stream?.stop();
        stream = new BinanceKlineStream(config.venue.wsUrl, symbols, {
            onKline: (kline) => writer.enqueue(kline),
            onMessage: () => {
                state.lastWsMessageAt = Date.now();
            },
            onClose: () => {
                state.wsReconnects += 1;
            },
        });
        stream.start();
    };
    startStream(universe.symbols);

    let reconciling = false;
    const runReconcile = (): void => {
        if (reconciling) return;
        reconciling = true;
        void reconcileGaps({
            pool,
            binance,
            writer,
            venue: config.venue.id,
            kind: config.venue.kind,
            symbols: state.symbols,
            limiter,
            staleMs: config.health.staleAfterSeconds * 1000,
        })
            .catch((error: unknown) => {
                log.error('reconcile loop failed', { error });
            })
            .finally(() => {
                reconciling = false;
            });
    };
    runReconcile();
    const reconcileTimer = setInterval(runReconcile, RECONCILE_INTERVAL_MS);

    const refreshTimer = setInterval(() => {
        void (async () => {
            try {
                const next = await refreshUniverse(pool, config, binance);
                const changed = next.symbols.join(',') !== state.symbols.join(',');
                if (changed) {
                    log.info('universe changed, restarting stream', {
                        from: state.symbols.length,
                        to: next.symbols.length,
                    });
                    state.symbols = next.symbols;
                    startStream(next.symbols);
                }
            } catch (error) {
                log.error('scheduled universe refresh failed', { error });
            }
        })();
    }, config.universe.refreshSeconds * 1000);

    let shuttingDown = false;
    const shutdown = async (signal: string): Promise<void> => {
        if (shuttingDown) return;
        shuttingDown = true;
        log.info('shutdown started', { signal });

        clearInterval(reconcileTimer);
        clearInterval(refreshTimer);

        const forceExit = setTimeout(() => {
            log.error('shutdown timed out, exiting');
            process.exit(1);
        }, 15_000);
        forceExit.unref();

        stream?.stop();
        await writer.stop();
        await health.stop();
        await pool.end();
        clearTimeout(forceExit);
        log.info('shutdown finished');
    };

    for (const signal of ['SIGTERM', 'SIGINT'] as const) {
        process.on(signal, () => {
            void shutdown(signal).then(() => process.exit(0));
        });
    }
}

main().catch((error: unknown) => {
    log.error('collector failed', { error });
    process.exit(1);
});
