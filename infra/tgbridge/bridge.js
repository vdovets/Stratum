// Мост Telegram ↔ агент DSH.
// Один поллер; тема = сессия; кнопки, файлы, картинки; общий лимит параллельных задач.
const fs = require('fs');
const http = require('http');
const path = require('path');
const { spawn, execSync } = require('child_process');
const dns = require('dns').promises;
const { createDshApi, authenticate } = require('./dsh-api.js');

function readEnvFile(p) {
  const out = {};
  try {
    for (const line of fs.readFileSync(p, 'utf8').split('\n')) {
      const i = line.indexOf('=');
      if (i > 0) out[line.slice(0, i).trim()] = line.slice(i + 1).trim();
    }
  } catch (e) { console.error('env file', p, e.message); }
  return out;
}

const cfgBridge = readEnvFile('/run/secrets/bridge.env');
const cfgDeepseek = readEnvFile('/run/secrets-deepseek/deepseek.env');
const TOKEN = cfgBridge.TELEGRAM_BOT_TOKEN || process.env.TELEGRAM_BOT_TOKEN;
const ALLOWED = (cfgBridge.ALLOWED_CHATS || '').split(',').map(s => s.trim()).filter(Boolean);
// Разрешённые люди, а не только чаты: в группе может оказаться чужой.
// По умолчанию — личные chat_id (для лички chat_id = user_id).
// Формат: "id" (владелец) или "id:viewer" (только чтение). Можно через запятую.
const USER_ROLES = new Map();
const RAW_USERS = process.env.ALLOWED_USERS || cfgBridge.ALLOWED_USERS || ALLOWED.filter(id => !id.startsWith('-')).join(',');
for (const entry of RAW_USERS.split(',')) {
  const [id, role] = entry.trim().split(':');
  if (id) USER_ROLES.set(id.trim(), (role || 'owner').trim());
}
const ALLOWED_USERS = [...USER_ROLES.keys()];
const VIEWER_COMMANDS = new Set([
  'help', 'start', 'status', 'server', 'health', 'containers', 'certs', 'queue',
  'sessions', 'logs', 'plugins', 'files', 'backup', 'link', 'usage', 'goal', 'deploy',
]);
function roleOf(userId) {
  const id = String(userId || '');
  if (!id) return null;
  if (state && state.roles && state.roles[id]) return state.roles[id];
  return USER_ROLES.get(id) || null;
}
const MINIAPP = cfgBridge.MINIAPP_URL || 'https://agents.offlinenet.io/';
const DEEPSEEK_API_KEY = cfgDeepseek.DEEPSEEK_API_KEY || process.env.DEEPSEEK_API_KEY || '';
const OPS_URL = cfgBridge.OPS_URL || '';
const OPS_TOKEN = cfgBridge.OPS_TOKEN || '';
const STATE_FILE = process.env.BRIDGE_STATE_FILE || '/data/state.json';
const WORKDIR = '/workspace';
const API = `https://api.telegram.org/bot${TOKEN}`;
const MAX_PARALLEL = 2;
const ALERT_TOKEN = cfgBridge.ALERT_TOKEN || '';
// Транспорт: 'api' — тонкий клиент живого процесса dsh web (дуплекс),
// 'headless' — старый режим (свой процесс на сообщение), остаётся запасным.
const TRANSPORT = (process.env.BRIDGE_TRANSPORT || cfgBridge.BRIDGE_TRANSPORT || 'api').toLowerCase();
const DSH_API_BASE = cfgBridge.DSH_API_BASE || process.env.DSH_API_BASE || '';
const DSH_WEB_TOKEN_FILE = cfgBridge.DSH_WEB_TOKEN_FILE || '/root/.dsh/web-token';
const PORTAINER_TOKEN_FILE = '/run/secrets-deepseek/portainer-token';
const API_TURN_TIMEOUT_MS = Number(process.env.API_TURN_TIMEOUT_MS || cfgBridge.API_TURN_TIMEOUT_MS || 30 * 60 * 1000);
const STT_URL = process.env.STT_URL || cfgBridge.STT_URL || 'http://stt:9000';
const GROUP_ID = ALLOWED.find(id => id.startsWith('-')) || '';

if (!TOKEN) { console.error('TELEGRAM_BOT_TOKEN is required'); process.exit(1); }

let state = load();
const running = new Map();   // key -> child
const queue = [];            // pending tasks
let active = 0;

function load() { try { return JSON.parse(fs.readFileSync(STATE_FILE, 'utf8')); } catch { return { offset: 0, threads: {} }; } }
function save() {
  try { fs.mkdirSync('/data', { recursive: true }); fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 2)); }
  catch (e) { console.error('state save:', e.message); }
}

async function tg(method, payload) {
  try {
    const res = await fetch(`${API}/${method}`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload || {}),
    });
    const data = await res.json().catch(() => ({ ok: false, description: 'bad json' }));
    if (!data.ok) console.error(method, 'failed:', data.description);
    return data;
  } catch (e) { console.error(method, 'error:', e.message); return { ok: false }; }
}

function chunks(text, size = 3800) {
  const out = []; let rest = String(text || ' ');
  while (rest.length > size) {
    let cut = rest.lastIndexOf('\n', size);
    if (cut < size / 2) cut = size;
    out.push(rest.slice(0, cut)); rest = rest.slice(cut);
  }
  if (rest) out.push(rest);
  return out;
}

function keyboard(chatId) {
  // web_app допустим только в личке; в группах используем обычную ссылку.
  const isGroup = String(chatId).startsWith('-');
  const mini = isGroup
    ? { text: '🖥 Mini app', url: MINIAPP }
    : { text: '🖥 Mini app', web_app: { url: MINIAPP } };
  return { inline_keyboard: [
    [{ text: '📊 Статус', callback_data: 'status' }, { text: '📜 Логи', callback_data: 'logs' }],
    [mini, { text: '⏹ Стоп', callback_data: 'stop' }],
  ] };
}

// Markdown ответа → HTML для Telegram (parse_mode HTML).
function mdToHtml(src) {
  let t = String(src || '');
  t = t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  t = t.replace(/```[a-zA-Z0-9_+-]*\n([\s\S]*?)```/g, (_, code) => '<pre>' + code.replace(/\n$/, '') + '</pre>');
  t = t.replace(/`{2,}([^`\n]+)`{2,}/g, '<code>$1</code>');
  t = t.replace(/`([^`\n]+)`/g, '<code>$1</code>');
  t = t.replace(/^#{1,6}\s+(.+)$/gm, '<b>$1</b>');
  t = t.replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>');
  t = t.replace(/(^|[\s(])\*([^*\n]+)\*/g, '$1<i>$2</i>');
  t = t.replace(/\[([^\]\n]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2">$1</a>');
  t = t.replace(/^\s*[-*]\s+/gm, '• ');
  return t;
}

async function sendWith(chatId, threadId, text, replyMarkup) {
  const parts = chunks(text);
  for (let i = 0; i < parts.length; i++) {
    const base = {
      chat_id: chatId, message_thread_id: threadId || undefined,
      disable_web_page_preview: true,
      reply_markup: i === parts.length - 1 ? replyMarkup : undefined,
    };
    const rich = await tg('sendMessage', { ...base, text: mdToHtml(parts[i]), parse_mode: 'HTML' });
    const dead = (r) => r && r.ok === false && /TOPIC_ID_INVALID|message thread not found/i.test(String(r.description || ''));
    if (dead(rich)) { await dropDeadBinding(chatId, threadId); return { ok: false, dead: true }; }
    if (!rich.ok) {
      const plain = await tg('sendMessage', { ...base, text: parts[i] });
      if (dead(plain)) { await dropDeadBinding(chatId, threadId); return { ok: false, dead: true }; }
    }
  }
  return { ok: true };
}

// --- постоянные слушатели привязанных сессий -----------------------------
// Пока тема привязана к сессии, бот держит подписку на её события: реплики,
// набранные в вебе, попадают в тему независимо от того, кто начал ход.
const sessionWatchers = new Map();
const recentPrompts = new Map();

function notePrompt(sid, text) {
  const list = recentPrompts.get(sid) || [];
  list.push({ text: String(text || ''), at: Date.now() });
  recentPrompts.set(sid, list.slice(-20));
}

function wasOurPrompt(sid, text) {
  const norm = (s) => String(s || '').replace(/\s+/g, ' ').trim();
  const now = Date.now();
  const list = (recentPrompts.get(sid) || []).filter((x) => now - x.at < 5 * 60 * 1000);
  recentPrompts.set(sid, list);
  return list.some((x) => norm(x.text) === norm(text));
}

function skipMirror(raw) {
  const s = String(raw || '').trim();
  if (!s) return true;
  if (/^Ответ на твой вопрос:/.test(s)) return true;
  if (/^Time sampled while preparing/.test(s)) return true;
  if (/Browser time zone for this request/.test(s)) return true;
  if (/^<\/?system-reminder/.test(s)) return true;
  if (/^background job .* (finished|started)/.test(s)) return true;
  return false;
}

function ensureWatcher(sessionId, chatId, threadId) {
  if (!sessionId || !chatId || sessionWatchers.has(sessionId)) return;
  const st = { abort: new AbortController(), seen: new Set() };
  sessionWatchers.set(sessionId, st);
  (async () => {
    let lastSeq = null;
    while (!st.abort.signal.aborted) {
      try {
        const api = await getApi();
        await api.follow(api.address(sessionId), (frame) => {
          if (!frame || typeof frame !== 'object') return;
          if (frame.type === 'snapshot') { if (lastSeq === null) lastSeq = frame.cursor || 0; return; }
          if (frame.type !== 'event') return;
          const ev = frame.event || {};
          if (ev.type !== 'user/message') return;
          const seq = ev.seq || 0;
          if (lastSeq === null) { lastSeq = seq; return; }
          if (seq <= lastSeq) return;
          lastSeq = seq;
          const part = messageText(ev.data);
          if (skipMirror(part) || wasOurPrompt(sessionId, part)) return;
          const id = (ev.data && (ev.data.id || ev.data.messageId)) || ev.seq;
          if (id && st.seen.has(id)) return;
          if (id) { st.seen.add(id); if (st.seen.size > 500) st.seen.clear(); }
          console.log('mirror:', sessionId.slice(0, 16), String(part).slice(0, 60));
          send(chatId, threadId || 0, `👤 (веб) ${String(part).slice(0, 3000)}`, false).catch(() => {});
        }, { signal: st.abort.signal, timeoutMs: 30 * 60 * 1000, request: { activate: true } });
      } catch (e) {
        if (st.abort.signal.aborted) break;
        console.error('watcher:', sessionId.slice(0, 16), e.message);
      }
      if (st.abort.signal.aborted) break;
      await new Promise((r) => setTimeout(r, 3000));
    }
  })();
}

// Короткая метка рабочей области для заголовка темы.
function areaLabel(dir) {
  const path = String(dir || WORKDIR).replace(/\/+$/, '');
  const base = path.split('/').filter(Boolean).pop() || 'workspace';
  return path === WORKDIR ? 'workspace' : base;
}

function topicName(area, title) {
  const label = areaLabel(area);
  const clean = String(title || 'Сессия').trim().slice(0, 100);
  return `${label} · ${clean}`.slice(0, 120);
}

function startWatchers() {
  for (const [key, rec] of Object.entries(state.threads || {})) {
    if (!rec || !rec.sessionId) continue;
    const [chatId, threadId] = String(key).split(':');
    ensureWatcher(rec.sessionId, Number(chatId), Number(threadId) || 0);
  }
}

// Тема в Telegram могла быть удалена: отправка вернёт ошибку. Тогда снимаем привязку,
// чтобы бот не молчал и не плодил новую тему без спроса.
async function dropDeadBinding(chatId, threadId) {
  const key = `${chatId}:${threadId || 0}`;
  if (!state.threads || !state.threads[key] || !threadId) return;
  delete state.threads[key];
  save();
  console.error('topic gone, binding removed:', key);
  try {
    await send(chatId, 0, `⚠️ Тема была удалена в Telegram — привязка снята. Откройте новую тему или привяжите существующую через /open.`, false);
  } catch {}
}

async function send(chatId, threadId, text, withKeyboard) {
  return sendWith(chatId, threadId, text, withKeyboard ? keyboard(chatId) : undefined);
}

// Построчный разбор JSON-потока: dsh --json пишет по событию в строку,
// а чанки stdout могут резать строки пополам.
function lineReader(onLine) {
  let buf = '';
  return (chunk) => {
    buf += chunk.toString();
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i);
      buf = buf.slice(i + 1);
      if (line.trim()) onLine(line);
    }
  };
}

// Название сессии DSH лежит в её журнале событием session/title
// (журнал сжат zstd, каталог — по рабочей папке сессии).
function sessionTitle(sessionId) {
  if (!sessionId) return '';
  const zlib = require('node:zlib');
  const root = '/root/.dsh/sessions';
  try {
    for (const bucket of fs.readdirSync(root)) {
      const dir = path.join(root, bucket, sessionId);
      if (!fs.existsSync(dir)) continue;
      const file = fs.readdirSync(dir).find(f => f.endsWith('.jsonl.zstd'));
      if (!file) continue;
      const text = zlib.zstdDecompressSync(fs.readFileSync(path.join(dir, file))).toString('utf8');
      let title = '';
      for (const line of text.split('\n')) {
        if (!line.includes('"session/title"')) continue;
        try {
          const ev = JSON.parse(line);
          if (ev && ev.data && ev.data.title) title = ev.data.title;
        } catch {}
      }
      return title;
    }
  } catch (e) { console.error('sessionTitle:', e.message); }
  return '';
}

// Все сессии DSH из общего журнала (веб и бот живут в одном томе /root/.dsh).
function allSessions() {
  const root = '/root/.dsh/sessions';
  const out = [];
  let buckets = [];
  try { buckets = fs.readdirSync(root); } catch { return out; }
  for (const bucket of buckets) {
    const bdir = path.join(root, bucket);
    let entries = [];
    try { entries = fs.readdirSync(bdir); } catch { continue; }
    for (const id of entries) {
      if (!id.startsWith('session-')) continue;
      const dir = path.join(bdir, id);
      let file = null;
      try { file = fs.readdirSync(dir).find(f => f.endsWith('.jsonl.zstd')); } catch { continue; }
      if (!file) continue;
      let mtime = 0;
      try { mtime = fs.statSync(path.join(dir, file)).mtimeMs; } catch {}
      out.push({ id, mtime, title: sessionTitle(id) });
    }
  }
  return out.sort((a, b) => b.mtime - a.mtime);
}

// --- транспорт через API живого процесса dsh web (дуплекс) ----------------

let apiClient = null;
let apiBaseCache = { base: '', at: 0 };
const apiStops = new Map();   // key -> async () => void (отмена хода через API)
const apiAnswers = new Map(); // key -> async (text) => void (ответ на вопрос агента)

// Контейнер dsh виден по имени в proxy_net, но Host-фенс принимает только свой
// bind-IP, поэтому имя резолвим в IP и ходим по IP.
async function resolveApiBase() {
  if (DSH_API_BASE) return DSH_API_BASE.replace(/\/+$/, '');
  if (apiBaseCache.base && Date.now() - apiBaseCache.at < 60000) return apiBaseCache.base;
  const { address } = await dns.lookup('dsh');
  apiBaseCache = { base: `http://${address}:3080`, at: Date.now() };
  return apiBaseCache.base;
}

function readTokenFromFile(file) {
  try {
    const text = fs.readFileSync(file, 'utf8');
    const m = text.match(/token=([A-Za-z0-9_-]+)/) || text.match(/^\s*([A-Za-z0-9_-]{20,})\s*$/m);
    return m ? m[1] : '';
  } catch { return ''; }
}

// Токен берём из логов контейнера dsh, но не из «хвоста», а с момента его
// старта: строка запуска всегда в начале, а хвост может уехать при ротации.
async function readTokenFromContainerLogs() {
  const base = 'https://infra.offlinenet.io/api/endpoints/3/docker/containers/dsh';
  try {
    const pt = fs.readFileSync(PORTAINER_TOKEN_FILE, 'utf8').trim();
    const headers = { 'X-API-Key': pt };
    let since = 0;
    try {
      const inspect = await (await fetch(`${base}/json`, { headers, signal: AbortSignal.timeout(15000) })).json();
      const startedAt = inspect && inspect.State && inspect.State.StartedAt;
      if (startedAt) since = Math.floor(Date.parse(startedAt) / 1000);
    } catch (e) { console.error('api: inspect недоступен:', e.message); }
    const query = since ? `stdout=1&stderr=1&since=${since}&tail=all` : 'stdout=1&stderr=1&tail=5000';
    const res = await fetch(`${base}/logs?${query}`, { headers, signal: AbortSignal.timeout(20000) });
    const text = (await res.text()).replace(/\u0000/g, '');
    console.log('api: логи dsh прочитаны ' + (since ? '(since старта)' : '(хвост 5000)') + ', байт: ' + text.length);
    const matches = [...text.matchAll(/token=([A-Za-z0-9_-]{8,})/g)];
    return matches.length ? matches[matches.length - 1][1] : '';
  } catch (e) {
    console.error('api: лог-токен недоступен:', e.message);
    return '';
  }
}

async function resolveToken() {
  const fromFile = readTokenFromFile(DSH_WEB_TOKEN_FILE);
  if (fromFile) return { token: fromFile, source: 'file' };
  if (process.env.DSH_WEB_TOKEN) return { token: process.env.DSH_WEB_TOKEN, source: 'env' };
  const fromLogs = await readTokenFromContainerLogs();
  if (fromLogs) return { token: fromLogs, source: 'logs' };
  throw new Error('launch-токен dsh web не найден');
}

async function getApi(force = false) {
  if (apiClient && !force) return apiClient;
  apiClient = null;
  const base = await resolveApiBase();
  const { token, source } = await resolveToken();
  const cookie = await authenticate({ baseUrl: base, token });
  console.log(`api: подключён к ${base} (токен из ${source})`);
  apiClient = createDshApi({ baseUrl: base, cookie });
  return apiClient;
}

/**
 * Один ход через API: подписка на события сессии → prompt → ожидание turn/end.
 * Отвечает { sid, text, error }. Прогресс отдаётся в onProgress(текст).
 */
function runViaApi(text, sessionId, key, onProgress, onQuestion, onStatus) {
  return new Promise(async (resolve) => {
    let sid = sessionId;
    let committed = '';      // текст из завершённых assistant/message
    let live = '';           // текст из живого потока ассистента
    let error = '';
    let finished = false;
    let baseline = 0;
    let followRef = null;
    const started = Date.now();

    const timer = setTimeout(() => {
      error = error || 'таймаут хода';
      finished = true;
      try { followRef && followRef.abort(); } catch {}
    }, API_TURN_TIMEOUT_MS);

    try {
      const api = await getApi();
      if (!sid) {
        // Область темы (каталог) или WORKDIR по умолчанию: сессия попадает в область,
        // а не в «Разгруппировано».
        const areaPath = (state.threads[key] && state.threads[key].area) || WORKDIR;
        let workspaceId;
        try {
          const ws = await api.call('workspace/create', { request: { path: areaPath } });
          workspaceId = ws && ws.workspace && ws.workspace.workspaceId;
        } catch (e) { console.error('api: область недоступна:', e.message); }
        const created = await api.createSession(workspaceId ? { workspaceId } : { cwd: areaPath });
        sid = created.sessionId || created;
      }
      const [wChat, wThread] = String(key || "").split(":");
      if (wChat) ensureWatcher(sid, Number(wChat), Number(wThread) || 0);
      if (key) apiStops.set(key, async () => {
        try { await api.cancel(sid); } catch (e) { console.error('api cancel:', e.message); }
      });
      // Ответ на вопрос агента: отпускаем заблокированный ход и продолжаем новой
      // репликой. userQuestions/answer для внешнего клиента возвращает false,
      // поэтому используем проверенный обход (см. ночной отчёт).
      let answering = false;
      if (key) apiAnswers.set(key, async (answerText) => {
        answering = true;
        try { await api.cancel(sid); } catch (e) { console.error('api answer cancel:', e.message); }
        await new Promise((r) => setTimeout(r, 1500));
        await sendPrompt(sid, `Ответ на твой вопрос: ${answerText}. Продолжай выполнение.`);
      });

      const controller = new AbortController();
      followRef = controller;

      // follow живёт весь ход: свой таймаут с запасом, и сразу с обработчиком,
      // иначе reject до await убивает процесс (см. инцидент 2026-11-30 утро).
      const followPromise = api.follow(api.address(sid), (frame) => {
        if (!frame || typeof frame !== 'object') return;
        if (frame.type === 'snapshot') { baseline = frame.cursor || 0; return; }
        if (frame.type === 'assistant-stream') {
          const f = frame.frame || {};
          if (f.type === 'chunk') {
            const delta = chunkText(f.chunk);
            if (delta) { live += delta; if (onProgress) onProgress(live); }
          }
          return;
        }
        if (frame.type !== 'event') return;
        const ev = frame.event || {};
        if ((ev.seq || 0) <= baseline) return;
        if (ev.type === 'tool/call' && ev.data && onStatus) {
          onStatus({ step: ev.data.step, tool: ev.data.name });
        }
        if (ev.type === 'tool/call' && ev.data && ev.data.name === 'ask_user_question') {
          try {
            const parsed = typeof ev.data.arguments === 'string' ? JSON.parse(ev.data.arguments) : ev.data.arguments;
            if (onQuestion && parsed && Array.isArray(parsed.questions) && parsed.questions.length) {
              onQuestion({ callId: ev.data.callId, questions: parsed.questions }, sid);
            }
          } catch (err) { console.error('question parse:', err.message); }
        }
        if (ev.type === 'assistant/message') {
          const part = messageText(ev.data);
          if (part) { committed += part; live = ''; if (onProgress) onProgress(committed); }
        } else if (ev.type === 'turn/end') {
          if (answering) { answering = false; } else { finished = true; }
        }
      }, {
        onReady: () => {},
        signal: controller.signal,
        timeoutMs: API_TURN_TIMEOUT_MS + 120000,
      }).catch((e) => {
        if (!finished) console.error('api: поток прервался:', e.message);
      });

      // Подписка открыта (snapshot уже пришёл) — можно отправлять задачу.
      await new Promise((r) => setTimeout(r, 150));
      const sendPrompt = (target, body = text) => (notePrompt(target, body), api.prompt({
        sessionId: target,
        requestId: `tg-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        text: body,
        clientTimeZone: 'Europe/Moscow',
      }));
      try {
        await sendPrompt(sid);
      } catch (e) {
        if (!sessionMismatch(e)) throw e;
        // Сессия от другого профиля/владельца: начинаем новую, контекст теряем осознанно.
        console.error('api: сессия не принята, создаю новую:', e.message);
        let workspaceId2;
        try {
          const ws2 = await api.call('workspace/create', { request: { path: WORKDIR } });
          workspaceId2 = ws2 && ws2.workspace && ws2.workspace.workspaceId;
        } catch {}
        const created = await api.createSession(workspaceId2 ? { workspaceId: workspaceId2 } : { cwd: WORKDIR });
        sid = created.sessionId || created;
        if (key) apiStops.set(key, async () => { try { await api.cancel(sid); } catch {} });
        await sendPrompt(sid);
        error = 'сессия была от другого профиля — начата новая';
      }

      while (!finished && Date.now() - started < API_TURN_TIMEOUT_MS) {
        await new Promise((r) => setTimeout(r, 200));
      }

      try { controller.abort(); } catch {}
      await followPromise.catch(() => {});   // уже с catch, но ждём завершения
    } catch (e) {
      error = error || e.message;
      if (/401|unauthorized/i.test(String(e.message))) { try { await getApi(true); } catch {} }
    } finally {
      clearTimeout(timer);
      if (key) { apiStops.delete(key); apiAnswers.delete(key); }
    }

    const answer = (committed || live || '').trim();
    resolve({ sid, text: answer, error: finished ? error : (error || 'ход не завершился'), transport: 'api' });
  });
}

/** Ошибка «сессия не подходит этому процессу/профилю». */
function sessionMismatch(err) {
  const msg = String((err && err.message) || '');
  return /runs under agent|preset|ownership|fence|not available/i.test(msg);
}

/** Текст из чанка живого потока ассистента (провайдерский формат). */
function chunkText(chunk) {
  if (!chunk || typeof chunk !== 'object') return '';
  if (typeof chunk.text === 'string') return chunk.text;
  if (typeof chunk.textDelta === 'string') return chunk.textDelta;
  if (chunk.delta && typeof chunk.delta.text === 'string') return chunk.delta.text;
  if (Array.isArray(chunk.choices)) {
    return chunk.choices.map((c) => (c && c.delta && typeof c.delta.content === 'string' ? c.delta.content : '')).join('');
  }
  return '';
}

/** Текст из события assistant/message. */
function messageText(data) {
  const content = (data && data.message && data.message.content) || (data && data.content) || [];
  if (!Array.isArray(content)) return '';
  return content.filter((b) => b && b.type === 'text' && typeof b.text === 'string').map((b) => b.text).join('');
}

function runAgent(text, sessionId, key, onProgress) {
  return new Promise((resolve) => {
    const args = ['--profile', 'headless', '--json'];
    if (sessionId) args.push('--session-id', sessionId);
    args.push(text);
    const child = spawn('dsh', args, { cwd: WORKDIR, env: { ...process.env, DEEPSEEK_API_KEY } });
    if (key) running.set(key, child);
    let sid = sessionId, final = '', error = '', streamed = '';
    const onLine = (line) => {
      let ev;
      try { ev = JSON.parse(line); } catch { return; }
      if (ev.type === 'session' && ev.sessionId) sid = ev.sessionId;
      else if (ev.type === 'text' && ev.text) {
        streamed += ev.text;
        if (onProgress) onProgress(streamed);
      } else if (ev.type === 'final') {
        if (ev.sessionId) sid = ev.sessionId;
        final = ev.text || '';
        if (ev.reason && ev.reason.kind && ev.reason.kind !== 'completed') {
          error = (ev.reason.error && ev.reason.error.message) || ev.reason.kind;
        }
      } else if (ev.type === 'error' && ev.message) error = ev.message;
    };
    const feed = lineReader(onLine);
    let err = '';
    child.stdout.on('data', feed);
    child.stderr.on('data', d => { err += d.toString(); });
    child.on('close', (code) => {
      if (key) running.delete(key);
      resolve({ sid, text: final || streamed, error, err, code });
    });
  });
}

function uptimeText() {
  const s = Math.floor(parseFloat(fs.readFileSync('/proc/uptime', 'utf8').split(' ')[0]));
  return `${Math.floor(s / 86400)}д ${Math.floor((s % 86400) / 3600)}ч ${Math.floor((s % 3600) / 60)}м`;
}

async function opsRun(action) {
  if (!OPS_URL || !OPS_TOKEN) throw new Error('ops-runner не настроен');
  const r = await fetch(`${OPS_URL}/run/${action}`, {
    method: 'POST', headers: { Authorization: `Bearer ${OPS_TOKEN}` }, signal: AbortSignal.timeout(40000),
  });
  const j = await r.json().catch(() => ({ ok: false, error: 'bad json' }));
  if (!j.ok) throw new Error(j.error || 'ошибка ops-runner');
  return j.text;
}

async function statusText() {
  const st = fs.statfsSync('/');
  const free = (st.bavail * st.bsize / 1e9).toFixed(1);
  const total = (st.blocks * st.bsize / 1e9).toFixed(0);
  const lines = [`🖥 stratum: uptime ${uptimeText()}, диск ${free} ГБ из ${total} ГБ`];
  const targets = [
    ['NPM', 'https://nginx.offlinenet.io'], ['Portainer', 'https://infra.offlinenet.io'],
    ['Kuma', 'https://status.offlinenet.io'], ['Dozzle', 'https://core.offlinenet.io'],
    ['Агент', 'https://agents.offlinenet.io'],
  ];
  for (const [name, url] of targets) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(8000), redirect: 'manual' });
      lines.push(`${r.status < 400 ? '✅' : '⚠️'} ${name} — ${r.status}`);
    } catch { lines.push(`❌ ${name} — нет ответа`); }
  }
  return lines.join('\n');
}

// --- напоминания ----------------------------------------------------------

function parseWhen(spec) {
  const now = Date.now();
  const rel = /^(\d+)([mhd])$/i.exec(spec);
  if (rel) {
    const n = Number(rel[1]);
    const unit = { m: 60000, h: 3600000, d: 86400000 }[rel[2].toLowerCase()];
    return now + n * unit;
  }
  const hm = /^(\d{1,2}):(\d{2})$/.exec(spec);
  if (hm) {
    const d0 = new Date();
    d0.setHours(Number(hm[1]), Number(hm[2]), 0, 0);
    if (d0.getTime() <= now) d0.setDate(d0.getDate() + 1);
    return d0.getTime();
  }
  const abs = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{1,2}):(\d{2})$/.exec(spec);
  if (abs) {
    const d0 = new Date(Number(abs[1]), Number(abs[2]) - 1, Number(abs[3]), Number(abs[4]), Number(abs[5]), 0, 0);
    return d0.getTime();
  }
  return 0;
}

function addReminder(chatId, threadId, spec, text) {
  const at = parseWhen(spec);
  if (!at) return { error: 'Не понял время. Форматы: 10m, 2h, 1d, 18:30, 2026-12-01 09:00' };
  state.reminders = state.reminders || [];
  const id = Math.random().toString(36).slice(2, 6);
  state.reminders.push({ id, chatId, threadId: threadId || 0, at, text: text.slice(0, 300) });
  save();
  const when = new Date(at).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  return { text: `⏰ Напомню ${when} (id ${id})` };
}

function listReminders(chatId) {
  const all = (state.reminders || []).filter((r) => String(r.chatId) === String(chatId));
  if (!all.length) return 'Напоминаний нет.';
  return ['⏰ Напоминания:', ...all.sort((a, b) => a.at - b.at).map((r) => {
    const when = new Date(r.at).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
    return `• ${when} — ${r.text.slice(0, 60)} (id ${r.id})`;
  })].join('\n');
}

function startReminderLoop() {
  setInterval(async () => {
    const due = (state.reminders || []).filter((r) => r.at <= Date.now());
    if (!due.length) return;
    state.reminders = (state.reminders || []).filter((r) => r.at > Date.now());
    save();
    for (const r of due) {
      try { await send(r.chatId, r.threadId, `⏰ Напоминание: ${r.text}`, false); }
      catch (e) { console.error('reminder:', e.message); }
    }
  }, 20000);
}

// --- информационные экраны ------------------------------------------------

async function serverText() {
  const load = fs.readFileSync('/proc/loadavg', 'utf8').split(' ').slice(0, 3).join(' ');
  const mem = fs.readFileSync('/proc/meminfo', 'utf8');
  const kb = (re) => Number((mem.match(re) || [])[1] || 0) / 1024 / 1024;
  const ramTotal = kb(/MemTotal:\s+(\d+)/);
  const ramUsed = ramTotal - kb(/MemAvailable:\s+(\d+)/);
  const st = fs.statfsSync('/');
  const diskFree = (st.bavail * st.bsize / 1e9).toFixed(1);
  const diskTotal = (st.blocks * st.bsize / 1e9).toFixed(0);
  const lines = [
    `🖥 stratum · uptime ${uptimeText()} · load ${load}`,
    `RAM ${ramUsed.toFixed(1)} из ${ramTotal.toFixed(0)} ГБ · диск ${diskFree} из ${diskTotal} ГБ`,
  ];
  try {
    const pt = fs.readFileSync(PORTAINER_TOKEN_FILE, 'utf8').trim();
    const headers = { 'X-API-Key': pt };
    const [stacks, cts] = await Promise.all([
      fetch('https://infra.offlinenet.io/api/stacks', { headers, signal: AbortSignal.timeout(8000) }).then((r) => r.json()),
      fetch('https://infra.offlinenet.io/api/endpoints/3/docker/containers/json?all=1', { headers, signal: AbortSignal.timeout(8000) }).then((r) => r.json()),
    ]);
    const running = cts.filter((c) => c.State === 'running').length;
    lines.push(`Стеки: ${stacks.length} · контейнеры: ${running}/${cts.length} running`);
  } catch (e) {
    lines.push('Portainer недоступен: ' + e.message);
  }
  return lines.join('\n');
}

async function usageText(sessionId) {
  if (!sessionId) return 'В этой теме ещё нет сессии — просто напишите задачу.';
  const api = await getApi();
  const list = await api.listSessions();
  const s = (list.items || []).find((x) => x.sessionId === sessionId);
  if (!s) return 'Сессия не найдена.';
  const v = (s.projections && s.projections.values) || {};
  const u = v.tokenUsage || {};
  const sel = (v.modelSelection && (v.modelSelection.next || v.modelSelection.lastUsed)) || null;
  const fmt = (n) => Number(n || 0).toLocaleString('ru-RU');
  return [
    `📈 Сессия «${v.title || 'без названия'}»`,
    `модель: ${sel ? sel.provider + '/' + sel.model : '—'} · пресет: ${v.agentPreset || '—'}`,
    `вход без кэша: ${fmt(u.uncachedInputTokens)}`,
    `вход из кэша: ${fmt(u.cacheReadTokens)} · записано в кэш: ${fmt(u.cacheWriteTokens)}`,
    `выход: ${fmt(u.outputTokens)}`,
    `итого токенов: ${fmt((u.uncachedInputTokens || 0) + (u.cacheReadTokens || 0) + (u.outputTokens || 0))}`,
  ].join('\n');
}

async function goalText(sessionId) {
  if (!sessionId) return 'В этой теме ещё нет сессии.';
  const api = await getApi();
  const list = await api.listSessions();
  const s = (list.items || []).find((x) => x.sessionId === sessionId);
  const v = (s && s.projections && s.projections.values) || {};
  const g = v.goal && v.goal.goal;
  if (!g) return '🎯 Цель у сессии не задана. Попросите агента: «поставь цель …»';
  return [`🎯 Цель сессии`, g.objective, `состояние: ${g.phase || 'active'}`].join('\n');
}

async function modelText(sessionId) {
  const api = await getApi();
  const cat = await api.modelCatalog();
  const list = await api.listSessions();
  const s = (list.items || []).find((x) => x.sessionId === sessionId);
  const sel = s && s.projections && s.projections.values && s.projections.values.modelSelection;
  const cur = sel && (sel.next || sel.lastUsed);
  const def = cat.default || {};
  const lines = [`🧠 Модель: ${cur ? cur.provider + '/' + cur.model : `по умолчанию (${def.provider}/${def.model})`}`];
  for (const g of cat.groups || []) {
    lines.push('', `${g.name}: ` + g.models.map((m) => m.id).join(', '));
  }
  lines.push('', 'Переключить: /model <provider>/<model>');
  return lines.join('\n');
}

async function setModelText(sessionId, spec) {
  if (!sessionId) return 'В теме нет сессии.';
  const [provider, model] = String(spec || '').split('/');
  if (!provider || !model) return 'Формат: /model <provider>/<model>';
  const api = await getApi();
  await api.selectModel(sessionId, { provider, model });
  return `🧠 Модель переключена на ${provider}/${model}`;
}

function pluginsText() {
  const lines = ['🧩 Что установлено в DSH'];
  for (const profile of ['web', 'headless']) {
    try {
      const pkg = JSON.parse(fs.readFileSync(`/root/.dsh/profiles/${profile}/package.json`, 'utf8'));
      const bundles = ((pkg.dsh || {}).profile || {}).bundles || [];
      lines.push(`• ${profile}: ` + bundles.map((b) => b.replace('@deepseek-ai/', '')).join(', '));
    } catch {}
  }
  try {
    const patch = fs.readFileSync('/root/.dsh/profiles/web/cordis.patch.yml', 'utf8');
    const mcps = [...patch.matchAll(/serverName:\s*(\S+)/g)].map((m) => m[1]);
    const providers = [...patch.matchAll(/- id: (llm-[a-z0-9-]+)/g)].map((m) => m[1]);
    if (mcps.length) lines.push('• MCP: ' + mcps.join(', '));
    if (providers.length) lines.push('• провайдеры: ' + providers.join(', '));
  } catch {}
  lines.push('', 'Подробнее — в mini app: Настройки → Плагины.');
  return lines.join('\n');
}

function repoText() {
  const run = (cmd) => {
    try { return execSync(cmd, { cwd: WORKDIR, encoding: 'utf8', timeout: 5000 }).trim(); } catch { return ''; }
  };
  const branch = run('git rev-parse --abbrev-ref HEAD') || '—';
  const status = run('git status --short');
  const changed = status ? status.split('\n').filter(Boolean) : [];
  const log = run('git log --oneline -3');
  const parts = [`🗂 Репозиторий: ветка ${branch}`];
  parts.push(changed.length
    ? `Изменено (${changed.length}):\n` + changed.slice(0, 12).map((l) => '  ' + l).join('\n')
    : 'Изменений нет');
  if (log) parts.push('Последние коммиты:\n' + log.split('\n').map((l) => '  ' + l).join('\n'));
  return parts.join('\n\n');
}

// --- диагностика, экспорт и действия --------------------------------------

const PORTAINER = 'https://infra.offlinenet.io';
const PT_ENDPOINT = '3';
const TLS_HOSTS = [
  'nginx.offlinenet.io', 'infra.offlinenet.io', 'status.offlinenet.io',
  'core.offlinenet.io', 'code.offlinenet.io', 'agents.offlinenet.io',
  'beszel.offlinenet.io', 'logs.offlinenet.io', 'stratum.is',
];

function ptHeaders() {
  const pt = fs.readFileSync(PORTAINER_TOKEN_FILE, 'utf8').trim();
  return { 'X-API-Key': pt };
}

async function logsText(name, lines = 30) {
  const n = Math.min(Math.max(Number(lines) || 30, 5), 200);
  const res = await fetch(
    `${PORTAINER}/api/endpoints/${PT_ENDPOINT}/docker/containers/${encodeURIComponent(name)}/logs?stdout=1&stderr=1&tail=${n}`,
    { headers: ptHeaders(), signal: AbortSignal.timeout(12000) },
  );
  if (!res.ok) throw new Error(`контейнер «${name}» не найден или недоступен (HTTP ${res.status})`);
  const text = (await res.text()).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
  return `📜 ${name} · последние ${n} строк\n\n\`\`\`\n${text.slice(-3300)}\n\`\`\``;
}

async function certsText() {
  const tls = require('node:tls');
  const rows = await Promise.all(TLS_HOSTS.map((host) => new Promise((resolve) => {
    const socket = tls.connect({ host, port: 443, servername: host, timeout: 7000 }, () => {
      try {
        const cert = socket.getPeerCertificate();
        const days = Math.floor((new Date(cert.valid_to).getTime() - Date.now()) / 86400000);
        const mark = days >= 14 ? '✅' : days >= 7 ? '⚠️' : '❌';
        resolve(`${mark} ${host} — ${days} дн.`);
      } catch (e) { resolve(`❌ ${host} — ошибка чтения`); }
      socket.end();
    });
    socket.on('error', () => resolve(`❌ ${host} — нет соединения`));
    socket.on('timeout', () => { socket.destroy(); resolve(`❌ ${host} — таймаут`); });
  })));
  return ['🔐 Сертификаты (дней до истечения)', ...rows].join('\n');
}

// Сессии, для которых ещё нет темы в этом чате.
// Архивные сессии не должны получать темы: их снимают с полки осознанно.
async function archivedSessionIds() {
  const api = await getApi();
  let ids = [];
  const ac = new AbortController();
  try {
    await api.stream('workspace/follow', {}, {
      timeoutMs: 5000,
      signal: ac.signal,
      onFrame: (f) => {
        if (f && f.type === 'baseline') {
          ids = (f.value && f.value.archivedSessionIds) || [];
          try { ac.abort(); } catch {}
        }
      },
    });
  } catch (e) { console.error('archive list:', e.message); }
  return new Set(ids);
}

async function unmappedSessions(chatId, limit = 10) {
  const api = await getApi();
  const list = await api.listSessions();
  const bound = new Set();
  for (const [k, v] of Object.entries(state.threads || {})) {
    if (k.startsWith(String(chatId) + ':') && v && v.sessionId) bound.add(v.sessionId);
  }
  const archived = await archivedSessionIds();
  return (list.items || [])
    .filter((s) => !bound.has(s.sessionId) && !archived.has(s.sessionId))
    .map((s) => ({
      sessionId: s.sessionId,
      title: String((s.projections && s.projections.values && s.projections.values.title) || '').trim(),
      cwd: String(s.cwd || (s.projections && s.projections.values && s.projections.values.workingDirectory) || ''),
      running: !!s.running,
    }))
    .filter((s) => s.title)
    .slice(0, limit);
}

// --- авто-синхронизация тем для областей --------------------------------

function autoAreas() { return Array.isArray(state.autoSync) ? state.autoSync : []; }

function areaMatches(cwd, area) {
  if (!cwd || !area) return false;
  if (cwd === area) return true;
  return cwd.startsWith(area.replace(/\/+$/, '') + '/');
}

async function autoSyncOnce({ announce = false } = {}) {
  const areas = autoAreas();
  if (!areas.length || !GROUP_ID) return 0;
  let rows = [];
  try { rows = await unmappedSessions(GROUP_ID, 20); } catch (e) { console.error('autosync:', e.message); return 0; }
  const wanted = rows.filter((r) => areas.some((a) => areaMatches(r.cwd, a)));
  let made = 0;
  for (const r of wanted) {
    const name = topicName(r.cwd, r.title);
    const topic = await tg('createForumTopic', { chat_id: GROUP_ID, name });
    if (!topic.ok || !topic.result) { console.error('autosync topic:', topic.description); continue; }
    const tid = topic.result.message_thread_id;
    state.threads[`${GROUP_ID}:${tid}`] = { sessionId: r.sessionId, title: r.title, topicName: name };
    save();
    await send(GROUP_ID, tid, `🔗 Тема создана автоматически для сессии «${name}».\nЭто тот же разговор, что в вебе.`, false);
    made++;
  }
  if (announce && made === 0) console.log('autosync: новых сессий нет');
  return made;
}

function startAutoSync() {
  setInterval(() => { autoSyncOnce().catch((e) => console.error('autosync:', e.message)); }, 120000);
}

async function searchesText(limit = 10) {
  const res = await fetch(`http://search-mcp:8080/history?format=json&limit=${limit}`, { signal: AbortSignal.timeout(10000) });
  if (!res.ok) throw new Error('история недоступна: HTTP ' + res.status);
  const j = await res.json();
  const items = (j.items || []).slice(0, limit);
  if (!items.length) return '🔎 История поиска пуста — спросите что-нибудь у агента, запрос запишется.';
  const lines = items.map((it) => {
    const when = new Date(it.at).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
    return `• ${when} — ${String(it.query).slice(0, 70)} (${it.count || 0})`;
  });
  return ['🔎 Последние запросы:', ...lines, '', 'Все — на https://searxng.offlinenet.io/history'].join('\n');
}

async function alertsText() {
  const page = await (await fetch('https://status.offlinenet.io/api/status-page/stratum', { signal: AbortSignal.timeout(10000) })).json();
  const names = new Map();
  for (const g of page.publicGroupList || []) for (const m of g.monitorList || []) names.set(String(m.id), m.name);
  const hb = await (await fetch('https://status.offlinenet.io/api/status-page/heartbeat/stratum', { signal: AbortSignal.timeout(10000) })).json();
  const rows = [];
  for (const [id, list] of Object.entries(hb.heartbeatList || {})) {
    const last = list[list.length - 1];
    if (!last) continue;
    if (last.status !== 1) rows.push(`• 🔴 ${names.get(id) || id} — ${last.status === 2 ? 'проверяется' : 'недоступен'}`);
  }
  if (!rows.length) return `✅ Все мониторы в порядке (${names.size}).`;
  return '🔔 Проблемные мониторы:\n' + rows.join('\n');
}

async function queueText(sessionId) {
  if (!sessionId) return 'В этой теме ещё нет сессии.';
  const api = await getApi();
  const st = await api.state(sessionId);
  const lines = [`🧵 ${st.running ? 'агент работает' : 'агент свободен'}`];
  const queue = st.queue || [];
  lines.push(`в очереди: ${queue.length}`);
  for (const item of queue.slice(0, 5)) {
    const text = (item.content || []).filter((c) => c.type === 'text').map((c) => c.text).join(' ');
    lines.push(`• ${String(text).slice(0, 80)} (${item.placement})`);
  }
  if (st.pendingInput && st.pendingInput.length) lines.push('ждёт: ' + st.pendingInput.join(', '));
  return lines.join('\n');
}

async function exportSession(sessionId, title) {
  const api = await getApi();
  const page = await api.events({ address: api.address(sessionId), maxMessages: 300 });
  const records = page.records || [];
  const out = [`# ${title || sessionId}`, '', `Сессия: \`${sessionId}\``, ''];
  for (const r of records) {
    if (r.type !== 'event') continue;
    const ev = r.event || {};
    const text = ((ev.data && (ev.data.message ? ev.data.message.content : ev.data.content)) || [])
      .filter((b) => b && b.type === 'text' && typeof b.text === 'string')
      .map((b) => b.text).join('').trim();
    if (!text || text.startsWith('<system-reminder>')) continue;
    if (ev.type === 'user/message') out.push('## Пользователь', '', text, '');
    else if (ev.type === 'assistant/message') out.push('## Агент', '', text, '');
  }
  const file = `/tmp/export-${String(sessionId).slice(-8)}.md`;
  fs.writeFileSync(file, out.join('\n'));
  return file;
}

async function restartContainer(name) {
  const res = await fetch(
    `${PORTAINER}/api/endpoints/${PT_ENDPOINT}/docker/containers/${encodeURIComponent(name)}/restart?t=10`,
    { method: 'POST', headers: ptHeaders(), signal: AbortSignal.timeout(30000) },
  );
  if (!res.ok && res.status !== 204) throw new Error(`HTTP ${res.status}`);
  return `♻️ Контейнер ${name} перезапущен.`;
}

async function updateStack(name) {
  const headers = ptHeaders();
  const stacks = await (await fetch(`${PORTAINER}/api/stacks`, { headers, signal: AbortSignal.timeout(10000) })).json();
  const st = stacks.find((s) => s.Name === name);
  if (!st) throw new Error(`стек «${name}» не найден`);
  const file = await (await fetch(`${PORTAINER}/api/stacks/${st.Id}/file`, { headers, signal: AbortSignal.timeout(10000) })).json();
  const body = { StackFileContent: file.StackFileContent, Env: st.Env || [], Prune: false, PullImage: true };
  const res = await fetch(`${PORTAINER}/api/stacks/${st.Id}?endpointId=${PT_ENDPOINT}`, {
    method: 'PUT',
    headers: { ...headers, 'content-type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(120000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} ${(await res.text()).slice(0, 120)}`);
  return `📦 Стек ${name} обновлён (образ перечитан).`;
}

function helpText() {
  return [
    '🖥 Stratum agent — тонкий клиент DSH',
    'Тема здесь = сессия в вебе: один и тот же разговор с двух сторон.',
    '',
    '**Проект**',
    '/new <название> — создать тему и сессию',
    '/sessions — все сессии с названиями',
    '/open <id|название> — привязать тему к сессии',
    '/title <название> — переименовать тему и сессию',
    '/area <каталог> — в какой области создать сессию темы',
    '/sync — создать темы для сессий без привязки',
    '/sync auto <каталог> — авто-темы для области (off — выключить)',
    '/files — что изменилось в репозитории',
    '/export — сохранить сессию файлом',
    '/file <путь> — отправить файл',
    '',
    '**Работа с ИИ**',
    '/model — модель и переключение',
    '/usage — токены этой сессии',
    '/goal — цель сессии',
    '/plugins — что установлено в DSH',
    '/queue — что выполняется и что в очереди',
    '/stop — отменить ход',
    '',
    '**Сервер**',
    '/status — сервисы и доступность',
    '/server — нагрузка, диск, контейнеры',
    '/health — CPU, память, диск',
    '/containers — состояние контейнеров',
    '/backup — бэкапы restic',
    '/logs <контейнер> — последние строки логов',
    '/certs — сроки сертификатов',
    '/alerts — проблемные мониторы',
    '/searches [N] — история поиска',
    '/remind <когда> <что> — напоминание (10m, 2h, 18:30)',
    '/reminders · /forget <id> — список и удаление',
    '/restart <контейнер> · /update <стек> — с подтверждением',
    '/deploy — Portainer',
    '',
    '**Яндекс 360**',
    '/mail [N] — письма · /calendar — календарь',
    '/disk — files на Диске · /meetings — Телемост',
    '',
    'Кнопки меню работают как команды. Просто пишите задачу — она уйдёт агенту.',
  ].join('\n');
}

// Меню по группам: в Telegram у команд нет подменю, поэтому группы — кнопками.
const MENU_GROUPS = ['Проект', 'ИИ', 'Сервер', '360', 'Прочее'];

function menuKeyboard() {
  return { inline_keyboard: MENU_GROUPS.map((g) => ([{ text: g, callback_data: 'menu:' + g }])) };
}

function menuGroupText(group) {
  const rows = BOT_COMMANDS
    .map(([cmd, desc]) => ({ cmd, desc }))
    .filter((x) => x.desc.startsWith(group + ' · ') || (group === 'Справка' && x.cmd === 'help'));
  if (!rows.length) return 'Пусто.';
  return group + '\n\n' + rows.map((r) => `/${r.cmd} — ${r.desc.split(' · ')[1] || r.desc}`).join('\n');
}

function helpKeyboard(chatId) {
  const isGroup = String(chatId).startsWith('-');
  const mini = isGroup
    ? { text: '🖥 Mini app', url: MINIAPP }
    : { text: '🖥 Mini app', web_app: { url: MINIAPP } };
  return { inline_keyboard: [
    [{ text: '📊 Статус', callback_data: 'h:status' }, { text: '🖥 Сервер', callback_data: 'h:server' }],
    [{ text: '📈 Токены', callback_data: 'h:usage' }, { text: '🧠 Модель', callback_data: 'h:model' }],
    [{ text: '🧩 Плагины', callback_data: 'h:plugins' }, { text: '🗂 Репозиторий', callback_data: 'h:files' }],
    [{ text: '🔐 Сертификаты', callback_data: 'h:certs' }, { text: '🧵 Очередь', callback_data: 'h:queue' }],
    [{ text: '🗃 Сессии', callback_data: 'h:sessions' }, { text: '💾 Бэкап', callback_data: 'h:backup' }],
    [mini, { text: '⏹ Стоп', callback_data: 'stop' }],
  ] };
}

function human(ms) {
  const s = Math.round(ms / 1000);
  return s < 60 ? `${s} с` : `${Math.floor(s / 60)} мин ${s % 60} с`;
}

async function handleCommand(cmd, arg, chatId, threadId, role = 'owner') {
  const name = String(cmd).replace(/^\//, '');
  if (role !== 'owner' && !VIEWER_COMMANDS.has(name)) {
    return send(chatId, threadId, 'Ваша роль — только чтение: команда недоступна.', true);
  }
  if (cmd === '/help' || cmd === '/start') return sendWith(chatId, threadId, helpText(), helpKeyboard(chatId));
  if (cmd === '/menu') return sendWith(chatId, threadId, '📚 Выберите раздел:', menuKeyboard());
  if (cmd === '/link' || cmd === '/web') {
    // Свежая ссылка с токеном: сначала файл от обёртки, иначе логи контейнера dsh
    // с момента старта. Ссылка даёт вход в веб-интерфейс; отправляем только владельцу.
    let token = '';
    try {
      const fromFile = fs.readFileSync('/root/.dsh/web-token', 'utf8').match(/token=([A-Za-z0-9_-]+)/);
      if (fromFile) token = fromFile[1];
    } catch {}
    if (!token) {
      try {
        const pt = fs.readFileSync(PORTAINER_TOKEN_FILE, 'utf8').trim();
        const base = 'https://infra.offlinenet.io/api/endpoints/3/docker/containers/dsh';
        const inspect = await (await fetch(base + '/json', { headers: { 'X-API-Key': pt }, signal: AbortSignal.timeout(10000) })).json();
        const since = Math.floor(Date.parse(inspect.State.StartedAt) / 1000);
        const logs = (await (await fetch(`${base}/logs?stdout=1&stderr=1&since=${since}&tail=all`, { headers: { 'X-API-Key': pt }, signal: AbortSignal.timeout(15000) })).text()).replace(/\u0000/g, '');
        const m = [...logs.matchAll(/token=([A-Za-z0-9_-]{8,})/g)];
        if (m.length) token = m[m.length - 1][1];
      } catch (e) { console.error('link: токен из логов:', e.message); }
    }
    const url = token ? `${MINIAPP.replace(/\/?$/, '/')}?token=${token}` : MINIAPP;
    const tail = token
      ? '\n\nСсылка с одноразовым токеном входа. Перешлите себе и откройте в браузере.'
      : '\n\nТокен сейчас недоступен — откройте mini app, вход уже должен быть активен.';
    return send(chatId, threadId, `🖥 Веб-интерфейс агента:\n${url}${tail}`, false);
  }
  if (cmd === '/status') return send(chatId, threadId, await statusText(), true);
  if (cmd === '/backup') {
    try { return send(chatId, threadId, await opsRun('backup_status'), true); }
    catch (e) { return send(chatId, threadId, `Не смог получить статус бэкапов: ${e.message}`, true); }
  }
  if (cmd === '/mail') {
    const n = (arg || '5').trim();
    return execute(chatId, threadId, `Покажи последние ${n} писем из входящих через mcp__yandex_mail: отправитель, тема, дата. Кратко, списком.`);
  }
  if (cmd === '/calendar') {
    return execute(chatId, threadId, 'Что в календаре на сегодня и ближайшие три дня? Используй mcp__yandex_calendar. Кратко.');
  }
  if (cmd === '/disk') {
    return execute(chatId, threadId, 'Покажи последние пять файлов на Яндекс Диске через mcp__yandex_disk. Кратко.');
  }
  if (cmd === '/meetings') {
    return execute(chatId, threadId, 'Покажи ближайшие встречи в Телемосте через mcp__yandex_telemost. Если пусто — так и скажи.');
  }
  if (cmd === '/open') {
    const needle = (arg || '').trim();
    if (!needle) return send(chatId, threadId, 'Укажи id или название сессии. Список — /sessions', true);
    let items = [];
    try {
      const api = await getApi();
      const list = await api.listSessions();
      items = list.items || [];
    } catch (e) {
      return send(chatId, threadId, 'Не смог получить список сессий: ' + e.message, true);
    }
    const norm = (v) => String(v || '').toLowerCase();
    const short = (id) => String(id).replace('session-', '');
    const found = items.find((s) => s.sessionId === needle || short(s.sessionId).startsWith(norm(needle)))
      || items.find((s) => norm(s.projections && s.projections.values && s.projections.values.title).includes(norm(needle)));
    if (!found) return send(chatId, threadId, 'Не нашёл такую сессию. Список — /sessions', true);
    const key2 = `${chatId}:${threadId || 0}`;
    const rec = state.threads[key2] || (state.threads[key2] = {});
    rec.sessionId = found.sessionId;
    rec.title = (found.projections && found.projections.values && found.projections.values.title) || rec.title || '';
    save();
    const name = topicName(rec.area || WORKDIR, rec.title || 'сессия');
    rec.topicName = name;
    if (threadId) await tg('editForumTopic', { chat_id: chatId, message_thread_id: threadId, name });
    return send(chatId, threadId,
      `Тема привязана к сессии «${name}».
Теперь бот и веб работают с ней одновременно: ответы видны с обеих сторон.`, true);
  }
  if (cmd === '/sessions') {
    const topics = new Map();
    for (const [k, v] of Object.entries(state.threads)) {
      const [, t] = k.split(':');
      if (v && v.sessionId) topics.set(v.sessionId, t === '0' ? 'General' : `#${t}`);
    }
    const all = allSessions();
    if (!all.length) return send(chatId, threadId, 'Сессий пока нет.', true);
    const rows = all.slice(0, 12).map(s => {
      const short = s.id.replace('session-', '').slice(0, 8);
      const where = topics.get(s.id) ? `тема ${topics.get(s.id)}` : 'без темы в боте';
      const when = new Date(s.mtime).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
      return `• **${s.title || 'без названия'}** (${short}) — ${when}, ${where}`;
    });
    const tail = `\n\nВсего сессий: ${all.length}, показаны последние ${Math.min(12, all.length)}.` +
      `\nMini app: ${MINIAPP}` +
      '\nСессию, открытую в web, из бота продолжить нельзя: DSH не отдаёт занятую сессию второму процессу.';
    return send(chatId, threadId, `Сессии:\n${rows.join('\n')}${tail}`, true);
  }
  if (cmd === '/health') {
    try {
      const res = await opsRun('resources');
      const dock = await opsRun('docker_ps');
      return send(chatId, threadId, res + '\n\n' + dock + '\n\nГрафики: https://beszel.offlinenet.io', true);
    } catch (e) {
      return send(chatId, threadId, `Не смог получить метрики: ${e.message}`, true);
    }
  }
  if (cmd === '/containers') {
    try { return send(chatId, threadId, await opsRun('docker_ps'), true); }
    catch (e) { return send(chatId, threadId, `Не смог получить список контейнеров: ${e.message}`, true); }
  }
  if (cmd === '/deploy') return send(chatId, threadId, 'Portainer: https://infra.offlinenet.io', true);
  if (cmd === '/server') {
    try { return send(chatId, threadId, await serverText(), true); }
    catch (e) { return send(chatId, threadId, 'Не смог собрать состояние: ' + e.message, true); }
  }
  if (cmd === '/usage') {
    const sid = (state.threads[`${chatId}:${threadId || 0}`] || {}).sessionId;
    try { return send(chatId, threadId, await usageText(sid), true); }
    catch (e) { return send(chatId, threadId, 'Не смог получить токены: ' + e.message, true); }
  }
  if (cmd === '/model') {
    const sid = (state.threads[`${chatId}:${threadId || 0}`] || {}).sessionId;
    const spec = (arg || '').trim();
    try {
      if (!spec) return send(chatId, threadId, await modelText(sid), true);
      return send(chatId, threadId, await setModelText(sid, spec), true);
    } catch (e) { return send(chatId, threadId, 'Не смог переключить модель: ' + e.message, true); }
  }
  if (cmd === '/goal') {
    const sid = (state.threads[`${chatId}:${threadId || 0}`] || {}).sessionId;
    try { return send(chatId, threadId, await goalText(sid), true); }
    catch (e) { return send(chatId, threadId, 'Не смог прочитать цель: ' + e.message, true); }
  }
  if (cmd === '/logs') {
    const parts = (arg || '').trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return send(chatId, threadId, 'Формат: /logs <контейнер> [строк]', true);
    try { return send(chatId, threadId, await logsText(parts[0], parts[1]), true); }
    catch (e) { return send(chatId, threadId, 'Не смог прочитать логи: ' + e.message, true); }
  }
  if (cmd === '/alerts') {
    try { return send(chatId, threadId, await alertsText(), true); }
    catch (e) { return send(chatId, threadId, 'Не смог прочитать мониторы: ' + e.message, true); }
  }
  if (cmd === '/remind') {
    const m = /^(\S+)\s+([\s\S]+)$/.exec((arg || '').trim());
    if (!m) return send(chatId, threadId, 'Формат: /remind <когда> <что>\nНапример: /remind 30m проверить бэкап', true);
    const r = addReminder(chatId, threadId, m[1], m[2]);
    return send(chatId, threadId, r.error || r.text, true);
  }
  if (cmd === '/reminders') return send(chatId, threadId, listReminders(chatId), true);
  if (cmd === '/forget') {
    const id = (arg || '').trim();
    state.reminders = (state.reminders || []).filter((r) => r.id !== id);
    save();
    return send(chatId, threadId, id ? `Убрал напоминание ${id}.` : 'Формат: /forget <id>', true);
  }
  if (cmd === '/searches') {
    try { return send(chatId, threadId, await searchesText(Number((arg || '').trim()) || 10), true); }
    catch (e) { return send(chatId, threadId, 'Не смог прочитать историю: ' + e.message, true); }
  }
  if (cmd === '/certs') {
    try { return send(chatId, threadId, await certsText(), true); }
    catch (e) { return send(chatId, threadId, 'Не смог проверить сертификаты: ' + e.message, true); }
  }
  if (cmd === '/queue') {
    const sid = (state.threads[`${chatId}:${threadId || 0}`] || {}).sessionId;
    try { return send(chatId, threadId, await queueText(sid), true); }
    catch (e) { return send(chatId, threadId, 'Не смог получить очередь: ' + e.message, true); }
  }
  if (cmd === '/export') {
    const rec = state.threads[`${chatId}:${threadId || 0}`];
    if (!rec || !rec.sessionId) return send(chatId, threadId, 'В теме нет сессии.', true);
    try {
      const file = await exportSession(rec.sessionId, rec.title);
      await sendFile(chatId, threadId, file);
    } catch (e) { return send(chatId, threadId, 'Не смог экспортировать: ' + e.message, true); }
    return;
  }
  if (cmd === '/restart') {
    const name = (arg || '').trim().slice(0, 40);
    if (!name) return send(chatId, threadId, 'Формат: /restart <контейнер>', true);
    return sendWith(chatId, threadId, `Перезапустить контейнер «${name}»?`, { inline_keyboard: [[
      { text: '♻️ Перезапустить', callback_data: 'act:restart:' + name },
      { text: 'Отмена', callback_data: 'act:cancel' },
    ]] });
  }
  if (cmd === '/update') {
    const name = (arg || '').trim().slice(0, 40);
    if (!name) return send(chatId, threadId, 'Формат: /update <стек>', true);
    return sendWith(chatId, threadId, `Обновить стек «${name}»: перечитать образ и пересоздать контейнеры?`, { inline_keyboard: [[
      { text: '📦 Обновить', callback_data: 'act:update:' + name },
      { text: 'Отмена', callback_data: 'act:cancel' },
    ]] });
  }
  if (cmd === '/plugins') return send(chatId, threadId, pluginsText(), true);
  if (cmd === '/files') return send(chatId, threadId, repoText(), true);
  if (cmd === '/search') {
    const q = (arg || '').trim();
    if (!q) return send(chatId, threadId, 'Формат: /search <запрос>', true);
    try {
      const res = await fetch(`http://search-mcp:8080/mcp`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'search', arguments: { query: q, limit: 5 } } }),
        signal: AbortSignal.timeout(30000),
      });
      const data = await res.json();
      const text = data && data.result && data.result.content && data.result.content[0] && data.result.content[0].text;
      return send(chatId, threadId, text ? `🔎 ${q}\n\n${text}` : 'Пусто.', true);
    } catch (e) { return send(chatId, threadId, 'Поиск недоступен: ' + e.message, true); }
  }
  if (cmd === '/history') {
    const key = `${chatId}:${threadId || 0}`;
    const rec = state.threads[key];
    if (!rec || !rec.sessionId) return send(chatId, threadId, 'В этой теме нет сессии.', true);
    const want = Math.min(Math.max(Number((arg || '').trim()) || 20, 2), 60);
    try {
      const api = await getApi();
      const page = await api.call('session/page', {
        request: { address: { kind: 'session', sessionId: rec.sessionId }, maxMessages: want * 4 },
      });
      const events = (page.records || []).map((r) => r.event).filter(Boolean);
      const msgs = [];
      for (const ev of events) {
        const text = messageText(ev.data);
        if (!text) continue;
        if (ev.type === 'user/message') {
          if (skipMirror(text)) continue;
          msgs.push({ who: '👤', text });
        } else if (ev.type === 'assistant/message') {
          msgs.push({ who: '🤖', text });
        }
      }
      const tail = msgs.slice(-want);
      if (!tail.length) return send(chatId, threadId, 'В этой сессии пока нет сообщений.', true);
      const body = tail.map((m) => `${m.who} ${String(m.text).replace(/\s+/g, ' ').slice(0, 600)}`).join('\n\n');
      return send(chatId, threadId, `🗂 Последние ${tail.length} сообщений:\n\n${body}`, false);
    } catch (e) {
      return send(chatId, threadId, 'Не смог прочитать историю: ' + e.message, true);
    }
  }
  if (cmd === '/retitle') {
    const api = await getApi();
    const list = await api.listSessions();
    const byId = new Map((list.items || []).map((s) => [s.sessionId, s]));
    let changed = 0;
    for (const [k, rec] of Object.entries(state.threads || {})) {
      const tid = Number(String(k).split(':')[1]) || 0;
      if (!tid || !rec.sessionId || String(k).split(':')[0] !== String(chatId)) continue;
      const s = byId.get(rec.sessionId);
      const cwd = (s && s.cwd) || rec.area || WORKDIR;
      const title = (s && s.projections && s.projections.values && s.projections.values.title) || rec.title || 'Сессия';
      const want = topicName(cwd, title);
      const r = await tg('editForumTopic', { chat_id: chatId, message_thread_id: tid, name: want });
      if (r.ok) { changed++; state.threads[k].title = title; state.threads[k].area = cwd; }
      else console.error('retitle:', tid, r.description);
    }
    save();
    return send(chatId, threadId, `🏷 Обновил заголовков: ${changed}`, true);
  }
  if (cmd === '/delete') {
    const key = `${chatId}:${threadId || 0}`;
    const rec = state.threads[key];
    if (!rec || !rec.sessionId) return send(chatId, threadId, 'В этой теме нет сессии.', true);
    return sendWith(chatId, threadId,
      'Удалить сессию этой темы?\nИстория уйдёт в архив, привязка темы снимется.',
      { inline_keyboard: [[{ text: '🗑 Удалить', callback_data: 'del:ask' }, { text: 'Отмена', callback_data: 'del:no' }]] });
  }
  if (cmd === '/role') {
    if (role !== 'owner') return send(chatId, threadId, 'Только владелец.', true);
    const parts = (arg || '').trim().split(/\s+/).filter(Boolean);
    if (parts.length < 2) {
      return send(chatId, threadId, 'Формат: /role <user_id> owner|viewer\nУбрать: /role <user_id> off', true);
    }
    const [uid, what] = parts;
    if (!/^\d+$/.test(uid)) return send(chatId, threadId, 'Нужен числовой Telegram user id (узнать: /id).', true);
    state.roles = state.roles || {};
    if (what === 'off') { delete state.roles[uid]; save(); return send(chatId, threadId, `Убрал роль у ${uid}`, true); }
    if (what !== 'owner' && what !== 'viewer') return send(chatId, threadId, 'Роль: owner или viewer.', true);
    state.roles[uid] = what;
    save();
    return send(chatId, threadId, `Роль ${what} выдана пользователю ${uid}.`, true);
  }
  if (cmd === '/users') {
    if (role !== 'owner') return send(chatId, threadId, 'Только владелец.', true);
    const lines = [];
    for (const [id, r] of USER_ROLES.entries()) lines.push(`• ${id} — ${r} (из настроек)`);
    for (const [id, r] of Object.entries(state.roles || {})) lines.push(`• ${id} — ${r} (выдано в боте)`);
    return send(chatId, threadId, lines.length ? '👥 Доступ к боту:\n' + lines.join('\n') : 'Кроме вас доступа ни у кого нет.', true);
  }
  if (cmd === '/publish') {
    if (role !== 'owner') return send(chatId, threadId, 'Только владелец.', true);
    const withChannel = /channel|канал/i.test(arg || '');
    const task = withChannel
      ? 'Пересобери журнал, выложи на сайт и опубликуй анонс последней записи в канал: cd /srv/stratum/volume/journal && sudo python3 build.py && затем deploy.py с FTP-переменными из /opt/stacks/dsh/secrets/ftp.env, после — publish.py. Отчитайся коротко.'
      : 'Пересобери журнал и выложи на сайт: cd /srv/stratum/volume/journal && sudo python3 build.py && затем deploy.py, взяв FTP_HOST/FTP_USER/FTP_PASS из /opt/stacks/dsh/secrets/ftp.env (не печатай пароль). Отчитайся коротко.';
    return schedule(chatId, threadId, task, { chat: { id: chatId }, message_id: 0 });
  }
  if (cmd === '/cleanup') {
    if (role !== 'owner') return send(chatId, threadId, 'Только владелец.', true);
    const api = await getApi();
    const list = await api.listSessions();
    const live = new Set((list.items || []).map((s) => s.sessionId));
    const dead = Object.entries(state.threads || {}).filter(([k, v]) => k.startsWith(String(chatId) + ':') && v.sessionId && !live.has(v.sessionId));
    if (!dead.length) return send(chatId, threadId, '✅ Осиротевших тем нет.', true);
    let removed = 0;
    for (const [k, v] of dead) {
      const threadId0 = Number(k.split(':')[1]);
      if (threadId0) {
        const r = await tg('deleteForumTopic', { chat_id: chatId, message_thread_id: threadId0 });
        if (!r.ok) console.error('cleanup topic:', r.description);
      }
      delete state.threads[k];
      removed++;
    }
    save();
    return send(chatId, threadId, `🧹 Убрал осиротевших тем: ${removed}`, true);
  }
  if (cmd === '/sync_auto') { return handleCommand('/sync', 'auto ' + (arg || ''), chatId, threadId, role); }
  if (cmd === '/sync' && (arg || '').trim().toLowerCase().startsWith('auto')) {
    const key = `${chatId}:${threadId || 0}`;
    const rest = (arg || '').trim().split(/\s+/).slice(1).join(' ').trim();
    const areas = autoAreas();
    if (!rest) {
      const list = areas.length ? areas.map((a) => '• ' + a).join('\n') : 'выключена';
      return send(chatId, threadId,
        `🔄 Авто-синхронизация тем: ${list}\n\nВключить область: /sync auto /workspace/projects/crypto\nВыключить область: /sync auto off <путь>\nВыключить всё: /sync auto off`,
        true);
    }
    if (rest === 'off' || rest.startsWith('off ')) {
      const target = rest.slice(3).trim();
      if (!target) { state.autoSync = []; save(); return send(chatId, threadId, 'Авто-синхронизация выключена целиком.', true); }
      const abs = target.startsWith('/') ? target : path.resolve(WORKDIR, target);
      state.autoSync = areas.filter((a) => a !== abs);
      save();
      return send(chatId, threadId, `Убрал из наблюдения: ${abs}`, true);
    }
    const abs = rest.startsWith('/') ? rest : path.resolve(WORKDIR, rest);
    if (!abs.startsWith(WORKDIR)) return send(chatId, threadId, 'Область должна быть внутри рабочей папки.', true);
    if (!fs.existsSync(abs) || !fs.statSync(abs).isDirectory()) return send(chatId, threadId, 'Каталог не найден: ' + abs, true);
    if (!areas.includes(abs)) { state.autoSync = [...areas, abs]; save(); }
    const made = await autoSyncOnce().catch(() => 0);
    return send(chatId, threadId,
      `🔄 Наблюдаю область: ${abs}\n${made ? 'Создал тем сейчас: ' + made : 'Новых сессий пока нет — темы появятся сами.'}\nВсего областей: ${autoAreas().length}`,
      true);
  }
  if (cmd === '/sync') {
    let rows = [];
    try { rows = await unmappedSessions(chatId, 8); }
    catch (e) { return send(chatId, threadId, 'Не смог получить сессии: ' + e.message, true); }
    if (!rows.length) return send(chatId, threadId, '✅ Все сессии уже привязаны к темам.', true);
    const list0 = rows.map((r, i) => `${i + 1}. ${r.title.slice(0, 60)}`).join('\n');
    return sendWith(chatId, threadId,
      `Нашёл сессии без темы (${rows.length}):\n\n${list0}\n\nСоздать для них темы в группе?`,
      { inline_keyboard: [[
        { text: '📂 Создать темы', callback_data: 'sync:go' },
        { text: 'Отмена', callback_data: 'sync:cancel' },
      ]] });
  }
  if (cmd === '/area') {
    const key = `${chatId}:${threadId || 0}`;
    const rec = state.threads[key];
    const raw = (arg || '').trim();
    if (!raw) {
      const cur = (rec && rec.area) || WORKDIR;
      return send(chatId, threadId, `📁 Область темы: ${cur}\nПоменять: /area projects/crypto`, true);
    }
    const abs = raw.startsWith('/') ? raw : path.resolve(WORKDIR, raw);
    if (!abs.startsWith(WORKDIR)) return send(chatId, threadId, 'Область должна быть внутри рабочей папки.', true);
    if (!fs.existsSync(abs) || !fs.statSync(abs).isDirectory()) {
      return send(chatId, threadId, 'Каталог не найден: ' + abs, true);
    }
    const rec2 = state.threads[key] || (state.threads[key] = {});
    if (rec2.sessionId) {
      return send(chatId, threadId, 'В теме уже есть сессия — область задаётся до её создания. Создайте новую тему (или /new) и задайте область там.', true);
    }
    rec2.area = abs;
    save();
    return send(chatId, threadId, `📁 Область темы: ${abs}\nТеперь напишите задачу — сессия появится в этой области.`, true);
  }
  if (cmd === '/title') {
    const name = (arg || '').trim().slice(0, 60);
    const key = `${chatId}:${threadId || 0}`;
    const rec = state.threads[key];
    if (!name) return send(chatId, threadId, 'Формат: /title <новое название>', true);
    if (!rec || !rec.sessionId) return send(chatId, threadId, 'В теме ещё нет сессии — напишите задачу.', true);
    try {
      await getApi().then((api) => api.rename(rec.sessionId, name));
    } catch (e) { return send(chatId, threadId, 'Не смог переименовать сессию: ' + e.message, true); }
    rec.title = name; save();
    const full = topicName(rec.area || WORKDIR, name);
    rec.topicName = full;
    if (threadId) await tg('editForumTopic', { chat_id: chatId, message_thread_id: threadId, name: full });
    return send(chatId, threadId, `✏️ Тема и сессия: «${name}»`, true);
  }
  if (cmd === '/new') {
    const name = (arg || '').trim() || `Сессия ${new Date().toLocaleString('ru-RU')}`;
    const r = await tg('createForumTopic', { chat_id: chatId, name: name.slice(0, 128) });
    if (r.ok) await send(chatId, r.result.message_thread_id, 'Тема создана. Пиши задачу — это отдельная сессия агента.', true);
    else await send(chatId, threadId, 'Не смог создать тему. Нужно право «Управление темами» у бота.', true);
    return;
  }
  if (cmd === '/stop') {
    const key = `${chatId}:${threadId || 0}`;
    const apiStop = apiStops.get(key);
    const child = running.get(key);
    if (apiStop) { await apiStop(); await send(chatId, threadId, 'Отменил ход агента.', true); }
    else if (child) { child.kill('SIGTERM'); await send(chatId, threadId, 'Остановил задачу.', true); }
    else await send(chatId, threadId, 'Сейчас ничего не выполняется.', true);
    return;
  }
  if (cmd === '/file') {
    const rel = (arg || '').trim().replace(/^\/+/, '');
    if (!rel) return send(chatId, threadId, 'Укажи путь относительно /workspace, например: /file docs/runbook.md');
    const abs = path.resolve(WORKDIR, rel);
    if (!abs.startsWith(WORKDIR + path.sep)) return send(chatId, threadId, 'Путь вне рабочей папки — нельзя.');
    if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) return send(chatId, threadId, 'Файл не найден.');
    const size = fs.statSync(abs).size;
    if (size > 45 * 1024 * 1024) return send(chatId, threadId, 'Файл слишком большой (лимит Telegram 50 МБ).');
    await sendFile(chatId, threadId, abs);
    return;
  }
  await send(chatId, threadId, 'Не знаю такую команду. /help', true);
}

async function sendFile(chatId, threadId, absPath) {
  try {
    const buf = fs.readFileSync(absPath);
    const form = new FormData();
    form.append('chat_id', String(chatId));
    if (threadId) form.append('message_thread_id', String(threadId));
    form.append('document', new Blob([buf]), path.basename(absPath));
    const res = await fetch(`${API}/sendDocument`, { method: 'POST', body: form });
    const data = await res.json().catch(() => ({ ok: false }));
    if (!data.ok) console.error('sendDocument:', data.description);
  } catch (e) { console.error('sendFile:', e.message); }
}

async function downloadPhoto(fileId, chatId, threadId) {
  const info = await tg('getFile', { file_id: fileId });
  if (!info.ok) return null;
  const url = `https://api.telegram.org/file/bot${TOKEN}/${info.result.file_path}`;
  const res = await fetch(url);
  if (!res.ok) return null;
  const buf = Buffer.from(await res.arrayBuffer());
  const inbox = path.join(WORKDIR, 'inbox');
  fs.mkdirSync(inbox, { recursive: true });
  const name = `${Date.now()}-${path.basename(info.result.file_path)}`;
  const abs = path.join(inbox, name);
  fs.writeFileSync(abs, buf);
  return `/workspace/inbox/${name}`;
}

// Голосовое сообщение → текст через локальный whisper (стек stt).
async function transcribeVoice(fileId) {
  const info = await tg('getFile', { file_id: fileId });
  if (!info.ok || !info.result || !info.result.file_path) throw new Error('не смог получить файл из Telegram');
  const url = `https://api.telegram.org/file/bot${TOKEN}/${info.result.file_path}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error('не смог скачать голосовое: HTTP ' + res.status);
  const buf = Buffer.from(await res.arrayBuffer());
  const form = new FormData();
  form.append('audio_file', new Blob([buf], { type: 'audio/ogg' }), 'voice.ogg');
  const r = await fetch(`${STT_URL}/asr?language=ru&output=json`, {
    method: 'POST', body: form, signal: AbortSignal.timeout(180000),
  });
  if (!r.ok) throw new Error('STT недоступен: HTTP ' + r.status);
  const j = await r.json();
  return String(j.text || '').trim();
}

async function schedule(chatId, threadId, text, msg) {
  const key = `${chatId}:${threadId || 0}`;
  if (running.has(key)) { return send(chatId, threadId, 'Предыдущая задача ещё выполняется. Дождись ответа или /stop.', true); }
  if (active >= MAX_PARALLEL) {
    queue.push({ chatId, threadId, text });
    return send(chatId, threadId, `Сейчас занято ${active} задач(и), поставил в очередь.`, true);
  }
  await execute(chatId, threadId, text);
}

async function execute(chatId, threadId, text) {
  const key = `${chatId}:${threadId || 0}`;
  const started = Date.now();
  active += 1;
  const placeholder = await tg('sendMessage', { chat_id: chatId, message_thread_id: threadId || undefined, text: '⏳ Думаю…' });
  const placeholderId = placeholder.ok ? placeholder.result.message_id : null;

  const known = state.threads[key];
  // Отметка «в работе»: если бот перезапустится, он скажет об этом в тему,
  // а не потеряет сообщение молча.
  state.inflight = state.inflight || {};
  state.inflight[key] = String(text).slice(0, 200);
  save();
  let lastEdit = 0, shown = '';
  const clearInflight = () => { if (state.inflight && state.inflight[key]) { delete state.inflight[key]; save(); } };
  const onProgress = (streamed) => {
    if (!placeholderId) return;
    const now = Date.now();
    if (now - lastEdit < 3000) return;   // не чаще раза в 3 с: лимиты Telegram
    const body = (streamed.trim() + '\n\n✍️ пишу…').slice(0, 4000);
    if (!body || body === shown) return;
    shown = body; lastEdit = now;
    tg('editMessageText', { chat_id: chatId, message_id: placeholderId, text: body, disable_web_page_preview: true });
  };

  const onQuestion = async ({ callId, questions }, sid) => {
    state.pendingQuestion = state.pendingQuestion || {};
    state.pendingQuestion[key] = { sessionId: sid, callId, questions };
    save();
    const q = questions[0] || {};
    const lines = [];
    if (q.header) lines.push('❓ ' + q.header);
    if (q.question) lines.push(q.question);
    if (questions.length > 1) lines.push('(вопросов: ' + questions.length + ' — отвечу по первому, остальные пропущу)');
    const buttons = (q.options || []).slice(0, 8).map((o, idx) => ([{
      text: String(o.label || ('вариант ' + (idx + 1))).slice(0, 60),
      callback_data: 'qa:' + idx,
    }]));
    buttons.push([{ text: '⏭ Пропустить', callback_data: 'qa:skip' }]);
    await tg('sendMessage', {
      chat_id: chatId, message_thread_id: threadId || undefined,
      text: (lines.join('\n\n') || '❓ Вопрос') + '\n\nМожно выбрать кнопкой или ответить текстом.',
      reply_markup: { inline_keyboard: buttons },
      disable_web_page_preview: true,
    });
  };

  let res;
  if (TRANSPORT === 'headless') {
    res = await runAgent(text, known && known.sessionId, key, onProgress);
    if (res.error && /runs under agent|preset/i.test(res.error)) {
      res = await runAgent(text, null, key, onProgress);
      res.error = res.error || 'сессия была от другого профиля — начал новую';
    }
  } else {
    try {
      const onStatus = ({ step, tool }) => {
        if (!placeholderId) return;
        const now = Date.now();
        if (now - lastEdit < 3000) return;
        lastEdit = now;
        const line = `⚙️ ${tool ? tool + ' · ' : ''}шаг ${step || '?'} · ${human(now - started)}`;
        if (line === shown) return;
        shown = line;
        tg('editMessageText', { chat_id: chatId, message_id: placeholderId, text: line, disable_web_page_preview: true });
      };
      res = await runViaApi(text, known && known.sessionId, key, onProgress, onQuestion, onStatus);
    } catch (e) {
      console.error('api: сбой транспорта, откат на headless:', e.message);
      res = await runAgent(text, null, key, onProgress);
      res.error = res.error || 'API недоступен — ответ из отдельной сессии';
    }
  }
  running.delete(key);
  active -= 1;

  const title = sessionTitle(res.sid);
  const rec = state.threads[key] || (state.threads[key] = {});
  if (res.sid) rec.sessionId = res.sid;
  if (title) rec.title = title;

  // Тема в Telegram называется как сессия в DSH: сначала по первой фразе,
  // после первого ответа — по настоящему названию сессии из её журнала.
  if (threadId) {
    const raw = (title || text.split('\n')[0]).trim().replace(/\s+/g, ' ').slice(0, 100);
    const name = raw.length > 3 ? topicName(rec.area || WORKDIR, raw) : rec.topicName;
    if (name && name !== rec.topicName) {
      const rr = await tg('editForumTopic', { chat_id: chatId, message_thread_id: threadId, name });
      if (rr.ok) rec.topicName = name;
    }
  }
  save();

  let answer = (res.text || '').trim();
  if (!answer) answer = res.error ? `Ошибка: ${res.error}` : 'Задача завершена без текстового ответа.';
  answer += `\n\n⏱ ${human(Date.now() - started)}`;

  const parts = chunks(answer);
  let edited = false;
  if (placeholderId) {
    const rich = await tg('editMessageText', {
      chat_id: chatId, message_id: placeholderId, text: mdToHtml(parts[0]),
      parse_mode: 'HTML', disable_web_page_preview: true,
    });
    edited = rich.ok;
    if (!edited) {
      const plain = await tg('editMessageText', { chat_id: chatId, message_id: placeholderId, text: parts[0], disable_web_page_preview: true });
      edited = plain.ok;
    }
  }
  if (!edited) await send(chatId, threadId, parts[0]);
  for (const part of parts.slice(1)) await send(chatId, threadId, part);
  await tg('sendMessage', { chat_id: chatId, message_thread_id: threadId || undefined, text: 'Ещё что-нибудь?', reply_markup: keyboard(chatId) });
  if (state.pendingQuestion && state.pendingQuestion[key]) { delete state.pendingQuestion[key]; save(); }
  clearInflight();

  const next = queue.shift();
  if (next) execute(next.chatId, next.threadId, next.text);
}

/** Ответить на висящий вопрос агента (кнопка или текст). */
async function answerPendingQuestion(key, chatId, threadId, answer) {
  const pending = state.pendingQuestion && state.pendingQuestion[key];
  if (!pending) return false;
  const first = (pending.questions && pending.questions[0]) || {};
  const answers = [{ id: first.id, selected: answer.selected || [] }];
  if (answer.custom) answers[0].custom = answer.custom;
  for (const extra of (pending.questions || []).slice(1)) answers.push({ id: extra.id, selected: [] });
  // Сначала штатный ответ: агент продолжает с того же места, ничего не отменяя.
  let answered = false;
  for (let attempt = 0; attempt < 5 && !answered; attempt++) {
    try {
      const api = await getApi();
      answered = await api.answerQuestion(pending.sessionId, pending.callId, { answers });
    } catch (e) { console.error('native answer:', e.message); break; }
    if (!answered) await new Promise((r) => setTimeout(r, 700));
  }
  if (answered) {
    const what = answer.custom ? answer.custom : (answer.selected && answer.selected.length ? answer.selected.join(', ') : 'пропуск');
    delete state.pendingQuestion[key];
    save();
    await send(chatId, threadId, `✅ Ответ отправлен: ${what}`, false);
    return true;
  }

  const live = apiAnswers.get(key);
  if (live) {
    const text = answer.custom || (answer.selected && answer.selected.length ? answer.selected.join(', ') : 'пропустить');
    delete state.pendingQuestion[key];
    save();
    try {
      await live(text);
      await send(chatId, threadId, `✅ Ответ отправлен: ${text}`, false);
    } catch (e) {
      console.error('answer live:', e.message);
      await send(chatId, threadId, 'Не смог передать ответ: ' + e.message, false);
    }
    return true;
  }
  try {
    const api = await getApi();
    const ok = await api.answerQuestion(pending.sessionId, pending.callId, { answers });
    delete state.pendingQuestion[key];
    save();
    const what = answer.custom ? answer.custom : (answer.selected && answer.selected.length ? answer.selected.join(', ') : 'пропуск');
    await send(chatId, threadId, ok ? `✅ Ответ отправлен: ${what}` : '⚠️ Вопрос уже неактуален.', false);
    return true;
  } catch (e) {
    console.error('answer question:', e.message);
    await send(chatId, threadId, 'Не смог отправить ответ: ' + e.message, false);
    return true;
  }
}

async function handleCallback(cb) {
  const chatId = cb.message.chat.id;
  if (!ALLOWED.includes(String(chatId))) return;
  const cbUser = cb.from && cb.from.id ? String(cb.from.id) : '';
  if (!roleOf(cbUser)) {
    console.error(`отказ: user ${cbUser} нажал кнопку в чате ${chatId}`);
    return;
  }
  const threadId = cb.message.message_thread_id || 0;
  await tg('answerCallbackQuery', { callback_query_id: cb.id });
  if (String(cb.data || '').startsWith('ap:')) {
    const [, verdict, id] = String(cb.data).split(':');
    const pend = pendingApprovals.get(id);
    if (!pend) return send(chatId, threadId, 'Это подтверждение уже неактуально.', false);
    if (verdict === 'allow') pend.resolve('allowed-once', '✅ Разрешено вами в Telegram');
    else pend.resolve('rejected', '⛔ Отклонено вами в Telegram');
    return;
  }
  if (String(cb.data || '').startsWith('menu:')) {
    const g = String(cb.data).slice(5);
    return send(chatId, threadId, menuGroupText(g), false);
  }
  if (String(cb.data || '').startsWith('del:')) {
    const key = `${chatId}:${threadId}`;
    const rec = state.threads[key];
    if (String(cb.data) === 'del:no') {
      try { await tg('editMessageReplyMarkup', { chat_id: chatId, message_id: cb.message.message_id, reply_markup: { inline_keyboard: [] } }); } catch {}
      return send(chatId, threadId, 'Отменил.', true);
    }
    if (String(cb.data) === 'del:ask') {
      if (!rec || !rec.sessionId) return send(chatId, threadId, 'Сессии уже нет.', true);
      return sendWith(chatId, threadId,
        `Точно удалить «${(rec.title || 'сессия').slice(0, 60)}»?\nЭто второе подтверждение — вернуть можно только из архива.`,
        { inline_keyboard: [[{ text: '✅ Да, удалить', callback_data: 'del:yes' }, { text: 'Отмена', callback_data: 'del:no' }]] });
    }
    if (String(cb.data) === 'del:yes') {
      if (!rec || !rec.sessionId) return send(chatId, threadId, 'Сессии уже нет.', true);
      try {
        await getApi().then((api) => api.call('workspace/archiveSession', { request: { sessionId: rec.sessionId, stopActivity: true } }));
      } catch (e) { return send(chatId, threadId, 'Не смог архивировать: ' + e.message, true); }
      delete state.threads[key];
      save();
      return send(chatId, threadId, '🗑 Сессия в архиве, тема отвязана. Вернуть можно из списка «Архив».', true);
    }
    return;
  }
  if (String(cb.data || '').startsWith('sync:')) {
    try { await tg('editMessageReplyMarkup', { chat_id: chatId, message_id: cb.message.message_id, reply_markup: { inline_keyboard: [] } }); } catch {}
    if (String(cb.data) === 'sync:cancel') return send(chatId, threadId, 'Отменил.', true);
    if ((roleOf(cb.from && cb.from.id) || 'owner') !== 'owner') return send(chatId, threadId, 'Только владелец.', true);
    const rows = await unmappedSessions(chatId, 5);
    if (!rows.length) return send(chatId, threadId, 'Нечего создавать.', true);
    let made = 0;
    for (const r of rows) {
      const name = topicName(r.cwd, r.title);
      const topic = await tg('createForumTopic', { chat_id: chatId, name });
      if (!topic.ok || !topic.result) { console.error('sync topic:', topic.description); continue; }
      const tid = topic.result.message_thread_id;
      state.threads[`${chatId}:${tid}`] = { sessionId: r.sessionId, title: r.title, topicName: name };
      save();
      await send(chatId, tid, `🔗 Тема привязана к сессии «${name}».\nЭто тот же разговор, что в вебе — пишите здесь или там.`, false);
      made++;
    }
    return send(chatId, threadId, made ? `📂 Создал тем: ${made}` : 'Не получилось создать темы.', true);
  }
  if (String(cb.data || '').startsWith('vc:')) {
    const vkey = `${chatId}:${threadId}`;
    const draft = state.voiceDraft && state.voiceDraft[vkey];
    const action = String(cb.data).slice(3);
    try { await tg('editMessageReplyMarkup', { chat_id: chatId, message_id: cb.message.message_id, reply_markup: { inline_keyboard: [] } }); } catch {}
    if (action === 'cancel') {
      if (state.voiceDraft) delete state.voiceDraft[vkey];
      save();
      return send(chatId, threadId, 'Отменил.', true);
    }
    if (action === 'again') return send(chatId, threadId, 'Запишите голосовое ещё раз.', true);
    if (!draft) return send(chatId, threadId, 'Черновик уже неактуален — запишите заново.', true);
    if (action === 'send') {
      if (state.voiceDraft) delete state.voiceDraft[vkey];
      save();
      return schedule(chatId, threadId, draft.text, cb.message);
    }
    if (action === 'edit') {
      state.voiceDraft[vkey].editing = true;
      save();
      return send(chatId, threadId, 'Пришлите исправленный текст одним сообщением.', true);
    }
    return;
  }
  if (String(cb.data || '').startsWith('act:')) {
    if ((roleOf(cb.from && cb.from.id) || 'owner') !== 'owner') {
      return send(chatId, threadId, 'Действия доступны только владельцу.', true);
    }
    const [, action, target] = String(cb.data).split(':');
    try {
      await tg('editMessageReplyMarkup', { chat_id: chatId, message_id: cb.message.message_id, reply_markup: { inline_keyboard: [] } });
    } catch {}
    if (action === 'cancel') return send(chatId, threadId, 'Отменил.', true);
    try {
      const out = action === 'restart' ? await restartContainer(target) : await updateStack(target);
      return send(chatId, threadId, out, true);
    } catch (e) {
      return send(chatId, threadId, 'Не получилось: ' + e.message, true);
    }
  }
  if (String(cb.data || '').startsWith('h:')) {
    return handleCommand('/' + String(cb.data).slice(2), '', chatId, threadId, roleOf(cb.from && cb.from.id) || 'owner');
  }
  if (String(cb.data || '').startsWith('qa:')) {
    const key = `${chatId}:${threadId}`;
    const pending = state.pendingQuestion && state.pendingQuestion[key];
    const q = pending && pending.questions && pending.questions[0];
    const val = String(cb.data).slice(3);
    if (!pending || !q) return tg('answerCallbackQuery', { callback_query_id: cb.id, text: 'Вопрос уже неактуален' });
    if (val === 'skip') return answerPendingQuestion(key, chatId, threadId, { selected: [] });
    const idx = Number(val);
    const label = q.options && q.options[idx] && q.options[idx].label;
    return answerPendingQuestion(key, chatId, threadId, { selected: label ? [label] : [] });
  }
  if (cb.data === 'status') return send(chatId, threadId, await statusText(), true);
  if (cb.data === 'logs') return send(chatId, threadId, 'Логи: https://core.offlinenet.io', true);
  if (cb.data === 'stop') {
    const key = `${chatId}:${threadId}`;
    const apiStop = apiStops.get(key);
    const child = running.get(key);
    if (apiStop) { await apiStop(); return send(chatId, threadId, 'Отменил ход агента.', true); }
    if (child) { child.kill('SIGTERM'); return send(chatId, threadId, 'Остановил задачу.', true); }
    return send(chatId, threadId, 'Сейчас ничего не выполняется.', true);
  }
}

async function handleMessage(msg) {
  const chatId = msg.chat.id;
  if (!ALLOWED.includes(String(chatId))) return;
  // /id отвечает до проверки белого списка: человек узнаёт свой id, доступа это не даёт.
  if ((msg.text || '').trim().toLowerCase().startsWith('/id')) {
    const uname = msg.from && msg.from.username ? '@' + msg.from.username : '(без username)';
    return send(chatId, msg.message_thread_id || 0, `Ваш user id: \`${msg.from.id}\` ${uname}\nЧат: \`${chatId}\``, false);
  }
  const userId = msg.from && msg.from.id ? String(msg.from.id) : '';
  if (!roleOf(userId)) {
    console.error(`отказ: user ${userId}${msg.from && msg.from.username ? ' (@' + msg.from.username + ')' : ''} пишет в разрешённый чат ${chatId}`);
    if (chatId > 0) send(chatId, 0, 'Нет доступа.');
    return;
  }
  const threadId = msg.message_thread_id || 0;

  if (msg.voice && msg.voice.file_id) {
    if ((roleOf(msg.from && msg.from.id) || 'owner') !== 'owner') {
      return send(chatId, threadId, 'Ваша роль — только чтение.', true);
    }
    let text = '';
    try { text = await transcribeVoice(msg.voice.file_id); }
    catch (e) { return send(chatId, threadId, 'Не смог распознать голосовое: ' + e.message, true); }
    if (!text) return send(chatId, threadId, '🎙 Не разобрал речь — попробуйте ещё раз или напишите текстом.', true);
    // Черновик: сначала показываем распознанное и ждём подтверждения —
    // распознавание ошибается, а задача уходит агенту надолго.
    state.voiceDraft = state.voiceDraft || {};
    const vkey = `${chatId}:${threadId || 0}`;
    state.voiceDraft[vkey] = { text, at: Date.now() };
    save();
    return sendWith(chatId, threadId,
      `🎙 Распознал:\n\n«${text}»\n\nОтправить агенту или поправить?`,
      { inline_keyboard: [
        [{ text: '✅ Отправить', callback_data: 'vc:send' }, { text: '✏️ Исправить', callback_data: 'vc:edit' }],
        [{ text: '🎙 Перезаписать', callback_data: 'vc:again' }, { text: '❌ Отмена', callback_data: 'vc:cancel' }],
      ] });
  }

  if (msg.photo && msg.photo.length) {
    const best = msg.photo[msg.photo.length - 1];
    const saved = await downloadPhoto(best.file_id, chatId, threadId);
    if (!saved) return send(chatId, threadId, 'Не смог скачать изображение.', true);
    const caption = (msg.caption || '').trim();
    return schedule(chatId, threadId, `${caption}\n\n[Изображение сохранено: ${saved}]`.trim(), msg);
  }

  const text = (msg.text || msg.caption || '').trim();
  if (!text) return;

  const role = roleOf(msg.from && msg.from.id) || 'owner';
  if (text.startsWith('/')) {
    const [cmd, ...rest] = text.split(/\s+/);
    return handleCommand(cmd.toLowerCase().split('@')[0], rest.join(' '), chatId, threadId, role);
  }
  if (role !== 'owner') {
    return send(chatId, threadId, 'Ваша роль — только чтение: задачи агенту недоступны.', true);
  }
  // Правка распознанного голосового: следующий текст — это исправленная версия.
  const vkeyEdit = `${chatId}:${threadId || 0}`;
  const draft = state.voiceDraft && state.voiceDraft[vkeyEdit];
  if (draft && draft.editing) {
    delete state.voiceDraft[vkeyEdit];
    save();
    await send(chatId, threadId, `🎙 Принял правку: «${text.slice(0, 300)}»`, false);
    return schedule(chatId, threadId, text, msg);
  }
  // Если агент ждёт ответа на свой вопрос — текст считается ответом, а не новой задачей.
  const pendingKey = `${chatId}:${threadId || 0}`;
  if (state.pendingQuestion && state.pendingQuestion[pendingKey]) {
    await answerPendingQuestion(pendingKey, chatId, threadId, { selected: [], custom: text });
    return;
  }
  return schedule(chatId, threadId, text, msg);
}

async function ensureAlertsTopic() {
  if (state.alertsThread) return state.alertsThread;
  if (!GROUP_ID) return null;
  const r = await tg('createForumTopic', { chat_id: GROUP_ID, name: 'Алерты' });
  if (r.ok) {
    state.alertsThread = r.result.message_thread_id;
    save();
    await tg('sendMessage', { chat_id: GROUP_ID, message_thread_id: state.alertsThread,
      text: 'Сюда падают алерты мониторинга.' });
    return state.alertsThread;
  }
  console.error('alerts topic:', r.description);
  return null;
}

async function postAlert(text) {
  const threadId = await ensureAlertsTopic();
  if (!threadId) return;
  await send(GROUP_ID, threadId, '🔔 ' + String(text).trim());
}

// Подтверждения DSH, пересланные плагином в бот.
const pendingApprovals = new Map(); // id -> { resolve, timer, chatId, threadId, msgId }

async function askApprovalViaTelegram(reqBody) {
  const { sessionId, toolName, reason } = reqBody || {};
  let entry = null;
  for (const [key, rec] of Object.entries(state.threads || {})) {
    if (rec && rec.sessionId === sessionId) { entry = key; break; }
  }
  if (!entry) return 'unavailable';
  const [chatId, threadId] = String(entry).split(':').map(Number);
  if (!chatId) return 'unavailable';
  const id = Math.random().toString(36).slice(2, 10);
  const text = [
    '🔐 Агент просит разрешение',
    toolName ? 'Инструмент: ' + toolName : '',
    reason ? 'Причина: ' + String(reason).slice(0, 500) : '',
    '',
    'Разрешить это действие?',
  ].filter(Boolean).join('\n');
  const sent = await tg('sendMessage', {
    chat_id: chatId,
    message_thread_id: threadId || undefined,
    text,
    reply_markup: { inline_keyboard: [[
      { text: '✅ Разрешить', callback_data: 'ap:allow:' + id },
      { text: '⛔ Отклонить', callback_data: 'ap:deny:' + id },
    ]] },
    disable_web_page_preview: true,
  });
  const msgId = sent.ok && sent.result ? sent.result.message_id : null;
  return await new Promise((resolve) => {
    const timer = setTimeout(() => {
      pendingApprovals.delete(id);
      tg('editMessageText', { chat_id: chatId, message_id: msgId, text: text + '\n\n⏳ Время вышло — передал решение в веб.' }).catch(() => {});
      resolve('unavailable');
    }, 15 * 60 * 1000);
    pendingApprovals.set(id, { resolve: (outcome, label) => {
      clearTimeout(timer);
      pendingApprovals.delete(id);
      tg('editMessageText', { chat_id: chatId, message_id: msgId, text: text + '\n\n' + label }).catch(() => {});
      resolve(outcome);
    }, chatId, threadId, msgId });
  });
}

function startAlertServer() {
  const server = http.createServer((req, res) => {
    if (req.method === 'GET' && req.url.startsWith('/health')) {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({
        ok: true,
        transport: TRANSPORT,
        apiBase: (typeof apiBaseCache !== 'undefined' && apiBaseCache && apiBaseCache.base) || null,
        uptimeSec: Math.round(process.uptime()),
        active,
        parallelLimit: MAX_PARALLEL,
      }));
      return;
    }
    if (req.method === 'POST' && req.url.startsWith('/approval')) {
      let body = '';
      req.on('data', (c) => { body += c; });
      req.on('end', async () => {
        let payload = {};
        try { payload = JSON.parse(body); } catch {}
        let outcome = 'unavailable';
        console.log("approval-request:", payload.sessionId && payload.sessionId.slice(0, 16), payload.toolName);
        try { outcome = await askApprovalViaTelegram(payload); }
        catch (e) { console.error('approval:', e.message); }
        res.writeHead(200, { 'content-type': 'application/json' });
        console.log("approval-outcome:", outcome);
        res.end(JSON.stringify({ outcome }));
      });
      return;
    }
    if (req.method !== 'POST' || !req.url.startsWith('/alert')) { res.writeHead(404); return res.end(); }
    if (ALERT_TOKEN && req.headers['x-alert-token'] !== ALERT_TOKEN) { res.writeHead(403); return res.end(); }
    let body = '';
    req.on('data', c => { body += c; });
    req.on('end', async () => {
      let text = body;
      try { const j = JSON.parse(body); text = j.msg || j.message || j.body || JSON.stringify(j); } catch {}
      try { await postAlert(text); } catch (e) { console.error('postAlert:', e.message); }
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end('{"ok":true}');
    });
  });
  server.listen(8098, '0.0.0.0', () => console.log('alerts endpoint on :8098'));
}

async function poll() {
  while (true) {
    try {
      const r = await tg('getUpdates', { offset: state.offset, timeout: 30, allowed_updates: ['message', 'callback_query'] });
      if (r.ok) {
        for (const u of r.result) {
          state.offset = u.update_id + 1;
          if (u.callback_query) { handleCallback(u.callback_query).catch(e => console.error('cb:', e.message)); continue; }
          const msg = u.message;
          if (!msg || (msg.from && msg.from.is_bot)) continue;
          handleMessage(msg).catch(e => console.error('handle:', e.message));
        }
        if (r.result.length) save();
      }
    } catch (e) { console.error('poll:', e.message); await new Promise(r => setTimeout(r, 3000)); }
  }
}

const BOT_COMMANDS = [
  ['help', 'Справка по боту: разделы и кнопки'],
  ['menu', 'Меню команд по разделам'],
  ['new', 'Проект · создать тему и сессию'],
  ['sessions', 'Проект · все сессии с названиями'],
  ['open', 'Проект · привязать тему к сессии'],
  ['title', 'Проект · переименовать тему и сессию'],
  ['retitle', 'Проект · подписать темы рабочей областью'],
  ['history', 'Проект · подгрузить историю чата в тему'],
  ['area', 'Проект · область для новой сессии'],
  ['sync', 'Проект · темы для сессий без привязки'],
  ['sync_auto', 'Проект · авто-темы для области'],
  ['delete', 'Проект · удалить сессию темы'],
  ['cleanup', 'Проект · убрать темы без сессий'],
  ['publish', 'Проект · выложить журнал на сайт'],
  ['role', 'Прочее · выдать роль (owner/viewer)'],
  ['users', 'Прочее · кто имеет доступ'],
  ['id', 'Прочее · ваш telegram id для доступа'],
  ['files', 'Проект · что изменилось в репозитории'],
  ['file', 'Проект · отправить файл'],
  ['export', 'Проект · сохранить сессию файлом'],
  ['model', 'ИИ · модель и переключение'],
  ['usage', 'ИИ · токены этой сессии'],
  ['goal', 'ИИ · цель сессии'],
  ['plugins', 'ИИ · плагины DSH'],
  ['search', 'ИИ · быстрый поиск в интернете'],
  ['searches', 'ИИ · история поиска'],
  ['stop', 'ИИ · отменить текущий ход'],
  ['status', 'Сервер · сервисы и доступность'],
  ['server', 'Сервер · нагрузка, диск, контейнеры'],
  ['health', 'Сервер · CPU, память, диск'],
  ['containers', 'Сервер · контейнеры'],
  ['certs', 'Сервер · сроки сертификатов'],
  ['alerts', 'Сервер · проблемные мониторы'],
  ['logs', 'Сервер · логи контейнера'],
  ['queue', 'Сервер · очередь задач'],
  ['backup', 'Сервер · статус бэкапов'],
  ['restart', 'Сервер · перезапуск контейнера'],
  ['update', 'Сервер · обновить стек'],
  ['deploy', 'Сервер · Portainer'],
  ['mail', '360 · последние письма'],
  ['calendar', '360 · календарь'],
  ['disk', '360 · файлы на Диске'],
  ['meetings', '360 · встречи'],
  ['remind', 'Прочее · напоминание (/remind 30m текст)'],
  ['reminders', 'Прочее · список напоминаний'],
  ['link', 'Прочее · ссылка входа в веб'],
];

async function setBotCommands() {
  try {
    await tg('setMyCommands', { commands: BOT_COMMANDS.map(([command, description]) => ({ command, description })) });
    await tg('setMyShortDescription', { short_description: 'Агент DSH: сервер, код, Яндекс 360 — прямо из Telegram' });
    await tg('setMyDescription', {
      description: 'Тонкий клиент DSH. Тема в группе = сессия агента в вебе. Команды и кнопки — /help.',
    });
    console.log('bot: меню команд установлено (', BOT_COMMANDS.length, 'шт )');
  } catch (e) {
    console.error('bot: не смог установить меню:', e.message);
  }
}

console.log('tgbridge: started, allowed:', ALLOWED.join(','), 'users:', ALLOWED_USERS.join(','), 'parallel:', MAX_PARALLEL, 'transport:', TRANSPORT);
// Если предыдущий процесс упал посреди задачи — сказать об этом в тему.
(async () => {
  const inflight = state.inflight || {};
  for (const [key, text] of Object.entries(inflight)) {
    const [chatId, threadId] = key.split(':');
    try {
      await send(Number(chatId), Number(threadId) || 0,
        `⚠️ Бот перезапускался во время задачи «${String(text).slice(0, 120)}». Если ответа не было — повторите.`, false);
    } catch (e) { console.error('inflight notice:', e.message); }
  }
  if (Object.keys(inflight).length) { state.inflight = {}; save(); }
})();

// Любая необработанная ошибка логируется и не убивает бота:
// один сбой потока не должен останавливать все темы.
process.on('unhandledRejection', (err) => {
  console.error('unhandledRejection:', err && err.stack ? err.stack.split('\n')[0] : err);
});
process.on('uncaughtException', (err) => {
  console.error('uncaughtException:', err && err.message ? err.message : err);
});

// BRIDGE_NO_START=1 — не поднимать поллер (для тестов транспорта).
setBotCommands();
startReminderLoop();
startAutoSync();
startWatchers();

if (process.env.BRIDGE_NO_START === '1') {
  module.exports = { execute, handleMessage, handleCallback, handleCommand, state, runViaApi, runAgent, apiStops, answerPendingQuestion, transcribeVoice };
} else {
  startAlertServer();
  poll();
}
