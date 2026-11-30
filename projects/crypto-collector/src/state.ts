/** Shared runtime state: written by the collector, read by the health server. */
export interface RuntimeState {
    startedAt: number;
    /** symbol -> open time (ms) of the last closed candle written to the DB */
    lastClosed: Map<string, number>;
    symbols: string[];
    dbOk: boolean;
    rowsWritten: number;
    dbErrors: number;
    wsReconnects: number;
    lastWsMessageAt: number;
    lastFlushAt: number;
    bufferDropped: number;
}

export function createState(): RuntimeState {
    return {
        startedAt: Date.now(),
        lastClosed: new Map(),
        symbols: [],
        dbOk: false,
        rowsWritten: 0,
        dbErrors: 0,
        wsReconnects: 0,
        lastWsMessageAt: 0,
        lastFlushAt: 0,
        bufferDropped: 0,
    };
}
