---
topic: "Порядок в очереди долгов: стоп-цикл log-watch, канон закрытых ссылок, GH-07"
branch: chore/lead-order-1219
worktree: .worktrees/lead-order-1219
pr: "#1103 — влит a3173e6"
status: влито
date: 2026-12-18
last-touched: 2026-12-18
state: archived
guards: логик 4, навигатор 4, методист 3
приёмка: 0 вопросов — прямой запрос владельца «наведи порядок», полный доступ
долгов заведено: 0 / в очередь: 0
---
# Сессия 2026-12-18 — порядок в долгах и стоп-цикл сторожа
## Цель и контракт
Цель: убрать цикл в регламенте и сделать счёт долгов честным. Контракт: `log-watch` не читает свой лог; закрытые ссылкой долги не считаются открытыми; GH-07 не путает «впереди/позади»; тесты зелёные.
## Сделано
- `scripts/log-watch.mjs`: `scanLogs()` пропускает `log-watch.log` (сигнал→алерт→новый сигнал больше не зацикливается).
- `scripts/lib/duty-ledger.mjs`: канон очереди — `- [ ]`, закрытая ссылкой `(строка N)`/`(N/M/...): ЗАКРЫТО`/`СДЕЛАНО`, не открыта; «строка N дополнена» — не закрытие.
- `scripts/debt-sweep.mjs`, `scripts/session-dispatcher.mjs` используют канон; `github-audit.mjs` GH-07 читает `[behind, ahead]`.
- `docs/tasks/README.md`; `docs/scripts/registry.json` пересобран.
## Проверки
- `node --test scripts/log-watch.test.mjs scripts/debt-sweep.test.mjs scripts/session-dispatcher.test.mjs scripts/github-audit.test.mjs` — 36/36.
- `node scripts/scripts-catalog.mjs --write`, `node scripts/pr-ready.mjs --scope=own`.
## Сомнения
- `log-watch` на хосте подхватит правку после синхронизации `/workspace` и следующего запуска таймера.
## Публикация
нет
## Дифф
- `scripts/log-watch.mjs`, `scripts/lib/duty-ledger.mjs`, `scripts/debt-sweep.mjs`, `scripts/session-dispatcher.mjs`, `scripts/github-audit.mjs`, тесты, `docs/tasks/README.md`, `docs/scripts/registry.json`.
## Долги
- нет
проверено: агент, 2026-12-18, тесты и проверки скриптами
Простыми словами: сторож перестал читать сам себя, закрытые долги считаются закрытыми, GH-07 не врёт.
Без ИИ: тесты, разбор ledger, проверки git/GitHub — скриптами; ИИ — только формулировки и правка кода.
