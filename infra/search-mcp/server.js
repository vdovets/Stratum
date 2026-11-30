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
  // История запросов: JSON для бота, HTML для человека.
  if (req.method === 'GET' && req.url.startsWith('/history')) {
    const u = new URL(req.url, 'http://x');
    const n = Math.min(Number(u.searchParams.get('limit') || 50), 500);
    let lines = [];
    try { lines = fs.readFileSync(LOG, 'utf8').trim().split('\n').filter(Boolean).slice(-n); } catch {}
    const items = lines.map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean).reverse();
    if (u.searchParams.get('format') === 'json' || (req.headers.accept || '').includes('application/json')) {
      res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ items }));
      return;
    }
    const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const rows = items.map((it) => {
      const when = new Date(it.at).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
      const top = (it.top || []).map((u2) => `<a href="${esc(u2)}" target="_blank" rel="noreferrer">${esc(String(u2).replace(/^https?:\/\//, '').slice(0, 60))}</a>`).join(' · ');
      return `<tr><td class="when">${esc(when)}</td><td><b>${esc(it.query)}</b><div class="top">${top || ''}</div></td><td class="n">${esc(it.count)}</td><td class="src">${esc(it.source || '')}</td></tr>`;
    }).join('');
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    res.end(`<!doctype html><html lang="ru"><head><meta charset="utf-8"><title>История поиска · Stratum</title>
<style>body{margin:0;background:#fbfaf7;color:#1c1c1c;font:16px/1.55 Georgia,serif}
.wrap{max-width:900px;margin:0 auto;padding:48px 24px}h1{font-weight:normal;font-size:26px;margin:0 0 6px}
.sub{color:#6b6b6b;font:13px ui-monospace,Consolas,monospace;margin-bottom:28px}
table{width:100%;border-collapse:collapse}td{border-top:1px solid #e3e0d8;padding:10px 8px;vertical-align:top}
.when{white-space:nowrap;color:#6b6b6b;font:12px ui-monospace,Consolas,monospace;width:96px}
.n{width:56px;text-align:right;color:#6b6b6b;font:12px ui-monospace,Consolas,monospace}
.src{width:64px;color:#6b6b6b;font:12px ui-monospace,Consolas,monospace}
.top a{color:#2b4a6f;text-decoration:none;font:12px ui-monospace,Consolas,monospace}
a{color:#2b4a6f}.empty{color:#6b6b6b}</style></head><body><div class="wrap">
<h1>История поиска</h1><div class="sub">общие запросы: агент, бот · ${items.length} последних</div>
${items.length ? `<table>${rows}</table>` : '<p class="empty">Пока пусто — задайте вопрос агенту или боту, поиск запишется сюда.</p>'}
</div></body></html>`);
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
