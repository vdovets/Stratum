---
topic: P3 язык контента из YAML frontmatter (content-lang)
branch: feat/content-lang-frontmatter-42
worktree: .worktrees/content-lang-frontmatter-42
pr: #1205
status: влито
state: archived
last-touched: 2026-12-22
date: 2026-12-22
guards: логик 3, навигатор 3, методист 3
приёмка: 0 вопросов — content-lang берёт lang из frontmatter (source=frontmatter), неизвестный код -> детекция; тесты 29/29
долгов заведено: 0 / в очереди: 0
---
# P3: язык из frontmatter — 2026-12-22
## Цель и контракт
Если markdown явно объявляет язык в YAML frontmatter (`lang: …`), сканер языка это уважает и не перетирает детекцией; иначе — детекция по письменности. Переводить контент по-прежнему нельзя молча.
## Сделано
- `scripts/lib/content-lang.mjs`: `frontmatterLanguage(text)` (YAML frontmatter, только поддерживаемые ru/en/zh/mixed/und), в `scanLanguages` поля `source: frontmatter|detected`, `declared`, `confidence=1` для явного языка; неизвестный `lang` игнорируется.
- `scripts/content-lang.test.mjs`: тест frontmatter (en поверх русского текста; xx -> ru/detected); content-lang + memory-search — 29/29.
- Доки: `docs/content-language.md`, `docs/portal/memory.md`, план; карточка verify-live закрыта (0cc55a24).
## Сомнения
Поле `lang` в frontmatter — явное объявление автора; если оно ошибочно, детекция не поправит (осознанно: явное сильнее эвристики). FTS5/BM25-анализаторы и переводы с пометкой остаются.
## Проверки
- `node --test scripts/content-lang.test.mjs scripts/memory-search.test.mjs` — 29/29; `node scripts/pr-ready.mjs`, `check-secrets.sh` — чисто; live не требуется (скрипты).
## Публикация
666d23e4
## Дифф
scripts/{lib/content-lang.mjs,content-lang.test.mjs}; docs/{content-language.md,portal/memory.md,program/plan.json,sessions/2026-12-22-content-lang-frontmatter.md,sessions/2026-12-22-verify-live.md}; ledger вне git.
## Долги
- P3: переводы с пометкой, мультиязычные анализаторы FTS5/BM25 и UI — перенесён в docs/sessions/2026-12-22-content-lang.md.
Простыми словами: если у markdown явно указан язык в шапке, сканер теперь ему верит; если нет — определяет по буквам, как раньше.
Без ИИ: парсинг frontmatter, тесты и сканер — скриптами; ИИ — только документация.
