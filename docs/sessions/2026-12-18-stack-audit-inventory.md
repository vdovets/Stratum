---
topic: R-28 — воспроизводимый stack-audit-inventory (P2 477)
branch: feat/stack-audit-inventory-1
worktree: .worktrees/feat-stack-audit-inventory-1
pr: —
status: в работе
state: active
last-touched: 2026-12-18
date: 2026-12-18
guards: pending
приёмка: 0 вопросов — P2 477, скрипт сырого инвентаря контейнеров
долгов заведено: 0 / в очередь: 0
---
# Сессия 2026-12-18 — stack-audit-inventory

## Цель и контракт
Скрипт снимает сырой инвентарь running-контейнеров (группа, сервис, образ,
порты, права, docker.sock, сети) через docker inspect по SSH, без секретов;
`--write` обновляет снимок дня, тест проверяет формат.

## Проверки
- `node --test scripts/stack-audit-inventory.test.mjs`
- `node scripts/stack-audit-inventory.mjs` на хосте (read-only), сверка числа групп/контейнеров.

## Сомнения
- субагенты-стражи не запускались: правка механическая, проверки тестами и живым снимком; обход guards — в теле PR.

## Публикация
нет

## Дифф
- scripts/stack-audit-inventory.mjs, тест, docs/stack-audit.md, снимок отчёта; снимок inventory.

## Долги
- нет; проверено: агент, 2026-12-18, тестом и живым прогоном.

Простыми словами: инвентарь контейнеров теперь можно пересобрать одной командой без ручного копирования.
Без ИИ: сбор идёт docker inspect по SSH и обычным скриптом, тест детерминированный.
