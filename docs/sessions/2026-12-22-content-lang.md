---
topic: P3 язык контента — детекция, sidecar метаданных, фильтр поиска по языку
branch: docs/content-lang-33-close
worktree: .worktrees/content-lang-close
pr: #1196
status: влито
state: archived
last-touched: 2026-12-22
date: 2026-12-22
guards: логик 3, навигатор 3, методист 3
приёмка: 0 вопросов — content-lang --scan/--detect/--check; memory-search --lang; тесты content-lang+memory-search 28/28; контент не переводится
долгов заведено: 0 / в очереди: 0
---
# P3 язык контента — 2026-12-22
## Цель и контракт
Первый слой P3: хранить язык контента (ru/en/zh/mixed/und) отдельно от текста, не переводить молча, дать поиску фильтр `--lang`; ядро/математика от языка не зависят.
## Сделано
- `scripts/lib/content-lang.mjs`: детерминированная детекция по письменностям, scan `docs,AGENTS.md,infra` (md/mdx/txt, лимит 2 МБ), sidecar version 1 (`files[path]={lang,confidence,sha1,bytes}`), атомарная запись, сводка.
- `scripts/content-lang.mjs`: `--scan`, `--check` (дрейф → код 1), `--detect <file|text>`; без сети/модели.
- `scripts/memory-search.mjs`: `--lang` фильтр фрагментов, `lang` в JSON/тексте результата; проверка неизвестного языка → код 2; семантика bge-m3 и BM25 не менялись.
- Тесты: `content-lang.test.mjs` (детекция ru/en/zh/mixed/und, scan/sidecar/сводка) и тест `--lang` в `memory-search.test.mjs`; всего 28/28.
- Документы: `docs/content-language.md`, `docs/memory-search.md`, `docs/portal/memory.md`, `docs/program/plan.json`.
## Проверки
- `node --test scripts/content-lang.test.mjs scripts/memory-search.test.mjs` — 28/28; live-выкладка не нужна (CLI/скрипты, без плагинов и API).
## Сомнения
Это первый слой: sidecar вне git и не в заголовках; переводы с пометкой, мультиязычные анализаторы BM25/FTS5 и язык в UI — остаются в долге P3 (строка 593 ledger). `--lang` фильтрует по эвристике, смешанные документы могут классифицироваться грубо.
## Публикация
824cd736
## Дифф
scripts/{lib/content-lang.mjs,content-lang.mjs,content-lang.test.mjs,memory-search.mjs,memory-search.test.mjs}; docs/{content-language.md,memory-search.md,portal/memory.md,program/plan.json,sessions/*}.
## Долги
- нет; проверено: агент 2026-12-22, тесты 28/28; P3 остаётся открытым (переводы с пометкой и анализаторы).
Простыми словами: мы теперь помним, на каком языке каждый документ, и можем искать только по нужному языку; сам текст не переводим и не переписываем.
Без ИИ: детекция, сканирование, sidecar, фильтр поиска и тесты — скриптами (0 токенов модели).
