# Spiral UI 0.10.2 и блок «Страж сессий» в live — 2026-12-21

## Что
- Рестарт DSH скриптом `scripts/dsh-spiral-restart.sh --version 0.10.2 --stamp 20261221-spiral-home-0102 --verify-cmd "node /workspace/.cache/verify-spiral-0102.mjs" --sid session-dc88db8f… --delay 180` (хост stratum, из `.cache/spiral-restart-0102-wrap.sh`); лог `.cache/dsh-restart-0102.log`, статус `.cache/dsh-restart-0102-status.json`: `{"ok":true,"ts":"2026-12-21T14:07:19Z","version":"0.10.2","pub":"401"}`.
- Бэкап для отката: `.cache/backups/20261221-spiral-home-0102/spiral-home` (0.10.1); verify: spiral 0.10.2, pwa 0.4.1, rules 30, skills 14, tasks 34, watchdog 1.
- В Диспетчерской блок «Страж сессий»: `/api/stratum-spiral-home/dispatcher` → `watchdog.present=true`; после `node scripts/session-watchdog.mjs --threshold 30` — `alerts: []`; снимок `var/session-watchdog.json` (`checkedAt 14:07:44Z`, `total 1187`).
- 21.12: зависшая сессия `session-721a93c6…` (pendingInput approval 51 мин) отменена `scripts/session-cancel-one.mjs` — иначе страж рестарта не пускал.

## Где видно
- Диспетчерская (Spiral UI): блок «Страж сессий»; `GET /api/stratum-spiral-home/dispatcher?refresh=1`.
- Статус рестарта: `.cache/dsh-restart-0102-status.json`; проверка модуля: `node .cache/verify-spiral-0102.mjs`.

## Как проверить
- `node scripts/dsh-restart-guard.mjs --own-session` (тихое окно), статус → ok true; `node .cache/verify-spiral-0102.mjs`; `/api/stratum-spiral-home/dispatcher` → `watchdog.present=true`; публичный вход отвечает 401.
- Снимок стража: `node scripts/session-watchdog.mjs --threshold 30` (0 подозрительных).

## Откат
- Spiral UI на 0.10.1: на хосте `bash scripts/dsh-spiral-home-deploy.sh --rollback 20261221-spiral-home-0102` (бэкап `.cache/backups/20261221-spiral-home-0102/spiral-home`), затем рестарт DSH по `dsh-restart-guard --own-session --apply` или `scripts/dsh-spiral-restart.sh`.
- Таймер стража заведён 21.12: `session-watchdog.timer` (каждые 5 мин, `scripts/install-session-watchdog-timer.sh --apply`), см. `docs/history/2026-12-21-session-watchdog-timer.md`.
