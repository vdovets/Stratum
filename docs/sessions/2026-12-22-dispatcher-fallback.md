---
topic: Диспетчерская 0.2.2 — файловый fallback учёта только при остановленном DSH
branch: feat/dispatcher-fallback-gate-43
worktree: .worktrees/dispatcher-fallback-gate-43
pr: #1206
status: выложено
state: archived
last-touched: 2026-12-22
date: 2026-12-22
guards: логик 3, навигатор 3, методист 3
приёмка: 0 вопросов — при работающем DSH host face unavailable даёт ошибку без записи workspace.json; offline fallback по-прежнему работает; тесты 125/125
долгов заведено: 1 / в очереди: 1
---
# Диспетчерская 0.2.2: fallback только offline — 2026-12-22
## Цель и контракт
Работающий DSH держит workspace.json в памяти: писать туда файловый fallback при живой сессии нельзя. Fallback разрешён только когда DSH не работает (runtime без ctx, offline/CLI). Иначе — ошибка host-unavailable и откат уже сделанных действий вызывающим кодом.
## Сделано
- `infra/dsh-spiral-dispatcher/lib/index.js`: `transferAccounting` при недоступном host-API и `allowFileFallback !== true` возвращает `{ok:false, mode:"host-unavailable", error, healed:0}` без `applyAccountingToFile`; `moveOne` передаёт `allowFileFallback: runtime.ctx === void 0`; `transferAccounting` экспортирован для теста.
- Версия 0.2.2 (`package.json`, `api/manifest.json`, `CHANGELOG.md`); API v1 манифест версии 0.2.2.
- Тест: запрет при `allowFileFallback:false` (workspace.json не создан) и разрешённый offline-fallback (`mode:file-fallback`, sessionIds=['s1']); Spiral+Диспетчерская — 125/125.
- Доки: `docs/portal/plugins.md` (строка и раздел), план, карточка; закрыта карточка frontmatter (666d23e4).
## Сомнения
Оптимистичная версия мутаций ещё не сделана: lease и session-activity есть, но конкурентное изменение между чтением и записью не сравнивается с ожидаемой версией. Это остаток долга (inbox/duty/ledger.md).
## Проверки
- `node --test infra/spiral-home/test/*.test.mjs infra/dsh-spiral-dispatcher/test/*.test.mjs` — 125/125; `node --check lib/index.js`; `node scripts/pr-ready.mjs`, `check-secrets.sh` — чисто.
- Live 22.12: PR #1206 squash 67a916a3; установка 20261222-dispatcher-fallback-0220; рестарт DSH StartedAt 18:25:45Z, verify ok ts 18:26:33Z (plugin 0.2.2, apiPaths 7=expectedPaths 7), повторный verify-stratum-live ok (dispatcherWorks 8).
## Публикация
67a916a3
## Дифф
infra/dsh-spiral-dispatcher/{lib/index.js,package.json,api/manifest.json,CHANGELOG.md,test/dispatcher.test.mjs}; docs/{portal/plugins.md,program/plan.json,sessions/2026-12-22-dispatcher-fallback.md,sessions/2026-12-22-content-lang-frontmatter.md}; ledger вне git.
## Долги
- optimistic version мутаций — перенесён в docs/sessions/2026-12-22-dispatcher-fallback.md (остаток того же блока рисков).
Простыми словами: Диспетчерская больше не пишет файл рабочей области «за спиной» работающего DSH; такой fallback остался только для остановленного DSH.
Без ИИ: код, тесты, проверки — скриптами; ИИ — только оформление.
