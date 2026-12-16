#!/usr/bin/env bash
# Установка/обновление live-плагинов DSH из infra/dsh-* с бэкапом и проверкой.
# Запуск на хосте stratum от root (из контейнера — через ssh + sudo):
#   sudo -n bash /srv/stratum/volume/scripts/dsh-install-plugins.sh <stamp> <dsh-имя> [<dsh-имя>…]
# Рестарт DSH — отдельно: scripts/dsh-restart-guard.mjs или host-скрипт с verify/rollback.
set -euo pipefail
STAMP="${1:-}"
[ -n "$STAMP" ] || { echo "нужен штамп: dsh-install-plugins.sh <stamp> <dsh-имя…>" >&2; exit 2; }
shift
[ "$#" -gt 0 ] || { echo "нужны имена каталогов infra/dsh-*" >&2; exit 2; }
ROOT="${DSH_ROOT:-/opt/stacks/dsh/home}"
SRC="${DSH_SRC:-/srv/stratum/volume/infra}"
LIVE="$ROOT/plugins-live"
WEB="$ROOT/profiles/web"
BAK="$ROOT/profile-backups/$STAMP"
mkdir -p "$BAK"
for d in "$@"; do
  [ -d "$SRC/$d" ] || { echo "нет $SRC/$d" >&2; exit 2; }
  [ -d "$LIVE/$d" ] || { echo "нет живого каталога $LIVE/$d" >&2; exit 2; }
  rm -rf "$BAK/$d"
  cp -a "$LIVE/$d" "$BAK/$d"
done
for f in package.json pnpm-lock.yaml cordis.patch.yml cordis.yml; do
  if [ -f "$WEB/$f" ]; then cp -a "$WEB/$f" "$BAK/$f"; fi
done
for d in "$@"; do
  cp -a "$SRC/$d/." "$LIVE/$d/"
  v=$(sed -n 's/.*"version": "\([^"]*\)".*/\1/p' "$LIVE/$d/package.json" | head -1)
  echo "$d: version $v (бэкап: $BAK/$d)"
  diff -rq "$LIVE/$d" "$SRC/$d" || true
done
echo "готово; рестарт DSH — отдельным скриптом (scripts/dsh-restart-guard.mjs --apply или host-скрипт)"
