---
topic: Гейт на отставание от main и закрытие сессии после мержа
branch: feat/session-close-25
worktree: .worktrees/session-close-25
pr: "#487 — влит b162298"
status: влито
date: 2026-12-12
guards: логик 2, навигатор 2, методист 1
---
# Сессия 2026-12-12 — два хвоста из бэклога
## Цель и контракт
Цель: закрыть два хвоста — отставание ветки и ручную уборку реестра.
Контракт: оба с тестами, протокол обновлён, PR влит.
## План
1. Отказ в `gh-pr.mjs` при отставании — done. 2. `session-close.mjs` — done.
3. Документы и бэклог — done. 4. PR — in-progress.
## Сделано
- `scripts/gh-pr.mjs`: перед стражами отказ, если `HEAD..origin/main` не ноль.
- `scripts/session-close.mjs`: по номеру PR ставит `pr:` и `status: влито`,
  пересобирает `active.md`; `--dry-run` показывает без записи.
- `docs/spiral/protocol.md` §7 п.8–9; в бэклоге оба хвоста закрыты.
## Проверки
- `node --test scripts/gh-pr.test.mjs scripts/session-close.test.mjs` — 20/20.
- `node scripts/session-close.mjs 1 --dry-run` без токена — отказ с подсказкой (номер PR обязателен).
- links-check — чисто (478 файлов); check-secrets — чисто.
## Открыто
- Следующая тема: источник настоящих цифр для графиков (демо-данные честно помечены).
## Сомнения
- Номер PR обязателен: без него нечем доказать «влит», фолбэк по ветке убран.
## Публикация
e82446e
## Дифф
- `scripts/gh-pr.mjs`, `scripts/gh-pr.test.mjs`, `scripts/session-close.mjs`,
  `scripts/session-close.test.mjs`, `docs/spiral/protocol.md`, `docs/backlog.md`,
  этот файл, `active.md`.
Простыми словами: PR нельзя открыть с устаревшей веткой, а закрыть сессию после мержа теперь можно одной командой.
