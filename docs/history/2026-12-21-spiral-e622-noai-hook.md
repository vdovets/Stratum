# Spiral UI 0.10.3: хвост E6.22 — хук красного окна и снятие обёрток — 2026-12-21

## Что
- Хвост E6.22: авто-хук `agent/pre-step` красного окна перенесён из `@stratum/no-ai-window` в Spiral UI — локальное ядро `infra/spiral-home/noai.mjs` (копия `core.mjs`), уведомление с `source.kind: 'no-ai-window'`, дедуп по последней просьбе держит одну вставку при временно работающих обоих хуках, галка `stepNoAiSummary` уважается; состояние пишется в `var/no-ai/last.json`; маршруты `/noai/*` и вкладка «Проверки» теперь без импорта из обёртки.
- Скрипт `scripts/dsh-remove-spiral-wrappers.mjs` снимает 4 обёртки (`@stratum/one-gate`, `@stratum/agent-diet`, `@stratum/spiral-guards`, `@stratum/no-ai-window`) из live-профиля: бэкап `package.json`/`pnpm-lock.yaml`/`cordis.patch.yml`/симлинков, `dsh plugin --profile web remove`, чистка `dsh.profile.bundles`, проверка `dsh --profile web --dump-config`, авто-откат при сбое; `--rollback <stamp>`.
- Код в PR `feat/spiral-e622-tail`; **live-профиль не тронут**: удаление и выкладка 0.10.3 — после отдельного «да» владельца. Тесты: spiral-home 90, скрипт удаления 2.

## Где видно
- После выкладки/рестарта: `GET /api/stratum-spiral-home/state` → version `0.10.3`; красное окно приходит один раз на просьбу.
- Статус обёрток: `node scripts/dsh-remove-spiral-wrappers.mjs --status` (сейчас deps=4, bundles=4, links=4).

## Как проверить
- `node --test infra/spiral-home/test/*.test.mjs` — 90/90; `node --test scripts/dsh-remove-spiral-wrappers.test.mjs` — 2/2.
- `--plan` до «да»: показывает, что будет снято; `--apply <stamp>` после «да»: dump-config без четырёх обёрток, `spiral-home` на месте.

## Откат
- Обёртки: `node scripts/dsh-remove-spiral-wrappers.mjs --rollback <stamp>` (бэкап `/srv/stratum/volume/inbox/backups/<stamp>-wrappers/`), затем рестарт DSH скриптом.
- Spiral UI: `bash scripts/dsh-spiral-home-deploy.sh --rollback <stamp>` (бэкап `.cache/backups/<stamp>/spiral-home`) + рестарт DSH.
