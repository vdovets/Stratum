---
topic: Закрытие карточки notes-tabs-locks и live-проверка finance-host-restart
branch: docs/notes-locks-close-66
worktree: .worktrees/notes-locks-close-66
pr: #1230
status: handoff
state: waiting
last-touched: 2026-12-23
date: 2026-12-23
guards: логик 3, навигатор 3, методист 3
приёмка: 0 вопросов — карточка notes-tabs-locks закрыта (влито, archived, 8f638166); finance-host-restart проверен live (/finance 200 ok, errors [], балансы DeepSeek/OpenRouter, вкладка Spiral UI 0.20.0) и закрыт в плане; code не менялся
долгов заведено: 0 / в очереди: 0
---
# Закрытие notes-tabs-locks и finance-host-restart — 2026-12-23
## Цель и контракт
Зафиксировать влитой PR #1229 (блокировка вкладок заметок) и закрыть P2-долг finance-host-restart по live-проверке; код не менять, только документация/карточки/план.
## Сделано
- PR #1229 squash `8f638166` влит: `@stratum/spiral-notes` 0.3.0 — `navigator.locks` вокруг заметок и кандидатов, тест notes 7/7.
- Карточка `docs/sessions/2026-12-23-notes-tabs-locks.md` → `влито`, `archived`, публикация `8f638166`.
- Live-проверка finance: `GET /api/stratum-spiral-home/finance` → 200, `ok:true`, `errors:[]`, балансы DeepSeek CNY 69.70/USD -0.16 и OpenRouter credits 10 (live); вкладка «Финансы» в Spiral UI 0.20.0 live; `docs/finance-plugin.md` дополнен, долг `finance-host-restart` → done; `finance-p3` (снимок stale/кнопка) остаётся open.
- Обновлены `docs/program/plan.json`, `docs/sessions/active.md`, ledger вне git.
## Сомнения
Снимок финансов на проверке stale (~37 ч) — это отдельный P3 finance-p3; вкладка/маршрут/балансы живы. Плагин notes в профиле web не установлен, выкладка не требовалась.
## Проверки
- `node --test infra/spiral-notes/test/*.test.mjs` — 7/7; `node scripts/change-record.mjs --check`, `inventory --check`, `sessions-index --check`, `check-session-card --all`, `check-secrets.sh` — чисто.
## Публикация
нет
## Дифф
docs/{finance-plugin.md,program/plan.json,sessions/2026-12-23-notes-tabs-locks.md,sessions/2026-12-23-notes-locks-close.md,sessions/active.md,recon/inventory.json,recon/inventory-report.md}.
## Долги
- нет
проверено: 2026-12-23, `node scripts/inventory.mjs --check`, `node scripts/change-record.mjs --check`.
Простыми словами: закрыта карточка уже влитой блокировки вкладок заметок и подтверждён живой доступ к финансам с реальными балансами.
Без ИИ: live-проба, тесты, индекс и инвентарь — скриптами; ИИ — только документация.
