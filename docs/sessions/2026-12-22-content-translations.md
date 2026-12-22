---
topic: P3 переводы с пометкой — реестр source→translation с sha1 и проверкой устаревания
branch: feat/content-translations-46
worktree: .worktrees/content-translations-46
pr: #1209
status: влито
state: archived
last-touched: 2026-12-22
date: 2026-12-22
guards: логик 3, навигатор 3, методист 3
приёмка: 0 вопросов — реестр помечает перевод (lang, sha1 source/translation), check ловит пропажу/устаревание; тесты 30/30
долгов заведено: 0 / в очереди: 0
---
# P3: переводы с пометкой — 2026-12-22
## Цель и контракт
Не переводить память молча: перевод — отдельный файл, явно помеченный в реестре (язык + sha1 исходника и перевода); если исходник/перевод изменился или файл пропал — проверка краснеет. Автоперевода и перезаписи текста нет.
## Сделано
- `scripts/lib/content-lang.mjs`: `readTranslationMap`, `writeTranslationMap` (атомарно), `makeTranslationEntry` (валидация языка, sha1), `checkTranslations` (missing/stale source/translation/lang).
- `scripts/content-lang.mjs`: CLI `--mark-translation <source> --translation <file> --lang <code>` и `--check-translations` (реестр `.cache/content-translations.json`, exit 1 при проблеме).
- `scripts/content-lang.test.mjs`: тест пометки и устаревания источника; content-lang+memory-search — 30/30.
- Доки: `docs/content-language.md`, `docs/portal/memory.md`, план, карточка.
## Сомнения
Реестр лежит в `.cache` (вне git); при переносе в общий контур — решить, хранить ли реестр в репозитории. Переводы по-прежнему делает человек/внешний инструмент; автоматического перевода нет осознанно. FTS5/BM25-анализаторы и UI остаются.
## Проверки
- `node --test scripts/content-lang.test.mjs scripts/memory-search.test.mjs` — 30/30; `node scripts/pr-ready.mjs`, `check-secrets.sh` — чисто; live не требуется.
## Публикация
410615ab
## Дифф
scripts/{lib/content-lang.mjs,content-lang.mjs,content-lang.test.mjs}; docs/{content-language.md,portal/memory.md,program/plan.json,sessions/2026-12-22-content-translations.md}; ledger вне git.
## Долги
- P3: FTS5/BM25-анализаторы и UI — перенесён в docs/sessions/2026-12-22-content-lang.md.
Простыми словами: перевод теперь можно явно пометить в реестре; если исходник или перевод поменялся, проверка сразу скажет, что пометка устарела.
Без ИИ: реестр, CLI, тесты и проверки — скриптами; ИИ — только оформление.
