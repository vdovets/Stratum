---
topic: "Новый стек DSH 0.3.x на отдельном поддомене: заключение T3"
branch: docs/dsh-new-stack-1
worktree: .worktrees/dsh-new-stack-1
pr: —
status: в работе
state: active
last-touched: 2026-12-19
date: 2026-12-19
guards: pending
session: session-8243a202-c486-4a0c-89ae-6310c770f58d
долгов заведено: 0 / в очередь: 0
---
# Сессия 2026-12-19 — новый стек DSH 0.3.x на отдельном поддомене
## Цель и контракт
Цель: заключение T3 по новому стеку DSH 0.3.x на поддомене. Контракт: ADR-lite проверен, прод/DNS не тронуты.
## План
1. Факты — done.
2. Интернет T3 — done.
3. Второе мнение — done.
4. Итог сессии: ИИ/математика — done.
5. Портал: продуктовых правок нет — done.
## Сделано
- `docs/decisions/2026-12-19-dsh-new-stack.md` — ADR-lite T3 «принять с условиями»: фаза 0 — карта/инвентарь; фаза 1 — после «да».
- карточка идеи; вопрос/ответ второго мнения (`verified:false`, 1 Pro-поиск); строки карты знаний.
## Проверки
- `idea-gate --check-file` — ок; `knowledge-map --check` — 338/338; `check-secrets`, `links-check` — чисто.
## Открыто
- Ждём «да» на фазу 1 и поддомен `spiral.offlinenet.io`; фаза 0 — по заданию.
## Сомнения
- Цель — pre-release `0.3.0-rc.4`; «3.0» нет; второе мнение `verified:false`.
приёмка: 0 вопросов, до (обсуждение, docs-only)
## Публикация
нет
## Дифф
- decisions, architecture/inbox, knowledge-map, sessions.
## Долги
- нет
проверено: агент, 2026-12-19, preflight + idea-gate.
Простыми словами: новый стек DSH — отдельно от прода, сначала карта кода и правок.
