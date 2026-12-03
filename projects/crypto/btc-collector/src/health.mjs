import http from 'node:http';
import { config } from './config.mjs';
import { pool } from './db.mjs';
import { liveState } from './live.mjs';

function json(res, status, payload) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(payload));
}

export function startHealth() {
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    try {
      if (url.pathname === '/healthz') {
        await pool.query('SELECT 1');
        json(res, 200, {
          status: 'ok',
          live: liveState.connected,
          startedAt: liveState.startedAt,
          lastError: liveState.lastError,
        });
        return;
      }
      if (url.pathname === '/readyz') {
        await pool.query('SELECT 1');
        const last = liveState.lastCandleAt ? new Date(liveState.lastCandleAt) : null;
        const ageMs = last ? Date.now() - last.getTime() : null;
        const ready = Boolean(last) && ageMs < config.live.staleAfterMs;
        json(res, ready ? 200 : 503, {
          status: ready ? 'ok' : 'stale',
          lastCandleAt: last,
          ageSec: ageMs === null ? null : Math.round(ageMs / 1000),
          connected: liveState.connected,
          lastSnapshotAt: liveState.lastSnapshotAt,
        });
        return;
      }
      if (url.pathname === '/metrics') {
        const { rows } = await pool.query('SELECT count(*)::bigint AS count FROM klines');
        res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' });
        res.end(`btc_klines_rows ${rows[0].count}\nbtc_live_connected ${liveState.connected ? 1 : 0}\n`);
        return;
      }
      json(res, 404, { error: 'not found' });
    } catch (error) {
      json(res, 500, { status: 'error', error: error.message });
    }
  });

  return new Promise((resolve) => {
    server.listen(config.port, '0.0.0.0', () => resolve(server));
  });
}
