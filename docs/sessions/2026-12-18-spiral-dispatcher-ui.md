---
topic: Диспетчерская в Spiral UI — кнопка, реестр работ и квот, статья в редакционной очереди
session: session-8c231d0c-5b89-4c23-a042-51480b6267af
branch: feat/spiral-dispatcher-ui-1
worktree: .worktrees/spiral-dispatcher-ui-1
pr: "#1052"
status: влито (PR #1052, squash edcc0929)
state: archived
last-touched: 2026-12-18
date: 2026-12-18
guards: логик 5, навигатор 5, методист 2 — P1 нет в коде; выкладка выполнена 18.12 (журнал docs/history/2026-12-18-spiral-dispatcher-live.md)
---
# Сессия 2026-12-18 — диспетчерская в Spiral UI
## Цель и контракт
Цель: кнопка «Диспетчерская» с выпадающим реестром работ и квот в Spiral UI и вкладка «Редакция» — очередь статей (статья — в редакционной очереди №97, не сейчас). Контракт: хост отдаёт read-only `/api/stratum-spiral-home/dispatcher` и `/editorial`; кнопка на главном экране раскрывает квоты и очередь `--advice`; тесты зелёные.
ПЛАН: 1) хост-данные диспетчера; 2) клиент — кнопка/панель и вкладка «Редакция» (очередь статей); 3) статья — в редакционную очередь; 4) проверки/PR; 5) Итог сессии: ИИ/математика; 6) Портал: `docs/portal/plugins.md` обновлена и проверена portal-sync.
## Сделано
- `infra/spiral-home/dispatcher.mjs`: read-only снимок (квоты WIP, карточки, долги ledger, очередь работ из `--advice`, вопросы, метаданные отчёта); ошибки не подменяются нулями.
- `infra/spiral-home/index.js`: маршруты `/dispatcher` (кэш 60 с, `?refresh=1`, один inflight) и `/editorial`, версия 0.9.0. `client.js`: кнопка «Диспетчерская» в шапке с выпадающим реестром, вкладка «Редакция» (очередь статей `journal/topics-backlog.md`), `renderDispatcherBody`.
- Статья: тема №97 в `journal/topics-backlog.md`; ADR `docs/decisions/2026-12-18-spiral-dispatcher-ui.md` (T3, accepted); README/`docs/dsh-plugins.md`, recon-реестр/матрица (DC-125).
- `scripts/session-dispatcher.mjs`: предупреждение сети при `--json` идёт в stderr (чтобы не ломать JSON).
## Проверки
- `node --test infra/spiral-home/test/*.test.mjs` — 50/50; `node --check` index/client; `node scripts/idea-gate.mjs --check-file ...` — ок.
- Смоук хоста на реальном репозитории: 6.8 с, квоты PR 7/2, без «Долги» 207, работ 30 из 211.
- Живой контур 18.12 11:45 UTC: `/dispatcher` и `/editorial` → 200; кнопка «Диспетчерская» и вкладка «Редакция» есть в отданном клиенте; журнал — `docs/history/2026-12-18-spiral-dispatcher-live.md`.
## Сомнения
- Вложение-скриншот не дошло до модели (runtime-барьер vision); дизайн сделан по тексту, файл для OCR в workspace не найден.
- приёмка: не проводилась; носитель вопросов до кода не заведён (0 вопросов)
## Публикация
edcc09295352d981a0a146836fa03f753afe8617
## Дифф
- 22 файла: `infra/spiral-home/` (dispatcher.mjs, index.js, client.js, README.md, package.json 0.9.0, 6 тестов), `docs/decisions/2026-12-18-spiral-dispatcher-ui.md`, `docs/sessions/2026-12-18-spiral-dispatcher-ui.md`, `docs/sessions/active.md`, `docs/portal/plugins.md`, `docs/dsh-plugins.md`, `docs/recon/registry.md`, `docs/recon/matrix.md`, `docs/recon/inventory.json`, `docs/recon/inventory-report.md`, `docs/knowledge-map.md`, `journal/topics-backlog.md`, `scripts/session-dispatcher.mjs`; полный `git diff --stat` — origin/main..HEAD.
## Открыто
- Закрыто: PR #1052 влит (squash edcc0929); фича в живом дереве с 18.12 11:42 UTC, DSH перезапущен 11:45:12 UTC; живая проверка 200/200; ветка/дерево убраны.
- долгов заведено: 0 / 0
## Долги
- нет — проверено: диспетчер, 2026-12-18, отчёт docs/reports/2026-12-18-session-inventory.md; долги выкладки (3) — в docs/sessions/2026-12-18-spiral-dispatcher-live.md и inbox/duty/ledger.md
Простыми словами: в Spiral UI появилась кнопка «Диспетчерская» с реестром работ и квот и вкладка «Редакция» (очередь статей); статья поставлена в редакционную очередь, а не написана сразу.
