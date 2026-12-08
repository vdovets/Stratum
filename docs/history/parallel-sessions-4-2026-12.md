# Параллельные сессии 4: P2 — портал, GH-10, измерения

Сессия 2026-12-08/09, ветки `feat/parallel-sessions-4`, `chore/ps4-gh10`,
`docs/ps4-metrics`. Один пункт ТЗ
[parallel-sessions-hardening.md](../prompts/parallel-sessions-hardening.md) — один PR.

| PR | Ветка | Что сделано | Чем проверено |
|---|---|---|---|
| #265 | `feat/parallel-sessions-4` | страница `/claims.html` («Сессии и претензии», `PR-36`): активные сессии и занятые версии/T-ID; снимок `docs/portal/claims.json` делает `node scripts/portal-claims.mjs` — портал собирается на хосте, где нет node | job `build` (сборка + `test_portal.py`), `node scripts/portal-claims.mjs --check`; мерж — владелец (ветка `feat/`) |
| #272 | `chore/ps4-gh10` | GH-10 расширен: PR без движения > 36 ч, дубли версий/T-ID среди открытых PR, тег `tgbridge-v<версия>` для `package.json` и `CHANGELOG.md`; GH-06 оставил только ветки | `node --test scripts/github-audit.test.mjs` (5 фикстур), ручной прогон аудита |
| #273 | `docs/ps4-metrics` | `scripts/collab-metrics.mjs` (PR→мерж, rebase, деревья/ветки, висящие PR) и отчёт [reports/2026-12-09-parallel-metrics.md](../reports/2026-12-09-parallel-metrics.md); решение: мерж-капитан пока не вводим | прогон `--days 3`, сверка цифр с отчётом 07.12 |

## Что осталось

- #265 ждёт мержа владельцем: `feat/` по правилам мержит владелец (ruleset
  approvals = 0, ревью — процесс). После мержа — выкладка портала
  (`scripts/deploy-tgbridge.sh --portal-only`), отдельным решением.
- Деревья этой сессии убираются после мержа #265: `.worktrees/parallel-sessions-4`,
  `.worktrees/ps4-gh10`; локальные ветки — `worktree-gc.mjs --apply` с записью
  в журнал `worktree-gc-2026-12.md`.
- Через неделю повторить измерения — строка P2 в `docs/backlog.md`.
