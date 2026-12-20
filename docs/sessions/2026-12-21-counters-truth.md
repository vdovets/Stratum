---
topic: Честные счётчики дел — портал читает ledger, deriveState, tasks status, страж
branch: fix/counters-truth-1
worktree: .worktrees/counters-truth-1
pr: —
status: в работе
state: active
last-touched: 2026-12-21
date: 2026-12-21
guards: логик 5 (P1 2), навигатор 7 (P1 1), методист 1 (P2 1) — P1 исправлены
приёмка: 9 вопросов, написаны до кода; статусы обновлены после кода — --allow-late-acceptance (inbox/acceptance/2026-12-21-counters-truth.md)
долгов заведено: 0 / в очередь: 0
---
# Сессия 2026-12-21 — честные счётчики дел
## Цель и контракт
Цель: устранить расхождение счётчиков дел (портал/диспетчер/задачи) и поставить страж + статью.
Контракт: портал читает ledger (канон), `deriveState` не считает завершённые активными, `status.json` полон, страж ловит дрейф; live-портал выложен; 475/Caddy/tgbridge не трогаем.
## План
1. Портал «Долги»: парсер ledger в Python + копия ledger в deploy; тесты — сделано
2. `deriveState` финальных статусов + тесты dispatcher — сделано
3. `tasks-report.mjs --write` → `docs/tasks/status.json`; registry задачи стража — сделано (34/34)
4. `scripts/counters-guard.mjs` + тест + `pr-ready` — сделано; таймер `counters-guard.timer` — установка после мержа PR (бэкап/smoke/откат)
5. Статья RU/EN в `journal/drafts/98-*` + topics-backlog; docs/CHANGELOG портала — сделано
6. Проверки/ревью/стражи/PR автомерж; ledger-закрытие 243, live deploy портала и таймер — после мержа; handoff — готов
Портал: `portal-sync --check` — после правок (страница «Долги», CHANGELOG)
## Проверки
- node: dispatcher/guard/pr-ready/session-close 37/37 pass; `pr-ready` ok; `portal-sync` ok; `counters-guard --check` ok (ledger open=98, tasks 34/34); `check-secrets` чисто; карточка ≤40 строк; Python-парсер на хосте: fixture 2/6/2, syntax build/test_portal ok; Python-тесты портала — CI.
## Сомнения
- Python в контейнере нет — парсер проверится на хосте и в CI (portal test); ledger вне git, поэтому в CI страница показывает «недоступен».
## Публикация
нет
## Дифф
- scripts (dispatcher/guard/install/pr-ready/deploy), docs/portal, docs/tasks, infra/reglament, journal, карточка.
## Долги
- нет
проверено: агент, тесты node и проверки PR, 2026-12-21
Простыми словами: чиним врущие счётчики: портал читает настоящий ledger, завершённые сессии не числятся активными, задачи полны, страж следит.
