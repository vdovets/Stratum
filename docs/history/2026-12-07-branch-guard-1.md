# История: защита версий, T-ID и чисел (2026-12-07)

Дата: 2026-12-07. Задание — [prompts/branch-version-guard.md](../prompts/branch-version-guard.md)
(влит с PR #159), сессия «Параллельные сессии 2 — защита версий и веток», ветка
`feat/parallel-guard-1`, дерево `.worktrees/parallel-guard-1`.
Описание и «что делать» — [branch-guard.md](../branch-guard.md), строка реестра — `DC-26`.

## Что сделано

- **`scripts/check-branch.mjs`** — одна команда на ветку:
  - свежесть базы (`git merge-base --is-ancestor origin/main HEAD`; отстала и правит
    те же файлы — ошибка, иначе предупреждение);
  - версии `projects/*/package.json` против `origin/main`: ветка, правящая код,
    обязана быть строго выше `main`, иначе ошибка с подсказкой `renumber`;
  - занятость версии: другие незапушенные ветки (`git for-each-ref`) и открытые PR
    (GitHub API по `--network`, токен — `GH_TOKEN`/`secrets/gh-token`);
  - T-ID в `docs/tgbridge-test-plan.md`: дубли и новые ID не выше максимума в `main`,
    при конфликте — свободный диапазон;
  - числа: `BOT_COMMANDS` = `BT-01…BT-06` и «итого» в реестре = матрица = таблица
    в `telegram-bridge.md`; тесты против `CHANGELOG` — только по `--tests`
    и только предупреждением.
- **`scripts/check-branch.test.mjs`** — 9 тестов на временном git-репозитории:
  сегодняшний случай (1.12.0 против 1.13.0, T-130…T-135 против T-128…T-143,
  58 в коде против 57 в доках) **падает**, после renumber (1.14.0, T-160…T-165,
  числа сходятся) — проходит; отдельно — свежесть базы, дубль в локальной ветке
  и дубль в открытом PR (GitHub API подменён локальным сервером через
  `GITHUB_API_URL`, сеть и токен не нужны).
- **`scripts/preflight.sh`, пункт `3e`** — та же проверка в начале сессии;
  сеть (дубли в открытых PR) — только по `--network`; ошибки валят preflight.
- **CI-job `versions`** в `.github/workflows/plugins-ci.yml` — на каждый PR и push
  в `main`; `fetch-depth: 0`, `origin/main` подтягивается явно, `GH_TOKEN` —
  `github.token`, тесты проверки гоняются там же.
- **Документы**: `docs/branch-guard.md` (что проверяет, как запускать, что делать
  при срабатывании, откат), `docs/parallel-sessions.md` (правила 14–17 + таблица
  действий), `docs/preflight.md` (пять случаев падения), реестр (`DC-26`, `DC-27`),
  `docs/sessions/active.md`.
- **Найдено первой же проверкой**: в таблице команд `telegram-bridge.md` не было
  `/reconcile` — 58 строк при 59 командах в коде. Строка добавлена; на `main`
  проверка теперь чистая.

## Как проверить

```bash
node scripts/check-branch.mjs            # на main — 0 ошибок
node --test scripts/check-branch.test.mjs # 9/9
bash scripts/preflight.sh                # пункт 3e, «проверки: версия, T-ID, числа — в порядке»
```

На «сегодняшнем» состоянии фикстуры проверка обязана падать: это зафиксировано
тестом, а не памятью.

## Откат

Мягкий — убрать вызов `3e` из `scripts/preflight.sh` и job `versions` из
`.github/workflows/plugins-ci.yml`, скрипт остаётся для ручного запуска.
Полный — `git revert` squash-коммита PR. Подробно — [branch-guard.md](../branch-guard.md).

## Уборка

- Дерево `.worktrees/parallel-guard-1` и локальная ветка `feat/parallel-guard-1`
  удаляются после мержа; строка в `docs/sessions/active.md` снимается той же
  уборкой (docs-коммит).
