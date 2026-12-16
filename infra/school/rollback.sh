#!/usr/bin/env bash
# Откат стека school из бэкапа (docs/stacks-policy.md).
#
# Использование: rollback.sh [каталог_бэкапа]
# По умолчанию берёт каталог, в котором лежит сам (рядом — html/, nginx.conf,
# docker-compose.yml, env.names, profile.note).
set -euo pipefail

BACKUP="${1:-$(cd "$(dirname "$0")" && pwd)}"
if [ ! -d "$BACKUP" ]; then
  echo "нет каталога бэкапа: $BACKUP" >&2
  exit 1
fi

if [ -d "$BACKUP/html" ]; then
  sudo rm -rf /opt/stacks/school/html
  sudo cp -a "$BACKUP/html" /opt/stacks/school/html
fi
if [ -f "$BACKUP/nginx.conf" ]; then
  sudo install -m 644 "$BACKUP/nginx.conf" /opt/stacks/school/nginx.conf
fi
if sudo docker inspect school >/dev/null 2>&1; then
  sudo docker restart school
else
  echo "контейнера school нет: разверните $BACKUP/docker-compose.yml в Portainer"
fi
if [ -f "$BACKUP/docker-compose.yml" ]; then
  echo "compose для сверки: $BACKUP/docker-compose.yml"
fi
echo "откат school из $BACKUP выполнен"
