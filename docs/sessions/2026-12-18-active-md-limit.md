---
topic: P2 478 — лимит active.md ≤2 сессий и архивация влитых карточек
branch: fix/active-md-limit-1
worktree: .worktrees/active-md-limit-1
pr: "#1090 — влит 3172011"
status: влито
state: archived
last-touched: 2026-12-18
date: 2026-12-18
guards: логик 5 (P1 0), навигатор 6 (P1 0), методист 3 (P1 0)
приёмка: 6 вопросов, написаны до кода (inbox/acceptance/2026-12-18-active-md-limit.md)
долгов заведено: 0 / в очередь: 0
---
# Сессия 2026-12-18 — лимит active.md ≤2
## Цель и контракт
Цель: `active.md` показывает только живые сессии (≤2), stale-строки не копятся.
Контракт: в таблице ≤2 строк, `sessions-index --check` проверяет лимит, карточки
с влитыми ветками архивируются скриптом, тесты зелёные.
## Сделано
- `sessions-index.mjs`: живые карточки, пустой статус активен, `--check` падает при >2.
- `sessions-archive-merged.mjs`: архив карточек с влитыми ветками (dry-run/`--apply`/`--map`).
- 199 старых карточек закрыты (146 + 20 + 33 без status); 1 журнальная не влезла в 40 строк — не в индексе; `active.md` — 1 строка.
## Проверки
- `node --test scripts/sessions-index.test.mjs scripts/sessions-archive-merged.test.mjs scripts/check-session-card.test.mjs` — 31/31.
- `sessions-index --check` — 1 строка; `scripts-catalog`/`maps-sync`/`inventory` — ок; `check-session-card --all` — 324/324.
Портал: `portal-sync --check` — ок (источники меняются самим PR); `pr-ready` — чисто.
## Сомнения
- выборка PR 10 страниц: старые вне выборки не трогаются, предупреждение выводится; общие `active.md`/реестр — rebase; приёмка: вопросы до кода, ответы после — `--allow-late-acceptance`; S-2026-12-0125 — в очередь.
## Публикация
нет
## Дифф
- скрипты, тесты, карточка, 199 статусов, `active.md`, `parallel-sessions.md`, реестр, `check-session-card`, снимок.
## Долги
- нет
проверено: агент, 2026-12-18, тесты и проверки выше
Простыми словами: на доске одновременно останутся только реально идущие сессии.
