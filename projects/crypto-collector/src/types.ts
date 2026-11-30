export interface ExchangeSymbol {
    symbol: string;
    base: string;
    quote: string;
    status: string;
    tickSize: number | null;
    lotSize: number | null;
}

export interface Ticker {
    symbol: string;
    quoteVolume: number;
}

export interface Kline {
    symbol: string;
    /** Candle open time, epoch milliseconds (UTC). */
    openTime: number;
    open: number;
    high: number;
    low: number;
    close: number;
    volume: number;
    quoteVolume: number;
    trades: number;
    takerBuyBase: number;
}

export interface Instrument {
    venue: string;
    symbol: string;
    kind: string;
    base: string;
    quote: string;
    status: string;
    tickSize: number | null;
    lotSize: number | null;
}
