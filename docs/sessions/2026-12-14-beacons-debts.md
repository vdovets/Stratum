---
topic: Тест memory-search под entrypoint
branch: docs/memory-search-close-1
branches: [fix/beacons-debts-1, docs/beacons-visible-1, docs/beacons-mechanics-1, docs/beacons-close-1, fix/portal-sync-working-tree-1, feat/beacons-cli-1, docs/beacons-close-2, feat/beacons-math-1, docs/beacons-close-3, feat/beacons-stats-1, docs/beacons-close-4, fix/memory-search-entrypoint-1]
worktree: .worktrees/memory-search-entrypoint-1
session: session-3eb95055-dfdb-4463-ac32-03c0666e782b
date: 2026-12-15
guards: логик 2 (P1 1, P3 1), навигатор 4 (P2 1, P3 3), методист 4 (P2 1, P3 3)
prs: [792, 795, 796, 799, 802, 803, 810, 812, 813, 817, 818, 822, 823, 828]
pr: "#828 — влит 21dcc7c"
status: влито
---
## Цель
Тест `memory-search` снова зелёный: проверяет `entrypoint` вместо устаревшего `command`; PR зелёные.
## Контракт
`infra/memory-search/service.test.mjs` проверяет `entrypoint: ["sleep", "infinity"]`, запрещает `command`, сохраняет проверки volume/сети/ports; поведение стека не меняется.
## План
1) приёмка до кода — done; 2) патч теста — done; 3) проверка `node --test infra/memory-search/service.test.mjs` 2/2 — done; 4) карточка/стражи/PR #828 — done; 5) портал — тест-only обход portal-sync (`--allow-no-portal`) с причиной в теле PR.
## Сделано
- `infra/memory-search/service.test.mjs`: `command` заменён на `entrypoint`; добавлен `assert.doesNotMatch(... /^\s*command:/m)`; причина — образ с entrypoint `dsh`, `command: sleep infinity` падал с `profile "sleep" does not exist`.
- Внешний ответ Perplexity сохранён с `verified: false` в `inbox/second-opinion-memory-search-test.md`; минимальный патч и optional guard подтверждены, локально 2/2 pass.
## Проверки
- `node --test infra/memory-search/service.test.mjs` — 2/2 pass; `links-check` 712, `check-secrets` чисто, `check-branch` 0; `portal-sync` требует обоснованный `--allow-no-portal` (менялся только тест, поведение не менялось); PR #828 — 10/10 зелёные; стражи: логик 2, навигатор 4, методист 4.
## Открыто
- долгов заведено: 0 / в очереди: 3 (P3 portal/acceptance/recall — из прошлых витков).
## Сомнения
- Приёмка: `inbox/acceptance/2026-12-15-memory-search-test.md` (4 вопроса, до кода; ответы проставлены заранее — процессный долг, старый P3).
- Соседняя заявка `session-59d6e240` держит `docs/portal/code-review.json` и `docs/backlog.md`; их не трогаю.
## Публикация
21dcc7c
## Дифф
`infra/memory-search/service.test.mjs`, `docs/sessions/2026-12-14-beacons-debts.md`, `docs/sessions/active.md`.
Простыми словами: тест памяти снова проверяет правильный способ запуска спящего контейнера и проходит.
