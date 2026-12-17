# Перезагрузка хоста stratum — 17.12.2026

Основание: handoff 17.12 (P1.4), одобренное окно; патчи — PR #961
(https://github.com/vdovets/Stratum/pull/961), история —
`docs/history/2026-12-17-host-patches.md`.

## Подготовка

- Перед перезагрузкой 12 работающим контейнерам `plane-*` с политикой
  `restart=no` выставлено `docker update --restart=unless-stopped` (иначе после
  загрузки они бы не поднялись). В repo/live compose plane политика ещё не
  записана — долг на синхронизацию compose.
- Установлен systemd-таймер `stratum-reboot-resume.timer` (OnBootSec=90s):
  после загрузки скрипт `/usr/local/bin/stratum-reboot-resume.sh` через
  динамический IP `dsh` отправляет сессии промт-продолжение и сам выключается.

## Итог после загрузки

- `uptime` — 1 мин; ядро `7.0.0-48-generic`; `reboot_required=no`.
- Контейнеры: 42 Up, `unhealthy=0`; exited=2 (одноразовые `tg-web-login`,
  `plane-migrator-1` — норма). `dsh`, `npm` (healthy), `portal`, `tgbridge`,
  `beszel`, `beszel-agent`, `plane-web-1` (healthy), `plane-api-1`,
  `plane-plane-db-1`, `plane-space-1` (healthy) — Up.
- `auditd` active, rules=6; NPM keepalive `--check`: `total=23 patched=23 dynamic=0`;
  `compose-secrets-scan --check`: `hits=0 repo=0 live=0`.
- HTTP: `agents.offlinenet.io` 401 (нужен вход), `nginx.offlinenet.io` 200,
  `plane.offlinenet.io` 200, `beszel.offlinenet.io` 200.
- Таймер resume после срабатывания `disabled/inactive`; сессия продолжилась.

## Откат

- Перезагрузка — необратимое действие; откат патчей —
  `bash scripts/host-patch-upgrade.sh --rollback /srv/stratum/volume/inbox/backups/20261217T090210Z-host-patches`
  (best-effort downgrade; иначе restic/бэкап).
- Убрать автоподъём: `systemctl disable --now stratum-reboot-resume.timer` и
  удалить `/usr/local/bin/stratum-reboot-resume.sh`.

## Осталось

- Ротация значений секретов plane/beszel (перенос в ENV выполнен, значения те же).
- Trivy/сканеры, restore-drill, бренд Spiral UI, P2/P3 — в работе.
