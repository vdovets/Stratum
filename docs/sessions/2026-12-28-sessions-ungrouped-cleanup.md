---
topic: Уборка «Разгруппировано» в DSH — PR
branch: fix/sessions-ungrouped-cleanup
worktree: .worktrees/sessions-ungrouped
pr: '#1348'
status: handoff
state: active
last-touched: 2026-12-28
date: 2026-12-28
guards: логик 3, навигатор 5, методист 3
приёмка: 0 вопросов — уборка по решению владельца
---
# Сессия 2026-12-28 — уборка «Разгруппировано» (PR)
## Цель и контракт
Цель: закоммитить скрипт уборки PR-ом. Контракт: PR влит, прод не трогаем; бэкапы и папку «Регламентные» — только по «да».
## План
1. `--status` — сделано: visible 1 (текущая), targets 0; 4 архивных корня ждут рестарта DSH.
2. Скрипт+тест+доки в ветке — сделано.
3. Портал: строка в `docs/admin-scripts.md` и `docs/portal/tools.md` — сделано.
## Сделано
- `scripts/dsh-sessions-ungrouped.mjs`, тест (8/8), `docs/history/2026-12-27-sessions-ungrouped-cleanup.md`, каталоги.
## Проверки
- `node scripts/dsh-sessions-ungrouped.mjs --status` — visible 1, targets 0.
- `node scripts/dsh-sessions-ungrouped.test.mjs` — 8/8.
## Открыто
- Решено владельцем 28.12: дубли бэкапов `192804Z`, `210900Z` удалены; 3 сессии «Регламентные» оставлены.
- долгов заведено: 0 / в очередь: 0
## Сомнения
- Рестарт DSH не проводился: 4 архивных id ещё держатся в `session/list`.
- приёмка: 0 вопросов — уборка по решению владельца, вопросов приёмки нет.
## Публикация
нет
PR #1348: https://github.com/vdovets/Stratum/pull/1348; после мержа — sha merge.
## Дифф
- `scripts/dsh-sessions-ungrouped.mjs`, `scripts/dsh-sessions-ungrouped.test.mjs`, `docs/admin-scripts.md`, `docs/portal/tools.md`, `docs/scripts/registry.json`, `docs/history/2026-12-27-sessions-ungrouped-cleanup.md`, `docs/sessions/2026-12-28-sessions-ungrouped-cleanup.md`.
## Долги
- нет
проверено: lead, 2026-12-28, `node scripts/check-session-card.mjs` и `--status`.
Простыми словами: скрипт уборки сессий вне рабочего пространства готов к проверке.
