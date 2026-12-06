import fs from 'node:fs';
import path from 'node:path';

/**
 * Аудит MCP-вызовов в JSONL: {ts, client, tool, args_hash, duration_ms, status}.
 * Содержимое заметок и аргументов не пишем — только хеш аргументов.
 * Ошибки аудита не ломают запрос: пишем в stderr и идём дальше.
 */
export function createAudit({ file, maxBytes = 20 * 1024 * 1024, keep = 5, fsImpl = fs }) {
  function rotate() {
    try {
      const { size } = fsImpl.statSync(file);
      if (size < maxBytes) return;
      for (let index = keep - 1; index >= 1; index -= 1) {
        const from = `${file}.${index}`;
        if (fsImpl.existsSync(from)) fsImpl.renameSync(from, `${file}.${index + 1}`);
      }
      fsImpl.renameSync(file, `${file}.1`);
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }

  return {
    path: file,
    rotate,
    async write(entry) {
      const line = {
        ts: new Date().toISOString(),
        client: entry.client ?? null,
        tool: entry.tool ?? null,
        args_hash: entry.args_hash ?? null,
        duration_ms: Number.isFinite(entry.duration_ms) ? entry.duration_ms : 0,
        status: entry.status ?? 'ok',
      };
      try {
        await fsImpl.promises.mkdir(path.dirname(file), { recursive: true });
        rotate();
        await fsImpl.promises.appendFile(file, `${JSON.stringify(line)}\n`, { mode: 0o600 });
      } catch (error) {
        console.error(`audit: ${error.message}`);
      }
      return line;
    },
  };
}
