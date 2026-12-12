#!/usr/bin/env node
/**
 * @file infra/plane/hook/hook.js
 * @role Приёмник вебхуков Plane CE: проверка подписи и короткое сообщение в тему Telegram.
 * @exports — (служба, слушает PORT)
 * @invariants Секреты читаются из файлов, в лог и ответы не попадают; ответ Plane — 2xx сразу,
 *   отправка в Telegram — после ответа (Plane отключает вебхук после 5 неудачных доставок).
 *
 * Что делает:
 *   GET  /health → счётчики и последнее событие
 *   POST /plane  → вебхук Plane; 401 при неверной подписи, 200 при принятом событии
 *
 * Настройка — файлы:
 *   /app/notify.json          { planeUrl, workspaceSlug, chat, thread, quietEvents? }
 *   /run/secrets/hook.env     WEBHOOK_SECRET=…  (секрет вебхука из карточки Plane)
 *   /run/secrets/tgbridge.env BOT_TOKEN=…       (токен бота, только чтение)
 *
 * Подпись Plane: HMAC-SHA256(secret_key, json.dumps(payload)) — Python-строка с
 * пробелами после разделителей и \uXXXX вместо не-ASCII, а в теле уходит компактный
 * JSON. Поэтому проверяем несколько вариантов канонизации (см. candidates()).
 */
import { createServer } from 'node:http';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const PORT = Number(process.env.PORT || 8080);
const CONFIG_FILE = process.env.CONFIG_FILE || '/app/notify.json';
const HOOK_SECRET_FILE = process.env.HOOK_SECRET_FILE || '/run/secrets/hook.env';
const BRIDGE_ENV_FILE = process.env.BRIDGE_ENV_FILE || '/run/secrets/tgbridge.env';
const DEDUPE_TTL_MS = 10 * 60 * 1000;
const DEDUPE_MAX = 500;
const TEXT_LIMIT = 3500;

const counters = { received: 0, accepted: 0, rejected: 0, delivered: 0, failed: 0, skipped: 0 };
let lastEvent = null;

function log(...parts) {
  console.log(new Date().toISOString(), ...parts);
}

function readEnvFile(path) {
  try {
    const out = {};
    for (const line of readFileSync(path, 'utf8').split('\n')) {
      const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
      if (m) out[m[1]] = m[2].trim().replace(/^["']|["']$/g, '');
    }
    return out;
  } catch (e) {
    log('config:', path, 'не читается:', e.code || e.message);
    return {};
  }
}

function readJson(path) {
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch (e) {
    log('config:', path, 'не читается:', e.code || e.message);
    return {};
  }
}

const config = readJson(CONFIG_FILE);
const hookEnv = readEnvFile(HOOK_SECRET_FILE);
const bridgeEnv = readEnvFile(BRIDGE_ENV_FILE);
const SECRET = hookEnv.WEBHOOK_SECRET || process.env.WEBHOOK_SECRET || '';
// Токен приёмника алертов Kuma: без него /kuma отвечает 503, чтобы адрес не стал открытой точкой входа.
const KUMA_TOKEN = hookEnv.KUMA_TOKEN || process.env.KUMA_TOKEN || '';
const BOT_TOKEN = bridgeEnv.BOT_TOKEN || process.env.BOT_TOKEN || '';
const CHAT = String(config.chat || '');
const THREAD = config.thread === undefined ? '' : String(config.thread);
// Карта «проект → чат и тема» (решение 12.12 §13.2): один приёмник, разные области.
// Ключ — UUID проекта из события Plane или его короткий идентификатор (SES).
const ROUTES = Array.isArray(config.routes) ? config.routes.filter((r) => r && (r.chat || r.thread !== undefined)) : [];
const PLANE_URL = String(config.planeUrl || '').replace(/\/+$/, '');
const WORKSPACE = String(config.workspaceSlug || '');

log('hook: старт', JSON.stringify({
  port: PORT,
  secret: SECRET ? 'yes' : 'NO',
  botToken: BOT_TOKEN ? 'yes' : 'NO',
  chat: CHAT ? 'yes' : 'NO',
  thread: THREAD || '0',
  planeUrl: PLANE_URL || 'NO',
  workspace: WORKSPACE || 'NO',
}));

/* ---------- подпись ---------- */

/** Python json.dumps: ensure_ascii=True, separators=(', ', ': '). */
function pyDumps(value) {
  const str = (s) => JSON.stringify(s).replace(/[\u007f-\uffff]/g, (c) =>
    '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));
  const walk = (v) => {
    if (v === null || v === undefined) return 'null';
    if (typeof v === 'boolean') return v ? 'true' : 'false';
    if (typeof v === 'number') return Number.isFinite(v) ? String(v) : 'null';
    if (typeof v === 'string') return str(v);
    if (Array.isArray(v)) return '[' + v.map(walk).join(', ') + ']';
    const keys = Object.keys(v);
    return '{' + keys.map((k) => str(k) + ': ' + walk(v[k])).join(', ') + '}';
  };
  return walk(value);
}

/** Все правдоподобные строки, по которым Plane мог посчитать HMAC. */

function candidates(rawBody) {
  const out = [{ name: 'raw', text: rawBody }];
  let parsed = null;
  try {
    parsed = JSON.parse(rawBody);
  } catch {
    return out;
  }
  out.push({ name: 'compact', text: JSON.stringify(parsed) });
  out.push({ name: 'py', text: pyDumps(parsed) });
  // Старые сборки Plane подписывали json.dumps(..., sort_keys=True): ключи по алфавиту.
  const sortDeep = (v) => {
    if (Array.isArray(v)) return v.map(sortDeep);
    if (v && typeof v === 'object') {
      const out2 = {};
      for (const k of Object.keys(v).sort()) out2[k] = sortDeep(v[k]);
      return out2;
    }
    return v;
  };
  out.push({ name: 'py+sorted', text: pyDumps(sortDeep(parsed)) });
  // sort_order и estimate_point в модели Plane — float: Python печатает `65535.0`,
  // а в JSON-теле приходит `65535`. Проверяем и такой вариант.
  for (const key of ['sort_order', 'estimate_point']) {
    const value = parsed && parsed.data && parsed.data[key];
    if (!Number.isInteger(value)) continue;
    const text = pyDumps(parsed).replace(
      new RegExp(`("${key}": )${value}([,}])`),
      `$1${value}.0$2`,
    );
    out.push({ name: `py+${key}:float`, text });
  }
  return out;
}

function verifySignature(rawBody, header, secret) {
  if (!secret || !header) return { ok: false, variant: null };
  const want = String(header).trim().toLowerCase();
  for (const { name, text } of candidates(rawBody)) {
    const digest = createHmac('sha256', secret).update(text, 'utf8').digest('hex');
    const a = Buffer.from(digest, 'utf8');
    const b = Buffer.from(want, 'utf8');
    if (a.length === b.length && timingSafeEqual(a, b)) return { ok: true, variant: name };
  }
  return { ok: false, variant: null };
}

/* ---------- текст сообщения ---------- */

const STATE_EMOJI = {
  backlog: '📥',
  unstarted: '⬜️',
  started: '🔄',
  completed: '✅',
  cancelled: '🚫',
};

const FIELD_LABEL = {
  state_id: 'статус',
  assignees: 'исполнитель',
  assignee_ids: 'исполнитель',
  target_date: 'срок',
  start_date: 'начало',
  priority: 'приоритет',
  name: 'название',
  description_stripped: 'описание',
  label_ids: 'метки',
  cycle_id: 'цикл',
  module_ids: 'модуль',
};

function cut(text, limit) {
  const s = String(text || '').replace(/\s+/g, ' ').trim();
  return s.length > limit ? s.slice(0, limit - 1) + '…' : s;
}

function issueLink(data) {
  if (!PLANE_URL || !data) return '';
  const project = data.project || data.project_id;
  if (!project || !data.id) return '';
  return `${PLANE_URL}/${WORKSPACE}/projects/${project}/issues/${data.id}`;
}

function issueTitle(data) {
  const seq = data && (data.sequence_id || data.sequence);
  const name = cut((data && data.name) || 'без названия', 120);
  return seq ? `#${seq} ${name}` : name;
}

function formatIssueEvent(payload) {
  const data = payload.data || {};
  const activity = payload.activity || {};
  const title = issueTitle(data);
  const link = issueLink(data);
  const stateName = (data.state && data.state.name) || '';
  const stateGroup = (data.state && data.state.group) || '';
  const emoji = STATE_EMOJI[stateGroup] || '•';
  const tail = link ? `\n${link}` : '';

  if (payload.action === 'created') {
    return `➕ Plane: ${title}${stateName ? ` · ${stateName}` : ''}${tail}`;
  }
  if (payload.action === 'deleted') {
    return `🗑 Plane: ${title} — удалена`;
  }
  // Plane шлёт имя поля сериализатора: у статуса это `state`, у исполнителей — `assignees`.
  // Без нормализации смена статуса молча уходила в «нет текста для темы» (проверено 09.12).
  const rawField = activity.field;
  const field = rawField === 'state' ? 'state_id' : rawField;
  if (field === 'state_id') {
    return `${emoji} Plane: ${title} → ${stateName || 'статус изменён'}${tail}`;
  }
  if (field && FIELD_LABEL[field]) {
    const to = activity.new_value;
    const pretty = to && typeof to === 'object'
      ? (Array.isArray(to) && to[0] && to[0].display_name) || (to.display_name || '')
      : to;
    return `✏️ Plane: ${title} — ${FIELD_LABEL[field]}${pretty ? `: ${cut(pretty, 80)}` : ''}${tail}`;
  }
  return null; // прочие правки не шумим в тему
}

/** HTML из Plane → читаемый текст: убираем теги и раскодируем частые сущности. */
function htmlToText(html) {
  return String(html)
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<\/(p|li|div|h[1-6])>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#0?39;|&apos;|&#x27;/gi, "'")
    .replace(/&amp;/gi, '&');
}

function formatCommentEvent(payload) {
  const data = payload.data || {};
  const activity = payload.activity || {};
  const actor = (activity.actor && (activity.actor.display_name || activity.actor.email))
    || (data.actor && (data.actor.display_name || data.actor.email))
    || 'кто-то';
  // `comment_stripped` в вебхуке нет: у сериализатора комментария он исключён,
  // поэтому текст берём из HTML и раскодируем сущности сами.
  const body = data.comment_stripped || data.comment_html || '';
  const workitem = data.issue || data.work_item || data.issue_id || '';
  const link = workitem && PLANE_URL && WORKSPACE
    ? `${PLANE_URL}/${WORKSPACE}/projects/${data.project || ''}/issues/${workitem}`
    : '';
  const text = `💬 Plane · ${actor}: ${cut(htmlToText(body), 500)}`;
  return `${text}${link ? `\n${link}` : ''}`;
}

function composeMessage(payload) {
  const event = String(payload.event || '');
  if (event === 'issue' || event === 'work_item') return formatIssueEvent(payload);
  if (event === 'issue_comment' || event === 'work_item_comment') return formatCommentEvent(payload);
  return null; // проекты/циклы/модули — не в тему
}

/**
 * Алерт Kuma → одна строка в тему.
 *
 * Kuma шлёт `heartbeat` либо объектом (JSON-канал), либо строкой (старый формат),
 * поэтому статус берём из обоих вариантов, а текст — из `msg` (он уже человеческий).
 */
function composeKumaMessage(payload) {
  const monitor = payload.monitor || {};
  let heartbeat = payload.heartbeat;
  if (typeof heartbeat === 'string') {
    try { heartbeat = JSON.parse(heartbeat); } catch { heartbeat = null; }
  }
  const status = heartbeat && Number(heartbeat.status);
  const emoji = status === 1 ? '✅' : status === 0 ? '🚨' : '🔔';
  const word = status === 1 ? 'поднялся' : status === 0 ? 'упал' : 'событие';
  const name = monitor.name || payload.title || 'монитор';
  const msg = cut(String(payload.msg || '').replace(/[*_`]/g, ''), 300);
  const link = monitor.url ? `\n${monitor.url}` : '';
  return `${emoji} Kuma · ${name}: ${word}${msg ? `\n${msg}` : ''}${link}`;
}

/* ---------- Telegram ---------- */

const seen = new Map();

function dedupeKey(payload) {
  const data = payload.data || {};
  const activity = payload.activity || {};
  const who = (activity.actor && (activity.actor.id || activity.actor.email)) || '';
  return [
    payload.event, payload.action,
    data.id || data.issue || '',
    data.updated_at || data.comment_stripped || '',
    activity.field || '', who,
  ].join(':');
}

function isDuplicate(key) {
  const now = Date.now();
  for (const [k, ts] of seen) if (now - ts > DEDUPE_TTL_MS) seen.delete(k);
  if (seen.has(key)) return true;
  seen.set(key, now);
  while (seen.size > DEDUPE_MAX) seen.delete(seen.keys().next().value);
  return false;
}

/**
 * Куда слать событие задачи: по проекту из карты, иначе — тема по умолчанию.
 * Чистая функция (карта приходит аргументом) — проверяется тестами.
 * @param {{project?: string, routes?: Array<object>, chat?: string, thread?: string}} input
 * @returns {{chat: string, thread: string, area: string}}
 */
function resolveTarget({ project = '', routes = ROUTES, chat = CHAT, thread = THREAD } = {}) {
  const key = String(project || '');
  const route = key
    ? routes.find((r) => String(r.projectId || '') === key || String(r.project || '') === key)
    : null;
  if (!route) return { chat: String(chat || ''), thread: String(thread || ''), area: 'default' };
  return {
    chat: String(route.chat || chat || ''),
    thread: route.thread === undefined ? String(thread || '') : String(route.thread),
    area: String(route.area || route.project || 'route'),
  };
}

async function telegramSend(text, target = { chat: CHAT, thread: THREAD, area: 'default' }, attempt = 1) {
  const CHAT_ID = String(target.chat || '');
  const THREAD_ID = String(target.thread === undefined ? '' : target.thread);
  if (!BOT_TOKEN || !CHAT_ID) throw new Error('нет BOT_TOKEN или chat в настройке');
  // Без темы не отправляем: иначе вебхуки падают в General и шумят в общий чат.
  if (!THREAD_ID) throw new Error('в notify.json не заполнен thread — тема не выбрана');
  const body = {
    chat_id: CHAT_ID,
    text: text.slice(0, TEXT_LIMIT),
    disable_web_page_preview: true,
  };
  if (THREAD_ID) body.message_thread_id = Number(THREAD_ID);
  const res = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15000),
  });
  const json = await res.json().catch(() => ({}));
  if (json && json.ok) return json.result;
  const retryAfter = json && json.parameters && json.parameters.retry_after;
  if (res.status === 429 && attempt < 3 && retryAfter) {
    await new Promise((r) => setTimeout(r, Math.min(Number(retryAfter), 30) * 1000));
    return telegramSend(text, target, attempt + 1);
  }
  throw new Error((json && json.description) || `HTTP ${res.status}`);
}

async function deliver(text, key, target = { chat: CHAT, thread: THREAD, area: 'default' }) {
  if (isDuplicate(key)) {
    counters.skipped += 1;
    log('dupe', key);
    return;
  }
  try {
    const result = await telegramSend(text, target);
    counters.delivered += 1;
    log('sent', key, '· area', target.area, '· message', result && result.message_id);
  } catch (e) {
    counters.failed += 1;
    seen.delete(key);
    log('telegram: ошибка —', e.message);
  }
}

/* ---------- HTTP ---------- */

function readBody(req, limit = 256 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let tooBig = false;
    req.on('data', (chunk) => {
      if (tooBig) return;
      size += chunk.length;
      if (size > limit) {
        tooBig = true;
        resolve(null);
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => { if (!tooBig) resolve(Buffer.concat(chunks).toString('utf8')); });
    req.on('error', reject);
  });
}

function json(res, code, payload) {
  res.writeHead(code, { 'content-type': 'application/json' });
  res.end(JSON.stringify(payload));
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url || '/', 'http://hook');

  if (req.method === 'GET' && url.pathname === '/health') {
    json(res, 200, { ok: true, counters, lastEvent, config: {
      secret: Boolean(SECRET), bot: Boolean(BOT_TOKEN), chat: Boolean(CHAT), thread: THREAD || '0',
      routes: ROUTES.length,
    } });
    return;
  }

  // Алерты Kuma: отдельный адрес с токеном из hook.env (Kuma шлёт сюда через proxy_net).
  if (url.pathname === '/kuma') {
    if (req.method !== 'POST') {
      json(res, 405, { ok: false, error: 'only POST' });
      return;
    }
    if (!KUMA_TOKEN) {
      json(res, 503, { ok: false, error: 'KUMA_TOKEN не настроен' });
      return;
    }
    if (String(req.headers['x-kuma-token'] || '') !== KUMA_TOKEN) {
      counters.rejected += 1;
      json(res, 401, { ok: false, error: 'bad token' });
      return;
    }
    const kumaRaw = await readBody(req);
    let kumaPayload = null;
    try { kumaPayload = kumaRaw ? JSON.parse(kumaRaw) : null; } catch { kumaPayload = null; }
    if (!kumaPayload) {
      counters.rejected += 1;
      json(res, 400, { ok: false, error: 'bad json' });
      return;
    }
    counters.received += 1;
    counters.accepted += 1;
    lastEvent = { at: new Date().toISOString(), event: 'kuma', action: 'alert', sig: 'token' };
    json(res, 200, { ok: true });
    const text = composeKumaMessage(kumaPayload);
    const key = `kuma:${(kumaPayload.monitor || {}).id || '?'}:${(kumaPayload.heartbeat || {}).time || ''}:${text.length}`;
    void deliver(text, key);
    return;
  }

  if (url.pathname !== '/plane') {
    json(res, 404, { ok: false, error: 'not found' });
    return;
  }
  if (req.method !== 'POST') {
    json(res, 405, { ok: false, error: 'only POST' });
    return;
  }

  const raw = await readBody(req);
  if (raw === null) {
    json(res, 413, { ok: false, error: 'body too large' });
    return;
  }
  counters.received += 1;

  const check = verifySignature(raw, req.headers['x-plane-signature'], SECRET);
  if (!check.ok) {
    counters.rejected += 1;
    log('rejected: подпись не совпала · event', req.headers['x-plane-event'] || '?',
      '· bytes', raw.length);
    json(res, 401, { ok: false, error: 'bad signature' });
    return;
  }

  let payload = null;
  try { payload = JSON.parse(raw); } catch { payload = null; }
  if (!payload) {
    counters.rejected += 1;
    json(res, 400, { ok: false, error: 'bad json' });
    return;
  }

  counters.accepted += 1;
  lastEvent = { at: new Date().toISOString(), event: payload.event, action: payload.action, sig: check.variant };
  // Отвечаем сразу: Plane ждёт 2xx и отключает вебхук после 5 неудач.
  json(res, 200, { ok: true });

  const text = composeMessage(payload);
  if (!text) {
    log('skip', payload.event, payload.action, '· нет текста для темы');
    return;
  }
  const data = payload.data || {};
  const target = resolveTarget({ project: data.project || data.project_id || '' });
  void deliver(text, dedupeKey(payload), target);
});

/** Запуск службы — только когда файл исполняют, а не импортируют в тесте. */
function startServer() {
  server.listen(PORT, () => log('hook: слушаю', PORT));
  for (const signal of ['SIGTERM', 'SIGINT']) {
    process.on(signal, () => {
      log('hook: остановка', signal);
      server.close(() => process.exit(0));
      setTimeout(() => process.exit(0), 3000);
    });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) startServer();

export { pyDumps, candidates, verifySignature, composeMessage, composeKumaMessage, dedupeKey, resolveTarget, startServer, server };
