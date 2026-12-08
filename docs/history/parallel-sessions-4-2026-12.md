# Параллельные сессии 4: P2 — портал, GH-10, измерения

Сессия 2026-12-08/09, ветки `feat/parallel-sessions-4`, `chore/ps4-gh10`,
`docs/ps4-metrics`. Один пункт ТЗ
[parallel-sessions-hardening.md](../prompts/parallel-sessions-hardening.md) — один PR.

| PR | Ветка | Что сделано | Чем проверено |
|---|---|---|---|
| #265 | `feat/parallel-sessions-4` | страница `/claims.html` («Сессии и претензии», `PR-36`): активные сессии и занятые версии/T-ID; снимок `docs/portal/claims.json` делает `node scripts/portal-claims.mjs` — портал собирается на хосте, где нет node | job `build` (сборка + `test_portal.py`), `node scripts/portal-claims.mjs --check`; мерж — владелец (ветка `feat/`) |
| #272 | `chore/ps4-gh10` | GH-10 расширен: PR без движения > 36 ч, дубли версий/T-ID среди открытых PR, тег `tgbridge-v<версия>` для `package.json` и `CHANGELOG.md`; GH-06 оставил только ветки | `node --test scripts/github-audit.test.mjs` (5 фикстур), ручной прогон аудита |
| #273 | `docs/ps4-metrics` | `scripts/collab-metrics.mjs` (PR→мерж, rebase, деревья/ветки, висящие PR) и отчёт [reports/2026-12-09-parallel-metrics.md](../reports/2026-12-09-parallel-metrics.md); решение: мерж-капитан пока не вводим | прогон `--days 3`, сверка цифр с отчётом 07.12 |

## Итог

- #265 влит squash `2aeeaea` (авто-мерж после зелёных); портал выложен
  2026-12-09 00:41 МСК (`--portal-only`, 36 страниц, v1.6.0), бэкап статики
  `html.bak-20261208-214044`. Проверка на хосте: `claims.html` 8,6 КБ, заголовок
  «Сессии и претензии» и таблица чисел на месте.
- Дерево `.worktrees/ps4-gh10` убрано, ветки `chore/ps4-gh10`, `docs/ps4-metrics`,
  `docs/ps4-history` удалены; `.worktrees/parallel-sessions-4` убирается после
  мержа этой записи (строка снимается из `active.md` тем же PR).
- Через неделю повторить измерения — строка P2 в `docs/backlog.md`.
