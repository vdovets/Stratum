# 2026-12-16: read-only каталог админ-скриптов во вкладке «Инструменты»

## Что
- `scripts/admin-scripts-catalog.mjs` разбирает таблицу `docs/admin-scripts.md` и вставляет каталог операций в `docs/portal/tools.md` между маркерами `admin-scripts`.
- `--check` сверяет актуальность, `--write` обновляет; тест `scripts/admin-scripts-catalog.test.mjs` проверяет парсер, актуальность и отсутствие кнопок/форм/JS.
- Каталог только для чтения: операция, точка входа, проверка, откат; запуск — вручную по правилу «бэкап → проверка → откат».
- В `docs/tools/registry.json` добавлена запись (14 инструментов), в `docs/admin-scripts.md` — строка каталога; портал 1.42.15.

## Где видно
- Вкладка «Инструменты» портала (`tools.html`), раздел «Админ-скрипты (каталог только для чтения)».
- `docs/portal/tools.md`, `docs/tools/registry.json`, `docs/admin-scripts.md`.

## Как проверить
- `node scripts/admin-scripts-catalog.mjs --check`
- `node --test scripts/admin-scripts-catalog.test.mjs`
- `node scripts/tools-map.mjs --check`

## Откат
- `git revert` PR; для статики портала — выкладка предыдущего коммита. Кнопок запуска и фоновых действий нет.
