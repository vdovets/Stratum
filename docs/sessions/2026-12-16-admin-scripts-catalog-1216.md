---
topic: read-only каталог админ-скриптов во вкладке «Инструменты»
branch: feat/admin-scripts-catalog-1216
worktree: .worktrees/admin-scripts-catalog-1216
pr: 931
status: в работе
date: 2026-12-16
guards: логик 1, навигатор 1, методист 1
---
# Сессия 2026-12-16 — каталог админ-скриптов
## Цель и контракт
Цель: показать все админ-скрипты из docs/admin-scripts.md в существующей вкладке «Инструменты» портала только для чтения.
Контракт: генератор scripts/admin-scripts-catalog.mjs (--check/--write) + тест; без кнопок запуска и выполнения; реестр tools и строка admin-scripts обновлены; one-gate 13/13.
## План
1. main и session-claim, проверка первых задач handoff — done
2. read-only каталог админ-скриптов: генератор + тест — done
3. портал 1.43.0, реестр инструментов, строка admin-scripts — done
4. точка сборки: поставлено на инвентаризацию — сущности/страницы/файлы внесены в реестр и снимок, `node scripts/inventory.mjs --check` зелёный — done
5. портал core: страница под изменение обновлена, проверка зелёная — done
6. карточка, приёмка, PR, one-gate, ревью — в работе
## Сделано
- scripts/admin-scripts-catalog.mjs: парсит таблицу docs/admin-scripts.md, маркеры admin-scripts в docs/portal/tools.md; --check/--write; 20 операций.
- scripts/admin-scripts-catalog.test.mjs 4/4: актуальность, парсер/экранирование, пустая таблица, устаревание/пропавшие маркеры/битая строка; блок без кнопок/форм/ссылок/JS.
- docs/tools/registry.json (14 инструментов), docs/admin-scripts.md (строка каталога), docs/portal/tools.md, CHANGELOG, build.py 1.42.15.
## Проверки
- node --test scripts/tools-map.test.mjs scripts/admin-scripts-catalog.test.mjs — 6/6; tools-map --check; admin-scripts-catalog --check.
- one-gate 13/13, pr-ready/check-branch/check-secrets — зелёные после коммита.
## Открыто
- PR и merge; выкладка портала 1.43.0 — после «да» владельца.
- кнопки запуска админ-команд — отдельный продукт (P2), не в этом PR.
- P2: генераторы tools-map и admin-scripts-catalog дублируют маркеры/esc/CLI — вынести общий helper (в ledger).
- долгов заведено: 1 / в очередь: 1.
## Сомнения
- каталог содержит текст команд как данные, но не исполняет их; защита — тест на отсутствие кнопок/JS и read-only markdown.
- приёмка: 0 вопросов, носитель inbox/acceptance/2026-12-16-admin-scripts-catalog-1216.md (до кода).
## Публикация
нет
## Дифф
- scripts/admin-scripts-catalog.mjs, scripts/admin-scripts-catalog.test.mjs, AGENTS.md, docs/admin-scripts.md, docs/tools/registry.json, docs/portal/tools.md, docs/portal/CHANGELOG.md, docs/portal/build.py, docs/sessions/, docs/history/.
Простыми словами: во вкладке «Инструменты» появился список всех админ-скриптов только для чтения, без кнопок запуска.
