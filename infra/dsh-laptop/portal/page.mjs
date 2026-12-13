/**
 * @file infra/dsh-laptop/portal/page.mjs
 * @role Страница локального портала: одна карточка на проверку и итог. Чистая
 *       функция — её проверяют тестом, не поднимая сервер.
 * @exports renderPage, renderBadge
 *
 * Принцип: страница не выдумывает данные. Всё, что на ней написано, пришло из
 * `collect()` в `check.mjs`; нет данных — честное «прогона нет», а не зелёный вид.
 */

const TITLES = {
  dsh: 'DSH',
  profile: 'Профиль',
  ollama: 'Ollama',
  tags: 'Теги',
  approvals: 'Подтверждения',
  preflight: 'Preflight',
}

/** Экранирование: тексты приходят из файлов, снаружи — тоже. */
export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

/** Значок состояния: ✔ / ✖ плюс подпись для скринридера. */
export function renderBadge(ok) {
  return ok
    ? '<span class="badge ok" aria-label="пройдено">✔</span>'
    : '<span class="badge bad" aria-label="не пройдено">✖</span>'
}

/**
 * @param {{checks: Array<{id:string,title:string,ok:boolean,detail:string,hint:string}>,
 *          ok: boolean, meta: {profile:string, dsh:string, ollama:string, generatedAt:string}}} state
 * @returns {string} полный HTML
 */
export function renderPage(state) {
  const checks = Array.isArray(state.checks) ? state.checks : []
  const ok = Boolean(state.ok)
  const meta = state.meta || {}
  const cards = checks.map((check) => {
    const title = TITLES[check.id] || check.title || check.id
    return `      <li class="row ${check.ok ? 'ok' : 'bad'}">
        ${renderBadge(check.ok)}
        <div>
          <p class="row-title">${escapeHtml(title)}</p>
          <p class="row-detail">${escapeHtml(check.detail)}</p>
          ${check.ok ? '' : `<p class="row-hint">${escapeHtml(check.hint)}</p>`}
        </div>
      </li>`
  }).join('\n')

  const pass = checks.filter((c) => c.ok).length
  // «Готов» — слово человека, а не страницы: порог готовности шире шести проверок
  // (окно тегов и карточка подтверждения — в приёмке), поэтому здесь только факт.
  const summary = ok
    ? `Проверки зелёные: ${pass} из ${checks.length}`
    : `${pass} из ${checks.length} зелёных — есть что починить`

  return `<!doctype html>
<html lang="ru">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Полигон T490 · локальный DSH</title>
<style>
  :root { color-scheme: light dark; --bg: #fbfbfd; --fg: #1b1b1f; --muted: #5b5b66; --line: #d9d9e0; --ok: #1a7f37; --bad: #b42318; --card: #ffffff; }
  @media (prefers-color-scheme: dark) {
    :root { --bg: #101014; --fg: #ececf1; --muted: #a5a5b0; --line: #2b2b33; --ok: #4ac26b; --bad: #ff7b72; --card: #17171d; }
  }
  * { box-sizing: border-box; }
  body { margin: 0; padding: 32px 20px 48px; background: var(--bg); color: var(--fg);
         font: 16px/1.5 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; }
  main { max-width: 720px; margin: 0 auto; }
  h1 { font-size: 22px; margin: 0 0 4px; }
  .lede { color: var(--muted); margin: 0 0 24px; }
  .summary { padding: 12px 16px; border-radius: 10px; border: 1px solid var(--line);
             background: var(--card); margin-bottom: 20px; }
  .summary strong { font-weight: 600; }
  ul.checks { list-style: none; margin: 0; padding: 0; display: grid; gap: 10px; }
  .row { display: grid; grid-template-columns: 28px 1fr; gap: 10px; align-items: start;
         padding: 12px 16px; border: 1px solid var(--line); border-radius: 10px; background: var(--card); }
  .badge { font-size: 18px; line-height: 1.4; }
  .badge.ok { color: var(--ok); }
  .badge.bad { color: var(--bad); }
  .row-title { margin: 0; font-weight: 600; }
  .row-detail { margin: 2px 0 0; color: var(--muted); }
  .row-hint { margin: 6px 0 0; font-size: 14px; }
  .row.bad .row-hint { color: var(--bad); }
  footer { margin-top: 24px; color: var(--muted); font-size: 14px; }
  footer a { color: inherit; }
  code { font-size: 13px; }
</style>
</head>
<body>
<main>
  <h1>Полигон T490 · локальный DSH</h1>
  <p class="lede">Профиль <code>${escapeHtml(meta.profile || 'laptop')}</code>, проверки собраны ${escapeHtml(meta.generatedAt || '')}</p>
  <section class="summary" aria-live="polite"><strong>${escapeHtml(summary)}</strong></section>
  <ul class="checks" aria-label="Проверки полигона">
${cards}
  </ul>
  <footer>
    <p>Веб DSH: <a href="${escapeHtml(meta.dsh || 'http://127.0.0.1:3080')}">${escapeHtml(meta.dsh || 'http://127.0.0.1:3080')}</a>
    · Ollama: <code>${escapeHtml(meta.ollama || '')}</code>
    · <a href="/health">/health</a></p>
    <p>Источник проверок — <code>infra/dsh-laptop/check.mjs</code>; страница только показывает, что он нашёл.</p>
  </footer>
</main>
</body>
</html>
`
}
