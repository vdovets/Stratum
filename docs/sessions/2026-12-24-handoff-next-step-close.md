---
topic: Закрытие live-выкладки session-handoff 0.2.7
branch: docs/handoff-next-step-80
worktree: .worktrees/handoff-next-step-close-80
pr: #1247
status: handoff
state: waiting
last-touched: 2026-12-24
date: 2026-12-24
guards: логик 3, навигатор 4, методист 2
приёмка: 0 вопросов — live 0.2.7: verify ok 06:28:45Z, v1 /plugins session-handoff 0.2.7, state 200 ok; карточка/история/портал/ledger обновлены; кода в PR нет
долгов заведено: 0 / в очереди: 0
---
# Закрытие live-выкладки session-handoff 0.2.7 — 2026-12-24
## Цель и контракт
Зафиксировать live-выкладку 0.2.7 (PR #1246) и закрыть P3 из теста кнопки; кода не менять, только документация и карточки.
## Сделано
- Live: установка `dsh-install-plugins.sh 20261224-handoff-027 dsh-session-handoff` (бэкап 0.2.6), рестарт DSH 06:28:02Z, verify ok 06:28:45Z (spiral 0.22.0, plugin 0.2.4, state 0.22.0, apiPlugins 6, apiPaths 14=expectedPaths 14, apiProxies 4); deferred-live ok 07:28:41+01:00.
- Live-пробы: `GET /api/stratum-session-handoff/state` → 200 ok (compactions/verdict); `GET /api/stratum/v1/plugins` → session-handoff 0.2.7; версия в `/opt/stacks/dsh/home/plugins-live/dsh-session-handoff/package.json` → 0.2.7.
- Карточка `docs/sessions/2026-12-23-handoff-next-step.md` закрыта (выложено, archived, публикация `c0bf1e80`); история `docs/history/2026-12-24-handoff-next-step.md`, портал, plan, ledger, active/inventory обновлены; main подтянут до `c0bf1e80`.
- Источник установки — чистое дерево `.worktrees/handoff-next-step-77`; main подтянут ff-only после переноса идентичной untracked handoff-карточки.
## Сомнения
Отдельного поля version в `/state` нет: версия live подтверждена каталогом `/api/stratum/v1/plugins` (manifest 0.2.7) и файлом в `plugins-live`; откат возвращает 0.2.6 из бэкапа.
## Проверки
- `node scripts/verify-stratum-live.mjs` → verify ok; live `/state` 200; `/api/stratum/v1/plugins` → 0.2.7; тесты 19/19; `pr-ready --scope=own`, `check-secrets.sh`, `check-session-card`, `links-check`, `portal-sync --check`.
## Публикация
c0bf1e80
## Дифф
docs/{history/2026-12-24-handoff-next-step.md,portal/plugins.md,sessions/2026-12-23-handoff-next-step.md,sessions/2026-12-24-handoff-next-step-close.md,sessions/active.md,program/plan.json,recon/inventory.json,recon/inventory-report.md}; ledger вне git.
## Долги
- нет
проверено: 2026-12-24, verify-stratum-live (06:28:45Z) и GET /api/stratum/v1/plugins.
Простыми словами: версия 0.2.7 уже работает на сервере; «Следующий шаг» handoff теперь берётся из текущей сессии, а не из старого чужого долга; документы и карточка закрыты.
Без ИИ: установка, бэкап, рестарт, verify, live-пробы, тесты и проверки — скриптами; ИИ — только тексты и разбор.
