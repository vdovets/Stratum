#!/usr/bin/env node
/**
 * @file scripts/tags.mjs
 * @role CLI агента к HTTP API тегов: list, add, remove, find, events.
 * @exports —
 * @uses node:fs, node:process
 * @invariants Токен не печатается и не попадает в ошибки; база по умолчанию —
 *             локальный :8098 моста; сеть только к TAGS_API_URL.
 */
import fs from 'node:fs';

const DEFAULT_BASE = process.env.TAGS_API_URL || 'http://127.0.0.1:8098';
const TOKEN_FILE = process.env.TAGS_TOKEN_FILE || '/run/secrets/tags-token';

function usage() {
  return [
    'node scripts/tags.mjs <команда> [аргументы]',
    '',
    '  list                      реестр тегов с counts',
    '  add <тег> --chat <id> --thread <id>      поставить тег теме',
    '  remove <тег> --chat <id> --thread <id>   снять тег',
    '  find <тег>                темы и сообщения с тегом',
    '  events [--tag x] [--session id]  аудит: кто, когда, откуда',
    '',
    'Опции: --json (машиночитаемо), --base <url>, --token-file <path>',
    'Токен: $TAGS_API_TOKEN или файл (по умолчанию /run/secrets/tags-token).',
  ].join('\n');
}

function parseArgs(argv) {
  const args = { _: [], json: false, base: DEFAULT_BASE, tokenFile: TOKEN_FILE };
  for (let i = 0; i < argv.length; i += 1) {
    const item = argv[i];
    if (item === '--json') { args.json = true; continue; }
    if (item === '--base') { args.base = argv[i + 1] || args.base; i += 1; continue; }
    if (item === '--token-file') { args.tokenFile = argv[i + 1] || args.tokenFile; i += 1; continue; }
    if (item === '--chat') { args.chat = argv[i + 1]; i += 1; continue; }
    if (item === '--thread') { args.thread = argv[i + 1]; i += 1; continue; }
    if (item === '--tag') { args.tag = argv[i + 1]; i += 1; continue; }
    if (item === '--session') { args.session = argv[i + 1]; i += 1; continue; }
    args._.push(item);
  }
  return args;
}

function readToken(args) {
  if (process.env.TAGS_API_TOKEN) return process.env.TAGS_API_TOKEN.trim();
  try { return fs.readFileSync(args.tokenFile, 'utf8').trim(); } catch { return ''; }
}

async function request(args, method, path, body) {
  const token = readToken(args);
  if (!token) {
    throw new Error('нет токена: положите его в ' + args.tokenFile + ' или в $TAGS_API_TOKEN');
  }
  const res = await fetch(args.base.replace(/\/+$/, '') + path, {
    method,
    headers: {
      authorization: 'Bearer ' + token,
      ...(body ? { 'content-type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(15000),
  });
  const text = await res.text();
  let data;
  try { data = text ? JSON.parse(text) : {}; } catch { data = { ok: false, error: 'bad-json' }; }
  if (res.status === 401) throw new Error('401: API не принял токен (проверьте секрет tags-token)');
  if (!res.ok || data.ok === false) {
    throw new Error(`${res.status}: ${data.message || data.error || 'ошибка API'}`);
  }
  return data;
}

function target(args) {
  const chat = Number(args.chat);
  const thread = Number(args.thread || 0);
  if (!Number.isInteger(chat) || !chat) throw new Error('нужен --chat <id> (и при необходимости --thread <id>)');
  if (!Number.isInteger(thread) || thread < 0) throw new Error('--thread должен быть числом');
  return { chatId: chat, threadId: thread };
}

async function run(argv) {
  const args = parseArgs(argv);
  const cmd = args._[0];
  if (!cmd || cmd === 'help' || cmd === '--help') { console.log(usage()); return 0; }
  const tag = args._[1] || args.tag || '';

  if (cmd === 'list') {
    const data = await request(args, 'GET', '/tags');
    if (args.json) { console.log(JSON.stringify(data, null, 2)); return 0; }
    const rows = (data.tags || []).map((t) => `#${t.tag} · ${t.count}`).join('  ');
    const auto = data.auto || {};
    console.log(rows || 'Ручных тегов нет.');
    console.log(`Авто: #актив ${auto.status?.['актив'] ?? 0} · #архив ${auto.status?.['архив'] ?? 0}`);
    return 0;
  }

  if (cmd === 'add' || cmd === 'remove') {
    if (!tag) throw new Error('укажите тег: ' + cmd + ' <тег> --chat <id>');
    const body = { action: cmd, tag, ...target(args) };
    const data = await request(args, 'POST', '/tags', body);
    if (args.json) { console.log(JSON.stringify(data, null, 2)); return 0; }
    console.log(data.message || (cmd === 'add' ? 'тег добавлен' : 'тег снят'));
    return 0;
  }

  if (cmd === 'find') {
    if (!tag) throw new Error('укажите тег: find <тег>');
    const query = new URLSearchParams({ tag });
    const data = await request(args, 'GET', '/tags/index?' + query);
    if (args.json) { console.log(JSON.stringify(data, null, 2)); return 0; }
    console.log(`Тем с #${tag}: ${data.topics.length}, сообщений: ${data.messages.total}`);
    for (const topic of data.topics.slice(0, 20)) {
      console.log(`• ${topic.threadId ? '#' + topic.threadId : 'General'} — ${topic.title}`);
    }
    for (const msg of data.messages.items.slice(0, 10)) {
      console.log(`  ${msg.snippet} ${msg.url || ''}`.trim());
    }
    return 0;
  }

  if (cmd === 'events') {
    const query = new URLSearchParams();
    if (tag) query.set('tag', tag);
    if (args.session) query.set('sessionId', args.session);
    const data = await request(args, 'GET', '/tags/events?' + query);
    if (args.json) { console.log(JSON.stringify(data, null, 2)); return 0; }
    for (const event of data.events.slice(0, 20)) {
      const at = new Date(event.at).toISOString().slice(0, 16).replace('T', ' ');
      console.log(`${at} ${event.action} #${event.tag || event.snippet || ''} ${event.by ? 'by ' + event.by : ''} ${event.source}`);
    }
    if (!data.events.length) console.log('Событий нет.');
    return 0;
  }

  throw new Error('не знаю команду: ' + cmd + ' (см. help)');
}

run(process.argv.slice(2))
  .then((code) => process.exit(code))
  .catch((error) => {
    console.error('tags:', error.message);
    process.exit(1);
  });
