#!/usr/bin/env bash
# Запуск локального портала полигона в фоне: http://127.0.0.1:8790/ и /health.
#
# Зачем в фоне: портал — «приборная панель» полигона, он не должен жить в том же
# терминале, где идёт работа. Логи и pid — в $DSH_LAPTOP_HOME (~/dsh).
#
# Использование: bash infra/dsh-laptop/portal/start.sh [--port 8790] [-- --json?]
# Код возврата: 0 — портал отвечает, 1 — не поднялся.
set -uo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
HOME_DIR="${DSH_LAPTOP_HOME:-$HOME/dsh}"
PID_FILE="$HOME_DIR/portal.pid"
LOG_FILE="$HOME_DIR/portal.log"
PORT="${DSH_LAPTOP_PORT:-8790}"

# --port значение: разбираем аккуратно, чтобы подпись совпала с портом сервера.
prev=""
for arg in "$@"; do
  if [ "$prev" = "--port" ]; then PORT="$arg"; fi
  prev="$arg"
done

mkdir -p "$HOME_DIR"

if [ -f "$PID_FILE" ] && kill -0 "$(cat "$PID_FILE")" 2>/dev/null; then
  echo "портал уже работает: http://127.0.0.1:$PORT/ (pid $(cat "$PID_FILE"))"
  exit 0
fi

nohup node "$HERE/server.mjs" "$@" >>"$LOG_FILE" 2>&1 &
echo $! > "$PID_FILE"

for _ in $(seq 1 40); do
  # /health может отвечать до 10 с (два проба с таймаутом) — поэтому --max-time 12.
  if curl -s --max-time 12 -o /dev/null "http://127.0.0.1:$PORT/health"; then
    echo "портал: http://127.0.0.1:$PORT/  (health: /health, лог: $LOG_FILE)"
    exit 0
  fi
  sleep 0.5
done
echo "портал не ответил — смотрите $LOG_FILE" >&2
tail -n 20 "$LOG_FILE" >&2 2>/dev/null || true
exit 1
