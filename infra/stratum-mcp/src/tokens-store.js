import fs from 'node:fs';
import { loadTokens } from './auth.js';

/**
 * Токены с горячей перезагрузкой: файл перечитывается, когда меняются mtime и размер.
 *
 * Зачем: токены читаются один раз при старте, поэтому ротация по расписанию
 * (infra/stratum-mcp/rotate/) требовала бы перезапуска контейнера. Перезапуск —
 * это простой и риск, если новый файл окажется битым. Здесь наоборот: битый или
 * недописанный файл не роняет сервис — остаёмся на последнем рабочем наборе и
 * отдаём ошибку в колбэк (её пишут в лог).
 *
 * `get()` возвращает Map<client, {hash, prev, allow}> — тот же тип, что `loadTokens`.
 */
export function createTokenStore(
  file,
  {
    readTokens = loadTokens,
    statFile = (path) => fs.statSync(path),
    onError = () => {},
  } = {},
) {
  let cached = null;
  let cachedSignature = null;

  function signature() {
    const info = statFile(file);
    return `${info.mtimeMs}:${info.size}`;
  }

  return {
    get() {
      let next;
      try {
        next = signature();
      } catch (error) {
        // Файл исчез (например, правили вручную): работаем на прежнем наборе.
        if (cached) {
          onError(error);
          return cached;
        }
        throw error;
      }
      if (cached && next === cachedSignature) return cached;
      try {
        cached = readTokens(file);
        cachedSignature = next;
      } catch (error) {
        if (!cached) throw error;
        onError(error);
      }
      return cached;
    },
  };
}
