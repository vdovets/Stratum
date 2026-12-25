---
topic: Диспетчерская — серверный поиск/фильтр/пагинация каталога и виртуализация строк
branch: feat/dispatcher-catalog-83
worktree: .worktrees/dispatcher-catalog-83
pr: #1250
status: выложено
state: archived
last-touched: 2026-12-24
date: 2026-12-24
guards: логик 3, навигатор 4, методист 2
долгов заведено: 0 / в очереди: 1
---
# Диспетчерская — остаток каталога 1205+ — 2026-12-24
## Цель и контракт
Контракт: `session-catalog` принимает серверные `query/domain/workspace/favoritesOnly/offset/limit` и возвращает `total/offset/limit`; клиент читает каталог страницами по 500; строки виртуализируются `content-visibility:auto` поверх порций 120 и SSE; без параметров ответ прежний.
## План
- [x] Серверная фильтрация/пагинация в `listSessions`.
- [x] Клиент `loadCatalogPaged` и `content-visibility:auto`.
- [x] Тесты/версия/CHANGELOG/портал.
- [x] Портал: docs/portal/plugins.md обновлён в PR.
## Сделано
- `lib/index.js`: `session-catalog` принимает `query` (включая `workspace:`), `domain/workspace/favoritesOnly/offset/limit` (1..500, иначе ошибка), отдаёт `total/offset/limit`; без параметров — полный ответ; `pending` — по странице, `total` — до среза.
- `lib/client.js`: `loadCatalogPaged` читает страницы по 500; UI передаёт серверные `query/domain/favoritesOnly` (workspace-фильтр и favorites-набор локальные); `.dmss_row` — `content-visibility:auto`.
- Версия 0.2.5 (package/manifest/CHANGELOG/portal), тест на query/domain/workspace/offset/limit/favoritesOnly/валидацию limit.
## Сомнения
- Виртуализация — `content-visibility:auto` + порции 120, без полноценного DOM-окна; workspace-фильтр и локальный favorites-фильтр остаются на клиенте; серверный API готов и для внешних вызовов.
## Проверки
- `node --test infra/dsh-spiral-dispatcher/test/*.test.mjs` — 15/15; `node --check lib/index.js`, `node --check lib/client.js`; ревью/`pr-ready`/`portal-sync`; live 24.12: установка `20261224-plugins-1300`, `GET /api/stratum/v1/plugins` → dispatcher:0.2.5, verify ok 10:01:58Z; `POST session-catalog {limit:2,offset:0}` → total 1245, items 2.
## Публикация
2278ca53
## Дифф
infra/dsh-spiral-dispatcher/{lib/index.js,lib/client.js,test/dispatcher.test.mjs,package.json,api/manifest.json,CHANGELOG.md}; docs/{portal/plugins.md,sessions/2026-12-24-dispatcher-catalog.md}
## Долги
- нет
приёмка: 0 вопросов, до кода
проверено: 2026-12-24, node --test и node --check
Простыми словами: большой каталог сессий теперь можно фильтровать и читать страницами на сервере, а строки рисуются лениво.
