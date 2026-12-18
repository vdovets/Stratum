---
topic: Приёмка после кода — ошибка, а не предупреждение
branch: fix/acceptance-gate-1
worktree: .worktrees/acceptance-gate-1
date: 2026-12-13
guards: логик 7, навигатор 8, методист 7
status: влито
---
# Сессия 2026-12-13 — гейт приёмки закрывает класс «после кода»
## Цель и контракт
Цель: карточка с приёмкой «после кода» не проходит гейт без явной причины.
Контракт: `scripts/lib/acceptance.mjs`, `scripts/gh-pr.mjs`, `docs/spiral/protocol.md`;
правило «приёмка до кода» из AGENTS.md не меняется — меняется только его проверка.
приёмка: 3 вопроса, написаны после кода (честно; PR идёт с --allow-late-acceptance) — `inbox/acceptance/2026-12-13-acceptance-gate.md`.
план: ошибка вместо warning(done) → обход с причиной(done) → тесты(done) → доки(done) → PR.
## Сделано
- `checkAcceptance`: «после кода» → ошибка `LATE_ACCEPTANCE_MARKER`.
- `gh-pr --allow-late-acceptance="причина"`: снимает ровно эту ошибку, причина обязана
  быть в теле PR; иначе отказ (как у `--allow-no-guards`).
- `dropLateAcceptance` — чистая функция снятия по причине; тесты на неё.
- `docs/spiral/protocol.md` §5: описано, что это теперь ошибка и как обойти.
## Проверки
`node --test scripts/acceptance.test.mjs` — 8/8; `node --check` двух файлов;
`links-check` чисто; портал — продуктовых правок нет.
## Открыто
PR; после мержа — ничего ставить не нужно.
## Дифф
`scripts/lib/acceptance.mjs`, `scripts/acceptance.test.mjs`, `scripts/gh-pr.mjs`,
`docs/spiral/protocol.md`, эта карточка.
## Сомнения
Карточки, написанные честно «после кода», теперь требуют флага с причиной —
это цена за то, что класс перестанет повторяться молча.
## Публикация
нет

Простыми словами: если вопросы приёмки придумали уже после правки, это больше
не проходит незаметно — нужна названная причина.
