---
topic: Параллельные сессии 4 — портал, GH-10, измерения
branch: feat/parallel-sessions-4
worktree: .worktrees/parallel-sessions-4
pr: '#265'
status: в работе
date: 2026-12-08
---

# Параллельные сессии 4 — портал «Сессии и претензии», GH-10, измерения

Продолжение темы «Параллельные сессии»: P1 закрыт (#204, #205, #206, #208,
#210, #211, #253, #255, #257), открытых PR по теме нет. Цель — закрыть P2
пунктами ТЗ [parallel-sessions-hardening.md](../prompts/parallel-sessions-hardening.md),
по одному пункту на PR.

## План

1. Портал «Сессии и претензии» — `PR-36`, страница `/claims.html`:
   снимок `docs/portal/claims.json` (`node scripts/portal-claims.mjs` — те же расчёты,
   что `sessions-index.mjs --json` и `claim.mjs --json`); реестр и матрица — в том же PR.
2. GH-10 — расширить `scripts/github-audit.mjs`: PR без движения > 36 ч,
   дубли версий/T-ID среди открытых PR, нет тега у версии из `CHANGELOG.md`;
   фикстуры. Предупреждение, не блокировка.
3. Измерения — время PR→мерж, rebase на PR, деревья/ветки, PR без движения;
   сравнение с «до» (19 PR за 3 дня, 9 деревьев).

## Границы

Ruleset и настройки GitHub — только владелец; не мержить `feat/fix`; не трогать
прод, `state.json`, DNS, стеки; один PR — один пункт; P2/P3 — строки
в `docs/backlog.md`, не «заодно».

## Статус

- [ ] портал `/claims.html` (PR-36)
- [ ] GH-10 и фикстуры
- [ ] измерения и сравнение с «до»
- [ ] уборка деревьев и запись в `docs/history/`
