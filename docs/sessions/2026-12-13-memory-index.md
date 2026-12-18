---
topic: Индекс памяти — чекпоинт в partial, тревога и таймаут
branch: fix/memory-index-1
worktree: .worktrees/memory-index-1
date: 2026-12-13
guards: логик 18, навигатор 11, методист 5
status: влито
---
# Сессия 2026-12-13 — индекс памяти: partial, монитор, 6 ч
## Цель и контракт
Цель: пересборка не обрезает поиск, а сбой ночи виден в Kuma.
Контракт: `scripts/memory-search.mjs`, `infra/memory-search/*`; формат индекса
и модель не меняются; DNS, чужие расписания и профиль не трогаем.
приёмка: 2 вопроса, написаны после кода (честно) — `inbox/acceptance/2026-12-13-memory-index.md`.
план: partial+rename(done) → тесты(done) → таймаут 6 ч(done) → монитор 29(done) →
документы(done) → PR(in-progress).
## Сделано
- Чекпоинт каждые 20 файлов — в `memory-index.json.partial`; живой индекс
  подменяется одним `rename` в конце; продолжение читает partial.
- `--check`/`--stats` показывают «незавершённая сборка», если partial есть.
- Таймаут `memory-search.service` 4 → 6 ч; `refresh.sh` сам держит хвост лога.
- `refresh.sh`: push `up files-N-drift-M` / `down no-container|build-failed-rcN`.
- Kuma push-монитор **id 29 «Индекс памяти»** (50 ч, тема Алерты, resend 1),
  URL — `/etc/stratum/kuma-memory.push` (600), в git не идёт.
## Проверки
`node --test scripts/memory-search.test.mjs` — 12/12 (partial при обрыве, живой
индекс не тронут, partial не съедает переиспользование); DOWN-пуш проверен прогоном `CONTAINER=no-such-container`
(status 29, msg `no-container`); `links-check` — чисто; `portal-sync` — «страницы обновлены: таймеры и панели».
Прогон `--bench` 13.12 вечером: 420 док. / 2413 фрагм., 5/5, ×482.
## Открыто
PR; после мержа — `--apply` нового таймаута, уборка; ночью убедиться, что 29 `up`.
## Дифф
`scripts/memory-search.mjs` (+тест), `infra/memory-search/{refresh.sh,memory-search.service,README.md}`,
`docs/memory-search.md`, `docs/portal/memory.md`, `docs/recon/{registry,matrix}.md`, `docs/backlog.md`, `docs/sessions/active.md`, эта карточка.
## Сомнения
Пуш из `refresh.sh`: нет файла URL — тихий стенд, без тревоги.
## Публикация
нет
Простыми словами: пока память пересобирается, поиск отвечает по старому полному
индексу, а если ночная сборка сломается — придёт тревога, а не тишина.
