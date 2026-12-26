---
topic: общий helper для генераторов блоков tools.md (маркеры, esc, CLI)
branch: fix/portal-block-helper-117
worktree: .worktrees/portal-block-117
pr: #1283
status: влито
state: archived
last-touched: 2026-12-24
date: 2026-12-24
guards: логик 5, навигатор 5, методист 3
приёмка: 0 вопросов — scripts/lib/portal-block.mjs: escapeCell/blockBounds/checkBlock/replaceBlock/cliFail/cliUsage; tools-map.mjs и admin-scripts-catalog.mjs используют его; тесты 11/11; --check обоих генераторов ок
долгов заведено: 0 / в очереди: 59 (ledger, вне git)
---
# Общий helper генераторов блоков tools.md — 2026-12-24
## Цель и контракт
Долг L403: `scripts/tools-map.mjs` и `scripts/admin-scripts-catalog.mjs` дублировали маркеры, экранирование `|` и CLI-ошибки. Контракт: общий helper в `scripts/lib/portal-block.mjs` (`escapeCell`, `blockBounds`, `checkBlock`, `replaceBlock`, `cliFail`, `cliUsage`), генераторы используют его без изменения вывода и сообщений, тесты обоих скриптов и helper зелёные.
## План
- [x] `scripts/lib/portal-block.mjs` + тест `scripts/portal-block.test.mjs`.
- [x] Перевести `scripts/tools-map.mjs` и `scripts/admin-scripts-catalog.mjs` на helper.
- [x] Тесты: tools-map + admin-scripts-catalog + portal-block — 11/11; оба `--check` ок.
- [x] `scripts-catalog --write`, `check-session-card`, `check-secrets`, `sessions-index`, `maps-sync`, `knowledge-map`, `inventory --write` (последним).
- [ ] PR и зелёный CI; после мержа закрыть L403.
Портал: продуктовая страница не меняется; отдельная страница не нужна.
## Сделано
- Дублирование маркеров/экранирования/CLI убрано в один библиотечный helper; поведение и тексты ошибок сохранены.
## Сомнения
- `START`/`END` в `tools-map.mjs` остались локальными константами (они не экспортировались), у admin-scripts-catalog экспорт сохранён — внешние тесты не ломаются.
## Проверки
- `node --test scripts/tools-map.test.mjs scripts/admin-scripts-catalog.test.mjs scripts/portal-block.test.mjs` — 11/11; `node scripts/tools-map.mjs --check`; `node scripts/admin-scripts-catalog.mjs --check`.
## Публикация
1bb15584
## Дифф
scripts/lib/portal-block.mjs; scripts/portal-block.test.mjs; scripts/tools-map.mjs; scripts/admin-scripts-catalog.mjs; карточка; снимки.
## Долги
- L403 — решён: PR #1283 влит (merge 1bb15584); проверка 2026-12-26, check-session-card --all.
проверено: 2026-12-24, тесты 11/11; генераторы --check ок
Простыми словами: два скрипта по-разному делали одно и то же для таблиц на странице портала; я вынес общую часть в один маленький модуль, поведение и сообщения не изменились, тесты зелёные.
Без ИИ: тесты, `--check` генераторов, снимки — скриптами; ИИ — только код и пояснения.
