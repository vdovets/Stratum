/**
 * @file src/lib/research.js
 * @role Research inbox: ссылка → заметка. Публичный текст статьи или субтитры
 *   YouTube, экстрактивная выжимка с таймкодами/абзацами, честный отказ, если
 *   публичного текста нет. Хранилище v0 — JSON в projects/crypto/data/research.
 * @exports validateUrl, sourceTypeOf, youtubeId, fetchArticle, fetchYouTube,
 *   summarize, buildNote, saveNote, processInbox
 * @uses fs, path, crypto, WORKDIR
 * @invariants Сеть — только по явно переданному fetchImpl; приватные адреса и
 *   share-ссылки Perplexity не читаются; raw_text — только наших загрузок,
 *   срок 12 месяцев; summary_source всегда 'stratum'.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { WORKDIR } = require('../config');

const LIMITS = {
  bytes: 512 * 1024,          // тело ответа
  text: 120000,               // символов raw_text в заметке
  summary: 1500,              // символов выжимки
  title: 200,
  author: 120,
  sentences: 40,              // сколько предложений рассматриваем
  segments: 400,              // сколько субтитровых отрезков рассматриваем
  lines: 6,                   // пунктов выжимки
};

const RETENTION_MS = 365 * 24 * 60 * 60 * 1000; // 12 месяцев

const STOP = new Set(('и в во не что он на я с со как а то все она так его но да ты к у же вы за бы по только '
  + 'ее мне было вот от меня еще нет о из ему теперь когда даже ну вдруг ли если уже или ни быть был него до вас '
  + 'нибудь опять уж вам ведь там потом себя ничего ей может они тут где есть надо ней для мы тебя их чем была сам '
  + 'чтоб без будто чего раз тоже себе под будет ж тогда кто этот того потому этого какой совсем ним здесь этом один '
  + 'почти мой тем чтобы нее сейчас были куда зачем всех никогда можно при наконец два об другой хоть после над '
  + 'больше тот через эти нас про всего них какая много разве три эту моя впрочем хорошо свою этой перед иногда лучше '
  + 'чуть том нельзя такой им более всегда конечно всю между the a an and or of to in is are was were be been being '
  + 'for on with as at by from that this it its his her their our your not no but if then than so such can could may '
  + 'might will would should have has had do does did just about into over after before more most other some any').split(/\s+/));

const PRIVATE_HOST = /^(localhost|127\.\d+\.\d+\.\d+|0\.0\.0\.0|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|169\.254\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+|\[?::1\]?|\[?fc[0-9a-f]{2}:.*|\[?fe80:.*)$/i;

function clean(text) {
  return String(text == null ? '' : text)
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function decodeEntities(html) {
  return String(html == null ? '' : html)
    .replace(/&#(\d+);/g, (_, n) => { try { return String.fromCodePoint(Number(n)); } catch { return ''; } })
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => { try { return String.fromCodePoint(parseInt(n, 16)); } catch { return ''; } })
    .replace(/&nbsp;/gi, ' ')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&amp;/gi, '&');
}

/** Проверить URL для чтения: только http(s), без логина в URL, не приватный хост. */
function validateUrl(raw) {
  const input = clean(raw);
  if (!input) return { ok: false, reason: 'Пустая ссылка. Формат: /inbox https://…' };
  let text = input;
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(text)) text = 'https://' + text;
  let url;
  try { url = new URL(text); } catch { return { ok: false, reason: 'Это не похоже на ссылку.' }; }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    return { ok: false, reason: 'Читаю только http(s)-ссылки.' };
  }
  if (url.username || url.password) return { ok: false, reason: 'Ссылка с логином в адресе — не читаю.' };
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (PRIVATE_HOST.test(host) || /\.(local|internal|localhost)$/i.test(host) || /^\d+\.\d+\.\d+\.\d+$/.test(host)) {
    return { ok: false, reason: 'Внутренние адреса не читаю — только публичный интернет.' };
  }
  if (/perplexity\.ai$/i.test(host) || /(^|\.)perplexity\.ai$/i.test(host)) {
    if (/^\/(s|share|search|threads?)\b/i.test(url.pathname)) {
      return { ok: false, reason: 'Share-ссылки Perplexity с сервера не читаются (Cloudflare 403). Пришли текст или экспорт файлом.' };
    }
  }
  return { ok: true, url: url.toString(), host: url.hostname };
}

/** Тип источника по ссылке. */
function sourceTypeOf(url) {
  let host = '';
  let pathname = '';
  try { const u = new URL(url); host = u.hostname.toLowerCase(); pathname = u.pathname; }
  catch { return 'article'; }
  if (/(^|\.)youtube\.com$|(^|\.)youtu\.be$|(^|\.)youtube-nocookie\.com$/.test(host)) {
    return /^\/watch|^\/shorts\/|^\/live\/|^\/embed\//.test(pathname) || /youtu\.be$/.test(host) ? 'youtube' : 'article';
  }
  return 'article';
}

function youtubeId(url) {
  try {
    const u = new URL(url);
    if (/youtu\.be$/i.test(u.hostname)) return u.pathname.replace(/^\//, '').slice(0, 11) || null;
    if (u.searchParams.get('v')) return u.searchParams.get('v').slice(0, 11);
    const m = u.pathname.match(/\/(shorts|live|embed)\/([A-Za-z0-9_-]{6,})/);
    return m ? m[2].slice(0, 11) : null;
  } catch { return null; }
}

/** HTML → текст: без script/style/шаблонов, с сохранением границ блоков. */
function htmlToText(html) {
  return decodeEntities(String(html == null ? '' : html)
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript\b[^>]*>[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<svg\b[^>]*>[\s\S]*?<\/svg>/gi, ' ')
    .replace(/<\/(p|div|section|article|li|h[1-6]|tr|br)>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' '))
    .split('\n')
    .map((line) => clean(line))
    .filter(Boolean)
    .join('\n');
}

function metaContent(html, names) {
  for (const name of names) {
    const re = new RegExp(`<meta[^>]+(?:property|name)=["']${name}["'][^>]*content=["']([^"']*)["']`, 'i');
    const alt = new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]*(?:property|name)=["']${name}["']`, 'i');
    const m = String(html).match(re) || String(html).match(alt);
    if (m && clean(decodeEntities(m[1]))) return clean(decodeEntities(m[1]));
  }
  return '';
}

function extractMeta(html) {
  const titleTag = (String(html).match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || '';
  const h1 = (String(html).match(/<h1[^>]*>([\s\S]*?)<\/h1>/i) || [])[1] || '';
  const title = metaContent(html, ['og:title', 'twitter:title']) || clean(decodeEntities(titleTag)) || htmlToText(h1);
  const author = metaContent(html, ['author', 'article:author', 'og:site_name']);
  const published = metaContent(html, ['article:published_time', 'datePublished', 'og:updated_time']);
  return {
    title: clean(title).slice(0, LIMITS.title),
    author: clean(author).slice(0, LIMITS.author),
    publishedAt: clean(published).slice(0, 40) || null,
  };
}

/** Чтение с лимитами: размер, таймаут, проверка финального адреса после редиректов. */
async function fetchLimited(fetchImpl, url, { maxBytes = LIMITS.bytes, timeoutMs = 12000 } = {}) {
  const res = await fetchImpl(url, {
    redirect: 'follow',
    headers: { 'user-agent': 'StratumBot/1.0 (+research inbox)', accept: 'text/html,application/json,text/plain;q=0.9' },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (res.url && res.url !== url) {
    const check = validateUrl(res.url);
    if (!check.ok) return { ok: false, reason: check.reason };
  }
  if (!res.ok) return { ok: false, reason: `Сервер ответил ${res.status}.` };
  const type = String((res.headers && res.headers.get ? res.headers.get('content-type') : '') || '');
  if (type && !/text\/html|application\/json|text\/plain|application\/xhtml|text\/xml|application\/xml/i.test(type)) {
    return { ok: false, reason: `Это не текстовая страница (${type.split(';')[0]}).` };
  }
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > maxBytes) return { ok: false, reason: `Страница больше ${Math.round(maxBytes / 1024)} КБ — не читаю целиком.` };
  return { ok: true, body: buf.toString('utf8'), type };
}

/** Статья: заголовок, автор, дата и публичный текст. */
async function fetchArticle(fetchImpl, url) {
  let res;
  try { res = await fetchLimited(fetchImpl, url); }
  catch (e) { return { ok: false, reason: reachReason(e) }; }
  if (!res.ok) return res;
  const meta = extractMeta(res.body);
  const text = htmlToText(res.body).slice(0, LIMITS.text);
  if (text.length < 200) {
    return { ok: false, reason: 'Публичного текста на странице не нашлось (paywall, JS-страница или robots).' };
  }
  return { ok: true, sourceType: 'article', title: meta.title || url, author: meta.author || null, publishedAt: meta.publishedAt, text };
}

function reachReason(e) {
  const msg = String((e && e.message) || e || '');
  if (/timeout|aborted/i.test(msg)) return 'Страница не ответила вовремя.';
  if (/ENOTFOUND|EAI_AGAIN|getaddrinfo/i.test(msg)) return 'Домен не находится.';
  if (/certificate|TLS|SSL/i.test(msg)) return 'Ошибка TLS-сертификата.';
  return 'Не смог прочитать страницу: ' + msg.slice(0, 120);
}

function formatTimecode(seconds) {
  const total = Math.max(0, Math.floor(Number(seconds) || 0));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`;
}

/** Субтитры: watch-страница → captionTracks → timedtext → отрезки с временем. */
async function fetchYouTube(fetchImpl, url) {
  const id = youtubeId(url);
  if (!id) return { ok: false, reason: 'Не нашёл id видео в ссылке.' };
  let meta = { title: `YouTube ${id}`, author: null };
  try {
    const oembed = await fetchLimited(fetchImpl, `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(url)}`);
    if (oembed.ok) {
      const data = JSON.parse(oembed.body);
      meta = { title: clean(data.title).slice(0, LIMITS.title) || meta.title, author: clean(data.author_name).slice(0, LIMITS.author) || null };
    }
  } catch { /* метаданные не критичны */ }

  let page;
  try { page = await fetchLimited(fetchImpl, `https://www.youtube.com/watch?v=${encodeURIComponent(id)}&hl=ru`); }
  catch (e) { return { ok: false, reason: reachReason(e) }; }
  if (!page.ok) {
    return { ok: false, reason: 'YouTube не отдал страницу: ' + page.reason + ' Субтитры не читаются.' };
  }
  const tracks = parseCaptionTracks(page.body);
  if (!tracks.length) {
    return { ok: false, reason: 'Публичных субтитров у видео нет — выжимку делать не из чего. Пришли текст или экспорт.' };
  }
  const track = pickTrack(tracks);
  let captions;
  try { captions = await fetchLimited(fetchImpl, track.baseUrl, { timeoutMs: 10000 }); }
  catch (e) { return { ok: false, reason: 'Субтитры нашлись, но не скачались: ' + reachReason(e) }; }
  if (!captions.ok) return { ok: false, reason: 'Субтитры нашлись, но не скачались: ' + captions.reason };
  const segments = parseTimedText(captions.body);
  if (!segments.length) return { ok: false, reason: 'Субтитры пустые — выжимку делать не из чего.' };
  const text = segments.map((s) => `[${formatTimecode(s.start)}] ${s.text}`).join('\n');
  return { ok: true, sourceType: 'youtube', title: meta.title, author: meta.author, publishedAt: null, text, segments, language: track.languageCode };
}

function parseCaptionTracks(html) {
  const m = String(html).match(/"captionTracks":(\[[^\]]*\])/);
  if (!m) return [];
  try {
    const list = JSON.parse(m[1]);
    return list
      .filter((t) => t && t.baseUrl)
      .map((t) => ({ baseUrl: String(t.baseUrl).replace(/\\u0026/g, '&'), languageCode: clean(t.languageCode || ''), kind: clean(t.kind || '') }));
  } catch { return []; }
}

function pickTrack(tracks) {
  const pref = ['ru', 'en'];
  for (const lang of pref) {
    const found = tracks.find((t) => String(t.languageCode).toLowerCase().startsWith(lang));
    if (found) return found;
  }
  return tracks[0];
}

function parseTimedText(xml) {
  const segments = [];
  const re = /<text[^>]*start="([\d.]+)"[^>]*?(?:dur="([\d.]+)")?[^>]*>([\s\S]*?)<\/text>/gi;
  for (const m of String(xml).matchAll(re)) {
    const text = clean(decodeEntities(m[3].replace(/<[^>]+>/g, ' ')));
    if (text) segments.push({ start: Number(m[1]) || 0, text });
  }
  return segments;
}

function tokenize(text) {
  return clean(String(text || '').toLowerCase())
    .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 4 && !STOP.has(w));
}

/** Экстрактивная выжимка: самые «плотные» предложения/отрезки, по порядку. */
function summarize(text, { segments = null, lines = LIMITS.lines } = {}) {
  const items = [];
  if (Array.isArray(segments) && segments.length) {
    for (const seg of segments.slice(0, LIMITS.segments)) {
      const words = tokenize(seg.text);
      if (words.length < 4) continue;
      items.push({ ref: formatTimecode(seg.start), text: clean(seg.text), start: seg.start, words });
    }
  } else {
    const sentences = clean(text).split(/(?<=[.!?…])\s+/).filter((s) => s.length >= 40).slice(0, LIMITS.sentences);
    sentences.forEach((sentence, index) => {
      const words = tokenize(sentence);
      if (words.length < 5) return;
      items.push({ ref: `абз. ${index + 1}`, text: clean(sentence), start: index, words });
    });
  }
  if (!items.length) return { summary: '', citations: [] };

  const freq = new Map();
  for (const item of items) for (const word of item.words) freq.set(word, (freq.get(word) || 0) + 1);
  const max = Math.max(...freq.values());
  for (const item of items) {
    const score = item.words.reduce((sum, word) => sum + (freq.get(word) || 0) / Math.max(1, max), 0) / Math.sqrt(item.words.length);
    item.score = score;
  }
  const chosen = [...items]
    .sort((a, b) => b.score - a.score)
    .slice(0, lines)
    .sort((a, b) => a.start - b.start);

  const bullets = chosen.map((item) => (segments ? `- [${item.ref}] ${item.text}` : `- ${item.text}`));
  const summary = bullets.join('\n').slice(0, LIMITS.summary);
  const citations = chosen.map((item) => ({ type: segments ? 'timecode' : 'paragraph', ref: item.ref }));
  return { summary, citations };
}

function noteId(url) {
  return crypto.createHash('sha256').update(String(url)).digest('hex').slice(0, 12);
}

/** Заметка research inbox: поля — projects/crypto/docs/research-inbox.md §3.1. */
function buildNote({ url, sourceType, title, author, publishedAt, text, segments, language, now = new Date() }) {
  const { summary, citations } = summarize(text, { segments });
  const claims = [];
  for (const sentence of clean(text).split(/(?<=[.!?…])\s+/)) {
    if (claims.length >= 5) break;
    if (!/\d/.test(sentence)) continue;
    const claim = clean(sentence).slice(0, 300);
    if (claim.length >= 20 && !claims.includes(claim)) claims.push(claim);
  }
  return {
    id: noteId(url),
    created_at: now.toISOString(),
    source_url: url,
    source_type: sourceType,
    title: clean(title).slice(0, LIMITS.title) || url,
    author: author ? clean(author).slice(0, LIMITS.author) : null,
    published_at: publishedAt || null,
    language: language || null,
    summary,
    claims,
    tags: [],
    tickers: [],
    relevance: null,
    status: 'inbox',
    citations,
    raw_text: String(text || '').slice(0, LIMITS.text),
    raw_text_expires_at: new Date(now.getTime() + RETENTION_MS).toISOString(),
    summary_source: 'stratum',
    summary_kind: 'extractive',
    verified: false,
    verified_by: null,
    imported_from: null,
  };
}

/** Хранилище v0 — JSON-файл на заметку (gitignored). */
function saveNote(dir, note) {
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${note.id}.json`);
  fs.writeFileSync(file, JSON.stringify(note, null, 2) + '\n');
  return file;
}

function defaultDir() {
  return path.join(WORKDIR, 'projects', 'crypto', 'data', 'research');
}

/**
 * Полный путь команды: ссылка → заметка или честный отказ.
 * Сеть передаётся параметром — тесты подменяют fetch, продакшн зовёт globalThis.fetch.
 */
async function processInbox({ arg, fetchImpl = globalThis.fetch, dir = defaultDir(), now = new Date() } = {}) {
  const checked = validateUrl(arg);
  if (!checked.ok) return { ok: false, text: '❌ ' + checked.reason };
  const url = checked.url;
  const type = sourceTypeOf(url);
  if (typeof fetchImpl !== 'function') return { ok: false, text: '❌ Нет доступа к сети.' };

  const parsed = type === 'youtube' ? await fetchYouTube(fetchImpl, url) : await fetchArticle(fetchImpl, url);
  if (!parsed.ok) {
    return { ok: false, text: `❌ Не смог собрать заметку: ${parsed.reason}\nСсылка: ${url}` };
  }
  const note = buildNote({ url, now, ...parsed });
  const file = saveNote(dir, note);
  const lines = [
    `📥 Заметка research: ${note.title}`,
    `Тип: ${note.source_type}${note.author ? ' · ' + note.author : ''}`,
    `Текст: ${note.raw_text.length} символов, выжимка: ${note.summary.split('\n').filter(Boolean).length} пунктов`,
    `Файл: ${path.relative(WORKDIR, file)}`,
    'summary_source: stratum · verified: false',
  ];
  return { ok: true, text: lines.join('\n'), note, file };
}

module.exports = {
  LIMITS, RETENTION_MS, validateUrl, sourceTypeOf, youtubeId, htmlToText, extractMeta,
  fetchArticle, fetchYouTube, summarize, buildNote, saveNote, defaultDir, processInbox,
  formatTimecode, parseCaptionTracks, parseTimedText, noteId,
};
