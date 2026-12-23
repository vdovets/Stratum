---
topic: P3 — экран переводов в «Памяти» и словарная сегментация CJK (Spiral Home 0.18.0)
branch: feat/p3-translations-ui-57
worktree: .worktrees/p3-translations-ui-57
pr: #1221
status: выложено
state: archived
last-touched: 2026-12-23
date: 2026-12-23
guards: логик 3, навигатор 3, методист 3
приёмка: 0 вопросов — Memory «Язык контента» отдаёт строки переводов (source, translation, lang, status ok/stale/missing, reasons) без текстов; UI показывает таблицу переводов; tokenize Han сегментирует по словарю (数学/算法/数据/检索) с фолбэком на биграммы; тесты memory-search 26/26 и Spiral Home 120/120
долгов заведено: 0 / в очереди: 0
---
# P3: экран переводов и словарная сегментация CJK — 2026-12-23
## Цель и контракт
Закрыть остаток P3: показать владельцу реестр переводов в «Памяти» (только пути/язык/статус, без текстов и автоперевода) и перейти от Han-биграмм к словарной сегментации в BM25-токенизаторе с безопасным фолбэком; ядро и математика от языка не зависят.
## Сделано
- `scripts/memory-search.mjs`: `CJK_DICTIONARY` (встроенный доменный словарь Han-терминов) и `segmentHan` — жадное самое длинное совпадение, неизвестные последовательности режутся на биграммы как раньше; `tokenize` использует `segmentHan`.
- `infra/spiral-home/memory.mjs`: `contentLanguage` строит `translations` — строки `{key, source, translation, lang, status: ok|stale|missing, reasons, markedAt}` из `.cache/content-translations.json` и `checkTranslations`; тексты файлов не отдаются.
- `infra/spiral-home/client.js`: `MemoryTranslations` — таблица «Переводы» (Исходник/Перевод/Язык/Статус/Причина) в панели «Язык контента», `data-memory-translations`.
- Версия Spiral Home 0.18.0 (`package.json`, `api/manifest.json`, `api/openapi.json`, `index.js`, `CHANGELOG.md`).
- Тесты: `memory-search.test.mjs` — словарные термины 数据/检索 и фолбэк-биграммы; `memory.test.mjs` — строка перевода ok→stale (reason source), тексты не утекают; `spiral-home.test.mjs` — маркер таблицы; memory-search 26/26, Spiral Home 120/120.
- Доки: `docs/portal/plugins.md`, `docs/portal/memory.md`, `docs/memory-search.md`, `docs/content-language.md`, `docs/program/plan.json`.
## Сомнения
Словарь встроенный и небольшой (доменные термины): новые китайские термины вне словаря остаются биграммами; внешняя словарная загрузка (ICU/словарь файлом) не добавлялась — отдельный шаг при необходимости. Экран переводов показывает только помеченные записи реестра, без содержимого и без действий редактирования.
## Проверки
- `node --test scripts/memory-search.test.mjs` — 26/26; `node --test infra/spiral-home/test/*.test.mjs` — 120/120; `node --check` изменённых модулей; `node scripts/pr-ready.mjs --scope=own`, `check-secrets.sh` — чисто.
## Публикация
ca7f81ac
## Дифф
scripts/{memory-search.mjs,memory-search.test.mjs}; infra/spiral-home/{memory.mjs,client.js,index.js,package.json,api/manifest.json,api/openapi.json,CHANGELOG.md,test/memory.test.mjs,test/spiral-home.test.mjs,test/finance.test.mjs,test/noai.test.mjs,test/state.test.mjs}; docs/{portal/plugins.md,portal/memory.md,memory-search.md,content-language.md,program/plan.json,sessions/2026-12-23-p3-translations-ui.md}.
## Долги
- DSH/Telegram approval для HTTP-записи — перенесён (docs/sessions/2026-12-22-api-v1-write.md).
Простыми словами: в «Памяти» теперь видно, какие переводы размечены и не устарели ли они, а поиск по китайским словам режет текст по словарю, а не только по парам иероглифов.
Без ИИ: код, тесты, проверки — скриптами; ИИ — только документация.
