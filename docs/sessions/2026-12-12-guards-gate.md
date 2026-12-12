---
topic: Гейт стражей до публикации PR
branch: feat/guards-gate-15
worktree: .worktrees/guards-gate-15
pr: —
status: в работе
date: 2026-12-12
guards: pending
---
# Сессия 2026-12-12 — гейт стражей вместо пятого повтора

Повод: Методист нашёл пятый случай за четыре дня, когда PR уходил в `main`
до стражей — в этот раз с ложным выводом о приватности. Правило есть
(`docs/spiral/protocol.md` §7 «Публикация — последней»), исполнителя не было.

## Сделано

- `scripts/lib/gh-guards.mjs`: состояние стражей по карточке сессии
  (`guards: логик N, навигатор M, методист K`), поиск карточки по ветке.
- `scripts/gh-guards.test.mjs`: 4 теста — pending, нет поля, совпадение по токену,
  ветка без карточки.
- `scripts/gh-pr.mjs`: отказ до создания PR; обход только с причиной
  `--allow-no-guards="…"`, и та же причина обязана быть в теле PR.
- Гейт закрыт по-настоящему: нет карточки для ветки — тоже отказ; поле `guards:`
  читается только из шапки, тело карточки не считается.

## Проверки

- `node --test scripts/gh-guards.test.mjs scripts/gh-pr.test.mjs` — 17/17
  (гейт + существующие тесты gh-pr: фикстура получила карточку с `guards:`).
- Живой прогон: PR с `guards: pending` в карточке командой `gh-pr.mjs` отказан.
- links-check, check-secrets — см. ниже по ходу.

## Открыто

- PR — после стражей этой сессии; до этого ветка живёт локально и на remote.

## Дифф

- `scripts/lib/gh-guards.mjs`, `scripts/gh-guards.test.mjs`, `scripts/gh-pr.mjs`,
  `scripts/gh-pr.test.mjs` (фикстура карточки), `docs/spiral/protocol.md`,
  `.github/workflows/plugins-ci.yml` (+2), этот файл, `active.md`.
