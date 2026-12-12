// Тест дайджеста: считает ли он «в работе / просрочено / сегодня» и «закрыто сегодня».
//
// Проверка через локальный заглушечный API и запуск скрипта как процесса: так тест
// не зависит от живого Plane и ловит ошибки фильтров, дат и форматирования до того,
// как дайджест уйдёт в тему в 08:00.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), 'plane-digest.mjs');

const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Moscow' }).format(new Date());
const yesterday = new Date(Date.now() - 24 * 3600 * 1000).toISOString().slice(0, 10);

const states = [
  { id: 's-backlog', name: 'Бэклог', group: 'backlog' },
  { id: 's-work', name: 'В работе', group: 'started' },
  { id: 's-wait', name: 'Ждёт меня', group: 'started' },
  { id: 's-done', name: 'Готово', group: 'completed' },
];

const issues = [
  { id: 'i1', sequence_id: 1, name: 'Сделать стенд', state_id: 's-work', priority: 'high', target_date: null, completed_at: null, assignees: [{ display_name: 'DSH Агент' }], project: 'p1' },
  { id: 'i2', sequence_id: 2, name: 'Просроченная', state_id: 's-work', priority: 'none', target_date: yesterday, completed_at: null, assignees: [], project: 'p1' },
  { id: 'i3', sequence_id: 3, name: 'Срок сегодня', state_id: 's-backlog', priority: 'none', target_date: today, completed_at: null, assignees: [], project: 'p1' },
  { id: 'i4', sequence_id: 4, name: 'Закрыта сегодня', state_id: 's-done', priority: 'none', target_date: null, completed_at: `${today}T10:00:00Z`, assignees: [], project: 'p1' },
  { id: 'i5', sequence_id: 5, name: 'Ждёт ответа', state_id: 's-wait', priority: 'none', target_date: null, completed_at: null, assignees: [], project: 'p1' },
  // Закрыта в 00:30 МСК — по UTC это ещё вчера, но для владельца это «сегодня».
  { id: 'i6', sequence_id: 6, name: 'Закрыта ночью', state_id: 's-done', priority: 'none', target_date: null, completed_at: new Date(`${today}T00:30:00+03:00`).toISOString(), assignees: [], project: 'p1' },
];

function stub(projects = [{ id: 'p1', name: 'Наши дела', identifier: 'ND' }], onRequest = () => {}) {
  return createServer((req, res) => {
    const url = req.url || '';
    onRequest(url);
    const json = (payload) => {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify(payload));
    };
    // Комментарии: у задачи i5 в работе вопрос без ответа, у остальных — ответ или пусто.
    if (url.includes('/comments/')) {
      const id = (url.match(/issues\/([^/]+)\/comments/) || [])[1] || '';
      const list = id === 'i5'
        ? [{ id: 'c1', comment_stripped: 'Сколько это стоит?', actor_name: 'Владелец' }]
        : (id === 'i1' ? [{ id: 'c2', comment_stripped: 'Готово, проверь' }] : []);
      return json({ results: list, next_cursor: null });
    }
    if (url.includes('/projects/') && url.includes('/issues/')) return json({ results: issues, next_cursor: null });
    if (url.includes('/projects/') && url.includes('/states/')) return json({ results: states, next_cursor: null });
    if (url.includes('/projects/')) return json({ results: projects, next_cursor: null });
    res.writeHead(404).end('{}');
  });
}


/** Два проекта — рабочий случай 11.12: в воркспейсе их стало три, дайджесту нужен проект явно. */
const twoProjects = [
  { id: 'p1', name: 'Наши дела', identifier: 'ND' },
  { id: 'p2', name: 'Spiral Stratum', identifier: 'SPIRAL' },
];

function run(args, port, extraEnv = {}) {
  return new Promise((resolve) => {
    execFile(process.execPath, [SCRIPT, ...args], {
      env: {
        ...process.env,
        PLANE_BASE_URL: `http://127.0.0.1:${port}`,
        PLANE_WORKSPACE_SLUG: 'test',
        PLANE_API_KEY: 'plane_api_test',
        PLANE_ENV_FILE: '/nonexistent',
        ...extraEnv,
      },
      timeout: 20000,
    }, (error, stdout, stderr) => resolve({ code: error ? error.code || 1 : 0, stdout, stderr }));
  });
}

test('утренний дайджест: в работе, просрочено, сегодня, ждёт меня', async () => {
  const server = stub();
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  try {
    const { stdout } = await run(['--dry-run'], port);
    assert.match(stdout, /Plane, утро · Наши дела/);
    // Просроченная задача тоже «в работе» — это не ошибка: она и делается, и опаздывает.
    assert.match(stdout, /В работе: 3 задачи/);
    assert.match(stdout, /#1 Сделать стенд — DSH Агент/);
    assert.match(stdout, /Просрочено: 1 задача/);
    assert.match(stdout, /#2 Просроченная/);
    assert.match(stdout, /Сегодня срок: #3/);
    assert.match(stdout, /Ждёт меня \(статус\): #5/);
  } finally {
    server.close();
  }
});

test('вечерний дайджест: закрыто сегодня и остаток', async () => {
  const server = stub();
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  try {
    const { stdout } = await run(['evening', '--dry-run'], port);
    assert.match(stdout, /Plane, вечер · Наши дела/);
    assert.match(stdout, /Закрыто сегодня: 2 задачи/);
    assert.match(stdout, /#4 Закрыта сегодня/);
    assert.match(stdout, /#6 Закрыта ночью/);
    assert.match(stdout, /Осталось открытых: 4 задачи/);
  } finally {
    server.close();
  }
});

test('машинный формат: номера задач по группам', async () => {
  const server = stub();
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  try {
    const { stdout } = await run(['--json'], port);
    const data = JSON.parse(stdout);
    assert.deepEqual(data.inWork, [1, 2, 5]);
    assert.deepEqual(data.overdue, [2]);
    assert.deepEqual(data.dueToday, [3]);
    assert.deepEqual(data.closedToday, [4, 6], 'ночная задача — тоже сегодня по МСК');
    assert.equal(data.open, 4);
  } finally {
    server.close();
  }
});

test('поиск notify.json: main → рабочее дерево, override главнее', async () => {
  const { mkdtempSync, mkdirSync, writeFileSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { findNotifyFile } = await import('./plane-digest.mjs');
  const root = mkdtempSync(join(tmpdir(), 'digest-'));
  try {
    // 1) файла нет нигде — возвращается основной путь, а не пустая строка
    assert.equal(findNotifyFile(root, ''), join(root, 'infra', 'plane', 'hook', 'notify.json'));
    // 2) файл только в рабочем дереве (случай «PR ещё не влит»)
    const wt = join(root, '.worktrees', 'plane-2', 'infra', 'plane', 'hook');
    mkdirSync(wt, { recursive: true });
    writeFileSync(join(wt, 'notify.json'), '{"chat":"-1","thread":5198}');
    assert.equal(findNotifyFile(root, ''), join(wt, 'notify.json'));
    // 3) main появился после мержа — приоритет у него
    const mainPath = join(root, 'infra', 'plane', 'hook');
    mkdirSync(mainPath, { recursive: true });
    writeFileSync(join(mainPath, 'notify.json'), '{"chat":"-1","thread":5198}');
    assert.equal(findNotifyFile(root, ''), join(mainPath, 'notify.json'));
    // 4) явный PLANE_NOTIFY_FILE главнее всего
    assert.equal(findNotifyFile(root, '/tmp/edge.json'), '/tmp/edge.json');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('«Ждёт меня» по комментарию-вопросу: вопрос в теме и ответ не считается', async () => {
  const server = stub();
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  try {
    const { stdout } = await run(['--dry-run'], port);
    assert.match(stdout, /❓ Вопрос без ответа: #5/);
    assert.match(stdout, /#5 Ждёт ответа — Владелец: Сколько это стоит\?/);
    // у задачи i1 последний комментарий — утверждение, в список ждущих не попадает
    assert.ok(!/Вопрос без ответа: [^\n]*#1(?![\d])/.test(stdout), 'ответ не делает задачу ждущей');
  } finally {
    server.close();
  }
});

test('лимит проверки комментариев задаётся настройкой', async () => {
  const server = stub();
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  try {
    // 0 задач в проверке — блок «Вопрос без ответа» пуст, но дайджест собирается
    const { stdout } = await run(['--dry-run'], port, { PLANE_DIGEST_COMMENT_LIMIT: '0' });
    assert.ok(stdout.includes('Plane, утро'), 'дайджест собрался');
    assert.ok(!stdout.includes('Вопрос без ответа'), 'при лимите 0 вопросов не ищем');
  } finally {
    server.close();
  }
});

test('несколько проектов: --project выбирает один, работает и равенство', async () => {
  const server = stub(twoProjects);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  try {
    const bySpace = await run(['--project', 'SPIRAL', '--dry-run'], port);
    assert.equal(bySpace.code, 0);
    assert.match(bySpace.stdout, /Plane, утро · Spiral Stratum/);
    const byEquals = await run(['--project=ND', '--dry-run'], port);
    assert.equal(byEquals.code, 0);
    assert.match(byEquals.stdout, /Plane, утро · Наши дела/);
  } finally {
    server.close();
  }
});

test('несколько проектов без указания — ошибка, а не догадка', async () => {
  const server = stub(twoProjects);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  try {
    const { code, stderr } = await run(['--dry-run'], port);
    assert.equal(code, 1);
    assert.match(stderr, /проектов несколько/);
  } finally {
    server.close();
  }
});

test('расписание: проект по умолчанию из notify.json (`project`)', async () => {
  const { mkdtempSync, writeFileSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const dir = mkdtempSync(join(tmpdir(), 'digest-project-'));
  const notify = join(dir, 'notify.json');
  writeFileSync(notify, JSON.stringify({ chat: '-1', thread: 5198, project: 'Наши дела' }));
  const server = stub(twoProjects);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  try {
    // Ровно тот вызов, что делает расписание в 08:00, — без --project и без PLANE_PROJECT.
    const { code, stdout } = await run(['--dry-run'], port, { PLANE_NOTIFY_FILE: notify });
    assert.equal(code, 0);
    assert.match(stdout, /Plane, утро · Наши дела/);
  } finally {
    server.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('notifyDefaults: проект и slug воркспейса из notify.json', async () => {
  const { mkdtempSync, writeFileSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const dir = mkdtempSync(join(tmpdir(), 'digest-defaults-'));
  const notify = join(dir, 'notify.json');
  try {
    const { notifyDefaults } = await import('./plane-digest.mjs');
    // файла ещё нет — пустые значения, и ошибки нет
    assert.deepEqual(notifyDefaults(notify), { project: '', slug: '' });
    writeFileSync(notify, JSON.stringify({ project: 'Сессии', workspaceSlug: 'workspace' }));
    assert.deepEqual(notifyDefaults(notify), { project: 'Сессии', slug: 'workspace' });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('после миграции 12.12: slug и проект берутся из notify.json, а не из секрета', async () => {
  const { mkdtempSync, writeFileSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const dir = mkdtempSync(join(tmpdir(), 'digest-migrated-'));
  const notify = join(dir, 'notify.json');
  writeFileSync(notify, JSON.stringify({ chat: '-1', thread: 5198, workspaceSlug: 'workspace', project: 'Сессии' }));
  const urls = [];
  const server = stub(
    [{ id: 'p1', name: 'workspace', identifier: 'WORKS' }, { id: 'p3', name: 'Сессии', identifier: 'SES' }],
    (url) => urls.push(url),
  );
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  try {
    const { code, stdout } = await run(['--dry-run'], port, { PLANE_NOTIFY_FILE: notify });
    assert.equal(code, 0);
    assert.match(stdout, /Plane, утро · Сессии/);
    // секрет всё ещë говорит «stratum», а запросы должны идти в найденный воркспейс
    assert.ok(urls.length > 0, 'были запросы к API');
    assert.ok(urls.every((u) => u.includes('/workspaces/workspace/')), `пути без нового slug: ${urls.join(' ')}`);
  } finally {
    server.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('битый notify.json: дайджест называет файл, а не молчит', async () => {
  const { mkdtempSync, writeFileSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const dir = mkdtempSync(join(tmpdir(), 'digest-broken-'));
  const notify = join(dir, 'notify.json');
  writeFileSync(notify, '{ "chat": "-1", ');
  const server = stub();
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  try {
    const { code, stderr } = await run(['--dry-run'], port, { PLANE_NOTIFY_FILE: notify });
    assert.equal(code, 0, 'дайджест собирается, а не падает');
    assert.match(stderr, /notify\.json не прочитан/);
    assert.ok(stderr.includes(notify), 'в сообщении есть путь файла');
  } finally {
    server.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
