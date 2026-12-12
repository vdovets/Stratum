---
topic: Таблица механизмов Spiral и её проверка
branch: docs/spiral-mechanisms-17
worktree: .worktrees/spiral-mechanisms-17
pr: —
status: в работе
date: 2026-12-12
guards: pending
---
# Сессия 2026-12-12 — реестр механизмов на странице Spiral

Владелец: «всё выкладываем на портал не забываем»; «давай всё в работу» —
блок-схема, реестр механизмов, проверка «механизм описан».

## Сделано

- `docs/portal/spiral.md` — блок «Механизмы Spiral»: шесть строк, у каждой файл,
  проверка и «появилось» (1.10.0 — стражи, 1.18.0 — гейт, остальное — до портала).
- Портал 1.19.0 и запись в `CHANGELOG.md`.
- `scripts/spiral-mechanisms.mjs` — проверка: все шесть механизмов на месте,
  каждый файл из таблицы существует; 4 теста.
- CI: шаг в `plugins-ci` (тест + проверка `--quiet`).

## Открыто

- Блок-схема в `spiral.svg` — не перерисована, это отдельная работа с SVG.
- Отдельные страницы плагинов, скиллов и промтов — следующий шаг, нужен
  генератор из данных (сейчас таких страниц нет).

## Дифф

- `docs/portal/spiral.md`, `scripts/spiral-mechanisms.mjs`,
  `scripts/spiral-mechanisms.test.mjs`, `.github/workflows/plugins-ci.yml`,
  этот файл, `active.md`.
