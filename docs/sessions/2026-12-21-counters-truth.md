---
topic: Честные счётчики дел — портал читает ledger, deriveState, tasks status, страж
branch: fix/counters-truth-1 → docs/counters-close-1
worktree: .worktrees/counters-truth-1
pr: "#1116 — влит 587455f"
status: влито
state: archived
last-touched: 2026-12-20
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
4. `scripts/counters-guard.mjs` + тест + `pr-ready` — сделано; таймер `counters-guard.timer` установлен 21.12 00:02 (enabled/active, Result=success, бэкап 20261221-000223-counters-guard)
5. Статья RU/EN в `journal/drafts/98-*` + topics-backlog; docs/CHANGELOG портала — сделано
6. PR #1116 влит (587455f2); ledger-долг 243 закрыт каноном (open 97); портал 1.47.3 выложен, live 97; handoff 475 — готов
Портал: `portal-sync --check` — после правок (страница «Долги», CHANGELOG)
## Проверки
- node: dispatcher/guard/pr-ready/session-close 37/37 pass; `pr-ready` ok; `portal-sync` ok; `counters-guard --check --require-ledger` ok (ledger open=97, tasks 34/34); CI PR #1116 10/10 зелёные; `check-secrets` чисто; Python-парсер fixture 2/6/2 и syntax на хосте; live-портал: «Открытых долгов: 97», «Бэклог (история)»; таймер enabled/active, smoke Result=success.
## Сомнения
- Python в контейнере нет — парсер проверится на хосте и в CI (portal test); ledger вне git, поэтому в CI страница показывает «недоступен».
## Публикация
587455f2
## Дифф
- scripts (dispatcher/guard/install/pr-ready/deploy), docs/portal, docs/tasks, infra/reglament, journal, карточка.
## Долги
- нет
проверено: агент, тесты node и проверки PR, 2026-12-21
Простыми словами: чиним врущие счётчики: портал читает настоящий ledger, завершённые сессии не числятся активными, задачи полны, страж следит.
