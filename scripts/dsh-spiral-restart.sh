#!/usr/bin/env bash
# Отложенный рестарт DSH после выкладки Spiral UI: проверка и авто-откат из бэкапа.
# Запуск на хосте stratum (root/sudo, нужны docker и curl):
#   bash scripts/dsh-spiral-restart.sh --version 0.9.3 --stamp 20261218-spiral-home-093 \
#     --verify-cmd "node /workspace/.cache/verify-spiral-093.mjs" [--sid <id>] [--prompt "<текст>"] [--delay 180]
# Порядок: сверка live/бэкапа → sleep → страж рестарта (dsh-restart-guard.mjs,
# fail-closed) → docker restart dsh → ожидание running/401 → публичный 401 →
# docker exec verify (и cookie-check при отказе) → при сбое безопасное
# восстановление Spiral UI (tmp + mv) из <SPIRAL_BAK_ROOT>/<stamp>/spiral-home →
# повторный рестарт (страж с --allow-blind: откат должен сработать и на сломанном DSH).
# Откат намеренно не вызывает dsh-spiral-home-deploy.sh: на хосте нет node, а файлы
# должны восстановиться, даже если контейнер не отвечает.
# Переменные для тестов: SPIRAL_LIVE, SPIRAL_BAK_ROOT, SPIRAL_RESTART_LOG,
#   SPIRAL_RESTART_STATUS, SPIRAL_COOKIE_CMD, SPIRAL_WAIT_SEC, SPIRAL_WAIT_ITERS,
#   SPIRAL_PROMPT_WAIT_SEC, SPIRAL_PROMPT_ITERS, SPIRAL_PROMPT_SCRIPT, SPIRAL_GUARD_SCRIPT.
set -uo pipefail

USAGE="использование: $0 --version <версия> --stamp <штамп> --verify-cmd <команда в контейнере> [--sid <id>] [--prompt <текст>] [--delay <сек>]"
VERSION=""; STAMP=""; SID=""; PROMPT=""; DELAY=180; VERIFY_CMD="${SPIRAL_VERIFY_CMD:-}"
while [ "$#" -gt 0 ]; do
  case "$1" in
    --version|--stamp|--verify-cmd|--sid|--prompt|--delay)
      if [ "$#" -lt 2 ]; then echo "$USAGE" >&2; exit 2; fi
      case "$1" in
        --version) VERSION="$2" ;;
        --stamp) STAMP="$2" ;;
        --verify-cmd) VERIFY_CMD="$2" ;;
        --sid) SID="$2" ;;
        --prompt) PROMPT="$2" ;;
        --delay) DELAY="$2" ;;
      esac
      shift 2 ;;
    *) echo "неизвестный аргумент: $1" >&2; exit 2 ;;
  esac
done
if [ -z "$VERSION" ] || [ -z "$STAMP" ] || [ -z "$VERIFY_CMD" ]; then
  echo "$USAGE" >&2
  exit 2
fi

VER="${VERSION//[^0-9]/}"
CACHE_DIR=/srv/stratum/volume/.cache
LIVE="${SPIRAL_LIVE:-/srv/stratum/volume/infra/spiral-home}"
BAK_ROOT="${SPIRAL_BAK_ROOT:-/srv/stratum/volume/.cache/backups}"
LOG="${SPIRAL_RESTART_LOG:-$CACHE_DIR/dsh-restart-$VER.log}"
STATUS="${SPIRAL_RESTART_STATUS:-$CACHE_DIR/dsh-restart-$VER-status.json}"
COOKIE_CMD="${SPIRAL_COOKIE_CMD:-node /workspace/scripts/dsh-cookie-check.mjs --save}"
WAIT_SEC="${SPIRAL_WAIT_SEC:-3}"
WAIT_ITERS="${SPIRAL_WAIT_ITERS:-60}"
PROMPT_WAIT_SEC="${SPIRAL_PROMPT_WAIT_SEC:-5}"
PROMPT_ITERS="${SPIRAL_PROMPT_ITERS:-40}"
PROMPT_SCRIPT="${SPIRAL_PROMPT_SCRIPT:-/workspace/scripts/prompt-session.mjs}"
GUARD_SCRIPT="${SPIRAL_GUARD_SCRIPT:-/workspace/scripts/dsh-restart-guard.mjs}"
BAK="$BAK_ROOT/$STAMP/spiral-home"

mkdir -p "$(dirname "$LOG")" "$(dirname "$STATUS")"
exec >>"$LOG" 2>&1

live_version() {
  sed -n 's/.*"version" *: *"\([^"]*\)".*/\1/p' "$1/package.json" 2>/dev/null | head -1
}

now() { date -u +%Y-%m-%dT%H:%M:%SZ; }

json_escape() {
  printf '%s' "$1" | sed 's/[\\"]/\\&/g'
}

bool() {
  if [ "${1:-0}" = "1" ]; then echo true; else echo false; fi
}

write_status() {
  printf '%s\n' "$1" > "$STATUS"
}

wait_running() {
  local i st ip code
  for i in $(seq 1 "$WAIT_ITERS"); do
    sleep "$WAIT_SEC"
    st=$(docker inspect dsh --format '{{.State.Status}}' 2>/dev/null || true)
    ip=$(docker inspect dsh --format '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}' 2>/dev/null | tr -d ' ' || true)
    code=$(curl -s -o /dev/null -m 5 -w '%{http_code}' "http://$ip:3080/" 2>/dev/null || true)
    echo "wait $i state=$st ip=$ip direct=$code"
    if [ "$st" = "running" ] && [ "$code" = "401" ]; then return 0; fi
  done
  return 1
}

guard_check() {
  local mode="${1:-strict}"
  local extra=()
  if [ "$mode" = "blind" ]; then extra+=(--allow-blind); fi
  if [ -n "$SID" ]; then
    docker exec -e "DSH_SESSION_ID=$SID" dsh node "$GUARD_SCRIPT" --own-session "${extra[@]}"
  else
    docker exec dsh node "$GUARD_SCRIPT" "${extra[@]}"
  fi
}

restore_backup() {
  case "$LIVE" in
    */infra/spiral-home) ;;
    *) echo "отказ: LIVE=$LIVE не похож на .../infra/spiral-home"; return 1 ;;
  esac
  [ -f "$BAK/package.json" ] || { echo "отказ: нет бэкапа $BAK/package.json"; return 1; }
  local tmp="$LIVE.restore.$$"
  rm -rf "$tmp"
  mkdir -p "$tmp" || return 1
  if ! cp -a "$BAK/." "$tmp/"; then
    echo "откат: копирование из $BAK не удалось"
    rm -rf "$tmp"
    return 1
  fi
  if ! diff -rq "$tmp" "$BAK" >/dev/null; then
    echo "откат: расхождение с бэкапом $BAK"
    rm -rf "$tmp"
    return 1
  fi
  local v
  v=$(live_version "$tmp")
  if [ "$v" != "$prev_version" ]; then
    echo "откат: версия $v != $prev_version"
    rm -rf "$tmp"
    return 1
  fi
  local old="$LIVE.old.$"
  rm -rf "$old"
  if ! mv "$LIVE" "$old"; then
    echo "откат: не удалось отложить текущее дерево $LIVE"
    rm -rf "$tmp"
    return 1
  fi
  if ! mv "$tmp" "$LIVE"; then
    echo "откат: не удалось заменить $LIVE — возвращаю прежнее дерево"
    mv "$old" "$LIVE" || true
    rm -rf "$tmp"
    return 1
  fi
  rm -rf "$old"
  echo "откат выполнен из $BAK; версия $v; рестарт DSH — отдельно"
  return 0
}

echo "=== start $(now) version=$VERSION stamp=$STAMP sid=${SID:-—} delay=$DELAY ==="

ver=$(live_version "$LIVE")
echo "live version=${ver:-—} live=$LIVE"
if [ "$ver" != "$VERSION" ]; then
  echo "live tree is not $VERSION — abort"
  write_status "{\"ok\":false,\"ts\":\"$(now)\",\"event\":\"abort\",\"detail\":\"live version=$(json_escape "${ver:-none}")\"}"
  exit 1
fi
if [ ! -f "$BAK/package.json" ]; then
  echo "backup $BAK missing — abort"
  write_status "{\"ok\":false,\"ts\":\"$(now)\",\"event\":\"abort\",\"detail\":\"backup missing\"}"
  exit 1
fi
prev_version=$(live_version "$BAK")
echo "backup version=${prev_version:-—} dir=$BAK"

if [ "$DELAY" != "0" ]; then sleep "$DELAY"; fi

if ! guard_check strict; then
  echo "guard refused restart — abort"
  write_status "{\"ok\":false,\"ts\":\"$(now)\",\"event\":\"abort\",\"detail\":\"guard refused\"}"
  exit 1
fi

docker restart dsh >/dev/null
echo "restarted $(now)"

verify_ok=0
if wait_running; then
  pub=$(curl -s -o /dev/null -m 10 -w '%{http_code}' https://agents.offlinenet.io/ 2>/dev/null || true)
  tess=$(docker exec dsh tesseract --version 2>&1 | head -1)
  dshv=$(docker exec dsh dsh --version 2>&1 | head -1)
  echo "after restart pub=${pub:-—} tess=${tess:-—} dsh=${dshv:-—}"
  if [ "$pub" = "401" ]; then
    if docker exec dsh sh -c "$VERIFY_CMD"; then
      verify_ok=1
    else
      echo "verify failed with existing cookie — trying fresh cookie"
      docker exec dsh sh -c "$COOKIE_CMD" || true
      if docker exec dsh sh -c "$VERIFY_CMD"; then verify_ok=1; fi
    fi
  fi
fi

final_exit=0
if [ "$verify_ok" = "1" ]; then
  echo "verify ok"
  write_status "{\"ok\":true,\"ts\":\"$(now)\",\"version\":\"$(json_escape "$VERSION")\",\"pub\":\"401\"}"
else
  final_exit=1
  echo "verify failed — rollback Spiral UI to $prev_version from $STAMP"
  write_status "{\"ok\":false,\"ts\":\"$(now)\",\"action\":\"rollback\"}"
  rb=0
  if restore_backup; then rb=1; else echo "rollback restore failed"; fi
  ok2=0
  guard_blocked=0
  do_restart=0
  if [ "$rb" = "1" ]; then
    state=$(docker inspect dsh --format '{{.State.Status}}' 2>/dev/null || true)
    # Если контейнер не running, живых ходов нет — стражу нечего защищать; при running он fail-closed.
    if [ "$state" = "running" ]; then
      if guard_check blind; then do_restart=1; else guard_blocked=1; echo "guard refused rollback restart — live tree restored, restart deferred"; fi
    else
      echo "container is not running (${state:-unknown}) — rollback restart without guard"
      do_restart=1
    fi
    if [ "$do_restart" = "1" ]; then
      docker restart dsh >/dev/null
      echo "rollback restarted $(now)"
      if wait_running; then ok2=1; fi
    fi
  fi
  write_status "{\"ok\":false,\"ts\":\"$(now)\",\"rolled_back\":$(bool "$rb"),\"rollback_ok\":$(bool "$([ "$rb" = "1" ] && [ "$ok2" = "1" ] && echo 1 || echo 0)"),\"guard_blocked\":$(bool "$guard_blocked"),\"version\":\"$(json_escape "$VERSION")\",\"rolled_back_to\":\"$(json_escape "$prev_version")\"}"
fi

sent=0
if [ -n "$SID" ] && [ -n "$PROMPT" ]; then
  for i in $(seq 1 "$PROMPT_ITERS"); do
    if docker exec dsh test -f "$PROMPT_SCRIPT" 2>/dev/null; then
      if docker exec dsh node "$PROMPT_SCRIPT" "$SID" "$PROMPT"; then sent=1; break; fi
    fi
    sleep "$PROMPT_WAIT_SEC"
  done
fi
echo "=== done verify_ok=$verify_ok sent=$sent $(now) ==="
exit "$final_exit"
