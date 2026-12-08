/**
 * @file src/features/tags-api.js
 * @role HTTP API тегов для web/PWA и портала: реестр, индекс, аудит, запись
 *       ручных тегов и read-only экспорт для страницы портала; токен, CORS, лимит.
 * @exports createTagsApi, handle, originsAllowed, tokenOk, RATE_LIMIT, EXPORT_TOPICS
 * @uses config, store, bindings, tags, tag-index, tag-audit, roles, lib/text
 * @invariants Живёт в процессе :8098 (рядом с /health и /notify). Без Bearer-токена —
 *             401 — кроме `GET /tags/export` (read-only, только изнутри proxy_net);
 *             чужие Origin не получают CORS; больше 30 запросов в минуту с IP — 429.
 *             API не отдаёт секреты и пути вне /workspace; тексты сообщений — только
 *             видимые (без скрытых reasoning-блоков), полный текст живёт в сессии.
 */
'use strict';
const crypto = require('crypto');
const { version } = require('../../package.json');

const RATE_LIMIT = 30;
const RATE_WINDOW_MS = 60 * 1000;
const BODY_LIMIT = 64 * 1024;
const EVENTS_LIMIT = 200;
const TOPICS_PAGE = 50;
const MAX_PAGE = 200;
// Экспорт для портала: тяжёлое не отдаём — страница читает один ответ целиком.
const EXPORT_TOPICS = 400;
const EXPORT_MESSAGES = 200;
const EXPORT_EVENTS = 50;

function readJson(req, limit = BODY_LIMIT) {
  return new Promise((resolve, reject) => {
    let body = '';
    let tooBig = false;
    req.on('data', (chunk) => {
      if (tooBig) return;
      body += chunk;
      if (body.length > limit) {
        tooBig = true;
        body = '';
        if (typeof req.destroy === 'function') req.destroy();
      }
    });
    req.on('end', () => {
      if (tooBig) return reject(new Error('тело запроса больше ' + limit + ' байт'));
      try { resolve(body ? JSON.parse(body) : {}); } catch (error) { reject(error); }
    });
    req.on('error', reject);
  });
}

/** Сравнение токена постоянным временем; длина токена секретом не является. */
function tokenOk(header, token) {
  const m = /^Bearer\s+(.+)$/i.exec(String(header || ''));
  if (!m || !token) return false;
  const given = Buffer.from(m[1]);
  const want = Buffer.from(String(token));
  if (given.length !== want.length) return false;
  try { return crypto.timingSafeEqual(given, want); } catch { return false; }
}

/** Origin пускаем только свой: страницы портала и веба, localhost — для тестов. */
function originsAllowed(origin, list) {
  const value = String(origin || '');
  if (!value) return false;
  if ((list || []).includes(value)) return true;
  return /^https?:\/\/(localhost|127\.0\.0\.1)(:\d{1,5})?$/.test(value);
}

function clip(text, max = 160) {
  const clean = String(text == null ? '' : text).replace(/\s+/g, ' ').trim();
  return clean.length > max ? clean.slice(0, max - 1) + '…' : clean;
}

function statusBucket(rec) {
  return ['active', 'pending'].includes(rec && rec.status) && !(rec && rec.topicClosed) ? 'active' : 'archive';
}

/**
 * Собрать API с инжектированными зависимостями (тесты без сети и без Telegram).
 * @param {{config?:object, store?:object, bindings?:object, tags?:object,
 *          index?:object, audit?:object, readJournal?:Function, log?:object, now?:Function}} [options]
 */
/**
 * Журнал сессии для авто-тегов событий: по умолчанию — живой DSH-клиент.
 * Тесты инжектируют свой (или `null`, если журнал не нужен).
 */
async function defaultJournal(sessionId) {
  if (!sessionId) return [];
  const { getApi } = require('../dsh/client');
  const api = await getApi();
  const page = await api.call('session/page', {
    request: { address: api.address(sessionId), maxMessages: 100 },
  });
  return ((page && page.records) || []).map((record) => record && record.event).filter(Boolean);
}

function createTagsApi(options = {}) {
  const config = options.config || require('../config');
  const store = options.store || require('../store');
  const bindings = options.bindings || require('./bindings');
  const tags = options.tags || require('./tags');
  const index = options.index || require('./tag-index');
  const audit = options.audit || require('./tag-audit');
  const log = options.log || console;
  const now = options.now || (() => Date.now());
  const readJournal = options.readJournal === undefined ? defaultJournal : options.readJournal;
  const token = String(config.TAGS_API_TOKEN || '');
  const origins = config.TAGS_CORS_ORIGINS || [];
  const rateLimit = Number(config.TAGS_RATE_LIMIT) || RATE_LIMIT;
  const hits = new Map();

  function allowedChats() {
    return new Set((config.ALLOWED || []).map(String));
  }

  function topics() {
    const allowed = allowedChats();
    return bindings.list().filter((rec) => !allowed.size || allowed.has(String(rec.chatId)));
  }

  function sourceOf(rec) {
    try { return index.lastSource(rec.chatId, rec.threadId); } catch { return ''; }
  }

  function autoFor(rec, events) {
    return tags.autoTagsFor(rec, { lastSource: sourceOf(rec), events });
  }

  function topicView(rec, events) {
    return {
      chatId: rec.chatId,
      threadId: Number(rec.threadId) || 0,
      title: String(rec.title || rec.topicName || ''),
      area: String(rec.area || ''),
      status: statusBucket(rec),
      tags: tags.manualTags(rec),
      auto: autoFor(rec, events),
    };
  }

  function parseChatId(value) {
    const n = Number(value);
    return Number.isInteger(n) && n !== 0 ? n : 0;
  }

  function parseThreadId(value) {
    const n = Number(value === undefined ? 0 : value);
    return Number.isInteger(n) && n >= 0 ? n : -1;
  }

  function checkRate(ip) {
    const key = String(ip || 'local');
    const cutoff = now() - RATE_WINDOW_MS;
    const list = (hits.get(key) || []).filter((at) => at > cutoff);
    if (list.length >= rateLimit) {
      hits.set(key, list);
      return false;
    }
    list.push(now());
    hits.set(key, list);
    if (hits.size > 500) {
      for (const [k, v] of hits) if (!v.some((at) => at > cutoff)) hits.delete(k);
    }
    return true;
  }

  function corsHeaders(origin) {
    return originsAllowed(origin, origins)
      ? {
        'Access-Control-Allow-Origin': origin,
        'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Authorization, Content-Type',
        'Access-Control-Max-Age': '600',
        Vary: 'Origin',
      }
      : { Vary: 'Origin' };
  }

  function send(res, status, body, origin, extra = {}) {
    res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', ...corsHeaders(origin), ...extra });
    res.end(JSON.stringify(body));
  }

  function clientIp(req) {
    // За Nginx Proxy Manager все запросы идут с адреса прокси: реальный клиент —
    // первый адрес X-Forwarded-For, иначе лимит был бы один на всех.
    const forwarded = String((req.headers && req.headers['x-forwarded-for']) || '').split(',')[0].trim();
    if (forwarded) return forwarded;
    return (req.socket && req.socket.remoteAddress) || 'local';
  }

  function journalOf(sessionId) {
    if (!readJournal) return Promise.resolve([]);
    return Promise.resolve(readJournal(sessionId)).catch((e) => {
      log.error('tags-api: журнал недоступен:', e.message);
      return [];
    });
  }

  function registryBody() {
    const recs = topics();
    const counts = tags.tagCounts(recs);
    const registry = (store.state && store.state.tagRegistry) || {};
    const auto = tags.autoCounts(recs, sourceOf);
    return {
      ok: true,
      version,
      tags: Object.entries(counts)
        .sort((a, b) => (b[1] - a[1]) || a[0].localeCompare(b[0], 'ru'))
        .map(([tag, count]) => ({
          tag,
          count,
          auto: false,
          createdAt: (registry[tag] && registry[tag].createdAt) || 0,
        })),
      auto: {
        status: { 'актив': auto['актив'], 'архив': auto['архив'] },
        areas: auto.areas,
        sources: auto.sources,
      },
      totals: {
        topics: recs.length,
        manual: tags.allManualTags(recs).length,
        registered: Object.keys(registry).length,
      },
    };
  }

  async function indexBody(url) {
    const recs = topics();
    const tagQuery = String(url.searchParams.get('tag') || '').toLowerCase().replace(/^#/, '');
    const areaQuery = String(url.searchParams.get('area') || '').toLowerCase();
    const statusQuery = String(url.searchParams.get('status') || '').toLowerCase();
    const sessionQuery = String(url.searchParams.get('sessionId') || '');
    const pageSize = Math.min(Math.max(Number(url.searchParams.get('pageSize')) || TOPICS_PAGE, 1), MAX_PAGE);
    const page = Math.max(Number(url.searchParams.get('page')) || 1, 1);

    // Журнал нужен и фильтру по тегу события: читаем один раз на сессию за запрос.
    const journalBySession = new Map();
    const journalFor = (sessionId) => {
      if (!sessionId) return Promise.resolve([]);
      if (!journalBySession.has(sessionId)) journalBySession.set(sessionId, journalOf(sessionId));
      return journalBySession.get(sessionId);
    };

    let pool = recs;
    if (sessionQuery) pool = pool.filter((rec) => rec.sessionId === sessionQuery);
    if (areaQuery) pool = pool.filter((rec) => tags.areaTagOf(rec) === areaQuery);
    if (statusQuery) pool = pool.filter((rec) => statusBucket(rec) === statusQuery);
    if (tagQuery) {
      const matched = [];
      for (const rec of pool) {
        if (tags.manualTags(rec).includes(tagQuery)) { matched.push(rec); continue; }
        // События журнала читаем только для явной сессии: иначе это сеть на каждую тему.
        const events = sessionQuery ? await journalFor(rec.sessionId) : [];
        if (autoFor(rec, events).some((item) => item.tag === tagQuery)) matched.push(rec);
      }
      pool = matched;
    }
    pool = pool.slice().sort((a, b) => String(a.title || '').localeCompare(String(b.title || ''), 'ru'));
    const total = pool.length;
    const pages = Math.max(1, Math.ceil(total / pageSize));
    const safePage = Math.min(page, pages);
    const items = [];
    for (const rec of pool.slice((safePage - 1) * pageSize, safePage * pageSize)) {
      const events = sessionQuery ? await journalFor(rec.sessionId) : [];
      items.push(topicView(rec, events));
    }

    let messages = { items: [], total: 0, page: 1, pages: 1, pageSize };
    let timeline = [];
    if (tagQuery || sessionQuery) {
      messages = index.list({
        tag: tagQuery, sessionId: sessionQuery,
        page: Number(url.searchParams.get('messagePage')) || 1,
        pageSize: Math.min(pageSize, 100),
      });
      messages.items = messages.items.map((entry) => ({
        ...entry,
        url: messageUrl(entry),
      }));
    }
    if (sessionQuery && readJournal) {
      timeline = timelineOf(await journalFor(sessionQuery));
    }
    return { ok: true, topics: items, messages, timeline, total, page: safePage, pages, pageSize };
  }

  async function eventsBody(url) {
    const limit = Math.min(Number(url.searchParams.get('limit')) || EVENTS_LIMIT, EVENTS_LIMIT);
    const allowed = allowedChats();
    // Чужие чаты не отдаём и в аудите: событие без чата (0) — про сессию, его можно.
    const events = audit.list({
      tag: url.searchParams.get('tag') || '',
      sessionId: url.searchParams.get('sessionId') || '',
      action: url.searchParams.get('action') || '',
      limit: EVENTS_LIMIT,
    }).filter((event) => !event.chatId || !allowed.size || allowed.has(String(event.chatId)));
    return { ok: true, events: events.slice(0, limit) };
  }

  /**
   * Read-only снимок для страницы портала `/tags.html` (T-210).
   * Без токена, но и без секретов: только темы ALLOWED_CHATS, сниппеты
   * индекса (не полные тексты), аудит и счётчики. Тяжёлых полей нет.
   */
  function exportBody() {
    const recs = topics();
    const counts = tags.tagCounts(recs);
    const registry = (store.state && store.state.tagRegistry) || {};
    const auto = tags.autoCounts(recs, sourceOf);
    const byKey = new Map(recs.map((rec) => [`${Number(rec.chatId)}:${Number(rec.threadId) || 0}`, rec]));
    const allowed = allowedChats();
    // Один проход по индексу на весь экспорт: без этого `autoTagsFor` перечитывал
    // бы индекс на каждую тему (до 400 × 2000 записей на каждый запрос раз в минуту).
    const lastSourceByKey = typeof index.lastSources === 'function' ? index.lastSources() : new Map();

    const topicItems = recs.slice()
      .sort((a, b) => String(a.title || '').localeCompare(String(b.title || ''), 'ru'))
      .slice(0, EXPORT_TOPICS)
      .map((rec) => ({
        chatId: Number(rec.chatId),
        threadId: Number(rec.threadId) || 0,
        title: String(rec.title || rec.topicName || ''),
        area: tags.areaTagOf(rec),
        status: statusBucket(rec),
        sessionId: String(rec.sessionId || ''),
        tags: tags.manualTags(rec),
        auto: tags.autoTagsFor(rec, {
          lastSource: lastSourceByKey.get(`${Number(rec.chatId)}:${Number(rec.threadId) || 0}`) || '',
          events: [],
        }).map((item) => item.tag),
        boundAt: Number(rec.boundAt) || 0,
        checkedAt: Number(rec.checkedAt) || 0,
        topicUrl: topicUrlOf(rec),
        sessionUrl: sessionUrlOf(rec.sessionId),
      }));

    // Чужие чаты не отдаём и в сообщениях: индекс общий, а фильтр — по ALLOWED_CHATS.
    const messages = index.list({ pageSize: EXPORT_MESSAGES }).items
      .filter((entry) => !allowed.size || allowed.has(String(entry.chatId)))
      .map((entry) => {
      const rec = byKey.get(`${Number(entry.chatId)}:${Number(entry.threadId) || 0}`);
      return {
        tag: entry.tag,
        chatId: Number(entry.chatId),
        threadId: Number(entry.threadId) || 0,
        messageId: entry.messageId,
        sessionId: String(entry.sessionId || ''),
        ts: Number(entry.ts) || 0,
        snippet: String(entry.snippet || ''),
        source: entry.source,
        topicTitle: rec ? String(rec.title || rec.topicName || '') : '',
        url: messageUrl(entry),
      };
    });

    const events = audit.list({ limit: EXPORT_EVENTS })
      .filter((event) => !event.chatId || !allowed.size || allowed.has(String(event.chatId)))
      .slice(0, EXPORT_EVENTS);

    return {
      ok: true,
      version,
      updatedAt: now(),
      totals: {
        topics: recs.length,
        manual: tags.allManualTags(recs).length,
        registered: Object.keys(registry).length,
        messages: index.size(),
        events: audit.size(),
      },
      tags: Object.entries(counts)
        .sort((a, b) => (b[1] - a[1]) || a[0].localeCompare(b[0], 'ru'))
        .map(([tag, count]) => ({ tag, count, createdAt: (registry[tag] && registry[tag].createdAt) || 0 })),
      auto: {
        status: { 'актив': auto['актив'], 'архив': auto['архив'] },
        areas: auto.areas,
        sources: auto.sources,
      },
      topics: topicItems,
      messages,
      events,
      caps: { index: index.CAP, events: audit.CAP, topics: EXPORT_TOPICS, messages: EXPORT_MESSAGES },
    };
  }

  /** Ссылка на тему t.me/c; null — у чата нет числовой ссылки (личка). */
  function topicUrlOf(rec) {
    try { return require('./topics-index').topicUrl(rec.chatId, rec.threadId) || ''; } catch { return ''; }
  }

  /** Ссылка на сессию в вебе: тот же адрес строит бот и портал. */
  function sessionUrlOf(sessionId) {
    if (!sessionId) return '';
    try { return require('../lib/deeplink').sessionUrl(sessionId); } catch { return ''; }
  }

  function healthBody() {
    const recs = topics();
    return {
      ok: true,
      version,
      tags: { registered: Object.keys((store.state && store.state.tagRegistry) || {}).length, manual: tags.allManualTags(recs).length },
      index: { size: index.size(), cap: index.CAP },
      events: { size: audit.size(), cap: audit.CAP },
      api: { rateLimit, cors: origins.slice() },
    };
  }

  /**
   * POST /tags: {action:'add'|'remove', tag, chatId, threadId, by?}.
   * Токен — доступ владельца; если передан `by` другого пользователя, проверяем
   * его роль и grant на эту тему (viewer без права — 403).
   */
  async function writeBody(req) {
    let payload;
    try { payload = await readJson(req); } catch (error) {
      return { status: 400, body: { ok: false, error: 'bad-json', message: error.message } };
    }
    const action = String((payload && payload.action) || '').toLowerCase();
    if (action !== 'add' && action !== 'remove') {
      return { status: 400, body: { ok: false, error: 'bad-action', message: 'action: add или remove' } };
    }
    const chatId = parseChatId(payload.chatId);
    const threadId = parseThreadId(payload.threadId);
    if (!chatId || threadId < 0) {
      return { status: 400, body: { ok: false, error: 'bad-target', message: 'chatId и threadId обязательны' } };
    }
    // Чужие чаты не трогаем и на запись: тема должна быть из ALLOWED_CHATS.
    const allowedByChat = allowedChats();
    if (allowedByChat.size && !allowedByChat.has(String(chatId))) {
      return { status: 404, body: { ok: false, error: 'not-topic', message: 'Тема не найдена' } };
    }
    const rec = bindings.get(chatId, threadId);
    if (!rec) {
      return { status: 404, body: { ok: false, error: 'not-topic', message: 'Тема не найдена' } };
    }
    const by = String(payload.by || '');
    if (by) {
      let role = null;
      try { role = require('../roles').roleOf(by); } catch { role = null; }
      const allowed = role === 'owner'
        || (action === 'add' ? tags.canTag(chatId, threadId, by) : tags.canUntag(chatId, threadId, by));
      if (!allowed) {
        return { status: 403, body: { ok: false, error: 'forbidden', message: 'Нет права ставить теги в этой теме' } };
      }
    }
    if (action === 'add') {
      const result = tags.addTags(chatId, threadId, [payload.tag], { by, source: 'api', reason: 'api' });
      if (!result.ok && result.error === 'not-topic') {
        return { status: 404, body: { ok: false, error: 'not-topic', message: result.message } };
      }
      if (!result.ok && result.errors && result.errors.length) {
        return { status: 400, body: { ok: false, error: result.errors[0].error, message: result.message } };
      }
      return { status: 200, body: { ok: true, action, tag: result.added[0] || '', tags: result.tags, message: result.message } };
    }
    const result = tags.removeTag(chatId, threadId, payload.tag, { by, source: 'api', reason: 'api' });
    if (!result.ok) {
      return { status: result.error === 'not-topic' ? 404 : 400, body: { ok: false, error: result.error, message: result.message } };
    }
    return { status: 200, body: { ok: true, action, tag: String(payload.tag || ''), removed: result.removed, tags: result.tags, message: result.message } };
  }

  function messageUrl(entry) {
    // Ссылка имеет смысл только для числового id: у веб-сообщений id строковый.
    if (!/^\d+$/.test(String(entry.messageId))) return '';
    try {
      const base = require('./topics-index').topicUrl(entry.chatId, entry.threadId);
      return base ? `${base}/${entry.messageId}` : '';
    } catch { return ''; }
  }

  function timelineOf(events) {
    const visible = ['user/message', 'assistant/message', 'tool/call', 'approval/asked'];
    return (Array.isArray(events) ? events : [])
      .filter((ev) => ev && visible.includes(ev.type))
      .slice(-100)
      .map((ev) => {
        const data = ev.data || {};
        let snippet = '';
        if (ev.type === 'tool/call') snippet = String(data.name || '');
        else if (ev.type === 'approval/asked') snippet = String(data.reason || data.toolName || '');
        else {
          try { snippet = require('../lib/text').messageText(data); } catch { snippet = ''; }
        }
        return { seq: Number(ev.seq) || 0, at: Number(ev.time) || 0, type: ev.type, name: String(data.name || ''), snippet: clip(snippet) };
      });
  }

  /**
   * Обработать запрос с путём `/tags…`. Вызывается из routeRequest :8098
   * до остальных маршрутов.
   */
  async function handle(req, res) {
    const origin = String((req.headers && req.headers.origin) || '');
    if (req.method === 'OPTIONS') {
      res.writeHead(204, corsHeaders(origin));
      res.end();
      return;
    }
    if (!checkRate(clientIp(req))) {
      send(res, 429, { ok: false, error: 'rate-limit', message: 'Слишком много запросов' }, origin);
      return;
    }
    let url;
    try { url = new URL(String(req.url || '/tags'), 'http://localhost'); } catch {
      send(res, 400, { ok: false, error: 'bad-url' }, origin);
      return;
    }
    const route = url.pathname.replace(/\/+$/, '') || '/tags';
    // `/tags/export` — read-only JSON для страницы портала. Он сознательно без
    // Bearer: страница ходит на свой origin (core.offlinenet.io), а nginx портала
    // — внутрь proxy_net; токен в браузер не попадает. Порт :8098 наружу не
    // опубликован, поэтому маршрут виден только изнутри сети.
    if (route !== '/tags/export' && !tokenOk(req.headers && req.headers.authorization, token)) {
      send(res, 401, { ok: false, error: 'unauthorized', message: 'Нужен Bearer-токен' }, origin);
      return;
    }
    try {
      if (req.method === 'GET' && route === '/tags/export') {
        // Экспорт всегда свежий: страница портала обновляется раз в минуту.
        return send(res, 200, exportBody(), origin, { 'Cache-Control': 'no-store, max-age=0' });
      }
      if (req.method === 'GET' && route === '/tags') return send(res, 200, registryBody(), origin);
      if (req.method === 'GET' && route === '/tags/health') return send(res, 200, healthBody(), origin);
      if (req.method === 'GET' && route === '/tags/index') return send(res, 200, await indexBody(url), origin);
      if (req.method === 'GET' && route === '/tags/events') return send(res, 200, await eventsBody(url), origin);
      if (req.method === 'POST' && route === '/tags') {
        const result = await writeBody(req);
        return send(res, result.status, result.body, origin);
      }
      if (route === '/tags/export') {
        // Только чтение: любая другая метода на экспорте — 405, а не молчание.
        return send(res, 405, { ok: false, error: 'method-not-allowed', message: 'Только GET' }, origin, { allow: 'GET' });
      }
      return send(res, 404, { ok: false, error: 'not-found' }, origin);
    } catch (e) {
      log.error('tags-api:', e.message);
      return send(res, 500, { ok: false, error: 'internal' }, origin);
    }
  }

  return { handle, registryBody, indexBody, eventsBody, healthBody, writeBody, exportBody, checkRate, corsHeaders, tokenOk };
}

let defaultApi = null;

/** Точка входа для `routeRequest`: один экземпляр на процесс. */
function handle(req, res) {
  if (!defaultApi) defaultApi = createTagsApi();
  return defaultApi.handle(req, res);
}

module.exports = { createTagsApi, handle, originsAllowed, tokenOk, RATE_LIMIT };
