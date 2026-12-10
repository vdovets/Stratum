/**
 * @file src/lib/text.js
 * @role Чистые преобразования текста: нарезка под лимит Telegram, markdown → HTML, текст события.
 * @exports chunks, mdToHtml, chunkText, messageText, human, repoFileLinks, fileButtons, clip, oneLine
 * @uses —
 * @invariants Без сети и состояния. mdToHtml экранирует HTML из ответа агента
 *   и превращает относительные ссылки на файлы репозитория в GitHub-ссылки:
 *   Telegram открывает только http(s), локальный путь для него — просто текст.
 */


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

const DEFAULT_REPO = 'https://github.com/vdovets/Stratum';
const DEFAULT_BRANCH = 'main';

// Относительная ссылка на файл репозитория → абсолютная GitHub-ссылка.
// Всё остальное (http(s), mailto, чужие пути) не трогаем.
function repoHref(href, repo, branch) {
  const clean = String(href || '').replace(/^\.\//, '');
  if (!clean || /\.\.\//.test(clean)) return null;
  if (!/^(docs|projects|infra|scripts|ops)\//.test(clean) && !/^(AGENTS|README)\.md$/.test(clean)) return null;
  const kind = clean.endsWith('/') || !/\.[A-Za-z0-9]+$/.test(clean) ? 'tree' : 'blob';
  return `${String(repo).replace(/\/+$/, '')}/${kind}/${branch}/${clean}`;
}

function mdToHtml(src, { repo = DEFAULT_REPO, branch = DEFAULT_BRANCH } = {}) {
  let t = String(src || '');
  t = t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  t = t.replace(/```[a-zA-Z0-9_+-]*\n([\s\S]*?)```/g, (_, code) => '<pre>' + code.replace(/\n$/, '') + '</pre>');
  t = t.replace(/`{2,}([^`\n]+)`{2,}/g, '<code>$1</code>');
  t = t.replace(/`([^`\n]+)`/g, '<code>$1</code>');
  t = t.replace(/^#{1,6}\s+(.+)$/gm, '<b>$1</b>');
  t = t.replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>');
  t = t.replace(/(^|[\s(])\*([^*\n]+)\*/g, '$1<i>$2</i>');
  t = t.replace(/\[([^\]\n]+)\]\(([^)\s]+)\)/g, (whole, label, href) => {
    if (/^(https?:\/\/|mailto:)/.test(href)) return '<a href="' + href.replace(/"/g, '&quot;') + '">' + label + '</a>';
    const absolute = repoHref(href, repo, branch);
    return absolute ? '<a href="' + absolute + '">' + label + '</a>' : whole;
  });
  t = t.replace(/^\s*[-*]\s+/gm, '• ');
  return t;
}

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

function messageText(data) {
  const content = (data && data.message && data.message.content) || (data && data.content) || [];
  if (!Array.isArray(content)) return '';
  return content.filter((b) => b && b.type === 'text' && typeof b.text === 'string').map((b) => b.text).join('');
}

function human(ms) {
  const s = Math.round(ms / 1000);
  return s < 60 ? `${s} с` : `${Math.floor(s / 60)} мин ${s % 60} с`;
}
// Пути файлов репозитория, на которые ссылается ответ: по ним строим кнопки
// «скачать». Только markdown-ссылки и только известные корни.
function repoFileLinks(src) {
  const out = [];
  const re = /\[([^\]\n]+)\]\(([^)\s]+)\)/g;
  let m;
  while ((m = re.exec(String(src || '')))) {
    const href = m[2].replace(/^\.\//, '');
    if (!/^(docs|projects|infra|scripts|ops)\//.test(href) && !/^(AGENTS|README)\.md$/.test(href)) continue;
    if (href.includes('../') || out.includes(href)) continue;
    out.push(href);
  }
  return out;
}

// Ряды inline-кнопок для файлов: callback_data — file:<путь>.
// Telegram ограничивает callback_data 64 байтами, поэтому длинные пути не берём.
function fileButtons(files) {
  const rows = [];
  for (const p of (files || []).slice(0, 3)) {
    const data = 'file:' + p;
    if (Buffer.byteLength(data, 'utf8') > 64) continue;
    const name = p.split('/').pop().slice(0, 40);
    rows.push([{ text: '📎 ' + name, callback_data: data }]);
  }
  return rows;
}

/** Обрезать текст под лимит с «…» на конце; переводы строк не трогает. */
function clip(text, max = 90) {
  const value = String(text === undefined || text === null ? '' : text);
  return value.length > max ? value.slice(0, Math.max(1, max - 1)) + '…' : value;
}

/** Одна строка: пробелы схлопнуты, длинное обрезано (сводки и заголовки). */
function oneLine(text, max = 90) {
  return clip(String(text === undefined || text === null ? '' : text).replace(/\s+/g, ' ').trim(), max);
}

module.exports = { chunks, mdToHtml, chunkText, messageText, human, repoFileLinks, fileButtons, clip, oneLine };
