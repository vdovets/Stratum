---
topic: Диспетчерская 0.2.3 — optimistic version настроек (expectedRevision)
branch: feat/dispatcher-optimistic-49
worktree: .worktrees/dispatcher-optimistic-49
pr: #1212
status: выложено
state: archived
last-touched: 2026-12-22
date: 2026-12-22
guards: логик 3, навигатор 3, методист 3
приёмка: 0 вопросов — settings-mutate с expectedRevision при расхождении возвращает version-conflict без записи; клиент шлёт ревизию и обновляет при конфликте; тесты 12/12
долгов заведено: 1 / в очереди: 1
---
# Диспетчерская 0.2.3: optimistic version настроек — 2026-12-22
## Цель и контракт
Не перезаписывать чужие изменения настроек: клиент присылает ожидаемую `revision`, сервер сравнивает с текущей и при расхождении отвечает `version-conflict` без вызова `bridge.update`; клиент откатывает локальное значение и обновляет ревизию.
## Сделано
- `infra/dsh-spiral-dispatcher/lib/index.js`: `settingsMutate` — проверка `expectedRevision` (неотрицательное целое), при несовпадении `{ok:false, code:"version-conflict", revision, error}` до записи; без поля — прежнее поведение.
- `infra/dsh-spiral-dispatcher/lib/client.js`: `makeBridgeScope.set` шлёт `expectedRevision: shared.revision` (если известна), при `version-conflict` обновляет `shared.revision` из ответа; локальное значение уже откатывается существующей веткой ошибки.
- Тест: `settings-mutate` с `expectedRevision:0` при revision 1 → conflict, `updates:0`; с `expectedRevision:1` → ok, revision 2, `updates:1`; тесты Диспетчерской 12/12.
- Версия 0.2.3 (`package.json`, `api/manifest.json`, `CHANGELOG.md`); доки: portal/plugins.md, план, карточка.
## Сомнения
Покрыты настройки; rename/move/history-мутации по-прежнему защищены lease + session-activity/live/offline, но не сравнивают ожидаемую версию — это остаток долга. Live-выкладка 0.2.3 после мержа.
## Проверки
- `node --test infra/dsh-spiral-dispatcher/test/*.test.mjs` — 12/12; `node --check lib/index.js`; `node scripts/pr-ready.mjs`, `check-secrets.sh` — чисто.
- Live-выкладка 0.2.3 — после мержа: `dsh-install-plugins.sh <stamp> dsh-spiral-dispatcher`, рестарт DSH, verify.
## Публикация
626489dd
## Дифф
infra/dsh-spiral-dispatcher/{lib/index.js,lib/client.js,package.json,api/manifest.json,CHANGELOG.md,test/dispatcher.test.mjs}; docs/{portal/plugins.md,program/plan.json,sessions/2026-12-22-dispatcher-optimistic.md}.
## Долги
- optimistic version для rename/move — перенесён в docs/sessions/2026-12-22-dispatcher-fallback.md.
Простыми словами: настройки Диспетчерской теперь не перезапишут чужие изменения — при расхождении версии запись отклоняется и просит повторить.
Без ИИ: код, тесты, проверки — скриптами; ИИ — только оформление.
