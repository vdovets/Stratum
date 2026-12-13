#!/usr/bin/env bash
# Остановка локального портала полигона. Останавливает только процесс из pid-файла
# этого же каталога, поэтому чужие node не трогает.
#
# Использование: bash infra/dsh-laptop/portal/stop.sh
set -uo pipefail

HOME_DIR="${DSH_LAPTOP_HOME:-$HOME/dsh}"
PID_FILE="$HOME_DIR/portal.pid"

if [ ! -f "$PID_FILE" ]; then
  echo "портал не запускался (нет $PID_FILE)"
  exit 0
fi

PID="$(cat "$PID_FILE")"
if kill -0 "$PID" 2>/dev/null; then
  kill "$PID"
  for _ in $(seq 1 20); do
    kill -0 "$PID" 2>/dev/null || break
    sleep 0.2
  done
  echo "портал остановлен (pid $PID)"
else
  echo "процесс $PID уже не работал"
fi
rm -f "$PID_FILE"
