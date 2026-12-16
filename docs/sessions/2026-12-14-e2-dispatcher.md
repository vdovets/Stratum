---
topic: E2.4.4 — снять диспетчерскую, сохранить контроль
branch: feat/e2-dispatcher-1
worktree: .worktrees/e2-dispatcher-1
date: 2026-12-14
guards: не запускались
status: в работе
---
## Цель
Удалить UI-панель «в фоне» из @stratum/control, не потеряв host-логику
audit/guards/budgets/subagent/idle/secret.
## Контракт
Только Client UI + версия/доки; host index.js и его тесты не удаляем. Живой профиль — отдельное «да».
## План
1) удалить dispatcher client/slot — done; 2) тесты/доки/версия — done (50/50); 3) PR — в работе.
## Сделано
Удалён dispatcher-блок client.js и слот; panel-dispatcher.test заменён на no-dispatcher.test; версия 0.7.3; docs/portal обновлены; host index не тронут.
## Проверки
`node --test infra/dsh-control/test/*.test.mjs` — 50/50; `node --check client.js`; слот отсутствует.
## Открыто
Полный разбор @stratum/control: панель снять, host-сервисы перенести в Spiral-плагины (один блок с галками или мини-плагины); стоп субагента вернуть, если нет в стандартном UI. Второе мнение по embedding: ноутбук на связи, демон Perplexity не запущен (`pwm serve-mcp`); повторить после запуска.
## Сомнения
Диспетчерская была только UI; host-логика независима.
## Приёмка
приёмка: 5 вопросов, до кода — inbox/acceptance/2026-12-14-e2-dispatcher.md
## Публикация
нет
долгов заведено: 0 / в очередь: 0
## Дифф
`infra/dsh-control/client.js`, удалить panel test/добавить no-dispatcher test, docs/version.
Простыми словами: убираем окно «в фоне», оставляя все защиты и бюджеты.

## Дизайн C (14.12)
Гибрид C и правила галок внесены в `docs/experiments/e2-control-disassembly.md`; большой перенос не начат до фиксации дизайна; PR #811 — draft.
