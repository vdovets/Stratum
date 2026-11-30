import { createPool } from './db.js';
import { loadConfig } from './config.js';
import { log, setLevel } from './logger.js';
import { BinanceSpot } from './venues/binance-spot.js';
import { loadLatestUniverse } from './universe.js';
import { RateLimiter } from './rate-limiter.js';
import { insertKlines, toKlineRow, upsertCollectorState } from './writer.js';
import type { KlineRow } from './writer.js';
import type { Pool } from 'pg';

const STREAM = 'kline_1m';

interface Args {
    days: number;
    symbols: string[] | null;
    from: string | null;
    to: string | null;
    dryRun: boolean;
}

function parseArgs(argv: string[]): Args {
    const args: Args = { days: 0, symbols: null, from: null, to: null, dryRun: false };

    for (let index = 0; index < argv.length; index += 1) {
        const raw = argv[index];
        if (raw === undefined) break;
        const parts = raw.split('=');
        const key = parts[0] ?? '';
        const inline = parts.length > 1 ? parts.slice(1).join('=') : undefined;

        const value = (): string => {
            if (inline !== undefined) return inline;
            index += 1;
            return argv[index] ?? '';
        };

        switch (key) {
            case '--days':
                args.days = Number(value());
                break;
            case '--symbols':
                args.symbols = value()
                    .split(',')
                    .map((item) => item.trim().toUpperCase())
                    .filter((item) => item.length > 0);
                break;
            case '--from':
                args.from = value();
                break;
            case '--to':
                args.to = value();
                break;
            case '--dry-run':
                args.dryRun = true;
                break;
            default:
                throw new Error(`unknown argument: ${raw}`);
        }
    }

    return args;
}

async function lastClosedMs(pool: Pool, venue: string, kind: string, symbol: string): Promise<number | null> {
    const { rows } = await pool.query<{ last: Date | null }>(
        'SELECT max(ts) AS last FROM klines_1m WHERE venue = $1 AND symbol = $2 AND kind = $3',
        [venue, symbol, kind],
    );
    const value = rows[0]?.last ?? null;
    return value === null ? null : new Date(value).getTime();
}

async function main(): Promise<void> {
    const config = loadConfig();
    setLevel(config.logLevel);
    const args = parseArgs(process.argv.slice(2));

    const to = args.to ? Date.parse(args.to) : Date.now();
    if (!Number.isFinite(to)) throw new Error(`invalid --to: ${args.to ?? ''}`);

    const days = args.days > 0 ? args.days : config.backfill.days;
    const from = args.from ? Date.parse(args.from) : to - days * 86_400_000;
    if (!Number.isFinite(from)) throw new Error(`invalid --from: ${args.from ?? ''}`);
    if (from >= to) throw new Error('--from must be earlier than --to');

    const pool = createPool();
    const binance = new BinanceSpot(config.venue.restUrl);
    const limiter = new RateLimiter(config.backfill.requestsPerMinute);

    try {
        const symbols = args.symbols ?? (await loadLatestUniverse(pool, config.venue.id));
        if (symbols.length === 0) {
            throw new Error('no symbols: pass --symbols or run the collector once to create a universe snapshot');
        }

        log.info('backfill plan', {
            venue: config.venue.id,
            symbols: symbols.length,
            from: new Date(from).toISOString(),
            to: new Date(to).toISOString(),
            dryRun: args.dryRun,
            requestsPerMinute: config.backfill.requestsPerMinute,
        });

        let totalRows = 0;
        let failures = 0;

        for (const symbol of symbols) {
            try {
                const last = await lastClosedMs(pool, config.venue.id, config.venue.kind, symbol);
                const start = last === null ? from : Math.max(last + 60_000, from);

                if (start > to) {
                    log.info('symbol is already up to date', { symbol });
                    continue;
                }

                if (args.dryRun) {
                    const requests = Math.ceil((to - start) / 60_000 / 1000);
                    log.info('dry run', {
                        symbol,
                        from: new Date(start).toISOString(),
                        requests,
                    });
                    continue;
                }

                let cursor = start;
                let fetched = 0;
                let requests = 0;
                const lastBySymbol = new Map<string, number>();

                while (cursor <= to) {
                    await limiter.acquire();
                    const rows = await binance.klines(symbol, cursor, to, 1000);
                    requests += 1;
                    if (rows.length === 0) break;

                    const closed: KlineRow[] = [];
                    for (const row of rows) {
                        if (row.openTime + 60_000 <= to) {
                            closed.push(toKlineRow(config.venue.id, config.venue.kind, row));
                        }
                    }

                    if (closed.length > 0) {
                        await insertKlines(pool, closed);
                        fetched += closed.length;
                        const lastRow = closed[closed.length - 1];
                        if (lastRow) {
                            const previous = lastBySymbol.get(symbol) ?? 0;
                            if (lastRow.ts > previous) lastBySymbol.set(symbol, lastRow.ts);
                        }
                        await upsertCollectorState(pool, config.venue.id, STREAM, lastBySymbol);
                    }

                    const tail = rows[rows.length - 1];
                    if (!tail) break;
                    const next = tail.openTime + 60_000;
                    if (next <= cursor) break;
                    cursor = next;

                    if (requests % 10 === 0) {
                        log.info('backfill progress', {
                            symbol,
                            requests,
                            rows: fetched,
                            cursor: new Date(cursor).toISOString(),
                        });
                    }
                }

                totalRows += fetched;
                log.info('symbol backfilled', { symbol, rows: fetched, requests });
            } catch (error) {
                failures += 1;
                log.error('symbol backfill failed', { symbol, error });
            }
        }

        log.info('backfill finished', { rows: totalRows, failures });
        if (failures > 0) process.exitCode = 1;
    } finally {
        await pool.end();
    }
}

main().catch((error: unknown) => {
    log.error('backfill failed', { error });
    process.exit(1);
});
