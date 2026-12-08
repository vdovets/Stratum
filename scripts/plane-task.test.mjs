// Тест CLI задач: что именно уходит в Plane при создании «со слов».
//
// Проверяем то, что легко сломать незаметно: исполнитель по умолчанию «DSH Агент»,
// чек-лист в описании, отказ на неправильном приоритете, номер и ссылка в ответе.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), 'plane-task.mjs');
const PROJECT = { id: 'p1', name: 'Наши дела', identifier: 'ND' };
const STATES = [{ id: 's1', name: 'Бэклог', group: 'backlog' }, { id: 's2', name: 'В работе', group: 'started' }];
const MEMBERS = [
  { id: 'u1', display_name: 'Владелец', email: 'owner@example.com' },
  { id: 'u2', display_name: 'DSH Агент', email: 'agent@example.com' },
];

/** Заглушка API Plane: помнит, что ей прислали в POST /issues/. */
function stub() {
  const calls = [];
  const server = createServer((req, res) => {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      const url = req.url || '';
      const send = (code, payload) => {
        res.writeHead(code, { 'content-type': 'application/json' });
        res.end(JSON.stringify(payload));
      };
      if (req.method === 'POST' && url.includes('/issues/')) {
        calls.push(JSON.parse(body || '{}'));
        return send(201, { id: 'i-new', sequence_id: 7, name: 'Купить лампы', project: 'p1' });
      }
      if (url.includes('/members/')) return send(200, { results: MEMBERS, next_cursor: null });
      if (url.includes('/states/')) return send(200, { results: STATES, next_cursor: null });
      if (url.includes('/issues/')) return send(200, { results: [], next_cursor: null });
      if (url.includes('/projects/')) return send(200, { results: [PROJECT], next_cursor: null });
      return send(404, {});
    });
  });
  return { server, calls };
}

function run(args, port) {
  return new Promise((resolve) => {
    execFile(process.execPath, [SCRIPT, ...args], {
      env: {
        ...process.env,
        PLANE_BASE_URL: `http://127.0.0.1:${port}`,
        PLANE_WORKSPACE_SLUG: 'test',
        PLANE_API_KEY: 'plane_api_test',
        PLANE_ENV_FILE: '/nonexistent',
        PLANE_NOTIFY_FILE: '/nonexistent',
      },
      timeout: 20000,
    }, (error, stdout, stderr) => resolve({ code: error ? error.code || 1 : 0, stdout, stderr }));
  });
}

async function withStub(fn) {
  const { server, calls } = stub();
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  try {
    return await fn(port, calls);
  } finally {
    server.close();
  }
}

test('create: исполнитель по умолчанию «DSH Агент», чек-лист в описании, ссылка в ответе', async () => {
  await withStub(async (port, calls) => {
    const { code, stdout, stderr } = await run([
      'create', '--title', 'Купить лампы', '--desc', 'Для кабинета', '--due', '2026-12-15',
      '--priority', 'high', '--state', 'В работе', '--checklist', 'выбрать;заказать',
    ], port);
    assert.equal(code, 0, stderr);
    assert.equal(calls.length, 1);
    const body = calls[0];
    assert.deepEqual(body.assignees, ['u2'], 'по умолчанию исполнитель — агент');
    assert.equal(body.state, 's2');
    assert.equal(body.priority, 'high');
    assert.equal(body.target_date, '2026-12-15');
    assert.match(body.description_html, /Для кабинета/);
    assert.match(body.description_html, /☐ выбрать/);
    assert.match(body.description_html, /☐ заказать/);
    assert.match(stdout, /создана #7: Купить лампы/);
    assert.match(stdout, /http:\/\/127\.0\.0\.1:\d+\/test\/projects\/p1\/issues\/i-new/);
  });
});

test('create: явный --assignee главнее умолчания', async () => {
  await withStub(async (port, calls) => {
    const { code } = await run(['create', '--title', 'X', '--assignee', 'Владелец'], port);
    assert.equal(code, 0);
    assert.deepEqual(calls[0].assignees, ['u1']);
  });
});

test('create: неизвестный приоритет — ошибка, в Plane ничего не уходит', async () => {
  await withStub(async (port, calls) => {
    const { code, stderr } = await run(['create', '--title', 'X', '--priority', 'срочно'], port);
    assert.notEqual(code, 0);
    assert.match(stderr, /приоритет: urgent\|high\|medium\|low\|none/);
    assert.equal(calls.length, 0);
  });
});

test('create: без --title — понятная ошибка', async () => {
  await withStub(async (port) => {
    const { code, stderr } = await run(['create'], port);
    assert.notEqual(code, 0);
    assert.match(stderr, /нужен --title/);
  });
});
