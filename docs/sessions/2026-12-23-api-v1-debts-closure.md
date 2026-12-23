---
topic: Закрытие остатка долгов API v1 (Диспетчерская 0.2.4, Spiral Home 0.19.0 live)
branch: docs/api-v1-debts-closure-59
worktree: .worktrees/api-v1-debts-closure-59
pr: #1223
status: handoff
state: waiting
last-touched: 2026-12-23
date: 2026-12-23
guards: логик 3, навигатор 3, методист 3
приёмка: 0 вопросов — live verify ok ts 06:07:57Z (spiral 0.19.0, plugin 0.2.4, dispatcherWorks 9, apiPlugins 6, apiPaths 14=expectedPaths 14, apiProxies 4, oldStatus 405); карточки dispatcher/p3/approval закрыты (выложено, archived); docs/history/portal/plan/ledger обновлены
долгов заведено: 0 / в очереди: 0
---
# Закрытие остатка долгов API v1 — 2026-12-23
## Цель и контракт
Зафиксировать live-выкладку Диспетчерской 0.2.4 и Spiral Home 0.19.0 (0.18.0 в составе) и закрыть карточки трёх долгов API v1; новые права/маршруты не добавлять, только документация и карточки.
## Сделано
- Live: установлены `dsh-spiral-dispatcher` 0.2.4 и `spiral-home` 0.19.0 (`dsh-install-plugins.sh 20261223-api-v1-debts-060`); обёртка `api-v1-debts-060-restart.sh` — `guard ok try 13` 06:06:41Z, `wrap done` 06:07:52Z, `var/deferred-live.json` ok 06:07:48Z; `verify-stratum-live.mjs` ok 06:07:57Z (spiral 0.19.0, plugin 0.2.4, state 0.19.0, dispatcherWorks 9, apiPlugins 6, apiPaths 14=expectedPaths 14, apiProxies 4, apiHealth true, oldStatus 405).
- Live-пробы: GET `/api/stratum/v1/tags/state` → 200 ok (version 1.33.6); GET `/api/stratum/v1/spiral-home/approval/list` → 200 `{"ok":true,"items":[]}`; старый `/api/stratum-*` → 405 (в verify).
- Обновлены `docs/history/2026-12-23-api-v1-debts.md`, `docs/portal/plugins.md` (live-статусы 0.2.4/0.19.0, убран дубль P3), `docs/program/plan.json`, `docs/approvals.md`, `docs/content-language.md`, `docs/sessions/active.md`; ledger вне git.
- Карточки закрыты: `docs/sessions/2026-12-23-dispatcher-optimistic-rename.md` (выложено, archived, a612bfd8 / PR #1220), `docs/sessions/2026-12-23-p3-translations-ui.md` (выложено, archived, ca7f81ac / PR #1221), `docs/sessions/2026-12-23-api-approval-telegram.md` (выложено, archived, 19f26a17 / PR #1222).
- PR: https://github.com/vdovets/Stratum/pull/1220, https://github.com/vdovets/Stratum/pull/1221, https://github.com/vdovets/Stratum/pull/1222.
## Сомнения
Telegram approval отправляет карточку в тему «Алерты» без привязки к сессии; при включённом `x-approval-token` мост вернёт 403 — останется CLI. Веб-карточка DSH approval не сделана — долг. Тесты и код в этом PR не менялись (только документация).
## Проверки
- `node scripts/verify-stratum-live.mjs` — verify ok 06:07:57Z; `node --test infra/spiral-home/test/*.test.mjs infra/dsh-spiral-dispatcher/test/*.test.mjs scripts/memory-search.test.mjs scripts/verify-stratum-live.test.mjs` — 14+122+26+3 (ожидаемо 165/165); `node scripts/pr-ready.mjs --scope=own`, `check-secrets.sh`, `links-check.mjs`, `check-session-card.mjs --all` — чисто.
## Публикация
нет
## Дифф
docs/{history/2026-12-23-api-v1-debts.md,portal/plugins.md,program/plan.json,approvals.md,content-language.md,sessions/2026-12-23-api-approval-telegram.md,sessions/2026-12-23-p3-translations-ui.md,sessions/2026-12-23-dispatcher-optimistic-rename.md,sessions/2026-12-23-api-v1-debts-closure.md,sessions/active.md}; ledger вне git.
## Долги
- DSH-карточка approval в вебе для HTTP-записи — перенесён (docs/sessions/2026-12-22-api-v1-write.md).
Простыми словами: все три долга API v1 выложены в live, проверены и закрыты; осталась только веб-карточка approval в DSH.
Без ИИ: рестарт, verify, live-пробы, тесты и проверки — скриптами; ИИ — только документация.
