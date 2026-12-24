---
topic: analytics collectUptime и tasks_page: кэш host-status и в основном дереве
branch: fix/analytics-uptime-main-111
worktree: .worktrees/analytics-uptime-main-111
pr: #1276
status: влито
state: archived
last-touched: 2026-12-24
date: 2026-12-24
guards: логик 5, навигатор 5, методист 3
приёмка: 0 вопросов — collectUptime ищет host-status.json в ROOT/.cache, затем в MAIN/.cache; tasks_page.py тоже; тесты 2/2 — кэш только в MAIN читается, в ROOT важнее
долгов заведено: 0 / в очереди: 74 (ledger, вне git)
---
# analytics collectUptime: кэш из MAIN — 2026-12-24
## Цель и контракт
Долг 268: `collectUptime` в `scripts/analytics.mjs` читал только `ROOT/.cache/host-status.json`, а регламент снимает снимок из worktree — блок «Живость» молча пустой; второй читатель `docs/portal/tasks_page.py` тоже однопутный. Контракт: оба ищут кэш сначала в своём дереве, затем в основном (`MAIN/.cache`, как токен GitHub); тест «кэша нет / есть только в MAIN».
## План
- [x] `scripts/analytics.mjs`: `collectUptime({root,main})` с fallback на `MAIN/.cache/host-status.json`.
- [x] `docs/portal/tasks_page.py`: `_host_status_path()` с fallback через `git --git-common-dir`.
- [x] Тест `scripts/analytics-uptime.test.mjs` (2/2).
- [x] `check-session-card`, `check-secrets`, `sessions-index`, `inventory`, `maps-sync`.
- [ ] PR — ждёт свободного слота (открыты #1273, #1275, лимит 2); долг 268 закрыть после мержа.
Портал: меняется страница задач (чтение кэша); отдельная страница не нужна.
## Сделано
- Снимок аналитики из worktree и страница задач видят host-status.json основного дерева.
## Сомнения
- `python3` в контейнере нет — синтаксис tasks_page.py проверен глазами; CI/py-тесты прогонят на среде с Python. При сборке на хосте deploy копирует host-status.json в PBUILD/.cache, fallback не мешает.
## Проверки
- `node --test scripts/analytics-uptime.test.mjs` (2/2); `node --check scripts/analytics.mjs`.
## Публикация
7f502310
## Дифф
scripts/analytics.mjs; scripts/analytics-uptime.test.mjs; docs/portal/tasks_page.py; карточка; закрытие карточки plane-report-sub (влита).
## Долги
- нет
проверено: 2026-12-24, тесты 2/2; прод не тронут
Простыми словами: снимок аналитики, который собирается из отдельного дерева работы, не видел файл состояния хоста (он лежит в основном дереве), поэтому блок «Живость» был пустым; теперь и аналитика, и страница задач ищут файл в обоих местах.
Без ИИ: тесты 2/2, check-session-card, check-secrets — скриптами; ИИ — только код и тексты.
