# Журнал — полный бэкап сервера stratum (2026-12-17)

Выполнено по просьбе владельца: внеочередной полный бэкап сервера перед дальнейшими работами.

## Что сделано
1. **Штатный ночной скрипт запущен вне очереди** (`sudo systemctl start stratum-backup.service`) — `service_rc=0`:
   - локальный restic-снимок **`220b4a9e`** от 2026-12-17 05:19:26 CET (04:19 UTC), размер **4.774 GiB**, файлов 89 846; пути: `/opt/stacks`, `/srv/stratum/volume`, `/opt/ops-runner`, `/usr/local/bin`, `/etc/systemd/system`, `/root/.config/rclone`;
   - внешняя копия на Яндекс Диске: комплект **`restic-20261217-0520`**, **17 частей, 4391 MB**, загружен в 04:25:38 UTC; свободно 95.8 ГБ из 112.7; старые комплекты чистит ротация (7 наборов).
2. **Дополнительный «полный» payload** в `/srv/stratum/volume/inbox/backups/20261217-0417-full/` (входит в restic-снимок `220b4a9e` и внешний архив):
   - `plane-db.dump` (9.7 MB, `pg_dump -Fc`, `pg_restore -l` OK) — Postgres Plane;
   - `btc-db.dump` (6.8 MB, `pg_dump -Fc`, `pg_restore -l` OK; TimescaleDB-предупреждение о circular FK — при восстановлении использовать полный dump/`--disable-triggers` при необходимости);
   - `rabbit-defs.json` — определения RabbitMQ;
   - `host-config.tar.gz` (49 MB) — `/etc`, `/root`, `/home`, `/var/lib/stratum`, `/var/spool/cron`, `/usr/local/bin`, `/opt/ops-runner`;
   - `docker-volumes.tar.gz` (2.0 GB) — все named volumes Docker (`/var/lib/docker/volumes`; файловый снимок, для БД приоритет у логических дампов выше);
   - `containers.txt`, `created-at.txt` (2026-12-17T04:19:22Z).
   - **Portainer**: `node scripts/portainer-backup.mjs` → `/workspace/backups/portainer/portainer-data-2026-12-17T04-17-24.tar.gz` (269 KiB gz, 260 compose-файлов; храним 7 снимков).
3. **Проверка**:
   - `restic check --read-data-subset=1%` → `no errors were found`;
   - выборочное восстановление `created-at.txt` из снимка → содержимое совпало (2026-12-17T04:19:22Z);
   - в снимке перечислены все файлы payload и свежий Portainer-снимок.
4. **Что не входит**: логи контейнеров и geoip/stt-кеш (исключены штатным скриптом), образы/overlay Docker (пересобираются; compose — в Portainer-бэкапе и restic), актуальные live-файлы БД в volumes.tar.gz не point-in-time consistent (использовать plane-db.dump / btc-db.dump).

## Где смотреть / как восстановить
- Локально: `sudo env RESTIC_PASSWORD_FILE=/root/.restic-pass restic -r /opt/backups/restic snapshots --latest 2`; восстановление каталога: `restic restore 220b4a9e --target /tmp/restore --include /srv/stratum/volume/inbox/backups/20261217-0417-full`.
- Plane DB: `docker cp plane-db.dump plane-plane-db-1:/tmp/ && docker exec plane-plane-db-1 sh -c 'PGPASSWORD="$POSTGRES_PASSWORD" pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c /tmp/plane-db.dump'`.
- BTC DB: `docker cp btc-db.dump btc-db:/tmp/ && docker exec btc-db pg_restore -U crypto -d crypto -c /tmp/btc-db.dump`.
- Portainer: восстановить `portainer_data` из `/workspace/backups/portainer/portainer-data-2026-12-17T04-17-24.tar.gz`.
- Внешняя копия: Яндекс Диск, комплект `restic-20261217-0520` (манифест + 17 частей), состояние `/var/lib/stratum/offsite-last`.
- Откат/удаление: ручной backup-операцией ничего не менялось; при необходимости убрать payload-каталог после подтверждения (сам снимок restic остаётся по политике хранения).

## Туннель
На момент завершения порты моста `172.20.0.1:8411` (SSH) и `8410` (MCP) открыты; можно использовать для второго мнения/копии на ноутбук.

## Повторный бэкап перед волнами E/F (17.12 09:30 МСК)
- `stratum-backup.service`: `service_rc=0`; локальный restic-снимок **`a073304d`** (17.12 07:30:28 UTC? в логе/снимке — 6.756 GiB); внешний комплект **`restic-20261217-0731`** (25 частей, 6528 MB, загружен 06:39:25 UTC); свободно ~89.3 ГБ.
- Payload `/srv/stratum/volume/inbox/backups/20261217-0628-full2/`: `plane-db.dump` (10M, `pg_restore -l` OK), `btc-db.dump` (6.8M, `pg_restore -l` OK; предупреждение о circular FK — для восстановления полный dump), `rabbit-defs.json`, `host-config.tar.gz` (49M), `docker-volumes.tar.gz` (2.0G), `containers.txt`, `created-at.txt`.
- Portainer: `/workspace/backups/portainer/portainer-data-2026-12-17T06-28-17.tar.gz` (269 KiB, 258 compose-файлов, храним 7 снимков).
- `restic check --read-data-subset=1%` — `no errors were found` (14 snapshots / 4 packs).
