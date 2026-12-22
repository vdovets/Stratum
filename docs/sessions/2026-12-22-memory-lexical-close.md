---
topic: Закрытие P3 BM25 CJK/диакритики (PR #1210, c1000c93)
branch: docs/memory-lexical-close-48
worktree: .worktrees/memory-lexical-close-48
pr: #1211
status: влито
state: archived
last-touched: 2026-12-22
date: 2026-12-22
guards: логик 3, навигатор 3, методист 3
приёмка: 0 вопросов — tokenize CJK-биграммы/диакритика; тесты 30/30; карточка закрыта
долгов заведено: 0 / в очереди: 0
---
# Закрытие P3 BM25 CJK/диакритики — 2026-12-22
## Цель и контракт
Зафиксировать влитие PR #1210 (c1000c93) и закрыть карточку memory-lexical.
## Сделано
- PR #1210 squash c1000c93: `scripts/memory-search.mjs` tokenize — Han-биграммы, латинская диакритика NFD, кириллица сохранена; тесты content-lang+memory-search 30/30.
- Карточка memory-lexical переведена в status влито, state archived, публикация c1000c93; план обновлён.
## Сомнения
Биграммы — не словарная сегментация; P3 UI языка/переводов остаётся; optimistic version и API v1 запись через approval/манифесты — остаются.
## Проверки
- `node --test scripts/content-lang.test.mjs scripts/memory-search.test.mjs` — 30/30; `node scripts/pr-ready.mjs`, `check-secrets.sh` — чисто.
## Публикация
c1000c93
## Дифф
docs/{sessions/2026-12-22-memory-lexical.md,sessions/2026-12-22-memory-lexical-close.md,program/plan.json}; ledger вне git.
## Долги
- P3 UI/словарная сегментация, optimistic version, API v1 запись/манифесты — перенесён в docs/sessions/2026-12-22-memory-lexical.md.
Простыми словами: исправление поиска по китайским иероглифам и латинским буквам влито, карточка закрыта.
Без ИИ: тесты и индексы — скриптами; ИИ — только оформление.
