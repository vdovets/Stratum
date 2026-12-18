# 2026-12-19 — паритет compose по всем ключам сервиса (S-2026-12-0124)

## Что сделано
- Урок инцидента S-2026-12-0124 (якорная правка compose захватила строку `command` соседнего сервиса) принят правилом R-30 и тестом.
- `infra/dsh/test/compose.test.mjs` — добавлен 6-й тест: все исполняемые строки compose (сервисы и `networks`, без комментариев) сверяются с эталоном `infra/dsh/test/compose.golden.json`.
- `docs/rules/registry.json` — R-30 (doc `docs/stacks-policy.md`, check `infra/dsh/test/compose.test.mjs`); `docs/portal/rules.md` пересобран; `docs/stacks-policy.md` — п.7 «Паритет и якорная правка».
- `docs/experience/registry.json` — запись `compose-service-parity`; `docs/spiral/incidents/2026-12.jsonl` — S-2026-12-0124 закрыт `fixed`; `docs/portal/tools.md` — 6 проверок.

## Где видно
- `infra/dsh/test/compose.test.mjs`, `docs/rules/registry.json`, `docs/portal/rules.md`, `docs/stacks-policy.md`.
- PR: https://github.com/vdovets/Stratum/pull/1079 (squash `dfd76705`).

## Как проверить
- `node --test infra/dsh/test/compose.test.mjs` — 6/6.
- `node scripts/rules-check.mjs --quiet`, `node scripts/rules-map.mjs --check`, `node scripts/experience.mjs --check` — без ошибок.

## Откат
- Revert этого PR; живой стек, рестарты и выкладка не выполнялись.
