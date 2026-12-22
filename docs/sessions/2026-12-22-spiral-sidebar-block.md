---
topic: Сайдбар: Spiral UI и Диспетчерская одним блоком
branch: docs/e6-24-close
worktree: .worktrees/e6-24-close
pr: #1179
status: выложено
state: archived
last-touched: 2026-12-22
date: 2026-12-22
guards: логик 3, навигатор 3, методист 3
приёмка: 0 вопросов — Spiral UI и «Диспетчерская» одним блоком в сайдбаре, live 0.12.1
долгов заведено: 0 / в очереди: 0
---
# Сайдбар — 2026-12-22
## Цель и контракт
Spiral UI и «Диспетчерская» — две независимые панели (дом проекта и очередь/консоль сессий),
в сайдбаре выглядят одним блоком: рамка, «Математика внутри» и «Очередь и сессии»; только CSS.
## Сделано
- `infra/spiral-home/client.js`: `nav` с обеими панелями получает рамку/радиус/отступ;
  кнопка «Диспетчерская» — подпись «Очередь и сессии»; в collapsed-режиме подписи скрыты.
- Spiral UI 0.12.1: версия, changelog, тесты; маршруты, API и данные не менялись.
## Проверки
- `node --test infra/spiral-home/test/*.test.mjs` — 110/110; токены рамки/подписи в тесте.
## Сомнения
Рамка через `:has()` на `nav[class*="panelList"]`: при смене разметки DSH селектор может не сработать —
панели останутся двумя строками, без поломки; остальные панели скрыты существующим CSS.
## Live
- 22.12 00:59:20Z verify ok, pub 401; `/state` → 0.12.1; `/i18n?lang=en` → nav 22,
  Memory, Mathematics Inside; `/dispatcher` → works 5; `session-catalog` → 200, items
  1205; favorites/health → 200; старый `/manage-session/api/session-catalog` → 405.
- Клиент содержит рамку `nav` и подпись «Очередь и сессии»; PR #1179 squash `77be1c26`;
  профиль не менялся; бэкап 0.12.0 `.cache/backups/20261222-spiral-sidebar-0121/spiral-home`.
## Публикация
77be1c26
## Дифф
infra/spiral-home/{client.js,index.js,package.json,CHANGELOG.md,test/*}; docs/{history/2026-12-22-spiral-sidebar-block.md,sessions/2026-12-22-spiral-sidebar-block.md,portal/plugins.md,dsh-plugins.md,spiral-ui-plan.md,program/plan.json,sessions/active.md,recon/inventory*}.
## Долги
- нет; проверено: агент 2026-12-22, тесты 110/110, live verify ok (0.12.1, catalog 1205).
Простыми словами: в сайдбаре Spiral UI и «Диспетчерская» теперь один блок в рамке, у второй есть подпись «Очередь и сессии»; сами панели и их логика не изменились.
Без ИИ: CSS, версия, тесты, выкладка и live-проверка — скриптами; ИИ — выбор формулировки и рекомендации.
