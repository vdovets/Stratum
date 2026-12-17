#!/usr/bin/env bash
# Рестарт DSH на хосте stratum с контрольной проверкой и откатом плагинов.
# Запуск от root (отложенно, чтобы не оборвать текущий ход; из контейнера — через ssh + sudo):
#   sudo -n bash scripts/dsh-restart-dsh.sh <stamp> <session-id> <verify-cmd-в-контейнере> \
#     "<промт ok>" ["<промт отката>"] -- <плагины…>
# Бэкап плагинов/профиля в /opt/stacks/dsh/home/profile-backups/<stamp> делает scripts/dsh-install-plugins.sh.
# Проверка: docker exec dsh sh -c "<verify-cmd>"; 0 = ок. Сбой → плагины из бэкапа + рестарт.
set -uo pipefail
SCRIPT_DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
STAMP="${1:?stamp}"; shift
SID="${1:?session-id}"; shift
VERIFY="${1:?verify-cmd}"; shift
PROMPT_OK="${1:?prompt-ok}"; shift
if [ "${1:-}" = "--" ]; then
  PROMPT_FAIL="Рестарт DSH не прошёл проверку, плагины откатаны. Прочитай /workspace/var/deferred-live.json и продолжай."
else
  PROMPT_FAIL="${1:-Рестарт DSH не прошёл проверку, плагины откатаны. Прочитай /workspace/var/deferred-live.json и продолжай.}"
  shift || true
fi
if [ "${1:-}" = "--" ]; then shift; fi
PLUGINS=("$@")
ROOT="${DSH_ROOT:-/opt/stacks/dsh/home}"
LOG="$ROOT/profile-backups/$STAMP/restart.log"
exec >>"$LOG" 2>&1
echo "=== start $(date -Is) ==="
PROMPT_SCRIPT=/root/.dsh/plugins-live/prompt-session.mjs
if [ -f "$SCRIPT_DIR/prompt-session.mjs" ] && docker cp "$SCRIPT_DIR/prompt-session.mjs" dsh:/tmp/stratum-prompt-session.mjs >/dev/null 2>&1; then
  PROMPT_SCRIPT=/tmp/stratum-prompt-session.mjs
fi
sleep "${RESTART_DELAY:-15}"
REPORT="${REPORT:-/srv/stratum/volume/var/deferred-live.json}"
mkdir -p "$(dirname "$REPORT")"
docker restart dsh >/dev/null 2>&1
ok=0
for i in $(seq 1 20); do
  sleep 4
  if docker exec dsh sh -c "$VERIFY"; then ok=1; break; fi
done
if [ "$ok" = 1 ]; then
  printf '{"status":"ok","at":"%s","note":"restart verified: %s"}\n' "$(date -Is)" "$STAMP" > "$REPORT"
  for i in $(seq 1 15); do sleep 3; docker exec dsh node "$PROMPT_SCRIPT" "$SID" "$PROMPT_OK" && break || true; done
  echo "VERIFY OK $(date -Is)"
else
  echo "VERIFY FAILED — rollback $(date -Is)"
  for d in "${PLUGINS[@]}"; do
    if [ -d "$ROOT/profile-backups/$STAMP/$d" ]; then
      rm -rf "$ROOT/plugins-live/$d"
      cp -a "$ROOT/profile-backups/$STAMP/$d" "$ROOT/plugins-live/$d"
    fi
  done
  printf '{"status":"rollback","at":"%s","note":"verify failed; plugins restored from %s"}\n' "$(date -Is)" "$STAMP" > "$REPORT"
  docker restart dsh >/dev/null 2>&1
  sleep 15
  for i in $(seq 1 15); do sleep 3; docker exec dsh node "$PROMPT_SCRIPT" "$SID" "$PROMPT_FAIL" && break || true; done
  echo "ROLLBACK DONE $(date -Is)"
fi
