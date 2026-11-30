import { createServer } from 'node:http';
import type { Server, IncomingMessage, ServerResponse } from 'node:http';
import type { RuntimeState } from './state.js';
import { log } from './logger.js';

export interface ReadinessInput {
    now: number;
    staleAfterMs: number;
    symbols: string[];
    lastClosed: Map<string, number>;
    dbOk: boolean;
}

export interface Readiness {
    ok: boolean;
    worstLagMs: number;
    stale: Array<{ symbol: string; lagMs: number }>;
    missing: string[];
}

export function evaluateReadiness(input: ReadinessInput): Readiness {
    const stale: Array<{ symbol: string; lagMs: number }> = [];
    const missing: string[] = [];
    let worstLagMs = 0;

    for (const symbol of input.symbols) {
        const last = input.lastClosed.get(symbol);
        if (last === undefined) {
            missing.push(symbol);
            continue;
        }
        const lagMs = Math.max(0, input.now - last);
        if (lagMs > worstLagMs) worstLagMs = lagMs;
        if (lagMs > input.staleAfterMs) {
            stale.push({ symbol, lagMs });
        }
    }

    const ok = input.dbOk && input.symbols.length > 0 && stale.length === 0 && missing.length === 0;
    return { ok, worstLagMs, stale, missing };
}

export interface HealthServerOptions {
    port: number;
    staleAfterMs: number;
    state: RuntimeState;
    version: string;
    venue: string;
}

export class HealthServer {
    private server: Server | null = null;

    constructor(private readonly options: HealthServerOptions) {}

    start(): Promise<void> {
        return new Promise((resolve, reject) => {
            const server = createServer((request, response) => {
                this.handle(request, response);
            });
            server.on('error', reject);
            server.listen(this.options.port, '0.0.0.0', () => {
                this.server = server;
                log.info('health server listening', { port: this.options.port });
                resolve();
            });
        });
    }

    stop(): Promise<void> {
        const server = this.server;
        this.server = null;
        if (!server) return Promise.resolve();
        return new Promise((resolve) => {
            server.close(() => resolve());
        });
    }

    private handle(request: IncomingMessage, response: ServerResponse): void {
        const path = (request.url ?? '/').split('?')[0] ?? '/';
        const state = this.options.state;
        const dbOk = state.dbOk;

        if (path === '/healthz') {
            this.json(response, dbOk ? 200 : 503, {
                status: dbOk ? 'ok' : 'degraded',
                dbOk,
                uptimeSeconds: Math.round((Date.now() - state.startedAt) / 1000),
                version: this.options.version,
            });
            return;
        }

        if (path === '/readyz') {
            const readiness = evaluateReadiness({
                now: Date.now(),
                staleAfterMs: this.options.staleAfterMs,
                symbols: state.symbols,
                lastClosed: state.lastClosed,
                dbOk,
            });

            this.json(response, readiness.ok ? 200 : 503, {
                status: readiness.ok ? 'ok' : 'degraded',
                dbOk,
                symbols: state.symbols.length,
                worstLagSeconds: Math.round(readiness.worstLagMs / 1000),
                stale: readiness.stale.map((item) => ({
                    symbol: item.symbol,
                    lagSeconds: Math.round(item.lagMs / 1000),
                })),
                missing: readiness.missing,
            });
            return;
        }

        if (path === '/metrics') {
            response.writeHead(200, { 'Content-Type': 'text/plain; version=0.0.4; charset=utf-8' });
            response.end(this.metrics());
            return;
        }

        this.json(response, 404, { status: 'not_found' });
    }

    private metrics(): string {
        const state = this.options.state;
        const readiness = evaluateReadiness({
            now: Date.now(),
            staleAfterMs: this.options.staleAfterMs,
            symbols: state.symbols,
            lastClosed: state.lastClosed,
            dbOk: state.dbOk,
        });

        const lines: string[] = [
            '# TYPE crypto_ready gauge',
            `crypto_ready ${readiness.ok ? 1 : 0}`,
            '# TYPE crypto_db_ok gauge',
            `crypto_db_ok ${state.dbOk ? 1 : 0}`,
            '# TYPE crypto_rows_written_total counter',
            `crypto_rows_written_total ${state.rowsWritten}`,
            '# TYPE crypto_db_errors_total counter',
            `crypto_db_errors_total ${state.dbErrors}`,
            '# TYPE crypto_ws_reconnects_total counter',
            `crypto_ws_reconnects_total ${state.wsReconnects}`,
            '# TYPE crypto_buffer_dropped_total counter',
            `crypto_buffer_dropped_total ${state.bufferDropped}`,
            '# TYPE crypto_last_closed_timestamp_seconds gauge',
        ];

        for (const symbol of state.symbols) {
            const last = state.lastClosed.get(symbol);
            const seconds = last === undefined ? 0 : Math.floor(last / 1000);
            lines.push(`crypto_last_closed_timestamp_seconds{venue="${this.options.venue}",symbol="${symbol}"} ${seconds}`);
        }

        return `${lines.join('\n')}\n`;
    }

    private json(response: ServerResponse, status: number, body: unknown): void {
        const payload = JSON.stringify(body);
        response.writeHead(status, {
            'Content-Type': 'application/json; charset=utf-8',
            'Cache-Control': 'no-store',
        });
        response.end(payload);
    }
}
