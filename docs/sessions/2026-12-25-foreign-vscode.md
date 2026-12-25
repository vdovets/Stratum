---
topic: Перенос VS Code, memory-vault и ioainet-наработок из /workspace в ветку
branch: chore/foreign-vscode-129
worktree: .worktrees/foreign-vscode-129
pr: #1294
status: влито
state: archived
last-touched: 2026-12-25
date: 2026-12-25
guards: логик 5, навигатор 5, методист 3
приёмка: 0 вопросов — VS Code-интеграция, memory-vault, ioainet и связанные доки/скрипты из /workspace перенесены в ветку; гейты зелёные
долгов заведено: 0 / в очереди: 46 (ledger, вне git)
---
# Перенос VS Code, memory-vault и ioainet-наработок — 2026-12-25
## Цель и контракт
L583/L584: разнести чужие файлы /workspace по ветке/PR. Сюда входят vscode-страница и companion-расширение, HarcoChen-патчи, memory-vault-зеркало, ioainet-volume, их установщики/история и правки портала/каталогов. Крипта уже перенесена в #1293. Временные файлы и чужие сессии не трогаем; `/workspace` после мержа можно привести к main без потерь.
## План
- [x] Перенести файлы в ветку; восстановить из origin/main `docs/recon/registry.md` и `docs/scripts/registry.json`, добавить PR-77 и PL-42, перегенерировать каталог.
- [x] Архив карточки #1293, новая карточка; sessions-index, maps, knowledge-map, scripts-catalog, inventory.
- [ ] Гейты, PR, зелёный CI, автомерж; затем убрать перенесённые файлы из /workspace и проверить preflight.
Портал: страницы vscode/crypto и журнал обновлены; версия 1.48.2 соответствует уже выложенной.
## Сделано
- VS Code-страница, companion, патчи, memory-vault и ioainet-наработки собраны в одну ветку с сохранением истории.
## Сомнения
- Часть файлов из /workspace уже выложена в прод 1.48.2 из рабочего дерева; этот PR делает их воспроизводимыми в git; отдельного деплоя не требует.
- `/workspace` пока остаётся грязным до мержа и последующего fast-forward; это записано в отчёте.
## Проверки
- `node scripts/entity-registry-check.mjs --check`; `check-session-card --all`; `check-docs-structure`; `portal-sync`; `links-check`; `check-secrets`; `inventory --check`.
## Публикация
95d16658
## Дифф
docs/portal/vscode*, build.py/CHANGELOG/registry/tools/map; infra/vscode-*, memory-vault, ioainet-volume, code; scripts/*; docs/history/*; карточки; снимки.
## Долги
- нет
проверено: 2026-12-25, гейты ветки
Простыми словами: VS Code-интеграцию, зеркало памяти и сетевой том, которые лежали в рабочей папке без ветки, переносим в отдельную ветку и PR; после слияния рабочая папка станет чище.
Без ИИ: перенос, реестры, снимки и проверки — скриптами; ИИ — только текст карточки.
