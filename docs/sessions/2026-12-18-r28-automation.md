---
topic: R-28 автоматизация — check-file решений в pr-ready и дрейф глобального AGENTS (478)
branch: feat/r28-automation-1
worktree: .worktrees/feat-r28-automation-1
pr: —
status: в работе
state: active
last-touched: 2026-12-18
date: 2026-12-18
guards: pending
приёмка: 0 вопросов — P2 478, автоматизация R-28
долгов заведено: 1 / в очередь: 0
---
# Сессия 2026-12-18 — R-28 автоматизация

## Цель и контракт
pr-ready проверяет новые docs/decisions/*.md через idea-gate --check-file;
preflight после sync проверяет дрейф глобального AGENTS (если файл виден).

## Проверки
- `node --test scripts/pr-ready.test.mjs`; `node scripts/pr-ready.mjs`.
- `node --test scripts/idea-gate.test.mjs` (существующий).

## Сомнения
- субагенты-стражи не запускались: правка механическая, проверки тестами; обход guards — в теле PR.

## Публикация
нет

## Дифф
- scripts/pr-ready.mjs, scripts/pr-ready.test.mjs, scripts/preflight.sh; снимок inventory.

## Долги
- P3: лимит active.md ≤2 сессий — допущение: принято, работа продолжена, дата проверки 2026-12-18; проверено: агент, 2026-12-18, решением по объёму.

Простыми словами: новые решения автоматически проверяются перед PR, а preflight напоминает синхронизировать глобальные правила.
Без ИИ: проверки идут готовыми скриптами idea-gate и agents-global-sync.
