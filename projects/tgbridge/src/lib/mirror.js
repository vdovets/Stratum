/**
 * @file src/lib/mirror.js
 * @role Защита от эха: какие реплики не зеркалить из веба в Telegram.
 * @exports notePrompt, wasOurPrompt, skipMirror
 * @uses —
 * @invariants Помнит последние 20 наших промптов 5 минут; системные вставки не зеркалятся.
 */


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

module.exports = { notePrompt, wasOurPrompt, skipMirror };
