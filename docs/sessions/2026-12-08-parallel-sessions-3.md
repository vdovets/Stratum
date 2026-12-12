---
topic: Параллельные сессии 3 — претензии, мерж, уборка
branch: feat/parallel-sessions-3
worktree: не зафиксировано
pr: '#204, #205, #206, #208, #210, #211'
status: в работе
date: 2026-12-08
guards: не прогонялись
legacy: true
---
# Параллельные сессии 3 — претензии, мерж, уборка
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
# «Параллельные сессии 3 — претензии, мерж, уборка»

Тема: сделать параллельную работу предсказуемой — числа выдаются до работы, общий
документ пишет один, мерж серийный, уборка автоматическая, обсуждения PR не теряются.
Ветка `feat/parallel-sessions-3`, дерево `.worktrees/parallel-sessions-3`;
`/workspace` остаётся на `main`. ТЗ — [prompts/parallel-sessions-hardening.md](../prompts/parallel-sessions-hardening.md).

## Старт

- `bash scripts/preflight.sh` → `/workspace` на `main` (`e35cc9a`), впереди 0, позади 0;
  дерево чистое. Прод 1.16.0, `active 0 | queued 0 | stale 34`.
- Чужие деревья: `.agents/worktrees/plan-goal-2`, `.agents/worktrees/stratum-mcp-7`
  (снимает владелец), `.worktrees/journal-2026-12-08-01`, `.worktrees/journal-publish`
  (ждут своих сессий) — не трогал.
- `git worktree add .worktrees/parallel-sessions-3 -b feat/parallel-sessions-3 origin/main`.

## Что сделано (каждый пункт — свой PR)

1. **`scripts/claim.mjs`** (#204) — число до работы: `next-version`, `next-test-ids`,
   `--check`, `--json`, `--network`. Общий расчёт `scripts/lib/claims.mjs`; guard
   переведён на него же. Тесты: 07.12 → 1.14.0, три сессии → разные версии.
2. **`scripts/gh-pr.mjs --update`** (#205) — rebase + `push --force-with-lease`,
   авто-мерж заново; конфликт — код 1 и файлы, без пуша и мержа; `--wait`.
   Там же — предупреждение о закрытом PR на ветке (`--recreate` для осознанного
   пересоздания).
3. **`scripts/worktree-gc.mjs`** (#206) — dry-run по умолчанию, `--apply` убирает
   влитое, `--list` для preflight; не трогает `.agents/worktrees/*`, грязные
   деревья и ветки на `origin`; след в `docs/history/worktree-gc-<месяц>.md`.
4. **`scripts/sessions-index.mjs`** (#208) — `active.md` генерируется из шапок
   `docs/sessions/*.md`; `--check` в CI; «влито» снимает строку само.
5. **Правило «обсуждения PR не теряются»** (#210) — `docs/parallel-sessions.md`
   п. 20–21, `docs/github-rules.md`; CHANGELOG 1.16.0 «Тестов 420» → 431.
6. **Порядок общих документов** (#211) — `docs/parallel-sessions.md` п. 22–26.

## Уроки

- Один расчёт на двоих (claim + guard) дешевле двух похожих: ответы на одном языке.
- Влитое дерево не видно в `git branch --merged` после squash — нужен признак
  «ветки нет на origin», но незапушенную ветку трогать нельзя.
- Настоящие силы уходят не на код, а на общий документ: `active.md` правили руками
  все сессии сразу — теперь пишет один скрипт.

## Ревью

`code-review` двумя субагентами (Standards и Spec) по четырём веткам: P1-находки
исправлены в тех же PR (gc: ошибка `ls-remote` не равна «ветки нет на origin»;
gh-pr: смерженный PR не считается закрытым; claim: `--check` называет регресс;
sessions-index: ссылка на п. 26 и стабильная сортировка). Остальное — P2:
`inbox/duty/ledger.md` (prerelease-сравнение, дубли хелперов, `mergeable_state`,
27 файлов без шапки).
