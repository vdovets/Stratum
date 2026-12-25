---
topic: journal-slot-check: обновлять снимки перед коммитом слота, иначе CI plugins красный
branch: fix/journal-slot-snapshots-116
worktree: .worktrees/journal-slot-snapshots-116
pr: #1282
status: влито
state: archived
last-touched: 2026-12-24
date: 2026-12-24
guards: логик 5, навигатор 5, методист 3
приёмка: 0 вопросов — createSlotRowPr после строки и карточки запускает sessions-index, maps-sync --write, knowledge-map --write, inventory --write и коммитит всё; смоук PR #1281 падал plugins («файлов: снимок 2737, факт 2738», хеш/коммит снимка); тест 12/12 + reuse 1/1
долгов заведено: 0 / в очереди: 67 (ledger, вне git)
---
# journal-slot-check: снимки перед коммитом слота — 2026-12-24
## Цель и контракт
Смоук `journal-slot-check` создал PR #1281, но CI `plugins` упал: новый файл карточки и строка editorial-log изменили проект, а `inventory.json`/`inventory-report.md`, карты и индекс не пересчитаны; `createSlotRowPr` коммитил только два файла. Контракт: после записи строки и карточки запускать штатные генераторы (`sessions-index.mjs`, `maps-sync.mjs --write`, `knowledge-map.mjs --write`, `inventory.mjs --write`), если они есть в дереве, и коммитить снимки вместе со строкой/карточкой; тогда `inventory --check` и `plugins` зелёные.
## План
- [x] `scripts/journal-slot-check.mjs`: генераторы перед `git add -A`/commit в `createSlotRowPr`.
- [x] Тест `scripts/journal-slot-reuse.test.mjs`: в фикстуре стабы генераторов в main-коммите, проверка `docs/recon/inventory.json` в удалённой ветке; 1/1.
- [x] `check-session-card`, `check-secrets`, `sessions-index`, `maps-sync`, `knowledge-map`, `inventory --check`.
- [ ] PR (слот занят #1279 и #1281) и зелёный CI; затем переустановить/перезапустить таймер и убедиться, что новые PR слота проходят plugins.
Портал: продуктовая страница не меняется; отдельная страница не нужна.
## Сделано
- Автоматический PR пропуска слота теперь несёт актуальные снимки и не падает на проверке инвентаря.
## Сомнения
- PR #1281 (уже созданный) исправлен отдельным merge main и обновлением снимков в его ветке; после мержа его карточка должна попасть в main.
## Проверки
- `node --test scripts/journal-slot-check.test.mjs scripts/journal-slot-reuse.test.mjs` — 12/12 + reuse 1/1; `node --check scripts/journal-slot-check.mjs`.
## Публикация
5933bebf
## Дифф
scripts/journal-slot-check.mjs; scripts/journal-slot-reuse.test.mjs; карточка; закрытие карточки docs-structure (влита #1280).
## Долги
- нет
проверено: 2026-12-24, тесты 13/13; PR #1281 исправлен вручную (merge main + снимки)
Простыми словами: автоматический PR для старого пропуска журнала не прошёл проверку, потому что в коммит не попали обновлённые служебные снимки проекта; теперь скрипт обновляет их сам перед коммитом, а уже созданный PR я поправил руками в его ветке.
Без ИИ: тесты, проверки снимков и карточек — скриптами; ИИ — только код и тексты.
