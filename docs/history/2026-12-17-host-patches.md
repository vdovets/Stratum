# Патчи хоста stratum — выкладка 17.12.2026

Основание: handoff 17.12 (P1.4), аудит `docs/reports/2026-12-17-access-audit.md`,
одобрено владельцем («да»/окно); скрипт — PR #961
(https://github.com/vdovets/Stratum/pull/961, merge `368c14e8`).

## Что сделано

- `scripts/host-patch-upgrade.sh --apply`: бэкап состояния → `apt-get update` →
  `apt-get upgrade -y --with-new-pkgs` (force-confdef/confold).
  Бэкап: `/srv/stratum/volume/inbox/backups/20261217T090210Z-host-patches/`
  (dpkg-снимок, `/etc/apt`, список обновлений, логи apt-update/apt-upgrade).
- Итог: было `upgradable=22` (security=3), стало `upgradable=0` (security=0);
  `reboot_required=yes` (ядро/пакеты требуют перезагрузки).

## Где видно / проверка

- `node scripts/access-audit.sh` → `apt_upgradable=0 security_upgradable=0`.
- После обновления: 42 контейнера Up, `unhealthy=0`; `dsh`, `portal`, `tgbridge`,
  `beszel-agent` Up; `auditd active, rules=6`; NPM keepalive `--check`:
  `total=23 patched=23 dynamic=0`.
- `uname -r` = `7.0.0-44-generic` (до перезагрузки может оставаться старое ядро).

## Откат

```bash
bash scripts/host-patch-upgrade.sh --rollback /srv/stratum/volume/inbox/backups/20261217T090210Z-host-patches
# best-effort downgrade по dpkg-снимку; если версии недоступны в apt — restic-снимок/бэкап
```

## Осталось

- Перезагрузка хоста для ядра (`reboot_required=yes`) — запланирована в это же
  окно с автоподъёмом сессии после загрузки (systemd timer).
- Ротация значений секретов (перенос в Portainer Env выполнен 17.12, значения те же).
