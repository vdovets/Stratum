// Тест первичной настройки проекта: первый прогон создаёт доску, второй ничего не меняет.
//
// Проверяем именно идемпотентность: скрипт запускается повторно после мержа или
// ошибки, и дубликаты статусов «В работе» в Plane — это уже сломанная доска.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), 'plane-bootstrap.mjs');

/** Заглушка API Plane с состоянием: помнит проекты и статусы между запросами. */
function stub() {
  const projects = [];
  const states = [];
  let seq = 0;
  const server = createServer((req, res) => {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      const url = req.url || '';
      const send = (code, payload) => {
        res.writeHead(code, { 'content-type': 'application/json' });
        res.end(JSON.stringify(payload));
      };
      const payload = body ? JSON.parse(body) : {};

      if (req.method === 'POST' && /\/projects\/$/.test(url)) {
        seq += 1;
        const project = { id: `p${seq}`, name: payload.name, identifier: payload.identifier };
        projects.push(project);
        return send(201, project);
      }
      if (req.method === 'POST' && /\/states\/$/.test(url)) {
        seq += 1;
        const state = { id: `s${seq}`, name: payload.name, group: payload.group, color: payload.color };
        states.push(state);
        return send(201, state);
      }
      if (url.includes('/states/')) return send(200, { results: states, next_cursor: null });
      if (url.includes('/issues/')) return send(200, { results: [], next_cursor: null });
      if (/\/projects\/?(\?.*)?$/.test(url)) return send(200, { results: projects, next_cursor: null });
      return send(404, {});
    });
  });
  return { server, projects, states };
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
      },
      timeout: 20000,
    }, (error, stdout, stderr) => resolve({ code: error ? error.code || 1 : 0, stdout, stderr }));
  });
}

test('первый прогон создаёт проект и доску из четырёх статусов', async () => {
  const { server, projects, states } = stub();
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  try {
    const { code, stdout, stderr } = await run([], port);
    assert.equal(code, 0, stderr);
    assert.equal(projects.length, 1);
    assert.equal(projects[0].name, 'Наши дела');
    assert.equal(projects[0].identifier, 'ND');
    assert.deepEqual(states.map((s) => `${s.name}:${s.group}`), [
      'Бэклог:backlog', 'В работе:started', 'Ждёт меня:started', 'Готово:completed',
    ]);
    assert.match(stdout, /статусов в проекте: 4/);
  } finally {
    server.close();
  }
});

test('повторный прогон ничего не дублирует', async () => {
  const { server, projects, states } = stub();
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  try {
    assert.equal((await run([], port)).code, 0);
    const second = await run([], port);
    assert.equal(second.code, 0, second.stderr);
    assert.equal(projects.length, 1, 'проект не задублирован');
    assert.equal(states.length, 4, 'статусы не задублированы');
    assert.match(second.stdout, /доска уже собрана/);
  } finally {
    server.close();
  }
});

test('dry-run только показывает план и ничего не создаёт', async () => {
  const { server, projects, states } = stub();
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  try {
    const { code, stdout } = await run(['--dry-run'], port);
    assert.equal(code, 0);
    assert.equal(projects.length, 0);
    assert.equal(states.length, 0);
    assert.match(stdout, /\[dry-run\] создать проект/);
  } finally {
    server.close();
  }
});
