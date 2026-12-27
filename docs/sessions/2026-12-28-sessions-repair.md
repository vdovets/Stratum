---
topic: Сессии и рабочие пространства DSH — починка создания, реестра, папок и companion
branch: fix/sessions-repair-1350
worktree: .worktrees/sessions-repair
pr: '#1350'
status: handoff
state: active
last-touched: 2026-12-28
date: 2026-12-28
guards: не запускались
приёмка: 0 вопросов — владелец сказал идти по плану полностью
долгов заведено: 0 / в очередь: 0
---
# Сессия 2026-12-28 — починка логики сессий и рабочих пространств DSH
## Цель и контракт
Владелец: «идём по плану всё, что предложил, от 1 и до полного порядка». Создание сессий через workspaceId, ремонт реестра (призраки/мёртвый архив), папки, companion; бэкап и откат, рестарт через Portainer API.
## План
1. Этап 1: session-archive-next, plane-engine, бот, api-smoke → workspaceId; тесты.
2. Этап 3: папки — владелец по реестру, не скрывать невидимые строки; тесты.
3. Этап 4: companion по реестру; guard --allow-running/--allow-recent; тесты.
4. Этап 2: ремонт реестра при остановленном DSH, рестарт + досылка промта.
Итог сессии: ИИ/математика — факты и проверки скриптами; ИИ — только суждение.
Портал: продуктовые правки — после проверки/мержа (docs/history).
## Сделано
- Причина: session/create с cwd не привязывает к workspace; уборка удаляет каталоги при живом DSH → призраки; папки скрывают архивные/пустые. Этапы 1: session-archive-next/plane-engine/бот/api-smoke — workspaceId; папки 0.1.3 (folderShowsSession, реестр); companion 0.1.12 (реестр + «Разгруппировано»); cleanup guard.
- Этап 2 выполнен: orchestrator-контейнер остановил DSH, repair применил attach 2, archived 288→219, папки 40→37, затем старт и prompt; бэкап inbox/backups/20261227T232325Z-dsh-sessions-repair.
## Проверки
- Тесты: 12/12, 18/18, 10/10, 61/61; check-secrets чисто; code-review/ui-review не запускались.
- Live: items 1216 (regular 250), призраков 0, /workspace 225, archived 219 (dead 0), папок 37; /api/stratum-folders/state → 200 version 0.1.3; 8c611378 и 67213b7b в /workspace; prompt доставлен (6 попыток).
## Сомнения
- Поведение «Перехода» (текущее/последнее пространство) оставлено как есть; откат ремонта — dsh-sessions-repair.mjs --rollback <backup> при остановленном DSH.
## Публикация
нет
## Дифф
- scripts/session-archive-next.mjs(+test), scripts/plane-engine.mjs, scripts/api-smoke.mjs, projects/tgbridge/src/features/general.js, infra/dsh-session-folders/*, infra/vscode-dsh-sessions/*, test/dsh-sessions.vsix, scripts/dsh-sessions-ungrouped.mjs(+test), scripts/dsh-sessions-repair*.mjs (мост/оркестратор/промт).
## Долги
- нет
проверено: lead, 2026-12-28, тесты и live-снимок выше
Простыми словами: чиним создание сессий, реестр, папки и companion; ремонт данных выполнен при остановленном DSH.
Без ИИ: dry-run, тесты, сверки и ремонт — скриптами; ИИ — разбор и формулировки.
