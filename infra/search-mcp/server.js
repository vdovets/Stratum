#!/usr/bin/env node
// MCP-сервер поиска: обёртка над SearXNG для агента DSH.
//
// Транспорт: streamable-http, JSON-RPC 2.0 на POST /mcp.
// Инструмент один: search(query, limit) — возвращает заголовки, ссылки и выжимки,
// а также пишет каждый запрос в /data/queries.jsonl (общая история поиска).
'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = Number(process.env.PORT || 8080);
const SEARX = process.env.SEARX_URL || 'http://search:8080';
const LOG = process.env.HISTORY_FILE || '/data/queries.jsonl';
const NAME = 'stratum-search';
const VERSION = '1.0.0';

function logQuery(entry) {
  try {
    fs.mkdirSync(path.dirname(LOG), { recursive: true });
    fs.appendFileSync(LOG, JSON.stringify({ at: Date.now(), ...entry }) + '\n');
  } catch (e) { console.error('history:', e.message); }
}

async function search(query, limit = 8) {
  const url = new URL('/search', SEARX);
  url.searchParams.set('q', query);
  url.searchParams.set('format', 'json');
  url.searchParams.set('language', 'ru');
  const res = await fetch(url, { signal: AbortSignal.timeout(25000) });
  if (!res.ok) throw new Error(`SearXNG HTTP ${res.status}`);
  const data = await res.json();
  const results = (data.results || []).slice(0, Math.min(Math.max(Number(limit) || 8, 1), 20));
  const text = results.length
    ? results.map((r, i) => `${i + 1}. ${r.title}\n   ${r.url}\n   ${String(r.content || '').replace(/\s+/g, ' ').slice(0, 300)}`).join('\n\n')
    : 'Ничего не найдено.';
  logQuery({ query, limit, count: results.length, source: 'mcp', top: results.slice(0, 3).map((r) => r.url) });
  return text;
}

function rpcResult(id, result) {
  return { jsonrpc: '2.0', id, result };
}

function rpcError(id, code, message) {
  return { jsonrpc: '2.0', id, error: { code, message } };
}

async function handleRpc(msg) {
  const { id, method, params } = msg;
  if (method === 'initialize') {
    return rpcResult(id, {
      protocolVersion: (params && params.protocolVersion) || '2025-06-18',
      capabilities: { tools: {} },
      serverInfo: { name: NAME, version: VERSION },
    });
  }
  if (method === 'tools/list') {
    return rpcResult(id, {
      tools: [{
        name: 'search',
        description: 'Поиск в интернете через собственный SearXNG. Возвращает заголовки, ссылки и выжимки.',
        inputSchema: {
          type: 'object',
          properties: {
            query: { type: 'string', description: 'Поисковый запрос' },
            limit: { type: 'integer', description: 'Сколько результатов вернуть (1-20)', minimum: 1, maximum: 20 },
          },
          required: ['query'],
        },
      }],
    });
  }
  if (method === 'tools/call') {
    const name = params && params.name;
    const args = (params && params.arguments) || {};
    if (name !== 'search') return rpcError(id, -32601, `unknown tool: ${name}`);
    try {
      const text = await search(args.query, args.limit);
      return rpcResult(id, { content: [{ type: 'text', text }], isError: false });
    } catch (e) {
      return rpcResult(id, { content: [{ type: 'text', text: 'Ошибка поиска: ' + e.message }], isError: true });
    }
  }
  if (method === 'ping') return rpcResult(id, {});
  return rpcError(id, -32601, `unknown method: ${method}`);
}

const server = http.createServer((req, res) => {
  if (req.method === 'GET' && req.url.startsWith('/health')) {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ ok: true, service: NAME, searx: SEARX }));
    return;
  }
  // История запросов: отдаём последние N (используется страницей/ботом)
  if (req.method === 'GET' && req.url.startsWith('/history')) {
    const n = Number(new URL(req.url, 'http://x').searchParams.get('limit') || 50);
    let lines = [];
    try { lines = fs.readFileSync(LOG, 'utf8').trim().split('\n').filter(Boolean).slice(-Math.min(n, 500)); } catch {}
    res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ items: lines.map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean).reverse() }));
    return;
  }
  if (req.method !== 'POST' || !req.url.startsWith('/mcp')) {
    res.writeHead(404); res.end('not found'); return;
  }
  let body = '';
  req.on('data', (c) => { body += c; });
  req.on('end', async () => {
    let payload;
    try { payload = JSON.parse(body); } catch { res.writeHead(400); res.end('bad json'); return; }
    const isBatch = Array.isArray(payload);
    const messages = isBatch ? payload : [payload];
    const out = [];
    for (const msg of messages) {
      if (msg.id === undefined || msg.id === null) continue; // уведомление — без ответа
      out.push(await handleRpc(msg));
    }
    res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify(isBatch ? out : out[0] || {}));
  });
});

server.listen(PORT, '0.0.0.0', () => console.log(`${NAME}: listening on :${PORT}, searx ${SEARX}`));
