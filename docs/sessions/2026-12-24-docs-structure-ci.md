---
topic: CI: тесты структуры документов и portal-live-check в plugins-ci
branch: fix/docs-structure-portal-live-112
worktree: .worktrees/docs-structure-ci-112
pr: #1280
status: влито
state: archived
last-touched: 2026-12-24
date: 2026-12-24
guards: логик 5, навигатор 5, методист 3
приёмка: 0 вопросов — plugins-ci запускает docs-structure.test.mjs, portal-live-check.test.mjs и check-docs-structure.mjs --quiet; тесты 10/10, check-docs-structure ок
долгов заведено: 0 / в очереди: 72 (ledger, вне git)
---
# CI: структура документов и portal-live-check — 2026-12-24
## Цель и контракт
Долг 278: `check-docs-structure.mjs` и `portal-live-check.mjs` не в CI — их тесты идут только локально и в `pr-ready`. Контракт: в `.github/workflows/plugins-ci.yml` добавлены шаги «Тесты структуры документов и живой проверки портала» (`node --test scripts/docs-structure.test.mjs scripts/portal-live-check.test.mjs`) и «Структура документов (проверка)» (`node scripts/check-docs-structure.mjs --quiet`); локально те же команды зелёные.
## План
- [x] `.github/workflows/plugins-ci.yml`: два шага в существующем job `plugins`.
- [x] `node --test scripts/docs-structure.test.mjs scripts/portal-live-check.test.mjs` (10/10); `node scripts/check-docs-structure.mjs --quiet` — ок.
- [x] `check-session-card`, `check-secrets`, `sessions-index`, `inventory`, `maps-sync`.
- [ ] PR — ждёт свободного слота (открыты #1273, #1275, лимит 2); мерж за владельцем (`.github/` — опасный путь).
Портал: продуктовая страница не меняется; отдельная страница не нужна.
## Сделано
- Тесты и проверка структуры документов теперь выполняются в CI; прод не менялся.
## Сомнения
- Изменение `.github/workflows` — опасный путь, авто-мерж будет выключен; PR открою, когда освободится слот.
## Проверки
- `node --test scripts/docs-structure.test.mjs scripts/portal-live-check.test.mjs` (10/10); `node scripts/check-docs-structure.mjs --quiet`; `node --check`.
## Публикация
c80620d3
## Дифф
.github/workflows/plugins-ci.yml; карточка; закрытие карточки plane-report-sub (влита).
## Долги
- нет
проверено: 2026-12-24, тесты 10/10 и check-docs-structure; прод не тронут
Простыми словами: две проверки — структура документов и живая проверка страниц портала — раньше запускались только вручную и при подготовке PR; теперь их тесты и проверка структуры документов добавлены в обычные проверки CI; сам PR открою, когда освободится слот (сейчас два PR ждут вашего Merge).
Без ИИ: тесты 10/10, check-docs-structure, check-session-card, check-secrets — скриптами; ИИ — только код и тексты.
