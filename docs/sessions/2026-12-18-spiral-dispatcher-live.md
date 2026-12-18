---
topic: Диспетчерская Spiral UI — проверка живой выкладки и журнал
branch: docs/spiral-dispatcher-live-1
worktree: .worktrees/spiral-dispatcher-live-1
pr: "#1055"
status: ждёт ревью
date: 2026-12-18
guards: логик 5, навигатор 5, методист 3 — P1 нет; P2/P3 закрыты или заведены долгом
приёмка: 0 вопросов, до/после — не требуется (docs-хвост после выкладки)
долгов заведено: 3 / в очередь: 3
---
# Сессия 2026-12-18 — хвосты выкладки «Диспетчерской» Spiral UI
## Цель и контракт
Цель: проверить живой контур после выкладки PR #1052 — рестарт DSH, `/dispatcher` и `/editorial` → 200, кнопка «Диспетчерская» и вкладка «Редакция» — и закрыть хвосты: `docs/history/2026-12-18-spiral-dispatcher-live.md`, карточка, доки портала. Контракт: живое дерево `/workspace/infra/spiral-home` не перезаписывать из git (там дополнительные вкладки); механику (`session-dispatcher.test.mjs` 13/13, плагин 50/50, smoke) не дублировать.
## План
1. Лог рестарта и контейнер: `dsh-restart-20261218.log`, старт PID1 11:45:12 UTC — done
2. HTTP с cookie: `/dispatcher` и `/editorial` → 200 — done
3. UI: бандл `@stratum/spiral-home/client.js` — «Диспетчерская», «Редакция», тема №97 — done
4. Журнал выкладки, карточки, доки портала (обновление страницы Ctrl+F5, портал после мержа) — done
5. Точка сборки: `inventory.mjs --write`, `--check` зелёный — done
6. Итог сессии: ИИ/математика — `session-ai-review.mjs --write` — done
7. Портал: `docs/portal/plugins.md` обновлён, `portal-sync --check` зелёный
## Сделано
- `docs/history/2026-12-18-spiral-dispatcher-live.md`: что выложено (PR #1052, живое дерево, бэкап, рестарт 11:45:12 UTC), как проверить (curl + браузер с Ctrl+F5), откат, портал после мержа.
- Карточка `docs/sessions/2026-12-18-spiral-dispatcher-ui.md` — `влито` (PR #1052, squash edcc0929); `docs/dsh-plugins.md`, `docs/portal/plugins.md` (живой профиль 0.9.0, без «Без ИИ» — долг ledger), `docs/recon/matrix.md|registry.md` (DC-125: `/editorial`); долги — `inbox/duty/ledger.md` (скрипт выкладки/отката + «да», портал после мержа, машинный учёт «Простыми словами»/«Без ИИ»); инциденты S-2026-12-0117..0119.
## Проверки
- `curl` с cookie: `/dispatcher` → 200, `/editorial` → 200; JSON: `ok:true`, тем 14 (7/7), тема №97 в очереди (`status: ждёт`); `limits` 2/3/5, работ 30, вопросов 0.
- Бандл со страницы содержит «Диспетчерская» (`spiral-dispatcher-registry`) и «Редакция» (`data-spiral-editorial`); в браузере — обновить страницу (Ctrl+F5).
- Проверено: 2026-12-18 11:50–11:51 UTC; рестарт — старт PID1 11:45:12 UTC (лог: 0/0, 0 сессий).
## Сомнения
- Живое дерево 0.9.0 — не origin/main: нет вкладки «Без ИИ» (долг ledger), есть дополнительные вкладки; не перезаписывали.
## Публикация
нет
## Дифф
- `docs/history/2026-12-18-spiral-dispatcher-live.md`, `docs/history/2026-12-18-session-ai-review-*.md`, `docs/sessions/2026-12-18-spiral-dispatcher-ui.md`, `docs/sessions/2026-12-18-spiral-dispatcher-live.md`, `docs/sessions/active.md`, `docs/dsh-plugins.md`, `docs/portal/plugins.md`, `docs/recon/matrix.md`, `docs/recon/registry.md`, `docs/recon/inventory.json`, `docs/recon/inventory-report.md`, `docs/spiral/incidents/2026-12.jsonl`.
Простыми словами: после выкладки всё на месте — диспетчерская и редакция открываются, данные приходят без ИИ; хвосты записаны, долги (скрипт отката, портал после слияния) заведены.
Без ИИ: рестарт и выкладка — прошлой сессией скриптами; проверка — `curl`, JSON, `/proc/1`, бандл; живое дерево не трогали.
