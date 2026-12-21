# Таймер стража сессий DSH (session-watchdog) — 2026-12-21

## Что
- Блок «Страж сессий» в Диспетчерской читает `var/session-watchdog.json` и через час после снимка помечает его «устарело»; таймера не было.
- Добавлены юниты `infra/reglament/session-watchdog.service` (через `infra/reglament/run.sh session-watchdog 'node /workspace/scripts/session-watchdog.mjs --threshold 30'`, `SuccessExitStatus=1`) и `session-watchdog.timer` (OnCalendar `*:0/5:00`, RandomizedDelaySec=30s, Persistent=true), строка в `docs/tasks/registry.json`, установщик `scripts/install-session-watchdog-timer.sh` (план/apply/status/rollback, бэкап юнитов, smoke: ExecMainStatus 0|1 и свежий снимок, авто-откат при провале).
- Страж ничего не отменяет: пишет снимок и выходит 1 при находке (для алерта/ledger); отмена — вручную `scripts/session-cancel-one.mjs`.

## Где видно
- `systemctl list-timers session-watchdog.timer`, `systemctl status session-watchdog.service`, `/var/log/reglament-session-watchdog.log`.
- Снимок: `var/session-watchdog.json` (checkedAt обновляется каждые 5 мин); Диспетчерская → «Страж сессий» без «устарел».
- Установлено 21.12: PR #1143 (squash `64b0557d`), `sudo bash scripts/install-session-watchdog-timer.sh --apply`; бэкап `/srv/stratum/volume/inbox/backups/20261221-153456-session-watchdog/`; smoke `ExecMainStatus=0`; `systemctl is-enabled/is-active` — enabled/active; снимок 14:34:58Z, `/dispatcher` → `watchdog.stale=false`, `alerts: []`.

## Как проверить
- `systemctl is-enabled session-watchdog.timer` → enabled; `systemctl is-active session-watchdog.timer` → active.
- `systemctl start session-watchdog.service`; `ExecMainStatus=0|1`; `stat -c %y var/session-watchdog.json` свежий; `GET /api/stratum-spiral-home/dispatcher?refresh=1` → `watchdog.stale: false`.
- `node scripts/session-watchdog.mjs --test-fixture` — детектор без сети.

## Откат
- `sudo bash scripts/install-session-watchdog-timer.sh --rollback /srv/stratum/volume/inbox/backups/<штамп>-session-watchdog` (юниты из бэкапа или удалить; timer disable --now).
- Бэкап создаётся `--apply` в `inbox/backups/<штамп>-session-watchdog/` (юниты + was-enabled).
