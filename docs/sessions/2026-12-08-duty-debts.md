---
topic: Долги регламента — scripts (8.12)
branch: fix/duty-debts-1
worktree: не зафиксировано
pr: '#258'
status: влито
date: 2026-12-08
guards: не прогонялись
legacy: true
---
# Долги регламента — scripts (8.12)
## Цель и контракт
Карточка велась до скелета: цель и контракт отдельно не записаны, факты — в архиве ниже.
## Проверки
Отдельно не зафиксированы; что запускалось — видно в архиве.
## Сомнения
нет
## Публикация
нет
## Дифф
см. архив ниже
приёмка: не проводилась (карточка до скелета)
Простыми словами: карточка перенесена в скелет, исходный текст сохранён ниже без правок.
## Архив (до скелета)
# Сессия: долги регламента — scripts (2026-12-08)

| | |
|---|---|
| Тема | Долги из `inbox/duty/ledger.md` — два пункта в `main` |
| Ветка | `fix/duty-debts-1` |
| Дерево | `.worktrees/duty-debts-1` |
| PR | #258 |
| Статус | ждёт ревью владельца |
| Точка входа | 56fd423 (`origin/main` на момент ветки) |

## Что прочитано в начале

`AGENTS.md` § «План и цель», `docs/plan-and-goal.md`,
`docs/history/plan-goal-2026-12-07.md`, `inbox/duty/ledger.md`; `scripts/preflight.sh`
— чисто, прод 1.16.1.

## Сделано

1. `scripts/worktree-gc.mjs` — на `scripts/lib/claims.mjs` (PR #204 влит):
   свои `makeGit`/`parseRemote`/`resolveToken` удалены, PR-состояние через `ghApi`,
   база API из `GITHUB_API_URL`. `makeGit` в lib теперь отдаёт поле `repo` — без него
   `onOrigin`/`isMerged` работали в текущем каталоге процесса (нашло ревью, P1).
2. `scripts/control-audit-report.mjs` — суточная сводка больше не решает, что
   host-часть мертва, по возрасту `plugin-ready`: она показывает последнюю запись
   аудита и `plugin-ready` с датой; признак жизни — сама запись.

## Проверки

- `node --test scripts/worktree-gc.test.mjs` — 5, в т.ч. fast-forward ветка
  (ловит регрессию `cwd`).
- `node --test scripts/control-audit-report.test.mjs` — 3.
- `node --test scripts/{claim,check-branch,gh-pr,inbox-note,links-check}.test.mjs` — зелёные.
- `node scripts/links-check.mjs`, `check-secrets` (хук) — чисто.
- CI #258: verify, plugins, static, secrets, links, build, versions — зелёные.

## Ревью (скилл `code-review`, две оси)

- Standards и Spec независимо нашли P1: `git.repo === undefined` после перехода
  на lib — исправлено в этом же PR (lib `makeGit` отдаёт `repo`).
- P2 «сверять `plugin-ready` с последней записью» — принято: сводка теперь печатает
  последнюю запись аудита рядом с датой `plugin-ready`.
- P3 (`@exports` без `prState`) — исправлено.

## Что осталось

- `gh-pr.mjs --update` (rebase по `mergeable_state=behind`, фикстура `--wait`) —
  не в этом PR, строка в ledger.
- `claims.mjs` prerelease (rc.10 < rc.9) — PR #204 влит, долг в `main`.
- `sessions-index.mjs` — PR #208 открыт.

## После мержа

- `git worktree remove .worktrees/duty-debts-1`, `git branch -D fix/duty-debts-1`.
- Строку в `docs/sessions/active.md` снять; в ledger отметить два пункта `[x]`.
