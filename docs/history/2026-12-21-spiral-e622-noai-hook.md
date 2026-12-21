# Spiral UI 0.10.3: хвост E6.22 — хук красного окна и снятие обёрток — 2026-12-21

## Что
- Хвост E6.22: авто-хук `agent/pre-step` красного окна перенесён из `@stratum/no-ai-window` в Spiral UI — локальное ядро `infra/spiral-home/noai.mjs` (копия `core.mjs`), уведомление с `source.kind: 'no-ai-window'`, дедуп по последней просьбе держит одну вставку при временно работающих обоих хуках, галка `stepNoAiSummary` уважается; состояние пишется в `var/no-ai/last.json`; маршруты `/noai/*` и вкладка «Проверки» теперь без импорта из обёртки.
- Скрипт `scripts/dsh-remove-spiral-wrappers.mjs` снимает 4 обёртки (`@stratum/one-gate`, `@stratum/agent-diet`, `@stratum/spiral-guards`, `@stratum/no-ai-window`) из live-профиля: бэкап `package.json`/`pnpm-lock.yaml`/`cordis.patch.yml`/симлинков, `dsh plugin --profile web remove`, чистка `dsh.profile.bundles`, проверка `dsh --profile web --dump-config`, авто-откат при сбое; `--rollback <stamp>`.
- Выложено 21.12 (после «да» владельца): PR #1145 (squash `9e3e27b3`); бэкап Spiral UI 0.10.2 — `.cache/backups/20261221-spiral-home-0103/spiral-home`; живое дерево `/workspace/infra/spiral-home` = 0.10.3; 4 обёртки сняты `node scripts/dsh-remove-spiral-wrappers.mjs --apply 20261221-e622-wrappers` (rc=0, бэкап `/workspace/inbox/backups/20261221-e622-wrappers-wrappers`); рестарт DSH скриптом `dsh-spiral-restart.sh --version 0.10.3 --stamp 20261221-spiral-home-0103` — статус `{"ok":true,"ts":"2026-12-21T15:02:14Z","version":"0.10.3","pub":"401"}`. Тесты: spiral-home 90, скрипт удаления 2.

## Где видно
- После выкладки/рестарта: `GET /api/stratum-spiral-home/state` → version `0.10.3`; красное окно приходит один раз на просьбу.
- Статус обёрток: `node scripts/dsh-remove-spiral-wrappers.mjs --status` (сейчас deps=4, bundles=4, links=4).

## Как проверить
- `node --test infra/spiral-home/test/*.test.mjs` — 90/90; `node --test scripts/dsh-remove-spiral-wrappers.test.mjs` — 2/2.
- `--plan` до «да»: показывает, что будет снято; `--apply <stamp>` после «да»: dump-config без четырёх обёрток, `spiral-home` на месте.

## Откат
- Обёртки: `node scripts/dsh-remove-spiral-wrappers.mjs --rollback <stamp>` (бэкап `/srv/stratum/volume/inbox/backups/<stamp>-wrappers/`), затем рестарт DSH скриптом.
- Spiral UI: `bash scripts/dsh-spiral-home-deploy.sh --rollback <stamp>` (бэкап `.cache/backups/<stamp>/spiral-home`) + рестарт DSH.

## Выложено и проверено 21.12
- `node /workspace/.cache/verify-spiral-0103.mjs` → `verify ok { spiral: '0.10.3', pwa: '0.4.1', rules: 30, skills: 14, tasks: 35, watchdog: 0, wrappers: 0 }`; `/api/stratum-spiral-home/state` → version 0.10.3; `/api/stratum-spiral-home/noai/state` → ok, version 0.2.2, window есть; `/dispatcher` → watchdog present, stale false, alerts [].
- `node scripts/dsh-remove-spiral-wrappers.mjs --status` → deps=0, bundles=0, links=0; хук в spiral-home: да.
- Живой дедуп: красное окно пришло один раз на сообщение (его отдал хук spiral-home; `var/no-ai/last.json` сохранил request/window); вкладка «Проверки» доступна, маршрут `/noai/state` отвечает.
- Откат: обёртки — `node scripts/dsh-remove-spiral-wrappers.mjs --rollback 20261221-e622-wrappers` + рестарт; Spiral UI — `bash scripts/dsh-spiral-restart.sh` с бэкапом `.cache/backups/20261221-spiral-home-0103/spiral-home` или `dsh-spiral-home-deploy.sh --rollback 20261221-spiral-home-0103` + рестарт.
