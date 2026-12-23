---
topic: Закрытие веб-карточки API v1 approval (Spiral Home 0.20.0 live)
branch: docs/api-v1-web-close-62
worktree: .worktrees/api-v1-web-close-62
pr: #1226
status: handoff
state: waiting
last-touched: 2026-12-23
date: 2026-12-23
guards: логик 3, навигатор 3, методист 3
приёмка: 0 вопросов — live verify ok ts 06:28:47Z (spiral 0.20.0, plugin 0.2.4, apiPlugins 6, apiPaths 14=expectedPaths 14, apiProxies 4); /state approvals ok, decide 404/400; карточка web approval закрыта (выложено, archived, 3d317ca9); history/portal/plan/ledger обновлены, долгов API v1 не осталось
долгов заведено: 0 / в очереди: 0
---
# Закрытие веб-карточки API v1 approval — 2026-12-23
## Цель и контракт
Зафиксировать live-выкладку Spiral Home 0.20.0 с веб-карточкой approval в Spiral UI и закрыть последний долг API v1; новые права/маршруты не добавлять, только документация и карточки.
## Сделано
- Live: установлен Spiral Home 0.20.0 (`dsh-install-plugins.sh 20261223-api-v1-web-061`, бэкап 0.19.0); обёртка `api-v1-web-061-restart.sh` — `guard ok try 1` 06:27:33Z, `wrap done` 06:28:38Z, `var/deferred-live.json` ok 06:28:34Z; `verify-stratum-live.mjs` ok 06:28:47Z (spiral 0.20.0, plugin 0.2.4, state 0.20.0, dispatcherWorks 11, apiPlugins 6, apiPaths 14=expectedPaths 14, apiProxies 4, apiHealth true, oldStatus 405).
- Live-пробы: `/api/stratum-spiral-home/state` → 200, version 0.20.0, `approvals: {"ok":true,"items":[]}`; `POST /api/stratum-spiral-home/approvals/decide` с несуществующим id → 404 `not-found`, с `decision:"bogus"` → 400 `bad-decision` (approval не создан).
- Обновлены `docs/history/2026-12-23-api-approval-web.md`, `docs/history/2026-12-23-api-v1-debts.md`, `docs/approvals.md`, `docs/portal/plugins.md` (live 0.20.0), `docs/program/plan.json`, `docs/sessions/active.md`; ledger вне git.
- Карточка закрыта: `docs/sessions/2026-12-23-api-approval-web.md` (выложено, archived, 3d317ca9 / PR #1225).
- PR: https://github.com/vdovets/Stratum/pull/1225 (squash 3d317ca9).
## Сомнения
Веб-решение и Telegram-карточка не закрывают друг друга автоматически: канал, ответивший первым, меняет статус, второй получит not-pending — это one-shot контракт. Reason виден только владельцу в `/state`; v1 `approval/list` без reason/note сохранён. Последний долг API v1 закрыт; новых долгов нет.
## Проверки
- `node scripts/verify-stratum-live.mjs` — verify ok 06:28:47Z; `node --test infra/spiral-home/test/*.test.mjs infra/dsh-spiral-dispatcher/test/*.test.mjs scripts/memory-search.test.mjs scripts/verify-stratum-live.test.mjs` — 125+14+26+3=168/168; `node scripts/pr-ready.mjs --scope=own`, `check-secrets.sh`, `links-check.mjs`, `check-session-card.mjs --all` — чисто.
## Публикация
нет
## Дифф
docs/{history/2026-12-23-api-approval-web.md,history/2026-12-23-api-v1-debts.md,approvals.md,portal/plugins.md,program/plan.json,sessions/2026-12-23-api-approval-web.md,sessions/2026-12-23-api-v1-web-closure.md,sessions/active.md}; ledger вне git.
## Долги
- нет
проверено: 2026-12-23, `node scripts/verify-stratum-live.mjs` (verify ok 06:28:47Z).
Простыми словами: последний долг API v1 — одобрение записи в веб-панели DSH — выложен и проверен; осталось только влить закрывающую документацию.
Без ИИ: рестарт, verify, live-пробы, тесты и проверки — скриптами; ИИ — только документация.
