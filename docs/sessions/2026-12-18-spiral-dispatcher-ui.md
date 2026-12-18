---
topic: Диспетчерская в Spiral UI — кнопка, реестр работ и квот, статья в редакционной очереди
session: session-8c231d0c-5b89-4c23-a042-51480b6267af
branch: feat/spiral-dispatcher-ui-1
worktree: .worktrees/spiral-dispatcher-ui-1
pr: —
status: в работе
state: active
last-touched: 2026-12-18
date: 2026-12-18
guards: code-review P1 нет, ui-review P1 нет; P2 исправлены: переполнение путей, фокус/Esc, ошибки чтения, ключ inflight; P3 — в бэклог
---
# Сессия 2026-12-18 — диспетчерская в Spiral UI
## Цель и контракт
Цель: кнопка «Диспетчерская» с выпадающим реестром работ и квот в Spiral UI и читалка статьи (статья — в редакционной очереди №97, не сейчас). Контракт: хост отдаёт read-only `/api/stratum-spiral-home/dispatcher` и `/article`; кнопка на главном экране раскрывает квоты и очередь `--advice`; тесты зелёные.
## Сделано
- `infra/spiral-home/dispatcher.mjs`: read-only снимок (квоты WIP, карточки, долги ledger, очередь работ из `--advice`, вопросы, метаданные отчёта); ошибки не подменяются нулями.
- `infra/spiral-home/index.js`: маршруты `/dispatcher` (кэш 60 с, `?refresh=1`, один inflight) и `/article`, версия 0.9.0. `client.js`: кнопка «Диспетчерская» в шапке с выпадающим реестром, вкладка «Статья» (читалка markdown без html), `renderDispatcherBody`.
- Статья: тема №97 в `journal/topics-backlog.md`; ADR `docs/decisions/2026-12-18-spiral-dispatcher-ui.md` (T3, accepted); README/`docs/dsh-plugins.md`, recon-реестр/матрица (DC-125).
- `scripts/session-dispatcher.mjs`: предупреждение сети при `--json` идёт в stderr (чтобы не ломать JSON).
## Проверки
- `node --test infra/spiral-home/test/*.test.mjs` — 50/50; `node --check` index/client; `node scripts/idea-gate.mjs --check-file ...` — ок.
- Смоук хоста на реальном репозитории: 6.8 с, квоты PR 7/2, без «Долги» 207, работ 30 из 211.
## Сомнения
- Вложение-скриншот не дошло до модели (runtime-барьер vision); дизайн сделан по тексту, файл для OCR в workspace не найден.
- приёмка: 0 вопросов, написаны до кода
## Публикация
нет
## Дифф
- `infra/spiral-home/dispatcher.mjs`, `infra/spiral-home/index.js`, `infra/spiral-home/client.js`, `infra/spiral-home/test/dispatcher.test.mjs`, тесты/README плагина, `docs/decisions/2026-12-18-spiral-dispatcher-ui.md`, `journal/topics-backlog.md`, `scripts/session-dispatcher.mjs`.
## Открыто
- Живой профиль DSH обновляется выкладкой/синхронизацией; читалка покажет текст статьи, когда редакция его добавит. После мержа убрать ветку и дерево (оставлены до мержа).
- долгов заведено: 0 / 0
## Долги
- нет — проверено: диспетчер, 2026-12-18, отчёт docs/reports/2026-12-18-session-inventory.md
Простыми словами: в Spiral UI появилась кнопка «Диспетчерская» с реестром работ и квот и вкладка «Статья»; статья поставлена в редакционную очередь, а не написана сразу.
