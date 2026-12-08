import http from 'node:http';
import { authenticate } from './auth.js';

/**
 * HTTP-слой stratum-mcp: /healthz (без данных) и /mcp (streamable-http).
 * Всё остальное — 404. Дependencies передаются явно, чтобы тесты шли без сети.
 */
export function createApp({
  tokens,
  limiter,
  audit,
  rpc,
  maxRequestBytes = 64 * 1024,
  version = '0.1.0',
}) {
  // tokens — Map либо функция, возвращающая Map: функция позволяет перечитать
  // файл после ротации без перезапуска (см. src/tokens-store.js).
  const tokensOf = typeof tokens === 'function' ? tokens : () => tokens;
  function sendJson(res, status, payload, headers = {}) {
    const body = JSON.stringify(payload);
    res.writeHead(status, {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      ...headers,
    });
    res.end(body);
  }

  function readBody(req) {
    return new Promise((resolve, reject) => {
      let size = 0;
      let tooLarge = false;
      const chunks = [];
      req.on('data', (chunk) => {
        size += chunk.length;
        if (size > maxRequestBytes) {
          tooLarge = true;
          chunks.length = 0;
          return;
        }
        if (!tooLarge) chunks.push(chunk);
      });
      req.on('end', () => {
        if (tooLarge) {
          reject(Object.assign(new Error('body too large'), { code: 'ETOOLARGE' }));
          return;
        }
        resolve(Buffer.concat(chunks).toString('utf8'));
      });
      req.on('error', reject);
    });
  }

  async function handle(req, res) {
    const url = new URL(req.url ?? '/', 'http://internal');
    const pathname = url.pathname.replace(/\/+$/, '') || '/';

    if (pathname === '/healthz') {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        sendJson(res, 405, { error: 'method not allowed' }, { allow: 'GET, HEAD' });
        return;
      }
      sendJson(res, 200, { ok: true, service: 'stratum-mcp', version });
      return;
    }

    if (pathname !== '/mcp') {
      sendJson(res, 404, { error: 'not found' });
      return;
    }
    if (req.method !== 'POST') {
      sendJson(res, 405, { error: 'method not allowed' }, { allow: 'POST' });
      return;
    }

    const auth = authenticate(req.headers.authorization, tokensOf());
    if (!auth.ok) {
      await audit.write({ client: null, tool: null, args_hash: null, duration_ms: 0, status: auth.status === 401 ? 'auth_missing' : 'auth_denied' });
      const headers = auth.status === 401 ? { 'www-authenticate': 'Bearer realm="stratum-mcp"' } : {};
      sendJson(res, auth.status, { error: auth.status === 401 ? 'unauthorized' : 'forbidden' }, headers);
      return;
    }

    const limit = limiter.check(auth.client);
    if (!limit.ok) {
      await audit.write({ client: auth.client, tool: null, args_hash: null, duration_ms: 0, status: 'rate_limited' });
      sendJson(res, 429, { error: 'rate limit exceeded' }, { 'retry-after': String(limit.retryAfterSec) });
      return;
    }

    let raw;
    try {
      raw = await readBody(req);
    } catch (error) {
      if (error.code === 'ETOOLARGE') {
        sendJson(res, 413, { error: 'request body too large' });
        return;
      }
      sendJson(res, 400, { error: 'invalid request' });
      return;
    }

    let payload;
    try {
      payload = JSON.parse(raw);
    } catch {
      sendJson(res, 400, { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'parse error' } });
      return;
    }

    const batch = Array.isArray(payload);
    const messages = batch ? payload : [payload];
    const replies = [];
    for (const message of messages) {
      const reply = await rpc.handle(message, { client: auth.client, allow: auth.allow });
      if (reply) replies.push(reply);
    }
    if (replies.length === 0) {
      res.writeHead(202);
      res.end();
      return;
    }
    // Streamable HTTP допускает ответ либо JSON, либо SSE. JSON отдаём по умолчанию;
    // клиент, который просит только text/event-stream (некоторые коннекторы), получает SSE.
    const accept = String(req.headers.accept ?? '');
    const wantsSse = accept.includes('text/event-stream') && !accept.includes('application/json');
    if (wantsSse) {
      res.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-store' });
      for (const reply of replies) res.write(`event: message\ndata: ${JSON.stringify(reply)}\n\n`);
      res.end();
      return;
    }
    sendJson(res, 200, batch ? replies : replies[0]);
  }

  return http.createServer((req, res) => {
    handle(req, res).catch((error) => {
      console.error(`stratum-mcp: ${error?.stack ?? error}`);
      if (!res.headersSent) sendJson(res, 500, { error: 'internal error' });
      else res.end();
    });
  });
}
