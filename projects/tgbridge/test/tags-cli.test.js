/**
 * @file test/tags-cli.test.js
 * @role CLI агента `scripts/tags.mjs`: список, добавление, поиск, аудит; токен не
 *       печатается, 401 и отсутствие токена — понятная ошибка (T-201, часть API).
 * @uses node:http, node:child_process
 * @invariants Сеть — только localhost: тестовый HTTP-сервер подменяет мост.
 */
'use strict';
const http = require('node:http');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');

const execFileAsync = promisify(execFile);
const test = require('node:test');
const assert = require('node:assert/strict');

const ROOT = path.resolve(__dirname, '../../..');
const CLI = path.join(ROOT, 'scripts/tags.mjs');
const TOKEN = 'cli-secret-token';

let server;
let base;
let lastRequest;
let fail401 = false;

function listen() {
  return new Promise((resolve) => {
    server = http.createServer((req, res) => {
      const url = new URL(req.url, 'http://localhost');
      let body = '';
      req.on('data', (chunk) => { body += chunk; });
      req.on('end', () => {
        lastRequest = { method: req.method, path: url.pathname, query: url.searchParams, headers: req.headers, body: body ? JSON.parse(body) : null };
        if (fail401) {
          res.writeHead(401, { 'content-type': 'application/json' });
          res.end(JSON.stringify({ ok: false, error: 'unauthorized' }));
          return;
        }
        res.writeHead(200, { 'content-type': 'application/json' });
        if (url.pathname === '/tags' && req.method === 'GET') {
          res.end(JSON.stringify({ ok: true, tags: [{ tag: 'проект', count: 2 }], auto: { status: { 'актив': 3, 'архив': 1 } } }));
          return;
        }
        if (url.pathname === '/tags' && req.method === 'POST') {
          res.end(JSON.stringify({ ok: true, action: lastRequest.body.action, tag: lastRequest.body.tag, tags: ['проект'], message: '🏷 Добавил: #проект.' }));
          return;
        }
        if (url.pathname === '/tags/index') {
          res.end(JSON.stringify({
            ok: true, total: 1, topics: [{ threadId: 5, title: 'Сверка' }],
            messages: { total: 1, items: [{ snippet: 'надо #проект', url: 'https://t.me/c/1/5/77' }] },
          }));
          return;
        }
        if (url.pathname === '/tags/events') {
          res.end(JSON.stringify({ ok: true, events: [{ at: 1765000000000, action: 'add', tag: 'проект', by: '42', source: 'tg' }] }));
          return;
        }
        res.end(JSON.stringify({ ok: false, error: 'not-found' }));
      });
    });
    server.listen(0, '127.0.0.1', () => {
      base = `http://127.0.0.1:${server.address().port}`;
      resolve();
    });
  });
}

// Асинхронный запуск: синхронный spawn блокирует event loop теста, и локальный
// сервер (в этом же процессе) не успевает ответить — CLI ждёт до таймаута.
async function run(args, env = {}) {
  try {
    const { stdout, stderr } = await execFileAsync(process.execPath, [CLI, ...args], {
      cwd: ROOT,
      encoding: 'utf8',
      env: { ...process.env, TAGS_API_URL: base, ...env },
      timeout: 20000,
    });
    return { status: 0, stdout, stderr };
  } catch (error) {
    return { status: error.code || 1, stdout: String(error.stdout || ''), stderr: String(error.stderr || '') };
  }
}

test.before(async () => { await listen(); });
test.after(() => new Promise((resolve) => server.close(resolve)));
test.beforeEach(() => { lastRequest = null; fail401 = false; });

test('help: команды и опции без обращения к API', async () => {
  const res = await run(['help'], { TAGS_API_TOKEN: '' });
  assert.equal(res.status, 0);
  assert.match(res.stdout, /list/);
  assert.match(res.stdout, /add <тег>/);
  assert.match(res.stdout, /events/);
});

test('без токена — понятная ошибка, не сетевой стек', async () => {
  const res = await run(['list'], { TAGS_API_TOKEN: '', TAGS_TOKEN_FILE: '/nonexistent/tags-token' });
  assert.equal(res.status, 1);
  assert.match(res.stderr, /нет токена/);
  assert.equal(lastRequest, null, 'до API не дошли');
});

test('list: реестр и авто-сводка, токен не печатается', async () => {
  const res = await run(['list'], { TAGS_API_TOKEN: TOKEN, TAGS_TOKEN_FILE: '/nonexistent/tags-token' });
  assert.equal(res.status, 0);
  assert.match(res.stdout, /#проект · 2/);
  assert.match(res.stdout, /Авто: #актив 3 · #архив 1/);
  assert.ok(!res.stdout.includes(TOKEN) && !res.stderr.includes(TOKEN), 'токен не попадает в вывод');
  assert.equal(lastRequest.headers.authorization, 'Bearer ' + TOKEN);
  assert.equal(lastRequest.path, '/tags');
});

test('add: тег, chatId и threadId уходят в POST /tags', async () => {
  const res = await run(['add', 'проект', '--chat', '-1001234567890', '--thread', '5'], { TAGS_API_TOKEN: TOKEN });
  assert.equal(res.status, 0);
  assert.match(res.stdout, /Добавил/);
  assert.deepEqual(lastRequest.body, { action: 'add', tag: 'проект', chatId: -1001234567890, threadId: 5 });
  assert.equal(lastRequest.method, 'POST');
});

test('add без --chat — ошибка формата, а не тихий вызов', async () => {
  const res = await run(['add', 'проект'], { TAGS_API_TOKEN: TOKEN });
  assert.equal(res.status, 1);
  assert.match(res.stderr, /--chat/);
});

test('find: темы и сообщения с тегом', async () => {
  const res = await run(['find', 'проект'], { TAGS_API_TOKEN: TOKEN });
  assert.equal(res.status, 0);
  assert.match(res.stdout, /Тем с #проект: 1, сообщений: 1/);
  assert.match(res.stdout, /#5 — Сверка/);
  assert.match(res.stdout, /t\.me\/c\/1\/5\/77/);
  assert.equal(lastRequest.query.get('tag'), 'проект');
});

test('events: аудит печатается по строке', async () => {
  const res = await run(['events', '--tag', 'проект'], { TAGS_API_TOKEN: TOKEN });
  assert.equal(res.status, 0);
  assert.match(res.stdout, /add #проект by 42 tg/);
});

test('401: API не принял токен — ошибка без значения токена', async () => {
  fail401 = true;
  const res = await run(['list'], { TAGS_API_TOKEN: TOKEN });
  assert.equal(res.status, 1);
  assert.match(res.stderr, /401/);
  assert.ok(!res.stderr.includes(TOKEN), 'токен не печатается');
});

test('неизвестная команда — подсказка help', async () => {
  const res = await run(['wat'], { TAGS_API_TOKEN: TOKEN });
  assert.equal(res.status, 1);
  assert.match(res.stderr, /не знаю команду/);
});
