import type { Pool } from 'pg';
import type { Kline } from './types.js';
import type { RuntimeState } from './state.js';
import { log } from './logger.js';

export interface KlineRow {
    venue: string;
    symbol: string;
    kind: string;
    ts: number;
    open: number;
    high: number;
    low: number;
    close: number;
    volume: number;
    quoteVolume: number;
    trades: number;
    takerBuyBase: number;
}

const COLUMNS = [
    'venue',
    'symbol',
    'kind',
    'ts',
    'open',
    'high',
    'low',
    'close',
    'volume',
    'quote_volume',
    'trades',
    'taker_buy_base',
] as const;

const BATCH_SIZE = 1000;
const MAX_BUFFER = 50_000;

export function toKlineRow(venue: string, kind: string, kline: Kline): KlineRow {
    return {
        venue,
        symbol: kline.symbol,
        kind,
        ts: kline.openTime,
        open: kline.open,
        high: kline.high,
        low: kline.low,
        close: kline.close,
        volume: kline.volume,
        quoteVolume: kline.quoteVolume,
        trades: kline.trades,
        takerBuyBase: kline.takerBuyBase,
    };
}

export function buildKlineInsert(rows: KlineRow[]): { text: string; values: unknown[] } {
    const values: unknown[] = [];
    const tuples: string[] = [];

    for (const row of rows) {
        const base = values.length;
        const placeholders: string[] = [];
        for (let index = 0; index < COLUMNS.length; index += 1) {
            placeholders.push(`$${base + index + 1}`);
        }
        tuples.push(`(${placeholders.join(', ')})`);
        values.push(
            row.venue,
            row.symbol,
            row.kind,
            new Date(row.ts).toISOString(),
            row.open,
            row.high,
            row.low,
            row.close,
            row.volume,
            row.quoteVolume,
            row.trades,
            row.takerBuyBase,
        );
    }

    const text = `INSERT INTO klines_1m (${COLUMNS.join(', ')})
        VALUES ${tuples.join(', ')}
        ON CONFLICT (venue, symbol, kind, ts) DO UPDATE SET
            open = EXCLUDED.open,
            high = EXCLUDED.high,
            low = EXCLUDED.low,
            close = EXCLUDED.close,
            volume = EXCLUDED.volume,
            quote_volume = EXCLUDED.quote_volume,
            trades = EXCLUDED.trades,
            taker_buy_base = EXCLUDED.taker_buy_base,
            ingested_at = now()`;

    return { text, values };
}

export async function insertKlines(pool: Pool, rows: KlineRow[]): Promise<void> {
    if (rows.length === 0) return;
    const { text, values } = buildKlineInsert(rows);
    await pool.query(text, values);
}

export async function upsertCollectorState(
    pool: Pool,
    venue: string,
    stream: string,
    lastClosed: Map<string, number>,
): Promise<void> {
    if (lastClosed.size === 0) return;

    const symbols: string[] = [];
    const timestamps: number[] = [];
    for (const [symbol, ts] of lastClosed) {
        symbols.push(symbol);
        timestamps.push(ts);
    }

    await pool.query(
        `INSERT INTO collector_state (venue, symbol, stream, last_closed_ts, updated_at)
         SELECT $1, s, $2, to_timestamp(ms / 1000.0), now()
         FROM unnest($3::text[], $4::bigint[]) AS t(s, ms)
         ON CONFLICT (venue, symbol, stream) DO UPDATE SET
             last_closed_ts = GREATEST(
                 COALESCE(collector_state.last_closed_ts, '-infinity'::timestamptz),
                 EXCLUDED.last_closed_ts
             ),
             updated_at = now()`,
        [venue, stream, symbols, timestamps],
    );
}

/**
 * Buffers closed candles and writes them in batches. On a DB error the batch
 * goes back into the buffer; a real gap is repaired by the reconciler.
 */
export class KlineWriter {
    private readonly buffer = new Map<string, KlineRow>();
    private timer: NodeJS.Timeout | null = null;
    private flushing: Promise<void> | null = null;

    constructor(
        private readonly pool: Pool,
        private readonly venue: string,
        private readonly kind: string,
        private readonly stream: string,
        private readonly state: RuntimeState,
    ) {}

    enqueue(kline: Kline): void {
        const row = toKlineRow(this.venue, this.kind, kline);
        const key = `${row.symbol}|${row.ts}`;
        this.buffer.set(key, row);

        if (this.buffer.size > MAX_BUFFER) {
            const oldest = this.buffer.keys().next();
            if (!oldest.done) {
                this.buffer.delete(oldest.value);
                this.state.bufferDropped += 1;
                if (this.state.bufferDropped % 1000 === 1) {
                    log.warn('write buffer overflow, dropping oldest candle', {
                        dropped: this.state.bufferDropped,
                        size: this.buffer.size,
                    });
                }
            }
        }
    }

    start(intervalMs = 1000): void {
        if (this.timer) return;
        this.timer = setInterval(() => {
            void this.flush();
        }, intervalMs);
    }

    async stop(): Promise<void> {
        if (this.timer) {
            clearInterval(this.timer);
            this.timer = null;
        }
        await this.flush();
    }

    flush(): Promise<void> {
        if (this.flushing) return this.flushing;
        this.flushing = this.doFlush().finally(() => {
            this.flushing = null;
        });
        return this.flushing;
    }

    private async doFlush(): Promise<void> {
        if (this.buffer.size === 0) return;

        const rows: KlineRow[] = [];
        for (const [key, row] of this.buffer) {
            if (rows.length >= BATCH_SIZE) break;
            this.buffer.delete(key);
            rows.push(row);
        }
        if (rows.length === 0) return;

        try {
            await insertKlines(this.pool, rows);

            const lastBySymbol = new Map<string, number>();
            for (const row of rows) {
                const previous = lastBySymbol.get(row.symbol) ?? 0;
                if (row.ts > previous) lastBySymbol.set(row.symbol, row.ts);
            }

            for (const [symbol, ts] of lastBySymbol) {
                const previous = this.state.lastClosed.get(symbol) ?? 0;
                if (ts > previous) this.state.lastClosed.set(symbol, ts);
            }

            await upsertCollectorState(this.pool, this.venue, this.stream, lastBySymbol);

            this.state.rowsWritten += rows.length;
            this.state.dbOk = true;
            this.state.lastFlushAt = Date.now();
        } catch (error) {
            this.state.dbErrors += 1;
            this.state.dbOk = false;
            log.error('db write failed, batch requeued', {
                rows: rows.length,
                errors: this.state.dbErrors,
                error,
            });

            for (const row of rows) {
                const key = `${row.symbol}|${row.ts}`;
                if (!this.buffer.has(key)) {
                    this.buffer.set(key, row);
                }
            }
            if (this.buffer.size > MAX_BUFFER) {
                log.error('write buffer overflow after db error', { size: this.buffer.size });
            }
        }
    }
}
