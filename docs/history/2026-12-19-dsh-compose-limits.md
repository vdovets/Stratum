# 2026-12-19 — лимиты стека dsh в репозитории (pwm3-остаток п.1)

## Что сделано
- В `infra/dsh/docker-compose.yml` внесены лимиты ресурсов и `NODE_OPTIONS` из живого стека после pwm3 (снимок live pwm3 `/workspace/inbox/backups/20261218T154253Z-dsh-pwm3/compose-pwm3.yml`, свериться также `node scripts/portainer-stack.mjs export dsh`): memory-index `pids_limit: 1024`, `mem_limit: 1g`, `memswap_limit: 1536m`, `cpus: 3`; dsh `mem_limit: 6g`, `NODE_OPTIONS: "--max-old-space-size=4096"`; laptop-proxy и spiral-gateway `pids_limit: 512`, `mem_limit: 256m`, `memswap_limit: 384m`.
- Добавлен тест `infra/dsh/test/compose.test.mjs`: 5 проверок — `mem_limit` у каждого сервиса, значения лимитов как в живом стеке pwm3, `NODE_OPTIONS` у dsh, а также `command`/`entrypoint` запуска (регрессия удаления `command` у laptop-proxy поймана ревью и закрыта тестом).
- Живой стек и образы не менялись: pwm3 применён 18.12, эта работа только выравнивает репозиторий.

## Где видно
- `infra/dsh/docker-compose.yml`, `infra/dsh/test/compose.test.mjs`.
- PR: https://github.com/vdovets/Stratum/pull/1069 (squash 9681401d).

## Как проверить
- `node --test infra/dsh/test/compose.test.mjs` — 5/5.
- `node scripts/portainer-stack.mjs export dsh /tmp/dsh-live-check` — лимиты live совпадают с репозиторием.

## Откат
- Достаточно revert этого PR: живой стек не менялся, deploy/рестарт не выполнялись.
