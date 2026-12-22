---
topic: Закрытие API v1 этап 2 read-only (Spiral 0.14.0, live)
branch: docs/api-v1-stage2-close-37
worktree: .worktrees/api-v1-stage2-close-37
pr: #1200
status: влито
state: archived
last-touched: 2026-12-22
date: 2026-12-22
guards: логик 3, навигатор 3, методист 3
приёмка: 0 вопросов — live verify ok state 0.14.0, apiPaths 7, guards/noai/reglament/models-health; docs/history/portal/plan обновлены
долгов заведено: 1 / в очереди: 1
---
# Закрытие API v1 этап 2 read-only — 2026-12-22
## Цель и контракт
Зафиксировать live-выкладку Spiral Home 0.14.0 и закрыть карточку этапа 2 read-only; запись через approval остаётся отдельным долгом.
## Сделано
- Live: Spiral 0.14.0 из main (PR #1199 squash 8c462f08), рестарт DSH; verify ok ts 17:32:23Z и 17:43Z — state 0.14.0, apiPaths 7 (OpenAPI; всего 10 маршрутов v1), guards/noai/reglament/models-health, old 405, apiHealth true; ioainet_io README на месте.
- Обновлены `docs/history/2026-12-22-api-v1.md`, `docs/portal/plugins.md`, `docs/program/plan.json`, карточка этапа (`status: выложено`, `state: archived`, публикация 8c462f08); `inbox/duty/ledger.md` — read-only этап 2 закрыт, запись/манифесты остаются.
- Долг: `docs/sessions/2026-12-22-api-v1-write.md` (запись через approval и манифесты остальных плагинов).
## Сомнения
Промт-подсказка ожидал `apiPaths 10`, но реально 7 путей OpenAPI (10 всего маршрутов v1 с openapi/plugins/health); в live-отчёте исправлено на фактические 7 путей, ложного утверждения нет.
## Проверки
- `node .cache/verify-spiral-0127.mjs` — verify ok (state 0.14.0, apiPaths 7, apiHealth true, old 405); restart.log — verify ok 17:32:23Z; `test -f /root/ioainet_io/README.md` — ok.
- `node scripts/pr-ready.mjs` — чисто; `bash scripts/check-secrets.sh` — чисто.
## Публикация
9c8ee773
## Дифф
docs/{history/2026-12-22-api-v1.md,portal/plugins.md,program/plan.json,sessions/2026-12-22-api-v1-stage2.md,sessions/2026-12-22-api-v1-stage2-close.md}; ledger вне git.
## Долги
- нет; проверено: агент 2026-12-22, verify 0127 и restart.log; запись через approval — перенесён в docs/sessions/2026-12-22-api-v1-write.md.
Простыми словами: этап 2 API v1 работает в live, проверен после рестарта, карточка закрыта; запись через approval осталась отдельным долгом.
Без ИИ: установка, рестарт, verify, сверка OpenAPI и ledger — скриптами; ИИ — только оформление.
