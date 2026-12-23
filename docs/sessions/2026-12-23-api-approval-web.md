---
topic: Веб-карточка API v1 approval в Spiral UI (Spiral Home 0.20.0)
branch: feat/api-approval-web-61
worktree: .worktrees/api-approval-web-61
pr: #1225
status: выложено
state: archived
last-touched: 2026-12-23
date: 2026-12-23
guards: логик 3, навигатор 3, методист 3
приёмка: 0 вопросов — «Обзор» показывает pending approval (action/reason/срок) из снимка /state; кнопки Разрешить/Отклонить → POST /api/stratum-spiral-home/approvals/decide (owner-web, one-shot store), истёкшие без кнопок; v1 approval/list без reason/note; тесты api-approval 7/7, Spiral Home 125/125
долгов заведено: 0 / в очереди: 0
---
# Веб-карточка API v1 approval — 2026-12-23
## Цель и контракт
Закрыть последний долг API v1: pending approval для HTTP-записи решает владелец в веб-интерфейсе DSH, а не только Telegram/CLI; один и тот же one-shot store, API сам себя не одобряет, v1 approval/list по-прежнему не отдаёт reason/note.
## Сделано
- `api-approval.mjs`: `pendingApprovals(root, {now})` — pending с `reason` для владельца (fail-closed store).
- `api-write.mjs`: `approvalDecideHandler({root, by:'owner-web', now})` — решение allow/reject с картой ошибок 400/404/409/500; пишет `decidedBy: owner-web`.
- `index.js`: снимок `/state` содержит `approvals`; новый legacy-маршрут `POST /api/stratum-spiral-home/approvals/decide` (v1 OpenAPI 14 путей не меняется), версия 0.20.0.
- `client.js`: карточка «Подтверждения API v1» в «Обзоре» (`data-spiral-approvals`, `data-approval-allow/reject`): action, reason, срок, статус, кнопки; после решения снимок обновляется.
- Тесты: api-approval 7/7, Spiral Home 125/125; version-тесты 0.20.0.
- Доки: `docs/approvals.md`, `docs/portal/plugins.md`, `docs/program/plan.json`, CHANGELOG.
## Сомнения
Веб-решение не закрывает карточку в Telegram (и наоборот): канал, ответивший первым, меняет store, второй видит not-pending при нажатии; это тот же one-shot контракт, что CLI/Telegram. Reason показывается только владельцу в снимке /state, v1 list без reason/note сохранён.
## Проверки
- `node --test infra/spiral-home/test/*.test.mjs` — 125/125; `node --check index.js client.js api-write.mjs api-approval.mjs`; `node scripts/pr-ready.mjs --scope=own`, `check-secrets.sh`, `links-check.mjs`, `check-session-card.mjs --all` — чисто.
## Публикация
3d317ca9
## Дифф
infra/spiral-home/{api-approval.mjs,api-write.mjs,index.js,client.js,package.json,api/manifest.json,api/openapi.json,CHANGELOG.md,test/*}; docs/{approvals.md,portal/plugins.md,program/plan.json,sessions/2026-12-23-api-approval-web.md,sessions/active.md}.
## Долги
- нет
проверено: 2026-12-23, `node --test infra/spiral-home/test/*.test.mjs` (125/125).
Простыми словами: запрос на запись через API теперь можно одобрить или отклонить прямо в веб-панели DSH, не заходя в Telegram или терминал.
Без ИИ: тесты, проверки, инвентарь и версии — скриптами; ИИ — только код карточки и документация.
