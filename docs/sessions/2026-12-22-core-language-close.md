---
topic: Закрытие P2 стража языка ядра (PR #1201, 39d8d0a1)
branch: docs/core-language-close-39
worktree: .worktrees/core-language-close-39
pr: #1202
status: влито
state: archived
last-touched: 2026-12-22
date: 2026-12-22
guards: логик 3, навигатор 3, методист 3
приёмка: 0 вопросов — core-language-guard --check 13/0, тест 3/3; карточка закрыта
долгов заведено: 0 / в очереди: 0
---
# Закрытие P2 стража языка ядра — 2026-12-22
## Цель и контракт
Зафиксировать влитие стража языка ядра и закрыть его карточку.
## Сделано
- PR #1201 squash 39d8d0a1 в main: `scripts/core-language-guard.mjs`, тест 3/3, `docs/core-language.md`, раздел портала, план, ledger.
- Карточка `docs/sessions/2026-12-22-core-language.md` переведена в `status: влито`, `state: archived`, публикация 39d8d0a1; план обновлён.
## Сомнения
Страж проверяет зависимость от i18n/locale, но не выносит русские данные в ключи; полный P3-перевод остаётся отдельно.
## Проверки
- `node scripts/core-language-guard.mjs --check` — 13 файлов, 0 нарушений; `node --test scripts/core-language-guard.test.mjs` — 3/3; `node scripts/pr-ready.mjs`, `check-secrets.sh` — чисто.
## Публикация
39d8d0a1
## Дифф
docs/{sessions/2026-12-22-core-language.md,sessions/2026-12-22-core-language-close.md,program/plan.json}; ledger вне git.
## Долги
- нет; проверено: агент 2026-12-22, guard --check и тесты 3/3.
Простыми словами: страж языка ядра влит, карточка закрыта; русские данные и полный перевод остаются отдельной задачей P3.
Без ИИ: проверки и индексы — скриптами; ИИ — только оформление.
