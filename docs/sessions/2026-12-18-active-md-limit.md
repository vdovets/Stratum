---
topic: P2 478 — лимит active.md ≤2 сессий и архивация влитых карточек
branch: fix/active-md-limit-1
worktree: .worktrees/active-md-limit-1
pr: —
status: в работе
state: active
last-touched: 2026-12-18
date: 2026-12-18
guards: pending
приёмка: 6 вопросов, написаны до кода
долгов заведено: 0 / в очередь: 0
---
# Сессия 2026-12-18 — лимит active.md ≤2
## Цель и контракт
Цель: `active.md` показывает только живые сессии (≤2), stale-строки не копятся.
Контракт: в таблице ≤2 строк, `sessions-index --check` проверяет лимит, карточки
с влитыми ветками архивируются скриптом, тесты зелёные.
## Сделано
- `sessions-index.mjs`: только `в работе|ждёт ревью|припарковано`, `--check` падает при >2.
- `sessions-archive-merged.mjs`: архив карточек с влитыми ветками (dry-run/`--apply`/`--map`).
- 146 старых карточек закрыты, `active.md` — 1 строка.
## Проверки
- `node --test scripts/sessions-index.test.mjs scripts/sessions-archive-merged.test.mjs scripts/check-session-card.test.mjs` — 31/31.
- `scripts-catalog --check`, `maps-sync --check`, `inventory --check` — ок.
## Сомнения
- массовая архивация 146 карточек — только `status`/`state`; общие `active.md` и реестр свожу после rebase.
## Публикация
нет
## Дифф
- скрипты, тест, карточка, 146 статусов, `active.md`, `parallel-sessions.md`, реестр, снимок.
## Долги
- нет
проверено: агент, 2026-12-18, тесты и проверки выше
Простыми словами: на доске одновременно останутся только реально идущие сессии.
