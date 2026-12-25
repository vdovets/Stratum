/**
 * @file test/polygon.test.js
 * @role L2 «полигон команд»: каждая команда BOT_COMMANDS проходит через реальный
 *       обработчик с фейковыми Telegram, DSH, ops-runner и TLS. Без сети.
 * @uses src/commands, src/handlers, src/ui, src/config, src/tasks, src/features/watchers
 * @invariants Ни одного реального сетевого вызова и ни одного хода агента:
 *             fetch, DSH-клиент и node:tls подменены; состояние — во временном каталоге.
 */
'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Module = require('node:module');
const { EventEmitter } = require('node:events');
const { execFileSync } = require('node:child_process');
const { test, beforeEach, afterEach, after } = require('node:test');
const assert = require('node:assert/strict');

// --- изоляция: всё состояние и файлы — во временном каталоге -----------------
const WORK = fs.mkdtempSync(path.join(os.tmpdir(), 'tgbridge-polygon-'));
const STATE_FILE = path.join(WORK, 'state.json');
const PORT_FILE = path.join(WORK, 'portainer-token');
fs.writeFileSync(path.join(WORK, 'hello.txt'), 'polygon fixture\n');
fs.writeFileSync(PORT_FILE, 'polygon-portainer-token\n');
// /registry читает снимок таймера: одна строка с флагом — витрина идёт по данным.
fs.mkdirSync(path.join(WORK, 'inbox', 'registry'), { recursive: true });
fs.writeFileSync(path.join(WORK, 'inbox', 'registry', 'registry.json'), JSON.stringify({
  day: '2026-12-13',
  areas: { workspace: 'Stratum chat ai' },
  rows: [{
    area: 'workspace', theme: 'Полигон', topic: 'workspace · Полигон', thread: 321,
    id: null, session: 'session-polygon-0001', title: 'Полигон', status: 'живая',
    task: '', labels: [], flags: ['нет номера'],
  }],
}));
// /files смотрит git-состояние WORKDIR: пустой репозиторий убирает шум git,
// но не подключает тест к настоящему /workspace.
try {
  execFileSync('git', ['init', '-q'], { cwd: WORK, stdio: 'ignore' });
  execFileSync('git', ['-c', 'user.name=Polygon', '-c', 'user.email=polygon@example.test',
    '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null',
    'commit', '-q', '--allow-empty', '-m', 'polygon fixture'], { cwd: WORK, stdio: 'ignore' });
} catch {}

process.env.TELEGRAM_BOT_TOKEN = 'test-token';
process.env.ALLOWED_USERS = '42:owner,43:viewer';
process.env.ALLOWED_CHATS = '42';
process.env.MINIAPP_URL = 'https://example.test/';
process.env.BRIDGE_STATE_FILE = STATE_FILE;
process.env.WORKDIR = WORK;
process.env.OPS_URL = 'https://ops.test';
process.env.OPS_TOKEN = 'test-ops-token';
process.env.BRIDGE_TRANSPORT = 'api';

// /link читает токен из /root/.dsh/web-token напрямую. В полигоне он не нужен,
// поэтому отдаём фейковую строку: настоящий токен не должен попасть даже в память теста.
const realReadFileSync = fs.readFileSync;
fs.readFileSync = function polygonRead(file, ...rest) {
  if (String(file) === '/root/.dsh/web-token') return 'token=polygon-fake-token\n';
  return realReadFileSync.call(this, file, ...rest);
};

// /sessions читает настоящий журнал /root/.dsh; полигону он не нужен и не должен
// зависеть от сессий сервера — отдаём пустой каталог.
const realReaddirSync = fs.readdirSync;
fs.readdirSync = function polygonReaddir(dir, ...rest) {
  if (String(dir) === '/root/.dsh/sessions') return [];
  return realReaddirSync.call(this, dir, ...rest);
};

// /certs ходит через node:tls — это единственная команда мимо fetch.
const fakeTls = {
  connect(options, onConnect) {
    const socket = new EventEmitter();
    socket.end = () => {};
    socket.destroy = () => {};
    socket.getPeerCertificate = () => ({ valid_to: new Date(Date.now() + 30 * 86400000).toUTCString() });
    process.nextTick(() => { if (onConnect) onConnect(); });
    return socket;
  },
};
const realLoad = Module._load;
Module._load = function polygonLoad(request, parent, isMain) {
  if (request === 'node:tls' || request === 'tls') return fakeTls;
  return realLoad.apply(this, arguments);
};

// --- фейковый DSH: подмена клиента до загрузки commands -----------------------
const SESSION_ID = 'session-polygon-0001';
const SESSION = {
  sessionId: SESSION_ID,
  cwd: WORK,
  projections: {
    values: {
      title: 'Полигон',
      workingDirectory: WORK,
      tokenUsage: { uncachedInputTokens: 100, cacheReadTokens: 200, cacheWriteTokens: 0, outputTokens: 50 },
      modelSelection: { next: { provider: 'deepseek', model: 'deepseek-chat' } },
      goal: { goal: { objective: 'Проверить полигон команд', phase: 'active' } },
    },
  },
};
const HISTORY_RECORDS = [
  { type: 'event', event: { type: 'user/message', seq: 1, data: { message: { content: [{ type: 'text', text: 'привет' }] } } } },
  { type: 'event', event: { type: 'assistant/message', seq: 2, data: { message: { content: [{ type: 'text', text: 'ответ' }] } } } },
];
const dshLog = [];

const fakeAgent = {
  async listSessions() { return { items: [SESSION] }; },
  async modelCatalog() {
    return { default: { provider: 'deepseek', model: 'deepseek-chat' }, groups: [{ name: 'DeepSeek', models: [{ id: 'deepseek-chat' }] }] };
  },
  async state() { return { running: false, queue: [], pendingInput: [] }; },
  async call(endpoint, args) {
    dshLog.push({ endpoint, args });
    if (endpoint === 'session/page') return { records: HISTORY_RECORDS };
    return {};
  },
  async events() { return { records: HISTORY_RECORDS }; },
  async rename(sessionId, title) { dshLog.push({ endpoint: 'rename', sessionId, title }); return true; },
  async selectModel(sessionId, spec) { dshLog.push({ endpoint: 'selectModel', sessionId, spec }); return true; },
  address(sessionId) { return { kind: 'session', sessionId }; },
  // Watcher'ы поднимаются некоторыми командами (/open, /rebind, /sync). Поток
  // живёт до abort: полигону не нужны реальные кадры, но и таймеров быть не должно.
  follow(address, onFrame, options = {}) {
    const signal = options.signal;
    return new Promise((resolve, reject) => {
      if (!signal) return;
      if (signal.aborted) return reject(new Error('aborted'));
      signal.addEventListener('abort', () => reject(new Error('aborted')), { once: true });
    });
  },
  async stream(endpoint, args, options = {}) {
    if (options.onFrame) options.onFrame({ type: 'baseline', value: { archivedSessionIds: [] } });
    if (options.onReady) options.onReady();
  },
  async prompt() { return true; },
  async cancel() { return true; },
  async createSession() { return { sessionId: SESSION_ID }; },
  async answerQuestion() { return true; },
};

const clientPath = require.resolve('../src/dsh/client');
require.cache[clientPath] = {
  id: clientPath, filename: clientPath, loaded: true,
  exports: { getApi: async () => fakeAgent, apiBase: () => 'http://dsh.test:3080' },
};

// --- фейковая сеть -----------------------------------------------------------
const calls = [];
let agentTurns = 0;

function jsonResponse(payload, status = 200) {
  return {
    ok: status < 400,
    status,
    json: async () => payload,
    text: async () => (typeof payload === 'string' ? payload : JSON.stringify(payload)),
    headers: { get: () => null, getSetCookie: () => [] },
  };
}

function formFields(body) {
  const out = {};
  for (const [key, value] of body.entries()) {
    out[key] = typeof value === 'string' ? value : `[file:${value.name || 'blob'}]`;
  }
  return out;
}

global.fetch = async (url, options = {}) => {
  const target = String(url);
  const method = target.split('/').pop().split('?')[0];
  const body = options.body;
  const record = { url: target, method, body: null, form: null };
  if (body instanceof FormData) record.form = formFields(body);
  else if (typeof body === 'string') {
    try { record.body = JSON.parse(body); } catch { record.body = body; }
  }
  calls.push(record);

  if (target.startsWith('https://api.telegram.org/')) {
    if (method === 'createForumTopic') {
      return jsonResponse({ ok: true, result: { message_id: 700, message_thread_id: 777 } });
    }
    if (method === 'editForumTopic') return jsonResponse({ ok: true, result: true });
    return jsonResponse({ ok: true, result: { message_id: 100 + calls.length, message_thread_id: 321 } });
  }

  if (target.startsWith('https://ops.test/run/')) {
    const action = target.split('/').pop();
    const text = action === 'resources'
      ? 'CPU 12% · RAM 2.1 ГБ · диск 41%'
      : action === 'docker_ps'
        ? 'CONTAINER tgbridge Up 2 hours'
        : 'Бэкапы: ok, последний 2026-12-02 03:30';
    return jsonResponse({ ok: true, text });
  }

  if (target.includes('search-mcp:8080/mcp')) {
    return jsonResponse({ result: { content: [{ text: 'полигон: результат поиска' }] } });
  }
  if (target.includes('search-mcp:8080/history')) return jsonResponse({ items: [] });

  if (target.includes('status.offlinenet.io/api/status-page/stratum')) {
    return jsonResponse({ publicGroupList: [{ monitorList: [{ id: 1, name: 'NPM' }] }] });
  }
  if (target.includes('status.offlinenet.io/api/status-page/heartbeat/stratum')) {
    return jsonResponse({ heartbeatList: { 1: [{ status: 1 }] } });
  }

  if (target.includes('infra.offlinenet.io/api/stacks') && !target.includes('/stacks/')) return jsonResponse([]);
  if (target.includes('/docker/containers/json')) return jsonResponse([]);
  if (target.includes('/containers/dsh/json')) return jsonResponse({ State: { StartedAt: new Date().toISOString() } });
  if (target.includes('/logs?')) return jsonResponse('полигон: логов нет');

  return jsonResponse({ ok: true, status: 200 });
};

// --- реальные модули бота ----------------------------------------------------
const config = require('../src/config');
// ops-runner и Portainer в полигоне не настроены в env; подставляем фейковые
// адрес/токен до загрузки commands, чтобы ветки /health, /containers, /backup,
// /server и /logs шли по штатному пути, а не по ветке «не настроено».
config.OPS_URL = 'https://ops.test';
config.OPS_TOKEN = 'test-ops-token';
config.PORTAINER_TOKEN_FILE = PORT_FILE;
const { ALLOWED, VIEWER_COMMANDS } = config;
ALLOWED.push('42', '43');
const { BOT_COMMANDS } = require('../src/ui');
const { handleCommand } = require('../src/commands');
const { handleMessage } = require('../src/handlers');
const { state } = require('../src/store');
const runtime = require('../src/runtime');
const watchers = require('../src/features/watchers');
const tasks = require('../src/tasks');

tasks.setTurnRunner(async () => {
  agentTurns += 1;
  return { text: 'полигон: ход агента запрещён', sid: SESSION_ID };
});

// --- таблица ожиданий: команда → аргумент и шаблон ответа --------------------
// task — команда ставит задачу агенту: в полигоне тема заранее «занята», поэтому
// проверяется постановка в очередь (текст задачи), а не реальный ход.
const EXPECTATIONS = {
  help: { expect: /Stratum agent/ },
  menu: { expect: /Выберите раздел/ },
  new: { arg: 'Полигон: новая тема', expect: /Тема создана/, thread: 777, note: 'ответ в новой теме' },
  sessions: { expect: /Сессии:|Сессий пока нет/ },
  open: { arg: 'polygon-0001', expect: /Тема привязана к сессии/ },
  rebind: { arg: 'polygon-0001', expect: /Тема перепривязана/ },
  unbind: { expect: /Привязка снята/ },
  bindings: { expect: /Привязки этого чата/ },
  topics: { expect: /Папки тем/, note: 'каталог разделов' },
  registry: { expect: /Реестр тем/, note: 'витрина из снимка; /topics остаётся каталогом' },
  tag: { arg: 'проект', expect: /🏷 Добавил: #проект/, note: 'ручной тег темы' },
  untag: { arg: 'проект', expect: /и так не стоит/, note: 'повторный /untag — no-op' },
  tags: { expect: /🏷 Теги темы/, note: 'теги темы; в General — облако' },
  find: { arg: 'Полигон', expect: /🔎 «Полигон»/, note: 'поиск по темам и сниппетам' },
  tag_grant: { arg: '43', expect: /Право ставить и снимать теги/, note: 'owner выдаёт право' },
  tag_revoke: { arg: '43', expect: /нет права в этой теме/, note: 'снятие права' },
  tag_access: { expect: /Право ставить теги/, note: 'кому выдано' },
  dashboard: { expect: /Дашборд создан и закреплён/, thread: 0, anyThread: true, note: 'сообщение в General + подтверждение в тему' },
  title: { arg: 'Новое имя', expect: /Тема и сессия: «Новое имя»/ },
  retitle: { expect: /Обновил заголовков/ },
  history: { expect: /Последние 2 сообщений|В этой сессии пока нет сообщений/ },
  area: { expect: /Область темы/ },
  sync: { arg: 'auto off', expect: /Авто-синхронизация выключена/ },
  sync_auto: { arg: 'off', expect: /Авто-синхронизация выключена/ },
  reconcile: { expect: /🔄 Сверка: проверено \d+, активных \d+, stale \d+, переименовано \d+, тем удалено \d+/, note: 'сводка как у кнопки bd:sync' },
  archive_sync: { expect: /Архив сессии ↔ тема/, note: 'по умолчанию выключено' },
  delete: { expect: /Удалить сессию этой темы/ },
  cleanup: { expect: /Осиротевших тем нет/ },
  publish: { arg: '', expect: /В очереди: 1/, task: /Пересобери журнал/, note: 'task → очередь' },
  files: { expect: /Репозиторий: ветка/ },
  file: { arg: 'hello.txt', method: 'sendDocument', file: /hello\.txt/, note: 'sendDocument' },
  export: { method: 'sendDocument', file: /\.md\]?$/, note: 'sendDocument' },
  model: { arg: 'deepseek/deepseek-chat', expect: /Модель переключена/ },
  usage: { expect: /Сессия «Полигон»/ },
  plan: { expect: /План сессии/, note: 'проекции todos/plan; хост без session/projections — запасной путь через session/list' },
  goal: { expect: /Цель сессии/ },
  plugins: { expect: /Что установлено в DSH/ },
  vet: { arg: 'dsh-notifier', expect: /В очереди: 1/, task: /scripts\/plugin-audit\.mjs/, note: 'task → очередь' },
  search: { arg: 'полигон', expect: /результат поиска/ },
  searches: { arg: '5', expect: /История поиска пуста/ },
  inbox: { arg: 'http://127.0.0.1/secret', expect: /Внутренние адреса не читаю/, note: 'сеть не трогаем: отказ до запроса' },
  stop: { expect: /ничего не выполняется/ },
  queue: { expect: /Эта тема:/ },
  metrics: { expect: /Метрики моста/ },
  status: { expect: /stratum: uptime/ },
  server: { expect: /stratum · uptime/ },
  health: { expect: /CPU 12%/ },
  containers: { expect: /CONTAINER tgbridge/ },
  certs: { expect: /Сертификаты/ },
  alerts: { expect: /Все мониторы/ },
  alerts_topic: { expect: /Алерты Kuma/ },
  logs: { arg: 'tgbridge', expect: /📜 tgbridge/ },
  backup: { expect: /Бэкап/ },
  restart: { arg: 'tgbridge', expect: /Перезапустить контейнер «tgbridge»/ },
  update: { arg: 'tgbridge', expect: /Обновить стек «tgbridge»/ },
  deploy: { expect: /Portainer/ },
  mail: { arg: '7', expect: /В очереди: 1/, task: /Покажи последние 7 писем/, note: 'task → очередь' },
  calendar: { arg: '', expect: /В очереди: 1/, task: /Что в календаре на сегодня/, note: 'task → очередь' },
  disk: { arg: '', expect: /В очереди: 1/, task: /Покажи последние пять файлов/, note: 'task → очередь' },
  meetings: { arg: '', expect: /В очереди: 1/, task: /Покажи ближайшие встречи/, note: 'task → очередь' },
  org: { arg: '', expect: /В очереди: 1/, task: /Покажи организацию Яндекс 360/, note: 'task → очередь' },
  role: { arg: '99 viewer', expect: /Роль viewer выдана пользователю 99/ },
  users: { expect: /Доступ к боту/ },
  id: { expect: /Ваш user id/, note: 'handleMessage, до ролей' },
  remind: { arg: '30m проверить бэкап', expect: /Напомню/ },
  reminders: { expect: /Напоминаний нет/ },
  forget: { arg: 'abcd', expect: /Убрал напоминание abcd/ },
  link: { expect: /Веб-интерфейс агента/ },
  note: { arg: 'list', expect: /Заметок ещё нет|Последние заметки/, note: 'Telegram-заметки: /note list' },
};

const VIEWER_ARGS = { logs: '' };   // viewer проверяет справку формата, не Portainer

const BASE_BINDING = {
  sessionId: SESSION_ID,
  title: 'Полигон',
  area: WORK,
  topicName: 'Полигон',
  status: 'active',
  primary: true,
  boundAt: 1,
  checkedAt: 0,
  lastError: '',
  notifiedAt: 0,
};

const report = new Map();
for (const [name] of BOT_COMMANDS) report.set(name, { owner: '—', viewer: '—' });

function baseState() {
  return {
    offset: 0,
    threads: {},
    bindings: { '42:321': structuredClone(BASE_BINDING) },
    roles: {},
    reminders: [],
    autoSync: [],
    tagRegistry: {},
    tagAccess: {},
  };
}

function resetState() {
  for (const key of Object.keys(state)) delete state[key];
  Object.assign(state, baseState());
}

function resetRuntime() {
  runtime.queue.length = 0;
  runtime.turns.clear();
  runtime.counters.active = 0;
}

function flush() {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

function scrub(text) {
  return String(text).replace(/token=[A-Za-z0-9_-]+/g, 'token=***');
}

function messages() {
  return calls.filter((c) => c.method === 'sendMessage');
}

function documents() {
  return calls.filter((c) => c.method === 'sendDocument');
}

function messageTexts() {
  return messages().map((c) => String((c.body && c.body.text) || ''));
}

function assertTarget(target, expectedThread) {
  const fields = target.form || target.body || {};
  assert.equal(String(fields.chat_id), '42', 'ответ ушёл не в тот чат');
  assert.equal(Number(fields.message_thread_id) || 0, expectedThread, 'ответ ушёл не в ту тему');
}

async function dispatch(name, arg, role) {
  if (name === 'id') {
    return handleMessage({
      chat: { id: 42 },
      from: { id: role === 'viewer' ? 43 : 42, username: 'polygon' },
      text: '/id',
      message_thread_id: 321,
    });
  }
  return handleCommand('/' + name, arg, 42, 321, role);
}

beforeEach(() => {
  watchers.stopAll();
  calls.length = 0;
  dshLog.length = 0;
  agentTurns = 0;
  resetRuntime();
  resetState();
});

afterEach(() => {
  watchers.stopAll();
  resetRuntime();
});

after(() => {
  watchers.stopAll();
  fs.readFileSync = realReadFileSync;
  fs.readdirSync = realReaddirSync;
  Module._load = realLoad;
  fs.rmSync(path.join(os.tmpdir(), `export-${SESSION_ID.slice(-8)}.md`), { force: true });
  fs.rmSync(WORK, { recursive: true, force: true });
});

test('полигон: таблица ожиданий покрывает весь BOT_COMMANDS', () => {
  const names = BOT_COMMANDS.map(([cmd]) => cmd).sort();
  const covered = Object.keys(EXPECTATIONS).sort();
  assert.deepEqual(covered, names, 'таблица ожиданий и реестр команд разошлись');
  assert.equal(new Set(names).size, names.length, 'в реестре нет дублей команд');
});

// --- владелец: каждая команда даёт ожидаемый ответ ---------------------------
for (const [name, spec] of Object.entries(EXPECTATIONS)) {
  test(`/owner /${name}: ответ по шаблону${spec.note ? ' (' + spec.note + ')' : ''}`, async () => {
    try {
      if (spec.task) {
        // Тема занята: schedule обязан поставить задачу в очередь и ответить позицией.
        runtime.turns.set('42:321', { chatId: 42, threadId: 321, text: 'идёт ход', at: Date.now() });
      }
      await dispatch(name, spec.arg || '', 'owner');
      await flush();

      assert.equal(agentTurns, 0, `/${name}: полигон не должен выполнять ход агента`);

      if (spec.method === 'sendDocument') {
        const docs = documents();
        assert.ok(docs.length >= 1, `/${name}: sendDocument не вызван`);
        for (const doc of docs) {
          assertTarget(doc, spec.thread || 321);
          assert.ok(doc.form && doc.form.document, `/${name}: вложение без файла`);
          assert.match(doc.form.document, spec.file, `/${name}: не то вложение`);
        }
      } else {
        const sent = messages();
        assert.ok(sent.length >= 1, `/${name}: ответ не отправлен`);
        // anyThread: команда отвечает в тему, но объект создаёт в General (дашборд).
        if (!spec.anyThread) for (const target of sent) assertTarget(target, spec.thread || 321);
        const texts = messageTexts();
        assert.ok(texts.some((text) => spec.expect.test(text)),
          `/${name}: нет ответа по шаблону ${spec.expect}; получено: ${scrub(texts.join(' | ')).slice(0, 300)}`);
      }

      if (spec.task) {
        assert.equal(runtime.queue.length, 1, `/${name}: задача не поставлена в очередь`);
        assert.match(runtime.queue[0].text, spec.task, `/${name}: в очередь ушёл не тот текст задачи`);
      }

      report.get(name).owner = 'ok';
    } catch (e) {
      report.get(name).owner = 'FAIL';
      throw e;
    }
  });
}

// --- роли: viewer получает отказ или нормальный ответ ------------------------
for (const [name, spec] of Object.entries(EXPECTATIONS)) {
  test(`/viewer /${name}: ${VIEWER_COMMANDS.has(name) || name === 'id' ? 'разрешено' : 'отказ'}`, async () => {
    const allowed = VIEWER_COMMANDS.has(name) || name === 'id';
    try {
      await dispatch(name, Object.prototype.hasOwnProperty.call(VIEWER_ARGS, name)
        ? VIEWER_ARGS[name] : (spec.arg || ''), 'viewer');
      await flush();

      const sent = messages();
      assert.ok(sent.length >= 1, `/${name}: viewer не получил ответа`);
      const texts = messageTexts();

      if (!allowed) {
        assert.equal(sent.length, 1, `/${name}: отказ должен быть единственным сообщением`);
        assert.match(texts[0], /только чтение/, `/${name}: viewer не получил отказ`);
        if (spec.method === 'sendDocument') {
          assert.equal(documents().length, 0, `/${name}: viewer получил вложение`);
        } else if (spec.expect) {
          assert.ok(!texts.some((text) => spec.expect.test(text)), `/${name}: команда выполнилась для viewer`);
        }
        assert.equal(runtime.queue.length, 0, `/${name}: viewer поставил задачу в очередь`);
        assert.equal(dshLog.length, 0, `/${name}: viewer дошёл до DSH`);
        assert.equal(agentTurns, 0, `/${name}: viewer запустил ход агента`);
        report.get(name).viewer = 'отказ';
      } else {
        assert.ok(!texts.some((text) => /только чтение/.test(text)), `/${name}: viewer получил отказ`);
        for (const target of sent) assertTarget(target, spec.thread || 321);
        report.get(name).viewer = name === 'id' ? 'public' : 'ok';
      }
    } catch (e) {
      report.get(name).viewer = 'FAIL';
      throw e;
    }
  });
}

test('T-194: право в теме пускает viewer к /tag и /untag, в другой теме — нет', async () => {
  await handleCommand('/tag_grant', '43', 42, 321, 'owner', '42');
  assert.deepEqual(state.tagAccess['42:321']['43'], ['tag', 'untag']);

  await handleCommand('/tag', 'проект', 42, 321, 'viewer', '43');
  assert.match(messageTexts().at(-1), /Добавил: #проект/);
  assert.deepEqual(state.bindings['42:321'].tags, ['проект']);

  await handleCommand('/untag', 'проект', 42, 321, 'viewer', '43');
  assert.match(messageTexts().at(-1), /Снял #проект/);
  assert.deepEqual(state.bindings['42:321'].tags, []);

  state.bindings['42:400'] = { ...structuredClone(BASE_BINDING), sessionId: '', status: 'pending', tags: [] };
  await handleCommand('/tag', 'todo', 42, 400, 'viewer', '43');
  assert.match(messageTexts().at(-1), /Ставить теги может владелец/);
  assert.deepEqual(state.bindings['42:400'].tags, []);
});

test('полигон: отчёт «команда → статус»', (t) => {
  const rows = BOT_COMMANDS.map(([name]) => {
    const r = report.get(name) || { owner: '—', viewer: '—' };
    const note = EXPECTATIONS[name].note || '';
    return `  /${name.padEnd(11)} владелец: ${r.owner.padEnd(4)}  viewer: ${r.viewer.padEnd(6)}  ${note}`;
  });
  t.diagnostic('\nПОЛИГОН КОМАНД (' + BOT_COMMANDS.length + '):\n' + rows.join('\n'));

  const bad = BOT_COMMANDS.filter(([name]) => {
    const r = report.get(name);
    return r.owner !== 'ok' || !['ok', 'отказ', 'public'].includes(r.viewer);
  }).map(([name]) => name);
  assert.deepEqual(bad, [], 'в полигоне есть непройденные команды');
});
