import WebSocket from 'ws';
import { log } from '../logger.js';
import type { ExchangeSymbol, Kline, Ticker } from '../types.js';

const REST_TIMEOUT_MS = 15_000;
const KLINE_INTERVAL = '1m';
const STREAM_SUFFIX = '@kline_1m';
const MAX_STREAMS_PER_CONNECTION = 900;

interface BinanceExchangeInfo {
    symbols: Array<{
        symbol: string;
        status: string;
        baseAsset: string;
        quoteAsset: string;
        filters: Array<{ filterType: string; tickSize?: string; stepSize?: string }>;
    }>;
}

interface BinanceTicker24h {
    symbol: string;
    quoteVolume: string;
}

type BinanceKlineRow = [
    number,
    string,
    string,
    string,
    string,
    string,
    number,
    string,
    number,
    string,
    string,
    string,
];

function toNumber(value: unknown): number | null {
    const parsed = typeof value === 'number' ? value : Number(value);
    return Number.isFinite(parsed) ? parsed : null;
}

function filterValue(filters: BinanceExchangeInfo['symbols'][number]['filters'], type: string, field: 'tickSize' | 'stepSize'): number | null {
    const filter = filters.find((item) => item.filterType === type);
    if (!filter) return null;
    const raw = filter[field];
    return raw === undefined ? null : toNumber(raw);
}

export class BinanceSpot {
    constructor(
        private readonly restUrl: string,
        private readonly userAgent = 'stratum-crypto-collector/0.1',
    ) {}

    async exchangeInfo(): Promise<ExchangeSymbol[]> {
        const data = await this.fetchJson<BinanceExchangeInfo>('/api/v3/exchangeInfo');
        return data.symbols.map((item) => ({
            symbol: item.symbol,
            base: item.baseAsset,
            quote: item.quoteAsset,
            status: item.status,
            tickSize: filterValue(item.filters, 'PRICE_FILTER', 'tickSize'),
            lotSize: filterValue(item.filters, 'LOT_SIZE', 'stepSize'),
        }));
    }

    async tickers24h(): Promise<Ticker[]> {
        const data = await this.fetchJson<BinanceTicker24h[]>('/api/v3/ticker/24hr');
        const result: Ticker[] = [];
        for (const item of data) {
            const quoteVolume = toNumber(item.quoteVolume);
            if (quoteVolume === null) continue;
            result.push({ symbol: item.symbol, quoteVolume });
        }
        return result;
    }

    async klines(symbol: string, startTime: number, endTime: number, limit = 1000): Promise<Kline[]> {
        const raw = await this.fetchJson<BinanceKlineRow[]>('/api/v3/klines', {
            symbol,
            interval: KLINE_INTERVAL,
            startTime,
            endTime,
            limit,
        });
        return raw.map((row) => this.mapKline(symbol, row));
    }

    private mapKline(symbol: string, row: BinanceKlineRow): Kline {
        const fields = {
            openTime: toNumber(row[0]),
            open: toNumber(row[1]),
            high: toNumber(row[2]),
            low: toNumber(row[3]),
            close: toNumber(row[4]),
            volume: toNumber(row[5]),
            quoteVolume: toNumber(row[7]),
            trades: toNumber(row[8]),
            takerBuyBase: toNumber(row[9]),
        };

        for (const [name, value] of Object.entries(fields)) {
            if (value === null) {
                throw new Error(`binance: malformed kline for ${symbol} at ${row[0]}: ${name}`);
            }
        }

        return {
            symbol,
            openTime: fields.openTime as number,
            open: fields.open as number,
            high: fields.high as number,
            low: fields.low as number,
            close: fields.close as number,
            volume: fields.volume as number,
            quoteVolume: fields.quoteVolume as number,
            trades: fields.trades as number,
            takerBuyBase: fields.takerBuyBase as number,
        };
    }

    private async fetchJson<T>(path: string, params?: Record<string, string | number>): Promise<T> {
        const url = new URL(path, this.restUrl);
        if (params) {
            for (const [key, value] of Object.entries(params)) {
                url.searchParams.set(key, String(value));
            }
        }

        for (let attempt = 1; attempt <= 3; attempt += 1) {
            const controller = new AbortController();
            const timer = setTimeout(() => controller.abort(), REST_TIMEOUT_MS);
            try {
                const response = await fetch(url, {
                    signal: controller.signal,
                    headers: { 'User-Agent': this.userAgent, Accept: 'application/json' },
                });

                if (response.status === 429 || response.status === 418) {
                    const retryAfter = Number(response.headers.get('retry-after') ?? '5');
                    const waitMs = Number.isFinite(retryAfter) ? retryAfter * 1000 : 5000;
                    log.warn('binance rate limited', { status: response.status, waitMs, path });
                    await sleep(waitMs);
                    continue;
                }
                if (!response.ok) {
                    throw new Error(`binance ${path}: HTTP ${response.status}`);
                }
                return (await response.json()) as T;
            } catch (error) {
                if (attempt === 3) throw error;
                log.warn('binance request failed, retrying', { path, attempt, error });
                await sleep(500 * attempt);
            } finally {
                clearTimeout(timer);
            }
        }

        throw new Error(`binance ${path}: exhausted retries`);
    }
}

export interface KlineStreamHandlers {
    onKline: (kline: Kline) => void;
    onOpen?: () => void;
    onClose?: (code: number, reason: string) => void;
    onMessage?: () => void;
}

/**
 * One combined WebSocket for all symbols. Reconnects with exponential backoff;
 * Binance closes the connection after 24 hours by design, so reconnects are
 * normal. Only closed candles (`k.x === true`) are forwarded.
 */
export class BinanceKlineStream {
    private socket: WebSocket | null = null;
    private stopped = false;
    private attempt = 0;
    private reconnectTimer: NodeJS.Timeout | null = null;

    constructor(
        private readonly wsUrl: string,
        private readonly symbols: string[],
        private readonly handlers: KlineStreamHandlers,
    ) {
        if (symbols.length === 0) {
            throw new Error('binance stream: no symbols');
        }
        if (symbols.length > MAX_STREAMS_PER_CONNECTION) {
            throw new Error(`binance stream: ${symbols.length} symbols exceed ${MAX_STREAMS_PER_CONNECTION} per connection`);
        }
    }

    start(): void {
        this.stopped = false;
        this.connect();
    }

    stop(): void {
        this.stopped = true;
        if (this.reconnectTimer) {
            clearTimeout(this.reconnectTimer);
            this.reconnectTimer = null;
        }
        const socket = this.socket;
        this.socket = null;
        if (socket) {
            socket.removeAllListeners();
            socket.close(1000, 'shutdown');
        }
    }

    private connect(): void {
        const streams = this.symbols.map((symbol) => `${symbol.toLowerCase()}${STREAM_SUFFIX}`).join('/');
        const url = `${this.wsUrl}?streams=${streams}`;
        log.info('ws connecting', { symbols: this.symbols.length, attempt: this.attempt });

        const socket = new WebSocket(url, { handshakeTimeout: REST_TIMEOUT_MS });
        this.socket = socket;

        socket.on('open', () => {
            this.attempt = 0;
            log.info('ws open', { symbols: this.symbols.length });
            this.handlers.onOpen?.();
        });

        socket.on('message', (data: WebSocket.RawData) => {
            this.handlers.onMessage?.();
            this.handleMessage(data.toString());
        });

        socket.on('ping', () => {
            socket.pong();
        });

        socket.on('error', (error: Error) => {
            log.warn('ws error', { error });
        });

        socket.on('close', (code: number, reason: Buffer) => {
            if (this.socket === socket) {
                this.socket = null;
            }
            if (this.stopped) return;

            const text = reason.toString();
            log.warn('ws closed', { code, reason: text });
            this.handlers.onClose?.(code, text);
            this.scheduleReconnect();
        });
    }

    private scheduleReconnect(): void {
        const delayMs = Math.min(30_000, 1_000 * 2 ** this.attempt) + Math.floor(Math.random() * 1_000);
        this.attempt += 1;
        log.info('ws reconnect scheduled', { delayMs, attempt: this.attempt });
        this.reconnectTimer = setTimeout(() => {
            this.reconnectTimer = null;
            if (!this.stopped) this.connect();
        }, delayMs);
    }

    private handleMessage(raw: string): void {
        let message: unknown;
        try {
            message = JSON.parse(raw);
        } catch {
            return;
        }
        if (typeof message !== 'object' || message === null) return;

        const data = (message as { data?: unknown }).data;
        if (typeof data !== 'object' || data === null) return;

        const event = data as { e?: string; k?: Record<string, unknown> };
        if (event.e !== 'kline' || !event.k || event.k['x'] !== true) return;

        const k = event.k;
        const symbol = typeof k['s'] === 'string' ? k['s'] : null;
        const openTime = toNumber(k['t']);
        const open = toNumber(k['o']);
        const high = toNumber(k['h']);
        const low = toNumber(k['l']);
        const close = toNumber(k['c']);
        const volume = toNumber(k['v']);
        const quoteVolume = toNumber(k['q']);
        const trades = toNumber(k['n']);
        const takerBuyBase = toNumber(k['V']);

        if (
            symbol === null ||
            openTime === null ||
            open === null ||
            high === null ||
            low === null ||
            close === null ||
            volume === null ||
            quoteVolume === null ||
            trades === null ||
            takerBuyBase === null
        ) {
            log.warn('ws malformed kline', { event: k });
            return;
        }

        this.handlers.onKline({
            symbol,
            openTime,
            open,
            high,
            low,
            close,
            volume,
            quoteVolume,
            trades,
            takerBuyBase,
        });
    }
}

function sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
}
