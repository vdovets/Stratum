---
topic: E6.3 Сервисные кнопки и быстрое меню
branch: docs/e63-live-21
worktree: .worktrees/e63-live
pr: #1168
status: выложено
state: archived
last-touched: 2026-12-21
date: 2026-12-21
guards: логик 3, навигатор 3, методист 3
приёмка: 0 вопросов — E6.3: верхние сервисные кнопки и левое быстрое меню, доступность/фокус, без дублей и новых запросов, тесты
долгов заведено: 0 / в очереди: 0
---
# E6.3: Сервисные кнопки и быстрое меню — 2026-12-21
## Цель и контракт
Закрыть E6.3: верхние сервисные кнопки и левое быстрое меню доступа к памяти, финансам, проверкам, задачам/порталу; доступность/фокус; без дублей и без новых запросов (только существующий `setTab`, без fetch).
## Сделано
- Spiral UI 0.11.1: `SERVICE_BUTTONS` в шапке (`data-spiral-service-buttons`, role=group, aria-label «Сервисные кнопки»): Память, Финансы, Проверки (`setTab` существующих вкладок, `aria-current="page"` на активной, title-подсказки).
- Левое быстрое меню `data-spiral-quick-menu` (`nav`, aria-label «Быстрое меню», className `spiral-quick-menu`): Обзор, Задачи, Портал, Журнал изменений, Твики — без дублей целей с верхними сервисными кнопками; float-left на широких экранах, скрытие на ≤980px; кнопки только `setTab`, без новых fetch/запросов и без дублей id.
- Доступность/фокус: focus-visible outline в CSS (`stratum-only-spiral-menu`), aria-current, aria-label, role=group; кнопки нативные button (Tab/Enter/Space).
- Тесты: Spiral UI 105/105 (новая проверка service buttons/quick menu: ARIA, focus-visible, aria-current, fetch-счётчик 11), finance 10/10, scripts 8/8 — всего 123/123; версия 0.11.1 в тестах finance/memory/noai/state.
- Документы: docs/history/2026-12-21-service-buttons.md, docs/portal/plugins.md (секция E6.3, 0.11.1 в PR), docs/dsh-plugins.md (0.11.1 в PR), docs/spiral-ui-plan.md (строка E6.3 — в PR), docs/program/plan.json (E6.3 doing; current E6.3 next E6.4), карточка.
- Следующий шаг — E6.4 (языковой пакет и независимое ядро; gate в plan.json).
- Итог сессии: ИИ/математика — ноль вычислений, только UI-навигация; без ИИ — вёрстка/ARIA/CSS/тесты скриптами (0 токенов модели).
- Портал: docs/portal/plugins.md — секция «Сервисные кнопки и быстрое меню» (E6.3, 21.12.2026).
## Проверки
node --test infra/spiral-home/test/*.test.mjs; links-check; check-docs-structure; software-first; skeleton-guard; plugin-versions; check-session-card; counters-guard; check-secrets — перед PR; live 21.12: рестарт 0.11.1 verify ok ts 17:34:45Z pub 401; .cache/dsh-restart-0111-status.json ok true; verify-spiral-0111 ok; GET /state 200 version 0.11.1 ok true; токены data-spiral-service-buttons/data-spiral-quick-menu/«Быстрое меню»/«Сервисные кнопки» в client (4 совпадения); бэкап 0.11.0 .cache/backups/20261221-spiral-home-0111/spiral-home.
## Сомнения
Левое меню — float-left (не жёсткая grid-перестройка), на ≤980px скрыто (верхние кнопки остаются); пункты меню и верхние кнопки не дублируют цели между собой (меню: Обзор/Задачи/Портал/Журнал/Твики, верх: Память/Финансы/Проверки); доступность проверена статически (ARIA/фокус CSS), без браузерного скриншота; новых запросов нет — только setTab.
## Публикация
868a5c93
## Дифф
infra/spiral-home/{client.js,package.json,CHANGELOG.md,test/spiral-home.test.mjs,test/state.test.mjs,test/finance.test.mjs,test/memory.test.mjs,test/noai.test.mjs}, docs/history/2026-12-21-service-buttons.md, docs/portal/plugins.md, docs/dsh-plugins.md, docs/spiral-ui-plan.md, docs/program/plan.json, docs/sessions/2026-12-21-service-buttons.md, docs/sessions/active.md, docs/recon/inventory.json.
## Долги
- нет; проверено: агент 2026-12-21, E6.3 без новых долгов (float-left/скрытие на узких/статическая проверка ARIA — в сомнениях).
Простыми словами: в Spiral UI появились верхние кнопки «Память/Финансы/Проверки» и левое быстрое меню «Обзор/Задачи/Портал/Журнал/Твики»; все ведут на существующие вкладки без новых запросов, с подписями для доступности и видимым фокусом.
Без ИИ: разметка, ARIA, CSS-фокус, тесты и проверки — скриптами (0 токенов модели).
