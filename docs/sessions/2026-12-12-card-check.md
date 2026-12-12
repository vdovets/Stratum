---
topic: Шаблон карточки сессии и проверка в CI
branch: docs/session-card-check-22
worktree: .worktrees/session-card-check-22
pr: —
status: в работе
date: 2026-12-12
guards: pending
---
# Сессия 2026-12-12 — карточка по скелету, проверка в CI

## Цель и контракт

Цель: карточки сессий собираются по шаблону, а не с чистого листа.
Контракт: готово, когда новые карточки проверяются в CI и PR зелёный.

## Сделано

- `docs/sessions/_template.md` — скелет: шапка, цель/контракт, план, сделано,
  проверки, открыто, дифф, «Простыми словами».
- `scripts/check-session-card.mjs` + 3 теста: шапка (topic, branch, date, guards),
  разделы «Цель», «Проверки», «Дифф», слово «контракт», строка «Простыми словами».
- CI: тест и проверка изменённых карточек (`git diff origin/main...HEAD`).

## Проверки

- `node --test scripts/check-session-card.test.mjs` — 3/3.
- `node scripts/check-session-card.mjs docs/sessions/2026-12-12-card-check.md` — после правок.
- links-check, check-secrets — в этом же ходе.

## Открыто

- Старые карточки (18 из 21) остаются как есть: проверка смотрит только изменённые.
- Отказ в `gh-pr.mjs` для формы карточки — следующий шаг, сейчас это CI.

## Дифф

- `docs/sessions/_template.md`, `scripts/check-session-card.mjs`,
  `scripts/check-session-card.test.mjs`, `.github/workflows/plugins-ci.yml`,
  этот файл, `active.md`.

Простыми словами: у карточки сессии появился обязательный скелет, и CI теперь не пустит карточку без цели, проверок и строчки простыми словами.
