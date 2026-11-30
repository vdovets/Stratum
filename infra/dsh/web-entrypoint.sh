#!/usr/bin/env bash
# Обёртка запуска `dsh web` для стека dsh.
#
# Зачем: launch-токен печатается только в stdout процесса и меняется при каждом
# старте. Бот (тонкий клиент) должен получать его надёжно, а не выковыривать из
# логов контейнера. Обёртка:
#   1. запускает dsh web как обычно (stdout по-прежнему виден в docker logs);
#   2. дублирует вывод в /root/.dsh/web.log;
#   3. как только в логе появилась строка запуска — кладёт URL с токеном
#      в /root/.dsh/web-token (права 600).
#
# Применение: см. docs/telegram-bridge.md, раздел «Токен для клиента».
set -uo pipefail

LOG=/root/.dsh/web.log
TOKEN_FILE=/root/.dsh/web-token
PORT="${DSH_WEB_PORT:-3080}"

# Старый токен не должен пережить рестарт: если процесс не стартовал — файла нет.
rm -f "$TOKEN_FILE"
: > "$LOG"

dsh --profile web \
  --host "$(hostname -i | awk '{print $1}')" \
  --port "$PORT" \
  --no-open \
  --public-url https://agents.offlinenet.io/ \
  --trusted-host agents.offlinenet.io \
  > >(tee -a "$LOG") 2>&1 &
DSH_PID=$!

# Ждём строку `dsh web: <url>` и сохраняем её для клиентов.
(
  for _ in $(seq 1 240); do
    url=$(grep -o 'dsh web: https\?://[^ ]*' "$LOG" 2>/dev/null | tail -1 | sed 's/^dsh web: //')
    if [ -n "$url" ]; then
      umask 077
      printf '%s\n' "$url" > "$TOKEN_FILE"
      break
    fi
    sleep 0.5
  done
) &

trap 'kill -TERM "$DSH_PID" 2>/dev/null' TERM INT
wait "$DSH_PID"
