#!/usr/bin/env bash
# Рестарт DSH для слоя LiveShare с проверкой и авто-откатом профиля.
# Запуск на хосте stratum от root (отложенно, чтобы не оборвать текущий ход):
#   sudo nohup bash scripts/liveshare-restart.sh <stamp> <session-id> "<промт ok>" ["<промт отката>"] >/dev/null 2>&1 &
# <stamp> — бэкап профиля в /opt/stacks/dsh/home/profile-backups/<stamp> (package.json + cordis.patch.yml).
# Порядок: sleep 15 → docker restart dsh → verify-liveshare.mjs (до ~120 с) → ok: досылка промта в сессию;
# провал: вернуть профиль из бэкапа → docker restart dsh → ждать 401 → статус и промт отката.
# Лог и статус — /srv/stratum/volume/var/liveshare-restart*.{log,json}; секреты не печатаются.
set -uo pipefail
SCRIPT_DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
STAMP="${1:?stamp}"; shift
SID="${1:?session-id}"; shift
PROMPT_OK="${1:?prompt-ok}"; shift
PROMPT_FAIL="${1:-Liveshare-слой не прошёл проверку, профиль откатан. Прочитай /workspace/var/liveshare-restart-status.json и продолжи.}"; shift || true
ROOT="${DSH_ROOT:-/opt/stacks/dsh/home}"
BACKUP="$ROOT/profile-backups/$STAMP"
SHA="$(printf '%s' "$STAMP" | sha256sum | cut -c1-12)"
LOG="/srv/stratum/volume/var/liveshare-restart-$SHA.log"
STATUS="/srv/stratum/volume/var/liveshare-restart-$SHA.json"
[ -d "$BACKUP" ] || { echo "liveshare-restart: нет бэкапа $BACKUP" >&2; exit 2; }
mkdir -p "$(dirname "$LOG")" || exit 2
exec >>"$LOG" 2>&1
echo "=== liveshare-restart $STAMP start $(date -Is) ==="
PROMPT_SCRIPT=/tmp/stratum-prompt-session.mjs
docker cp "$SCRIPT_DIR/prompt-session.mjs" dsh:/tmp/stratum-prompt-session.mjs >/dev/null 2>&1 || PROMPT_SCRIPT=""
sleep "${RESTART_DELAY:-15}"
docker restart dsh >/dev/null 2>&1
ok=0
for _ in $(seq 1 30); do
  sleep 4
  if docker exec dsh node /workspace/scripts/verify-liveshare.mjs; then ok=1; break; fi
done
if [ "$ok" = 1 ]; then
  printf '{"status":"ok","at":"%s","stamp":"%s"}\n' "$(date -Is)" "$STAMP" > "$STATUS"
  echo "VERIFY OK $(date -Is)"
  for _ in $(seq 1 15); do
    sleep 3
    if [ -n "$PROMPT_SCRIPT" ] && docker exec dsh node "$PROMPT_SCRIPT" "$SID" "$PROMPT_OK"; then break; fi
  done
else
  echo "VERIFY FAILED — rollback $(date -Is)"
  cp -p "$BACKUP/package.json" "$ROOT/profiles/web/package.json"
  cp -p "$BACKUP/cordis.patch.yml" "$ROOT/profiles/web/cordis.patch.yml"
  docker restart dsh >/dev/null 2>&1
  back=0
  for _ in $(seq 1 25); do
    sleep 4
    if docker exec dsh sh -c 'curl -s -o /dev/null -w "%{http_code}" https://agents.offlinenet.io/ | grep -q 401'; then back=1; break; fi
  done
  printf '{"status":"failed-rolled-back","web401":%s,"at":"%s","stamp":"%s"}\n' "$back" "$(date -Is)" "$STAMP" > "$STATUS"
  echo "ROLLBACK web401=$back $(date -Is)"
  for _ in $(seq 1 10); do
    sleep 3
    if [ -n "$PROMPT_SCRIPT" ] && docker exec dsh node "$PROMPT_SCRIPT" "$SID" "$PROMPT_FAIL"; then break; fi
  done
fi
echo "=== end $(date -Is) ==="
