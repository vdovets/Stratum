#!/usr/bin/env bash
# Установка/обновление live-плагинов DSH из infra/dsh-* с бэкапом и проверкой.
# Запуск на хосте stratum от root (из контейнера — через ssh + sudo):
#   sudo -n bash /srv/stratum/volume/scripts/dsh-install-plugins.sh <stamp> <dsh-имя> [<dsh-имя>…]
#   sudo -n bash /srv/stratum/volume/scripts/dsh-install-plugins.sh --rollback <stamp> <dsh-имя> [<dsh-имя>…]
# Рестарт DSH — отдельно: scripts/dsh-restart-dsh.sh (host) или scripts/dsh-restart-guard.mjs (проверка/+apply).
set -euo pipefail
MODE=install
if [ "${1:-}" = "--rollback" ]; then MODE=rollback; shift; fi
STAMP="${1:-}"
[ -n "$STAMP" ] || { echo "нужен штамп: dsh-install-plugins.sh [--rollback] <stamp> <dsh-имя…>" >&2; exit 2; }
shift
[ "$#" -gt 0 ] || { echo "нужны имена каталогов infra/dsh-*" >&2; exit 2; }
ROOT="${DSH_ROOT:-/opt/stacks/dsh/home}"
SRC="${DSH_SRC:-/srv/stratum/volume/infra}"
LIVE="$ROOT/plugins-live"
WEB="$ROOT/profiles/web"
BAK="$ROOT/profile-backups/$STAMP"
if [ "$MODE" = rollback ]; then
  [ -d "$BAK" ] || { echo "нет бэкапа $BAK" >&2; exit 2; }
  for d in "$@"; do
    [ -d "$BAK/$d" ] || { echo "нет бэкапа плагина $BAK/$d" >&2; exit 2; }
    rm -rf "$LIVE/$d"
    cp -a "$BAK/$d" "$LIVE/$d"
    echo "$d: откатан из $BAK/$d"
  done
  echo "откат плагинов готов; рестарт DSH — отдельным скриптом"
  exit 0
fi
mkdir -p "$BAK"
for d in "$@"; do
  [ -d "$SRC/$d" ] || { echo "нет $SRC/$d" >&2; exit 2; }
  if [ -d "$LIVE/$d" ]; then
    rm -rf "$BAK/$d"
    cp -a "$LIVE/$d" "$BAK/$d"
  else
    mkdir -p "$LIVE/$d"
  fi
done
for f in package.json pnpm-lock.yaml cordis.patch.yml cordis.yml; do
  if [ -f "$WEB/$f" ]; then cp -a "$WEB/$f" "$BAK/$f"; fi
done
for d in "$@"; do
  rm -rf "$LIVE/$d"/*
  cp -a "$SRC/$d/." "$LIVE/$d/"
  v=$(sed -n 's/.*"version": "\([^"]*\)".*/\1/p' "$LIVE/$d/package.json" | head -1)
  echo "$d: version $v (бэкап: $BAK/$d)"
  if ! diff -rq "$LIVE/$d" "$SRC/$d" >/dev/null; then
    echo "РАСХОЖДЕНИЕ $LIVE/$d и $SRC/$d:" >&2
    diff -rq "$LIVE/$d" "$SRC/$d" >&2 || true
    exit 1
  fi
done
echo "готово; рестарт DSH — scripts/dsh-restart-dsh.sh (host) или scripts/dsh-restart-guard.mjs"
