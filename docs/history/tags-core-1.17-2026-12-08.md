# Теги 1.17.0: PR #254, деплой, уборка

Дата: 2026-12-08. Ветка `feat/tgbridge-tags-core-1`, дерево `.worktrees/tags-core-1`.

## Что влито

- PR #254 — squash `d82d454` в `main`: ядро тегов (магазин, аудит, индекс,
  HTTP API, CLI) и повтор ответов команд при 429.
- Тесты: 506/506; `check-branch` 0/0; `links-check`, `check-secrets`,
  `recon-run --static` чисто; CI 8/8.
- Ревью: P1 (viewer с grant не мог ставить теги из команд) исправлен в ветке;
  остальное — P2/P3 строками в `docs/backlog.md`.

## Деплой

- 2026-12-08 20:20 UTC, `scripts/deploy-tgbridge.sh`: 1.16.1 → **1.17.0**,
  `/health` отвечает, портал пересобран.
- Секрет `tags-token` создан на сервере (600), API отвечает 200 с токеном и 401 без.
- Запись — `docs/tgbridge-deploy-log.md`.

## Уборка

- Дерево `.worktrees/tags-core-1` и локальная ветка `feat/tgbridge-tags-core-1`
  удалены после мержа (ветка есть на `origin`; squash-мерж не виден
  `git branch --merged`, поэтому удаление — по факту мержа PR #254).
- Дерево `.worktrees/tags-deploy-1` и ветка `docs/tags-1.17-deploy` удаляются
  после мержа PR с журналом деплоя.
