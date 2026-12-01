/**
 * @file src/dsh/transport-headless.js
 * @role Запасной транспорт: отдельный процесс dsh --profile headless на сообщение.
 * @exports runAgent
 * @uses runtime, config
 * @invariants Включается только при недоступном API; процесс завершается сам или по /stop.
 */
const { spawn } = require('child_process');
const { WORKDIR, DEEPSEEK_API_KEY } = require('../config');
const runtime = require('../runtime');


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

function runAgent(text, sessionId, key, onProgress) {
  return new Promise((resolve) => {
    const args = ['--profile', 'headless', '--json'];
    if (sessionId) args.push('--session-id', sessionId);
    args.push(text);
    const child = spawn('dsh', args, { cwd: WORKDIR, env: { ...process.env, DEEPSEEK_API_KEY } });
    if (key) runtime.running.set(key, child);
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
      if (key) runtime.running.delete(key);
      resolve({ sid, text: final || streamed, error, err, code });
    });
  });
}

module.exports = { runAgent };
