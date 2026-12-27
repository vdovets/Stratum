---
topic: Сессии и рабочие пространства DSH — починка создания, реестра, папок и companion
branch: fix/sessions-repair-1350
worktree: .worktrees/sessions-repair
pr: —
status: в работе
state: active
last-touched: 2026-12-28
date: 2026-12-28
guards: не запускались
приёмка: 0 вопросов — владелец сказал идти по плану полностью
долгов заведено: 0 / в очередь: 0
---
# Сессия 2026-12-28 — починка логики сессий и рабочих пространств DSH
## Цель и контракт
Владелец: «идём по плану всё, что предложил, от 1 и до полного порядка». Чиним создание сессий в обход workspace, реестр (призраки/мёртвый архив), папки и companion; данные — с бэкапом и откатом, рестарт — через guard.
## План
1. Этап 1: `session-archive-next`, `plane-engine`, бот, `api-smoke` → `workspaceId`; тесты.
2. Этап 3: папки — владелец по реестру, не скрывать невидимые строки; тесты.
3. Этап 4: companion по реестру; guard `--allow-running`/`--allow-recent`; тесты.
4. Этап 2: ремонт реестра при остановленном DSH (entrypoint-хук), рестарт + досылка промта.
Портал: продуктовые правки — только после проверки/мержа (docs/history).
## Сделано
- Причина: `session/create` с `cwd` не привязывает к workspace; уборка удаляет каталоги при живом DSH → призраки; папки скрывают архивные/пустые.
- Этап 1: `session-archive-next` → `workspace/create` + `workspaceId`; `plane-engine` — `workspaceId`; бот и `api-smoke` — workspaceId с фолбэком; тесты зелёные.
- Этап 3: папки 0.1.3 — владелец по `workspace.sessionIds`, `folderShowsSession`, скрытие только показанных; 18/18.
- Этап 4: companion 0.1.12 — реестр + «Разгруппировано», VSIX пересобран; cleanup-скрипт — guard.
## Проверки
- 12/12 (session-archive-next + cleanup), 18/18 (папки), 10/10 (general), 61/61 (plane), `check-secrets.sh` — чисто.
## Сомнения
- Правка реестра требует остановленного DSH: entrypoint-хук + Portainer restart; откат — `dsh-sessions-repair.mjs --rollback <backup>`.
## Публикация
нет
## Дифф
- scripts/session-archive-next.mjs(+test), scripts/plane-engine.mjs, scripts/api-smoke.mjs, projects/tgbridge/src/features/general.js, infra/dsh-session-folders/*, infra/vscode-dsh-sessions/*, test/dsh-sessions.vsix, scripts/dsh-sessions-ungrouped.mjs(+test), scripts/dsh-sessions-repair*.mjs.
## Долги
- нет
проверено: lead, 2026-12-28, тесты выше
Простыми словами: чиним создание сессий, уборку, папки, companion; реестр — при остановленном DSH.
Без ИИ: dry-run, тесты, сверки — скриптами; ИИ — разбор и формулировки.
