import type { Pool } from 'pg';
import type { Config } from './config.js';
import type { BinanceSpot } from './venues/binance-spot.js';
import type { ExchangeSymbol, Instrument, Ticker } from './types.js';
import { log } from './logger.js';

export interface PickOptions {
    quote: string;
    size: number;
    minQuoteVolume24h: number;
    excludeBases: string[];
    denySymbols: string[];
}

/**
 * Pure selection: trading instruments in the configured quote asset, without
 * stablecoin bases and denied symbols, ranked by 24h quote volume.
 */
export function pickSymbols(symbols: ExchangeSymbol[], tickers: Ticker[], options: PickOptions): string[] {
    const quote = options.quote.toUpperCase();
    const excluded = new Set(options.excludeBases.map((item) => item.toUpperCase()));
    const denied = new Set(options.denySymbols.map((item) => item.toUpperCase()));
    const volumeBySymbol = new Map<string, number>();
    for (const ticker of tickers) {
        volumeBySymbol.set(ticker.symbol, ticker.quoteVolume);
    }

    const candidates: Array<{ symbol: string; volume: number }> = [];
    for (const item of symbols) {
        if (item.status !== 'TRADING') continue;
        if (item.quote !== quote) continue;
        if (excluded.has(item.base.toUpperCase())) continue;
        if (denied.has(item.symbol.toUpperCase())) continue;

        const volume = volumeBySymbol.get(item.symbol);
        if (volume === undefined || volume < options.minQuoteVolume24h) continue;
        candidates.push({ symbol: item.symbol, volume });
    }

    candidates.sort((a, b) => (b.volume - a.volume) || a.symbol.localeCompare(b.symbol));
    return candidates.slice(0, options.size).map((item) => item.symbol);
}

/** Manual list from the config: keep only instruments that exist and trade. */
export function resolveManualSymbols(symbols: ExchangeSymbol[], manual: string[]): string[] {
    const trading = new Map<string, ExchangeSymbol>();
    for (const item of symbols) {
        if (item.status === 'TRADING') trading.set(item.symbol, item);
    }

    const result: string[] = [];
    for (const requested of manual) {
        const symbol = requested.toUpperCase();
        if (trading.has(symbol)) {
            result.push(symbol);
        } else {
            log.warn('manual symbol is not trading, skipped', { symbol });
        }
    }
    return result;
}

function toInstrument(venue: string, kind: string, item: ExchangeSymbol): Instrument {
    return {
        venue,
        symbol: item.symbol,
        kind,
        base: item.base,
        quote: item.quote,
        status: item.status,
        tickSize: item.tickSize,
        lotSize: item.lotSize,
    };
}

const INSTRUMENT_COLUMNS = [
    'venue',
    'symbol',
    'kind',
    'base',
    'quote',
    'status',
    'tick_size',
    'lot_size',
] as const;

export function buildInstrumentInsert(rows: Instrument[]): { text: string; values: unknown[] } {
    const values: unknown[] = [];
    const tuples: string[] = [];

    for (const item of rows) {
        const base = values.length;
        const placeholders: string[] = [];
        for (let index = 0; index < INSTRUMENT_COLUMNS.length; index += 1) {
            placeholders.push(`$${base + index + 1}`);
        }
        tuples.push(`(${placeholders.join(', ')})`);
        values.push(item.venue, item.symbol, item.kind, item.base, item.quote, item.status, item.tickSize, item.lotSize);
    }

    const text = `INSERT INTO instruments (${INSTRUMENT_COLUMNS.join(', ')})
        VALUES ${tuples.join(', ')}
        ON CONFLICT (venue, symbol, kind) DO UPDATE SET
            base = EXCLUDED.base,
            quote = EXCLUDED.quote,
            status = EXCLUDED.status,
            tick_size = EXCLUDED.tick_size,
            lot_size = EXCLUDED.lot_size,
            updated_at = now()`;

    return { text, values };
}

export async function upsertInstruments(pool: Pool, instruments: Instrument[]): Promise<void> {
    const chunkSize = 500;
    for (let offset = 0; offset < instruments.length; offset += chunkSize) {
        const chunk = instruments.slice(offset, offset + chunkSize);
        const { text, values } = buildInstrumentInsert(chunk);
        await pool.query(text, values);
    }
}

export async function saveUniverseSnapshot(
    pool: Pool,
    venue: string,
    symbols: string[],
    tickers: Ticker[],
    now = new Date(),
): Promise<void> {
    const asOf = now.toISOString().slice(0, 10);
    const volumeBySymbol = new Map<string, number>();
    for (const ticker of tickers) {
        volumeBySymbol.set(ticker.symbol, ticker.quoteVolume);
    }

    const ranks = symbols.map((_, index) => index + 1);
    const volumes = symbols.map((symbol) => volumeBySymbol.get(symbol) ?? 0);

    await pool.query(
        `INSERT INTO universe (as_of, venue, symbol, rank, quote_volume_24h)
         SELECT $1::date, $2, s, r, v
         FROM unnest($3::text[], $4::int[], $5::float8[]) AS t(s, r, v)
         ON CONFLICT (as_of, venue, symbol) DO UPDATE SET
             rank = EXCLUDED.rank,
             quote_volume_24h = EXCLUDED.quote_volume_24h`,
        [asOf, venue, symbols, ranks, volumes],
    );
}

export async function loadLatestUniverse(pool: Pool, venue: string): Promise<string[]> {
    const { rows } = await pool.query<{ symbol: string }>(
        `SELECT symbol FROM universe
         WHERE venue = $1 AND as_of = (SELECT max(as_of) FROM universe WHERE venue = $1)
         ORDER BY rank`,
        [venue],
    );
    return rows.map((row) => row.symbol);
}

export interface UniverseResult {
    symbols: string[];
    instruments: Instrument[];
}

/**
 * Fetches instruments and 24h tickers, picks the universe, stores a daily
 * snapshot and returns the symbols to collect.
 */
export async function refreshUniverse(
    pool: Pool,
    config: Config,
    binance: BinanceSpot,
): Promise<UniverseResult> {
    const [exchangeSymbols, tickers] = await Promise.all([binance.exchangeInfo(), binance.tickers24h()]);

    const symbols =
        config.symbols.length > 0
            ? resolveManualSymbols(exchangeSymbols, config.symbols)
            : pickSymbols(exchangeSymbols, tickers, {
                  quote: config.universe.quote,
                  size: config.universe.size,
                  minQuoteVolume24h: config.universe.minQuoteVolume24h,
                  excludeBases: config.universe.excludeBases,
                  denySymbols: config.universe.denySymbols,
              });

    if (symbols.length === 0) {
        throw new Error('universe is empty: no symbols matched the filters');
    }

    const instruments = exchangeSymbols
        .filter((item) => symbols.includes(item.symbol))
        .map((item) => toInstrument(config.venue.id, config.venue.kind, item));

    await upsertInstruments(pool, instruments);
    await saveUniverseSnapshot(pool, config.venue.id, symbols, tickers);

    log.info('universe refreshed', {
        venue: config.venue.id,
        symbols: symbols.length,
        first: symbols.slice(0, 5),
    });

    return { symbols, instruments };
}
