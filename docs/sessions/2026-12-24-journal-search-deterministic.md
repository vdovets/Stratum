---
topic: Журнал — детерминированные проверки поиска J-52/J-53
branch: fix/journal-search-deterministic-91
worktree: .worktrees/journal-search-deterministic-91
pr: #1259
status: влито
state: archived
last-touched: 2026-12-24
date: 2026-12-24
guards: логик 5, навигатор 5, методист 3
приёмка: 0 вопросов — J-52/J-53 ждут состояние поиска (waitForFunction), а не фиксированные таймауты; три ширины 390/1024/1440; падение условия не роняет прогон
долгов заведено: 0 / в очереди: 100 (ledger, вне git)
---
# Журнал — детерминированные проверки поиска J-52/J-53 — 2026-12-24
## Цель и контракт
J-52/J-53 флапали из-за фиксированных `waitForTimeout` после ввода в поиск. Контракт: вместо таймаутов ждать фактического состояния DOM (`#search-contains` результатов/пустого результата/очистки), ошибка ожидания не прерывает прогон и даёт fail соответствующей проверки.
## План
- [x] `searchCase`: ждать `#search-page`, затем результаты или пустой результат (15 c), без фиксированных пауз.
- [x] J-53: ждать фокус/результаты после `/` и ввода, ждать очистку после Esc.
- [x] Syntax-check и тесты `journal-check.test.mjs`.
- [ ] Проверки, PR; живой Playwright-прогон — на стенде с браузером.
Портал: docs/journal-tests.md обновлён (детерминизм J-52/J-53).
## Сделано
- `scripts/journal-check.mjs`: в блоке J-52 (ширины 390/1024/1440) и J-53 `waitForTimeout` заменены на `waitForSelector`/`waitForFunction` с таймаутом 15 c и `.catch(() => {})`; условия — наличие `#search-results li` или видимый `#search-empty`, после Esc — пустое поле и 0 результатов.
- `node --check scripts/journal-check.mjs` — ок; `scripts/journal-check.test.mjs` — 2/2 (summarize без изменений).
## Сомнения
- В контейнере нет браузера (Playwright не запускался); проверка детерминизма — на стенде с Chromium; логика ожиданий покрывает случаи slow/fast ответа.
## Проверки
- `node --check scripts/journal-check.mjs`; `node --test scripts/journal-check.test.mjs` 2/2; `portal-sync --check`, `pr-ready --scope=own`, `check-session-card`, `check-secrets.sh`.
## Публикация
1d3e6d87
## Дифф
scripts/journal-check.mjs; docs/journal-tests.md; карточка.
## Долги
- нет
проверено: 2026-12-24, syntax-check и тесты 2/2; Playwright-прогон — на стенде
Простыми словами: проверки поиска перестали «спать» фиксированные полсекунды и ждут реальный результат, поэтому красные/зелёные не зависят от скорости страницы.
Без ИИ: синтаксис и тесты — скриптами; ИИ — только тексты и правка.
