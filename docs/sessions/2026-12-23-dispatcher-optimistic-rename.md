---
topic: Диспетчерская 0.2.4 — optimistic version rename/move (expectedRevision)
branch: feat/dispatcher-optimistic-rename-56
worktree: .worktrees/dispatcher-optimistic-rename-56
pr: #1220
status: выложено
state: archived
last-touched: 2026-12-23
date: 2026-12-23
guards: логик 3, навигатор 3, методист 3
приёмка: 0 вопросов — session-rename/session-move-workspace/session-move-batch принимают expectedRevision; расхождение → version-conflict с текущей ревизией и без записи; клиент шлёт ожидаемую ревизию и обновляет её из ответа; тесты 14/14
долгов заведено: 0 / в очереди: 0
---
# Диспетчерская 0.2.4 — optimistic version rename/move — 2026-12-23
## Цель и контракт
Закрыть остаток долга: rename/move получают ту же оптимистичную версию, что и настройки, — при устаревшей ревизии мутация отклоняется без изменения диска и сессий; lease и session-activity/live-проверки остаются.
## Сделано
- `infra/dsh-spiral-dispatcher/lib/index.js`: ревизия мутаций хранится в `<dshHome>/storages/spiral-dispatcher-revision.json` (без dshHome — in-memory), читается при `session-catalog` и в ответах мутаций; `session-rename`, `session-move-workspace`, `session-move-batch` проверяют `expectedRevision` до записи (неотрицательное целое; расхождение → `{ok:false, code:"version-conflict", revision, error}`), после успешной мутации ревизия растёт на 1; битый файл ревизии → отказ `revision-unavailable`.
- `infra/dsh-spiral-dispatcher/lib/client.js`: `callStewardItems` запоминает `revision` из ответа; rename и все три вызова `session-move-batch` идут через `callRevisionMutation` (добавляет `expectedRevision`, запоминает ревизию из успеха/конфликта).
- Версия 0.2.4 (`package.json`, `api/manifest.json`, `CHANGELOG.md`); тесты: конфликт rename/move не пишет и не вызывает rename, успешная мутация поднимает ревизию 0→1→2, файл ревизии проверен; Диспетчерская 14/14.
## Сомнения
Ревизия общая для всех rename/move (одна на Диспетчерскую): параллельные операции над разными сессиями тоже конфликтуют — это осознанная цена простой версии; клиент обновляет её из конфликта и повторяет действие. Изменение ревизии только через плагин: внешние (не из Диспетчерской) правки заголовка/cwd видны через lease/live-проверки, но не через счётчик.
## Проверки
- `node --test infra/dsh-spiral-dispatcher/test/*.test.mjs` — 14/14; `node --check lib/index.js lib/client.js`; `node scripts/pr-ready.mjs --scope=own`, `check-secrets.sh` — чисто.
## Публикация
a612bfd8
## Дифф
infra/dsh-spiral-dispatcher/{lib/index.js,lib/client.js,package.json,api/manifest.json,CHANGELOG.md,test/dispatcher.test.mjs}; docs/{portal/plugins.md,program/plan.json,sessions/2026-12-23-dispatcher-optimistic-rename.md}.
## Долги
- P3 экран переводов/словарная сегментация — перенесён (docs/sessions/2026-12-22-memory-lexical.md).
- DSH/Telegram approval для HTTP-записи — перенесён (docs/sessions/2026-12-22-api-v1-write.md).
Простыми словами: Диспетчерская теперь не перезапишет чужое переименование или перенос — при устаревшей версии операция отклоняется и просит повторить с актуальной.
Без ИИ: код, тесты, проверки — скриптами; ИИ — только документация.
