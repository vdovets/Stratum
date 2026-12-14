---
topic: Маячки — CLI и portal-sync рабочего дерева
branch: fix/portal-sync-working-tree-1
branches: [fix/beacons-debts-1, docs/beacons-visible-1, docs/beacons-mechanics-1, docs/beacons-close-1]
worktree: .worktrees/portal-sync-working-tree-1
session: session-3eb95055-dfdb-4463-ac32-03c0666e782b
date: 2026-12-14
guards: логик 5, навигатор 5, методист 2
prs: [792, 795, 796, 799, 802, 803]
pr: —
status: в работе
---
## Цель
Закрыты S-2026-12-0109 и beacons-1: portal-sync видит рабочее дерево, CLI маячков с тестами и живым прогоном.
## Контракт
`portal-sync --check` не зеленеет на незакоммиченных/новых `docs/portal`; `beacons.mjs add|list|report` и `lib/beacons.mjs` по согласованной спеке; неизвестный ключ — код 2; отчёт без авто-действий; `var/spiral` в тестах не трогается.
## План
1) приёмка до кода — done; 2) portal-sync + тест — done (19/19); 3) словарь, lib, CLI, тесты маячков — in-progress (9/9 готовы в ветке feat/beacons-cli-1); 4) живой прогон и S-2026-12-0109 — pending; 5) стражи, PR, карточка — in-progress; 6) портал — portal-sync зелёный/продуктовых правок нет.
## Сделано
- `docs/sessions/2026-12-14-beacons-debts.md` переоткрыта под новую задачу; приёмка 8 вопросов — `inbox/acceptance/2026-12-14-beacons-cli.md`.
- `scripts/portal-sync.mjs`: `workingTreeFiles`, `uncommittedPortalFiles`, `changedFiles` включает рабочее дерево, `changedLineStats` — рабочее дерево; незакоммиченные `docs/portal` дают код 1.
- `scripts/portal-sync.test.mjs`: тесты на рабочее дерево и причину «источники портала»; 18/18.
## Проверки
- `node --test scripts/portal-sync.test.mjs` — 19/19; `node --check scripts/portal-sync.mjs` — ок; ручная проверка незакоммиченного `docs/portal` — код 1; rename `docs/portal/...` ловится; стражи: логик 5, навигатор 5, методист 2 (P3-замечания про `--files`/untracked-stats/gh-pr — вне этого PR); числа: прогон 18:00 МСК.
## Открыто
- долгов заведено: 0 / в очередь: 0; S-2026-12-0109 — закрыть после PR; лимит 3 карточки/сессию уже занят (0107–0109).
## Сомнения
- незакоммиченные правки портала теперь требуют коммита перед проверкой; это осознанно (S-2026-12-0109).
- приёмка: 8 вопросов, до кода — `inbox/acceptance/2026-12-14-beacons-cli.md`.
## Публикация
нет
## Дифф
`scripts/portal-sync.mjs`, `scripts/portal-sync.test.mjs`, `docs/sessions/2026-12-14-beacons-debts.md`, `active.md`.
Простыми словами: проверка портала больше не говорит «всё чисто», пока правки страницы не сохранены в git.
