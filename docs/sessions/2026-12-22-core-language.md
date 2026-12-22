---
topic: P2 страж языка ядра — core-language-guard (13 модулей, 0 нарушений)
branch: feat/core-language-guard-38
worktree: .worktrees/core-language-guard-38
pr: #1201
status: влито
state: archived
last-touched: 2026-12-22
date: 2026-12-22
guards: логик 3, навигатор 3, методист 3
приёмка: 0 вопросов — core-language-guard --check на main: 13 файлов, 0 нарушений; тест 3/3
долгов заведено: 0 / в очереди: 0
---
# P2 страж языка ядра — 2026-12-22
## Цель и контракт
Ядро считает без зависимости от языка: запрещены импорт i18n/locale и обращения к locale в 13 вычислительных модулях; UI-слой переводит подписи.
## Сделано
- `scripts/core-language-guard.mjs`: `scanCore(root, files)`, CLI `--check`/`--json`/`--root`, список `CORE_FILES` (11 Spiral + 2 finance), правила `i18n-import`, `locale-payload`, `ctx-locale`, `locale-property`, `locale-path`; отсутствующий файл — ошибка.
- `scripts/core-language-guard.test.mjs`: чистый, нарушение, отсутствующий файл (3 теста).
- `docs/core-language.md` — контракт, команды, аудит 22.12 (0 нарушений), что не является нарушением (русские данные), откат/стоимость/остаток.
- `docs/portal/plugins.md` — раздел про страж языка ядра; план/ledger обновлены.
## Сомнения
Страж ловит зависимость от i18n/locale, но не проверяет, что все пользовательские строки вынесены в ключи; русские тексты в данных остаются (осознанно, это контент). Полный P3-перевод — отдельно.
## Проверки
- `node scripts/core-language-guard.mjs --check` → 13 файлов, 0 нарушений; `node --test scripts/core-language-guard.test.mjs` → 3/3; `node scripts/pr-ready.mjs`, `check-secrets.sh` — чисто.
## Публикация
39d8d0a1
## Дифф
scripts/{core-language-guard.mjs,core-language-guard.test.mjs}; docs/{core-language.md,portal/plugins.md,program/plan.json,sessions/2026-12-22-core-language.md}; ledger вне git.
## Долги
- нет; проверено: агент 2026-12-22, guard --check и тесты 3/3.
Простыми словами: добавлен простой страж, который проверяет, что расчёты не зависят от языка интерфейса; сейчас нарушений нет.
Без ИИ: проверка импортов, тесты и документация — скриптами; ИИ — только формулировка контракта.
