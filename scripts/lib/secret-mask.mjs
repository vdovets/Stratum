/**
 * @file scripts/lib/secret-mask.mjs
 * @role Маска для ответов API с секретами: наружу печатаются только имена
 *       параметров и длины значений, никогда — сами значения.
 * @exports maskValue, maskEnv, maskYaml, maskJson
 * @uses —
 * @invariants Значение не покидает функцию: возвращается «***» и длина.
 *             Именно этот класс ошибок повторялся дважды — 12.12 (`GEMINI_API_KEY`)
 *             и 13.12 (`POSTGRES_PASSWORD`, токен сброса, `SECRET_KEY`).
 */

/** Имя параметра похоже на секрет? Осторожно: сомнение = секрет. */
export function looksSecret(name) {
  return /(pass|secret|token|key|credential|dsn|url|auth|session|cookie)/i.test(String(name || ''));
}

/** Значение → маска. Секреты не показываем ни целиком, ни префиксом. */
export function maskValue(name, value) {
  const text = value === undefined || value === null ? '' : String(value);
  if (!text) return '«пусто»';
  if (/url|dsn/i.test(String(name || ''))) return maskUrl(text);
  return `«***» (${text.length})`;
}

/** URL: прячем пароль в userinfo, остальное оставляем — по нему видно адрес. */
export function maskUrl(text) {
  return String(text).replace(/\/\/([^:/@\s]+):([^@\s]+)@/g, (m, user, pass) => `//${user}:***(${pass.length})@`);
}

/**
 * Массив пар name=value (как `Config.Env` контейнера) → массив с масками.
 * @param {string[]} env
 * @param {(name: string) => boolean} [needMask]
 * @returns {string[]}
 */
export function maskEnv(env, needMask = looksSecret) {
  return (Array.isArray(env) ? env : []).map((pair) => {
    const text = String(pair);
    const i = text.indexOf('=');
    if (i < 0) return text;
    const name = text.slice(0, i);
    const value = text.slice(i + 1);
    return needMask(name) ? `${name}=${maskValue(name, value)}` : text;
  });
}

/**
 * YAML стека (Portainer `/api/stacks/{id}/file`) → тот же текст с масками.
 * Секретами считаются строки `KEY: value` с подозрительным именем, плюс пароль
 * внутри `postgres…://user:pass@host` в любой строке.
 * @param {string} yaml
 * @returns {string}
 */
export function maskYaml(yaml) {
  let out = String(yaml || '');
  out = out.replace(/^(\s*)([A-Za-z_][A-Za-z0-9_]*)(\s*:\s*)(\S.*)$/gm, (m, indent, name, sep, value) => {
    if (!looksSecret(name)) return m;
    if (/^[«"]?\$/.test(value) && !/:/.test(value.replace(/^[^:]*:/, ''))) return m; // простое ${VAR}
    return `${indent}${name}${sep}${maskValue(name, value)}`;
  });
  // Пароль внутри URL — маскируем даже там, где имя строки не секретное.
  out = out.replace(/(postgresql?|mysql|redis|amqp):\/\/([^:@\s/]+):([^@\s]+)@/g,
    (m, scheme, user, pass) => `${scheme}://${user}:***(${pass.length})@`);
  return out;
}

/**
 * JSON → строка с масками: объект обходим, секретные ключи маскируем.
 * @param {any} value
 * @param {(name: string) => boolean} [needMask]
 * @returns {any}
 */
export function maskJson(value, needMask = looksSecret) {
  const walk = (v) => {
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === 'object') {
      const out = {};
      for (const [k, val] of Object.entries(v)) {
        if (needMask(k)) {
          if (Array.isArray(val)) out[k] = val.map((x) => maskValue(k, x));
          else if (val && typeof val === 'object') out[k] = maskValue(k, JSON.stringify(val));
          else out[k] = maskValue(k, val);
        } else out[k] = walk(val);
      }
      return out;
    }
    return v;
  };
  return walk(value);
}
