import type { Pool } from 'pg';
import type { BinanceSpot } from './venues/binance-spot.js';
import type { KlineWriter } from './writer.js';
import type { RateLimiter } from './rate-limiter.js';
import { log } from './logger.js';

export interface ReconcileOptions {
    pool: Pool;
    binance: BinanceSpot;
    writer: KlineWriter;
    venue: string;
    kind: string;
    symbols: string[];
    limiter: RateLimiter;
    /** Consider data stale when the last closed candle is older than this. */
    staleMs: number;
    maxChunksPerSymbol?: number;
}

async function lastClosedMs(pool: Pool, venue: string, symbol: string, kind: string): Promise<number | null> {
    const { rows } = await pool.query<{ last: Date | null }>(
        `SELECT max(ts) AS last FROM klines_1m WHERE venue = $1 AND symbol = $2 AND kind = $3`,
        [venue, symbol, kind],
    );
    const value = rows[0]?.last ?? null;
    return value === null ? null : new Date(value).getTime();
}

/**
 * Fills gaps left by WebSocket outages: for every symbol whose last closed
 * candle is older than `staleMs`, fetches the missing range over REST.
 * Idempotent: the writer upserts by (venue, symbol, kind, ts).
 */
export async function reconcileGaps(options: ReconcileOptions): Promise<void> {
    const now = Date.now();
    const maxChunks = options.maxChunksPerSymbol ?? 50;
    let checked = 0;
    let repaired = 0;

    for (const symbol of options.symbols) {
        try {
            const last = await lastClosedMs(options.pool, options.venue, symbol, options.kind);
            if (last === null) continue;

            checked += 1;
            const lagMs = now - last;
            if (lagMs <= options.staleMs) continue;

            let cursor = last + 60_000;
            let fetched = 0;

            for (let chunk = 0; chunk < maxChunks && cursor <= now; chunk += 1) {
                await options.limiter.acquire();
                const rows = await options.binance.klines(symbol, cursor, now, 1000);
                if (rows.length === 0) break;

                for (const row of rows) {
                    // Drop the still-open candle: only closed candles go to the DB.
                    if (row.openTime + 60_000 <= now) {
                        options.writer.enqueue(row);
                        fetched += 1;
                    }
                }

                const lastRow = rows[rows.length - 1];
                if (!lastRow) break;
                cursor = lastRow.openTime + 60_000;
            }

            if (fetched > 0) {
                repaired += 1;
                log.info('gap repaired', { symbol, fetched, lagSeconds: Math.round(lagMs / 1000) });
            }
        } catch (error) {
            log.error('reconcile failed for symbol', { symbol, error });
        }
    }

    if (repaired > 0) {
        log.info('reconcile finished', { checked, repaired });
    }
}
