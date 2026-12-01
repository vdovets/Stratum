/**
 * @file src/lib/text.js
 * @role Чистые преобразования текста: нарезка под лимит Telegram, markdown → HTML, текст события.
 * @exports chunks, mdToHtml, chunkText, messageText, human
 * @uses —
 * @invariants Без сети и состояния. mdToHtml экранирует HTML из ответа агента.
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

module.exports = { chunks, mdToHtml, chunkText, messageText, human };
