---
topic: VS Code-DSH: визуальный архив ioainet, все обычные сессии, вложения и плагины
branch: feat/vscode-dsh-final-1346
worktree: .worktrees/vscode-dsh-final-1346
status: ждёт ревью
state: active
date: 2026-12-27
last-touched: 2026-12-27
guards: логик 1, навигатор 1, методист 1
приёмка: 0 вопросов — registry/вложения/расширения проверены скриптами; UI за владельцем
долгов заведено: 1 / в очередь: 1
---
# VS Code-DSH: финальное закрытие долгов
## Цель и контракт
Закрыть долги VS Code-DSH: зеркало вложений, бандлы, все обычные сессии, визуальный ioainet-архив только в DSH; не тянуть ioainet в VS Code.
## План
1. Проверить состояние после рестарта DSH/Reload.
2. Companion 0.1.11: все обычные active/archive, скрыть ioainet, опция subagent-ветки в архиве.
3. Вложения, портал, проверки, PR.
Портал: `vscode.html` v1.48.5; полный `test_portal` — 70 страниц, зелёный.
## Проверки
- `node --check` extension; install check → installed 0.1.11; `code-server --list-extensions` — 17 пользовательских.
- `registry-check`, `portal-map-check`, `test_portal` v1.48.5 — зелёные; DSH: registry 3 (workspace 219, crypto 10, ioainet placeholder 0); `session/list` 1193, clean 232, blank 5, subagent 956; normal active 29/archive 200; ioainet 3 в архиве; live-bind снят.
- Вложения читаются из code-server; 72 named files, 1010 media; таймер активен. RPC `setBundleEnabled` с несуществующим именем принял аргументы (business-ошибка).
## Дифф
`.gitignore`; `infra/vscode-dsh-sessions/{extension.js,package.json,README.md}`; `test/dsh-sessions.vsix`; `infra/dsh-attachments/`; `infra/ioainet-migration/detach-stratum.sh`; `docs/history/2026-12-27-ioainet-detach-vscode.md`; `docs/portal/{vscode.md,CHANGELOG.md,build.py}`; карточка.
## Сомнения
- Реальный UI companion 0.1.11 и кнопку питания после Reload Window не проверял — за владельцем.
- В Portainer stack `dsh` (id 4) остаётся inert bind на пустой `/srv/ioainet_volume`; живой bind снят.
## Публикация
нет
## Долги
- Portainer stack `dsh`: убрать bind `/srv/ioainet_volume:/root/ioainet_io` и label `ioainet_io` при следующем безопасном рестарте — допущение до 2027-01-15 (живой доступ уже отрезан).
Простыми словами: долги VS Code-DSH закрыты, остался только inert bind в Portainer до следующего рестарта DSH.
Без ИИ: проверки, установка, вложения, портал и RPC — скриптами; ИИ — только тексты и решения.
