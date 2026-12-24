---
topic: автоматические PR регламента: обход preflight с причиной (нет DSH-сессии) и свежая ветка слота
branch: fix/reglament-preflight-branch-115
worktree: .worktrees/reglament-preflight-branch-115
pr: #1278
status: влито
state: archived
last-touched: 2026-12-24
date: 2026-12-24
guards: логик 5, навигатор 5, методист 3
приёмка: 0 вопросов — journal-slot-check/analytics-refresh/journal-polygon/debt-sweep/portal-pulse передают --allow-no-preflight с причиной в теле PR «preflight-bypass:»; createSlotRowPr удаляет старую ветку слота без PR и стартует от origin/main; тесты 28/28 + reuse 1/1
долгов заведено: 0 / в очереди: 69 (ledger, вне git)
---
# Автоматические PR регламента: preflight-bypass — 2026-12-24
## Цель и контракт
Смоук таймера `journal-slot-check` после #1273 показал: автоматический запуск без DSH-сессии валит `pr-ready` шаг «Простыми словами» (`DSH_SESSION_ID` пуст → fail-closed) и на старой ветке слота — «карточки сессий». Контракт: все автоматические PR регламента (`journal-slot-check`, `analytics-refresh-run.sh`, `journal-polygon-run.sh`, `debt-sweep.mjs`, `portal-pulse.mjs`) передают `--allow-no-guards` и `--allow-no-preflight` с причиной (≥8 символов), а в теле PR есть строка `preflight-bypass: <причина>`; `createSlotRowPr` удаляет старую удалённую ветку слота без PR и создаёт свежую от `origin/main` (старый код повторного запуска оставлял невалидную ветку).
## План
- [x] `scripts/journal-slot-check.mjs`: `dropStaleSlotBranch`, свежая ветка от `origin/main`, `--allow-no-preflight`, `preflight-bypass:`.
- [x] `scripts/analytics-refresh-run.sh`, `scripts/journal-polygon-run.sh`, `scripts/debt-sweep.mjs`, `scripts/portal-pulse.mjs`: `--allow-no-preflight` + `preflight-bypass:` (и guards-причина в теле).
- [x] Тесты: `journal-slot-check` + `journal-slot-reuse` + `reglament-preflight-bypass` + `debt-sweep` + `portal-pulse` + `analytics-refresh-run` — 28/28; reuse — 1/1.
- [x] `check-session-card`, `check-secrets`, `sessions-index`, `inventory`, `maps-sync`.
- [ ] PR и зелёные проверки; после мержа — повторная установка `journal-slot-check.timer` (`install-journal-slot-timer.sh --apply`), смоук должен пройти; долг 581 и регламентные долги закрыть после подтверждения.
Портал: продуктовая страница не меняется; отдельная страница не нужна.
## Сделано
- Автоматические ветки регламента проходят preflight без DSH-сессии и не переиспользуют невалидную старую ветку слота.
## Сомнения
- `preflight-bypass` осознанно обходит только свой слой (`scope: own`), репозиторные шаги остаются; причина записывается в тело PR и в bypass-журнал.
- Смоук установки запускается на хосте: он может создать PR для старого пропуска 2026-12-20 00:00 — это ожидаемо после включения окна 7 дней.
## Проверки
- `node --test scripts/journal-slot-check.test.mjs scripts/journal-slot-reuse.test.mjs scripts/reglament-preflight-bypass.test.mjs scripts/debt-sweep.test.mjs scripts/portal-pulse.test.mjs scripts/analytics-refresh-run.test.mjs` — 28/28; `node --test scripts/journal-slot-reuse.test.mjs` — 1/1.
## Публикация
a564ac19
## Дифф
scripts/journal-slot-check.mjs; scripts/journal-slot-reuse.test.mjs; scripts/reglament-preflight-bypass.test.mjs; scripts/analytics-refresh-run.sh; scripts/journal-polygon-run.sh; scripts/debt-sweep.mjs; scripts/portal-pulse.mjs; карточка; закрытие карточки analytics-uptime (влита).
## Долги
- нет
проверено: 2026-12-24, тесты 28/28 и reuse 1/1; хост не тронут, кроме восстановления старого таймера (enabled/active)
Простыми словами: автоматические задачи регламента падали при открытии PR, потому что проверка требовала живую DSH-сессию, а у таймера её нет; теперь все автоматические PR передают причину обхода, и она записывается в тело PR. Ещё скрипт сторожа журнала теперь не спотыкается о старую ветку слота: удаляет её (если PR не было) и создаёт свежую. После мержа переустановлю таймер — смоук должен пройти.
Без ИИ: тесты 28/28 + 1/1, check-session-card, check-secrets, check-docs-structure, проверки — скриптами; ИИ — только код и тексты.
