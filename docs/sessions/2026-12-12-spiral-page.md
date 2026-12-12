---
topic: Страница Spiral — блок «Замок публикации»
branch: docs/spiral-gate-16
worktree: .worktrees/spiral-gate-16
pr: —
status: в работе
date: 2026-12-12
guards: pending
---
# Сессия 2026-12-12 — Spiral выросла в замок, страница догоняет

Владелец: «если Spiral стала умнее и получила новый скил — описываем на странице
spiral.stratum.is, обновляем блок-схему, ведём реестр версий». Повод — гейт
стражей (PR #457): механизм новый, на странице его нет.

## Сделано

- `docs/portal/spiral.md` — блок «Замок публикации»: поле `guards:`, отказ
  `gh-pr.mjs`, job `guards` в CI, обход с причиной в теле PR.
- `docs/portal/build.py` — версия 1.18.0; `CHANGELOG.md` — запись.
- Блок-схема: замок описан таблицей «что — где», потому что рисовать стрелку
  в существующей схеме без пересборки SVG — отдельная работа.

## Проверки

- `node scripts/links-check.mjs` — чисто.
- `python3 docs/portal/build.py` в контейнере недоступен (нет python3);
  сборку страницы проверит CI-job `portal` на PR.

## Открыто

- SVG-схема: нарисовать замок в `docs/portal/spiral.svg` — отдельным PR,
  нужен доступ к инструменту рисования/правке SVG.

## Дифф

- `docs/portal/spiral.md`, `docs/portal/build.py`, `docs/portal/CHANGELOG.md`,
  этот файл, `active.md`.
