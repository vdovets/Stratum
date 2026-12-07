/**
 * @file test/inbox.test.js
 * @role Research inbox: /inbox <url> — публичный текст статьи и субтитры YouTube,
 *   честный отказ, границы (приватные адреса, share-ссылки, размер, тип),
 *   поля заметки и срок хранения raw_text. Сеть подменена, файлы — во временном каталоге.
 * @uses src/lib/research, src/features/inbox
 */
'use strict';
process.env.TELEGRAM_BOT_TOKEN = 'test-token';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const research = require('../src/lib/research');
const { handleInbox } = require('../src/features/inbox');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'inbox-'));
const LONG_ARTICLE = 'Bitcoin пережил очередную неделю волатильности. '
  + 'Цена выросла на восемь процентов за сутки и достигла 46 тысяч долларов. '
  + 'Открытый интерес по фьючерсам вырос на 3,7 процента до 5,1 миллиарда долларов. '
  + 'Фандинг остался отрицательным, что говорит о перевесе коротких позиций. '
  + 'Доминация BTC выросла до 53,8 процента, альткоины отстают. '
  + 'Аналитики ждут решения по ETF и указывают на тонкий рынок в выходные. '
  + 'В понедельник объём торгов был ниже среднего за месяц. '
  + 'Ничего из этого не является инвестиционной рекомендацией.';

function response(body, { status = 200, type = 'text/html; charset=utf-8', url = '' } = {}) {
  const buf = Buffer.from(String(body), 'utf8');
  return {
    ok: status >= 200 && status < 300,
    status,
    url,
    headers: { get: (name) => (String(name).toLowerCase() === 'content-type' ? type : null) },
    arrayBuffer: async () => buf,
  };
}

/** Маршрутизирующий fetch: ключ — подстрока URL. */
function makeFetch(routes) {
  return async (url) => {
    const key = Object.keys(routes).find((k) => String(url).includes(k));
    if (!key) throw new Error('ENOTFOUND: ' + url);
    const route = routes[key];
    if (typeof route === 'function') return route(url);
    return response(route.body, route);
  };
}

const ARTICLE_HTML = `<!doctype html><html><head>
<title>Заголовок из title</title>
<meta property="og:title" content="Биткоин: неделя волатильности">
<meta name="author" content="Аналитик Stratum">
<meta property="article:published_time" content="2026-12-06T10:00:00Z">
<style>.x{display:none}</style>
<script>window.__SECRET__="это не текст";</script>
</head><body><h1>Биткоин: неделя волатильности</h1><p>${LONG_ARTICLE}</p></body></html>`;

test('URL: приватные адреса, логин в адресе и не-http схемы отклоняются', () => {
  for (const bad of ['file:///etc/passwd', 'http://localhost:8090/x', 'http://10.0.0.5/a',
    'http://192.168.1.10/', 'http://172.16.4.1/', 'http://127.0.0.1/', 'ftp://example.com/a',
    'https://user:pass@example.com/a']) {
    const res = research.validateUrl(bad);
    assert.equal(res.ok, false, `${bad} не должен читаться`);
  }
  const good = research.validateUrl('example.com/article');
  assert.equal(good.ok, true);
  assert.match(good.url, /^https:\/\/example\.com\/article$/);
});

test('share-ссылки Perplexity не читаются — честный отказ', async () => {
  const res = await handleInbox({ arg: 'https://www.perplexity.ai/search/abc123', dir: tmp() });
  assert.equal(res.ok, false);
  assert.match(res.text, /Share-ссылки Perplexity/);
});

test('статья: заметка с полями §3.1, summary_source stratum, raw_text на 12 месяцев', async () => {
  const dir = tmp();
  const now = new Date('2026-12-07T00:00:00Z');
  const fetchImpl = makeFetch({ 'example.com/post': { body: ARTICLE_HTML } });
  const res = await handleInbox({ arg: 'https://example.com/post', fetchImpl, dir, now });
  assert.equal(res.ok, true, res.text);
  assert.match(res.text, /Заметка research/);
  assert.match(res.text, /summary_source: stratum · verified: false/);

  const note = JSON.parse(fs.readFileSync(res.file, 'utf8'));
  assert.equal(note.source_type, 'article');
  assert.equal(note.title, 'Биткоин: неделя волатильности');
  assert.equal(note.author, 'Аналитик Stratum');
  assert.equal(note.published_at, '2026-12-06T10:00:00Z');
  assert.equal(note.summary_source, 'stratum');
  assert.equal(note.verified, false);
  assert.equal(note.verified_by, null);
  assert.equal(note.status, 'inbox');
  assert.ok(note.raw_text.includes('волатильности'), 'raw_text сохраняется для наших загрузок');
  assert.doesNotMatch(note.raw_text, /__SECRET__/, 'script не попадает в текст');
  assert.doesNotMatch(note.raw_text, /display:none/, 'style не попадает в текст');
  assert.equal(note.raw_text_expires_at, '2027-12-07T00:00:00.000Z');
  assert.ok(Array.isArray(note.citations) && note.citations.length > 0);
  assert.equal(note.citations[0].type, 'paragraph');
  assert.match(note.summary, /^- /m);
  assert.equal(note.id, research.noteId('https://example.com/post'));
});

test('статья без публичного текста: честный отказ, файл не создаётся', async () => {
  const dir = tmp();
  const fetchImpl = makeFetch({ 'paywall.example/a': { body: '<html><body><p>Войдите</p></body></html>' } });
  const res = await handleInbox({ arg: 'https://paywall.example/a', fetchImpl, dir });
  assert.equal(res.ok, false);
  assert.match(res.text, /Публичного текста/);
  assert.deepEqual(fs.readdirSync(dir), []);
});

test('YouTube без субтитров: честный отказ, а не выдуманная выжимка', async () => {
  const fetchImpl = makeFetch({
    'youtube.com/oembed': { body: JSON.stringify({ title: 'Видео', author_name: 'Канал' }), type: 'application/json' },
    'youtube.com/watch': { body: '<html><body>no captions here</body></html>' },
  });
  const res = await handleInbox({ arg: 'https://www.youtube.com/watch?v=abcdefghijk', fetchImpl, dir: tmp() });
  assert.equal(res.ok, false);
  assert.match(res.text, /Публичных субтитров/);
});

test('YouTube с субтитрами: таймкоды в выжимке и в raw_text', async () => {
  const dir = tmp();
  const tracks = JSON.stringify([{ baseUrl: 'https://video.example/timedtext?lang=ru', languageCode: 'ru' }]);
  const watch = `<html><script>var ytInitialPlayerResponse={"captionTracks":${tracks}};</script></html>`;
  const timedtext = '<transcript><text start="12.5" dur="4">Биткоин вырос на восемь процентов за сутки.</text>'
    + '<text start="30" dur="3">Открытый интерес вырос до пяти миллиардов долларов.</text>'
    + '<text start="75" dur="5">Фандинг остался отрицательным, это перевес коротких позиций.</text>'
    + '<text start="120" dur="4">Доминация биткоина выросла до пятидесяти трёх процентов.</text></transcript>';
  const fetchImpl = makeFetch({
    'youtube.com/oembed': { body: JSON.stringify({ title: 'Разбор недели', author_name: 'Канал' }), type: 'application/json' },
    'youtube.com/watch': { body: watch },
    'video.example/timedtext': { body: timedtext, type: 'text/xml' },
  });
  const res = await handleInbox({ arg: 'https://youtu.be/abcdefghijk', fetchImpl, dir });
  assert.equal(res.ok, true, res.text);
  const note = JSON.parse(fs.readFileSync(res.file, 'utf8'));
  assert.equal(note.source_type, 'youtube');
  assert.equal(note.language, 'ru');
  assert.equal(note.title, 'Разбор недели');
  assert.match(note.summary, /\[0:12\]|\[0:30\]|\[1:15\]|\[2:00\]/);
  assert.match(note.raw_text, /^\[0:12\]/m);
  assert.equal(note.citations[0].type, 'timecode');
});

test('не-текстовый ответ и слишком большое тело: отказ', async () => {
  const pdf = makeFetch({ 'example.com/file': { body: '%PDF-1.4', type: 'application/pdf' } });
  const res1 = await handleInbox({ arg: 'https://example.com/file', fetchImpl: pdf, dir: tmp() });
  assert.equal(res1.ok, false);
  assert.match(res1.text, /не текстовая страница/);

  const big = makeFetch({ 'example.com/big': { body: 'a'.repeat(600 * 1024) } });
  const res2 = await handleInbox({ arg: 'https://example.com/big', fetchImpl: big, dir: tmp() });
  assert.equal(res2.ok, false);
  assert.match(res2.text, /больше/);
});

test('сеть недоступна или сервер ответил 500: понятный отказ', async () => {
  const down = async () => { throw new Error('getaddrinfo ENOTFOUND example.invalid'); };
  const res1 = await handleInbox({ arg: 'https://example.invalid/a', fetchImpl: down, dir: tmp() });
  assert.equal(res1.ok, false);
  assert.match(res1.text, /Домен не находится/);

  const fail = makeFetch({ 'example.com/err': { body: 'oops', status: 500 } });
  const res2 = await handleInbox({ arg: 'https://example.com/err', fetchImpl: fail, dir: tmp() });
  assert.equal(res2.ok, false);
  assert.match(res2.text, /Сервер ответил 500/);
});

test('пустой аргумент: подсказка формата', async () => {
  const res = await handleInbox({ arg: '  ', dir: tmp() });
  assert.equal(res.ok, false);
  assert.match(res.text, /Нужна ссылка/);
});
