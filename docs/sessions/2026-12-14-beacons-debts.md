---
topic: Маячки — CLI, словарь и portal-sync
branch: docs/beacons-close-2
branches: [fix/beacons-debts-1, docs/beacons-visible-1, docs/beacons-mechanics-1, docs/beacons-close-1, fix/portal-sync-working-tree-1, feat/beacons-cli-1]
worktree: .worktrees/beacons-cli-1
session: session-3eb95055-dfdb-4463-ac32-03c0666e782b
date: 2026-12-14
guards: логик 5, навигатор 5, методист 1
prs: [792, 795, 796, 799, 802, 803, 810, 812]
pr: "#812 — влит 351f39e"
status: влито
---
## Цель
Закрыты S-2026-12-0109 и beacons-1: portal-sync видит рабочее дерево, CLI маячков с тестами и живым прогоном.
## Контракт
`portal-sync --check` не зеленеет на незакоммиченных/новых `docs/portal` (PR #810); `beacons.mjs add|list|report` и `lib/beacons.mjs` по спеке; неизвестный ключ — код 2; отчёт без авто-действий; `var/spiral` в тестах не трогается.
## План
1) приёмка до кода — done; 2) portal-sync + тест — done (PR #810, 19/19); 3) словарь, lib, CLI, тесты маячков — done (12/12); 4) живой прогон и S-2026-12-0109 — done (S-0109 fixed PR #810); 5) стражи, PR, карточка — done; 6) портал — portal-sync зелёный/продуктовых правок нет.
## Сделано
- `scripts/lib/beacons.mjs`, `scripts/beacons.mjs`, `scripts/beacons.test.mjs`: журнал, закрытый словарь 12 ключей, add/list/report, Уилсон, раздельные доли, фильтры `confirmed`/P1/`expires`/`answer_version`, enum `reason`, `DRAFT_THRESHOLDS`, effect до/после; тесты 12/12 (сверка словаря с `beacons.md`).
- `docs/spiral/beacons.md` — раздел «Словарь»; `docs/spiral/protocol.md` — ссылка на CLI.
- живой прогон на временном журнале: add два раза (`none`, `same-session`), list показал 2 строки, report: возможностей 2, same-session 1 (50.0%, Уилсон 0.095), кандидат нет, черновик L3, авто-действий нет; `var/spiral` не тронут.
- `scripts/portal-sync.mjs` + тест: рабочее дерево и rename, 19/19; PR #810 влит `050872a`; S-2026-12-0109 `fixed`.
## Проверки
- `node --test scripts/beacons.test.mjs` — 12/12; `node --test scripts/portal-sync.test.mjs` — 19/19; PR #812 — 10/10 проверок зелёные; `links-check` чисто (698), `knowledge-map --check` 270/270, `check-docs-structure` ок; `check-secrets --all` чисто; `portal-sync --check --base origin/main` — продуктовых правок нет; стражи: логик 5, навигатор 5, методист 1; числа: 18:10 МСК.
## Открыто
- долгов заведено: 1 / в очередь: 1 — P3 portal-sync (`--files`/untracked-stats/gh-pr); лимит 3 карточки/сессию занят (0107–0109).
## Сомнения
- порог и затухание цены — `DRAFT_THRESHOLDS` (переопределяются в `buildReport`), черновик L3; точные значения не захардкожены как закон.
- приёмка: 8 вопросов, до кода — `inbox/acceptance/2026-12-14-beacons-cli.md`.
## Публикация
351f39e
## Дифф
`scripts/beacons.mjs`, `scripts/lib/beacons.mjs`, `scripts/beacons.test.mjs`, `docs/spiral/beacons.md`, `docs/spiral/protocol.md`, `docs/backlog.md`, `docs/sessions/2026-12-14-beacons-debts.md`, `active.md`.
Простыми словами: маячки теперь можно записывать, читать и считать одной командой; они сами подсказывают ошибку в ключе и не делают ничего за владельца.
