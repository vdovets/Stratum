#!/bin/sh
# Ежедневный бэкап: локальный restic + внешняя копия архива на Яндекс Диск.
#
# История правок:
#   2026-11-30 — WebDAV-репозиторий на Диске перестал принимать пакеты (500/EOF на
#   больших PUT). Внешнюю копию вернули на проверенный путь: tar.gz локального
#   restic-репозитория + REST API Диска (stratum-offsite.py, хранит 7 архивов).
#   Кеш модели whisper (~460 МБ) из бэкапа исключён — он скачивается заново.
set -eu
export RESTIC_PASSWORD_FILE=/root/.restic-pass

BACKUP_PATHS="/opt/stacks /srv/stratum/volume /opt/ops-runner /usr/local/bin /etc/systemd/system /root/.config/rclone"
EXCLUDES="--exclude=/opt/stacks/stt/cache --exclude=/opt/stacks/stt/data --exclude=*.log"

# 1. Локальный репозиторий — быстрое восстановление на месте.
export RESTIC_REPOSITORY=/opt/backups/restic
restic backup $BACKUP_PATHS $EXCLUDES --tag daily --pack-size 16 --quiet
restic forget --keep-daily 7 --keep-weekly 4 --keep-monthly 6 --prune --quiet

# 2. Внешняя копия: архив локального репозитория уезжает на Яндекс Диск по REST API.
python3 /usr/local/bin/stratum-offsite.py

# 3. Отметка в Kuma: успешный прогон продлевает push-монитор «Бэкап restic».
#    Если прогон не случится, Kuma сама поднимет тревогу в Telegram.
if [ -s /root/.kuma-push-token ]; then
  curl -fsS -m 15 "https://status.offlinenet.io/api/push/$(cat /root/.kuma-push-token)?status=up&msg=ok" >/dev/null 2>&1 || true
fi
