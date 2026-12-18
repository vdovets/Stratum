#!/usr/bin/env bash
# Безопасный e2e смены IP dsh (0 ИИ): сеть + рестарт + авто-откат.
#
# Зачем: пересоздание стека тем же compose вернуло тот же IP (docker выдал
# 172.20.0.5 повторно), а смена IP через network disconnect/connect без
# рестарта ломает bind процесса (dsh слушает IP, привязанный при старте, —
# 000/502). Здесь IP меняется в сети, затем dsh перезапускается: entrypoint
# заново берёт `hostname -i` и слушает новый IP. Проверяем прямой 401 и
# публичный 401 без reload NPM, затем возвращаем прежний IP (или оставляем
# новый с --keep-new-ip).
#
# Запуск на хосте stratum (root/sudo, нужны docker и curl):
#   bash scripts/dsh-ip-e2e.sh --check [--ip 172.20.0.50]
#   bash scripts/dsh-ip-e2e.sh --apply [--ip 172.20.0.50] [--sid <id>] [--prompt "…"] \
#     [--delay 180] [--keep-new-ip]
#   bash scripts/dsh-ip-e2e.sh --rollback <backup-dir>
#   bash scripts/dsh-ip-e2e.sh --status
#
# Порядок --apply: проверки (dsh running, IP в подсети proxy_net, адрес свободен,
# публичный 401) → бэкап (inspect + old-ip + rollback.sh) → delay → страж
# рестарта (dsh-restart-guard.mjs, fail-closed) → network disconnect/connect --ip →
# docker restart dsh → прямой 401 → публичный 401 без reload NPM → возврат
# прежнего IP + рестарт + публичный 401 (или оставить новый с --keep-new-ip) →
# досылка промта в сессию (если --sid). При сбое — возврат прежнего IP и рестарт.
# Переменные для тестов: DSH_IP_E2E_LOG, DSH_IP_E2E_STATUS,
#   DSH_IP_E2E_BACKUP_ROOT, DSH_IP_E2E_WAIT_SEC, DSH_IP_E2E_WAIT_ITERS,
#   DSH_IP_E2E_PUB_WAIT_ITERS, DSH_IP_E2E_PROMPT_WAIT_SEC,
#   DSH_IP_E2E_PROMPT_ITERS, DSH_IP_E2E_GUARD, DSH_IP_E2E_PROMPT,
#   DSH_IP_E2E_NETWORK, DSH_IP_E2E_PUBLIC_URL.
set -uo pipefail

USAGE="использование: $0 --check | --apply | --rollback <backup-dir> | --status [--ip IP] [--sid ID] [--prompt ТЕКСТ] [--delay СЕК] [--keep-new-ip]"
NETWORK="${DSH_IP_E2E_NETWORK:-proxy_net}"
CONTAINER="dsh"
CACHE_DIR=/srv/stratum/volume/.cache
LOG="${DSH_IP_E2E_LOG:-$CACHE_DIR/dsh-e2e-ip.log}"
STATUS="${DSH_IP_E2E_STATUS:-$CACHE_DIR/dsh-e2e-ip-status.json}"
BACKUP_ROOT="${DSH_IP_E2E_BACKUP_ROOT:-/srv/stratum/volume/inbox/backups}"
WAIT_SEC="${DSH_IP_E2E_WAIT_SEC:-3}"
WAIT_ITERS="${DSH_IP_E2E_WAIT_ITERS:-40}"
PUB_WAIT_ITERS="${DSH_IP_E2E_PUB_WAIT_ITERS:-20}"
PROMPT_WAIT_SEC="${DSH_IP_E2E_PROMPT_WAIT_SEC:-5}"
PROMPT_ITERS="${DSH_IP_E2E_PROMPT_ITERS:-40}"
GUARD_SCRIPT="${DSH_IP_E2E_GUARD:-/workspace/scripts/dsh-restart-guard.mjs}"
PROMPT_SCRIPT="${DSH_IP_E2E_PROMPT:-/workspace/scripts/prompt-session.mjs}"
PUBLIC_URL="${DSH_IP_E2E_PUBLIC_URL:-https://agents.offlinenet.io/}"

MODE=""; TARGET_IP="172.20.0.50"; SID=""; PROMPT=""; DELAY=180; KEEP=0; ROLLBACK_DIR=""
while [ "$#" -gt 0 ]; do
  case "$1" in
    --check|--apply|--status) MODE="$1"; shift ;;
    --rollback)
      if [ "$#" -lt 2 ] || [ -z "${2:-}" ]; then echo "нет значения для --rollback" >&2; exit 2; fi
      MODE="--rollback"; ROLLBACK_DIR="$2"; shift 2 ;;
    --ip|--sid|--prompt|--delay)
      if [ "$#" -lt 2 ]; then echo "нет значения для $1" >&2; exit 2; fi
      case "$1" in
        --ip) TARGET_IP="$2" ;;
        --sid) SID="$2" ;;
        --prompt) PROMPT="$2" ;;
        --delay) DELAY="$2" ;;
      esac
      shift 2 ;;
    --keep-new-ip) KEEP=1; shift ;;
    --help|-h) echo "$USAGE"; exit 0 ;;
    *) echo "неизвестный аргумент: $1" >&2; exit 2 ;;
  esac
done
if [ -z "$MODE" ]; then echo "$USAGE" >&2; exit 2; fi
case "$DELAY" in ''|*[!0-9]*) echo "недопустимый --delay: $DELAY" >&2; exit 2 ;; esac
for n in "$WAIT_ITERS" "$PUB_WAIT_ITERS" "$PROMPT_ITERS"; do
  case "$n" in ''|*[!0-9]*|0) echo "недопустимый предел ожидания: $n" >&2; exit 2 ;; esac
done

SELF=$(readlink -f "$0" 2>/dev/null || echo "$0")

now() { date -u +%FT%TZ; }
log() { echo "[$(now)] $*"; }
json_escape() { printf '%s' "$1" | tr '\n\t\r' '   ' | sed 's/[\\"]/\\&/g'; }
bool() { if [ "${1:-0}" = "1" ]; then echo true; else echo false; fi; }

mkdir -p "$(dirname "$LOG")" "$(dirname "$STATUS")"

write_status() {
  printf '%s\n' "$1" > "$STATUS.tmp" && mv "$STATUS.tmp" "$STATUS"
}

valid_ipv4() {
  local ip="$1" o
  [[ "$ip" =~ ^([0-9]{1,3}\.){3}[0-9]{1,3}$ ]] || return 1
  for o in ${ip//./ }; do
    [ "$o" -ge 0 ] && [ "$o" -le 255 ] || return 1
  done
  return 0
}

get_state() { docker inspect -f '{{.State.Status}}' "$CONTAINER" 2>/dev/null | tr -d ' \r\n'; }
get_ip() { docker inspect -f "{{(index .NetworkSettings.Networks \"$NETWORK\").IPAddress}}" "$CONTAINER" 2>/dev/null | tr -d ' \r\n'; }
get_used() { docker network inspect "$NETWORK" -f '{{range .Containers}}{{.IPv4Address}} {{end}}' 2>/dev/null; }
get_subnet() { docker network inspect "$NETWORK" -f '{{range .IPAM.Config}}{{.Subnet}} {{end}}' 2>/dev/null | awk '{print $1}'; }
direct_code() { curl -s -o /dev/null -m 5 -w '%{http_code}' "http://$1:3080/" 2>/dev/null || true; }
public_code() { curl -s -o /dev/null -m 10 -w '%{http_code}' "$PUBLIC_URL" 2>/dev/null || true; }

# Проверки до любых изменений. Заполняет OLD_IP/SUBNET.
check_ready() {
  local state subnet prefix last used
  state=$(get_state)
  [ "$state" = "running" ] || { log "отказ: контейнер $CONTAINER в состоянии '${state:-нет}', нужен running"; return 1; }
  OLD_IP=$(get_ip)
  valid_ipv4 "$OLD_IP" || { log "отказ: не получен IPv4 контейнера $CONTAINER в сети $NETWORK"; return 1; }
  valid_ipv4 "$TARGET_IP" || { log "отказ: недопустимый целевой IP '$TARGET_IP'"; return 1; }
  [ "$TARGET_IP" != "$OLD_IP" ] || { log "отказ: целевой IP $TARGET_IP совпадает с текущим $OLD_IP"; return 1; }
  subnet=$(get_subnet) || { log "отказ: docker network inspect не прошёл для сети $NETWORK"; return 1; }
  [ -n "$subnet" ] || { log "отказ: не получена подсеть сети $NETWORK"; return 1; }
  [ "${subnet#*/}" = "24" ] || { log "отказ: поддерживается только сеть /24 (сейчас $subnet)"; return 1; }
  prefix="${subnet%/*}"; prefix="${prefix%.*}"
  [[ "$TARGET_IP" == "$prefix".* ]] || { log "отказ: IP $TARGET_IP вне подсети $subnet"; return 1; }
  last="${TARGET_IP##*.}"
  [ "$last" -ge 2 ] && [ "$last" -le 254 ] || { log "отказ: IP $TARGET_IP — адрес сети/шлюза/широковещательный"; return 1; }
  used=$(get_used) || { log "отказ: docker network inspect не прошёл для сети $NETWORK"; return 1; }
  if printf '%s' "$used" | grep -Fq "$TARGET_IP/"; then
    log "отказ: IP $TARGET_IP уже занят в сети $NETWORK"
    return 1
  fi
  SUBNET="$subnet"
  return 0
}

backup_now() {
  local stamp state
  stamp=$(date -u +%Y%m%dT%H%M%SZ)
  mkdir -p "$BACKUP_ROOT" || { log "отказ: не удалось создать каталог бэкапов $BACKUP_ROOT"; return 1; }
  BAK=$(mktemp -d "$BACKUP_ROOT/${stamp}-dsh-ip-e2e-XXXXXX") || { log "отказ: не удалось создать бэкап"; return 1; }
  chmod 700 "$BAK" 2>/dev/null || true
  printf '%s\n' "$OLD_IP" > "$BAK/old-ip" || { log "отказ: не записан old-ip"; return 1; }
  [ -s "$BAK/old-ip" ] || { log "отказ: пустой old-ip"; return 1; }
  state=$(get_state)
  printf '{"container":"%s","network":"%s","oldIp":"%s","state":"%s"}\n' \
    "$(json_escape "$CONTAINER")" "$(json_escape "$NETWORK")" "$OLD_IP" "$(json_escape "$state")" > "$BAK/inspect.json" \
    || { log "отказ: не записан inspect.json"; return 1; }
  {
    echo '#!/usr/bin/env bash'
    echo 'set -euo pipefail'
    printf 'exec bash %q --rollback %q\n' "$SELF" "$BAK"
  } > "$BAK/rollback.sh" || { log "отказ: не записан rollback.sh"; return 1; }
  chmod 600 "$BAK/old-ip" "$BAK/inspect.json" 2>/dev/null || true
  chmod 700 "$BAK/rollback.sh" || { log "отказ: не выставить права rollback.sh"; return 1; }
  log "бэкап: $BAK (old-ip=$OLD_IP)"
  return 0
}

guard_check() {
  local mode="${1:-strict}" args=(node "$GUARD_SCRIPT")
  [ -n "$SID" ] && args+=(--own-session)
  [ "$mode" = "blind" ] && args+=(--allow-blind)
  if [ -n "$SID" ]; then
    docker exec -e "DSH_SESSION_ID=$SID" "$CONTAINER" "${args[@]}"
  else
    docker exec "$CONTAINER" "${args[@]}"
  fi
}

wait_direct() {
  local want="$1" i st ip code
  for i in $(seq 1 "$WAIT_ITERS"); do
    sleep "$WAIT_SEC"
    st=$(get_state)
    ip=$(get_ip)
    code=$(direct_code "$ip")
    log "wait $i state=$st ip=$ip direct=$code"
    if [ "$st" = "running" ] && [ "$ip" = "$want" ] && [ "$code" = "401" ]; then return 0; fi
  done
  return 1
}

wait_public() {
  local i code
  for i in $(seq 1 "$PUB_WAIT_ITERS"); do
    sleep "$WAIT_SEC"
    code=$(public_code)
    log "public wait $i=$code"
    if [ "$code" = "401" ]; then return 0; fi
  done
  return 1
}

# Сменить IP в сети. При ошибке connect — вернуть старый IP в сеть.
switch_ip() {
  local ip="$1" cur
  cur=$(get_ip)
  if [ "$cur" = "$ip" ]; then return 0; fi
  if ! docker network disconnect "$NETWORK" "$CONTAINER" >/dev/null 2>&1; then
    cur=$(get_ip)
    if [ -n "$cur" ]; then log "network disconnect не прошёл (ip=$cur)"; return 1; fi
  fi
  if ! docker network connect --ip "$ip" "$NETWORK" "$CONTAINER" >/dev/null 2>&1; then
    log "network connect --ip $ip не прошёл"
    if [ -n "${OLD_IP:-}" ] && [ "$ip" != "$OLD_IP" ]; then
      docker network connect --ip "$OLD_IP" "$NETWORK" "$CONTAINER" >/dev/null 2>&1 || log "возврат $OLD_IP в сеть не прошёл"
    fi
    return 2
  fi
  return 0
}

# Сменить IP + перезапустить dsh (entrypoint заново берёт IP) + дождаться 401.
# guard_mode: strict/blind — проверка стража до рестарта; none — страж уже проверен вызывающим.
switch_and_wait() {
  local ip="$1" mode="${2:-strict}" rc state
  if [ "$mode" != "none" ]; then
    state=$(get_state)
    if [ "$state" = "running" ]; then
      if ! guard_check "$mode"; then log "guard refused restart ($mode)"; return 6; fi
    else
      log "контейнер не running (${state:-нет}) — рестарт без стража"
    fi
  fi
  switch_ip "$ip"
  rc=$?
  if [ "$rc" -ne 0 ]; then return "$rc"; fi
  docker restart "$CONTAINER" >/dev/null 2>&1 || { log "docker restart не прошёл"; return 3; }
  log "restarted $CONTAINER на $ip"
  wait_direct "$ip" || { log "прямой 401 на $ip не получен"; return 4; }
  wait_public || { log "публичный 401 не получен"; return 5; }
  return 0
}

send_prompt() {
  [ -n "$SID" ] || return 0
  local i
  for i in $(seq 1 "$PROMPT_ITERS"); do
    if docker exec "$CONTAINER" node "$PROMPT_SCRIPT" "$SID" "$PROMPT" >>"$LOG" 2>&1; then
      log "prompt sent sid=$SID"
      return 0
    fi
    sleep "$PROMPT_WAIT_SEC"
  done
  log "prompt not sent sid=$SID"
  return 1
}

case "$MODE" in
  --status)
    if [ -f "$STATUS" ]; then cat "$STATUS"; else echo "статуса нет: $STATUS"; fi
    exit 0
    ;;
  --check)
    if ! check_ready; then exit 1; fi
    state=$(get_state)
    echo "dsh state=$state ip=$OLD_IP target=$TARGET_IP subnet=$SUBNET free=yes network=$NETWORK"
    exit 0
    ;;
  --rollback)
    exec >>"$LOG" 2>&1
    log "=== rollback start $(now) backup=${ROLLBACK_DIR:-нет} ==="
    if [ -z "$ROLLBACK_DIR" ] || [ ! -f "$ROLLBACK_DIR/old-ip" ]; then
      log "отказ: нужен каталог бэкапа с old-ip"
      write_status "{\"ok\":false,\"ts\":\"$(now)\",\"event\":\"rollback-abort\",\"detail\":\"backup missing\"}"
      exit 1
    fi
    OLD_IP=$(tr -d ' \r\n' < "$ROLLBACK_DIR/old-ip")
    valid_ipv4 "$OLD_IP" || { log "отказ: битый old-ip в бэкапе"; write_status "{\"ok\":false,\"ts\":\"$(now)\",\"event\":\"rollback-abort\",\"detail\":\"bad old-ip\"}"; exit 1; }
    if switch_and_wait "$OLD_IP" blind; then
      write_status "{\"ok\":true,\"ts\":\"$(now)\",\"event\":\"rollback\",\"finalIp\":\"$OLD_IP\",\"public\":\"$(public_code)\",\"backup\":\"$(json_escape "$ROLLBACK_DIR")\"}"
      log "=== rollback ok ip=$OLD_IP ==="
      exit 0
    fi
    write_status "{\"ok\":false,\"ts\":\"$(now)\",\"event\":\"rollback-fail\",\"finalIp\":\"$(get_ip)\",\"backup\":\"$(json_escape "$ROLLBACK_DIR")\"}"
    log "=== rollback failed ==="
    exit 1
    ;;
  --apply)
    exec >>"$LOG" 2>&1
    log "=== apply start $(now) target=$TARGET_IP delay=$DELAY sid=${SID:-—} ==="
    if ! check_ready; then
      write_status "{\"ok\":false,\"ts\":\"$(now)\",\"event\":\"abort\",\"detail\":\"preconditions\"}"
      log "=== abort: preconditions ==="
      exit 1
    fi
    base_pub=$(public_code)
    log "baseline public=$base_pub ip=$OLD_IP"
    if [ "$base_pub" != "401" ]; then
      write_status "{\"ok\":false,\"ts\":\"$(now)\",\"event\":\"abort\",\"detail\":\"public baseline=$base_pub\"}"
      log "=== abort: публичный до теста не 401 ($base_pub) ==="
      exit 1
    fi
    if ! backup_now; then
      write_status "{\"ok\":false,\"ts\":\"$(now)\",\"event\":\"abort\",\"detail\":\"backup\"}"
      log "=== abort: backup ==="
      exit 1
    fi
    if [ "$DELAY" != "0" ]; then sleep "$DELAY"; fi
    if ! guard_check; then
      log "guard refused restart — abort"
      write_status "{\"ok\":false,\"ts\":\"$(now)\",\"event\":\"abort\",\"detail\":\"guard refused\",\"backup\":\"$(json_escape "$BAK")\"}"
      log "=== abort: guard ==="
      exit 1
    fi
    switch_and_wait "$TARGET_IP" none; rc=$?
    if [ "$rc" -ne 0 ]; then
      log "e2e failed on $TARGET_IP (rc=$rc) — rollback to $OLD_IP"
      cur_ip=$(get_ip)
      # Если сети уже вернули старый IP (connect не прошёл), рестарт не нужен.
      rb_ok=0
      if [ "$cur_ip" = "$OLD_IP" ] && [ "$(get_state)" = "running" ] && [ "$(direct_code "$OLD_IP")" = "401" ]; then
        rb_ok=1
      elif switch_and_wait "$OLD_IP" blind; then
        rb_ok=1
      fi
      prompt_ok=1
      if [ -n "$SID" ]; then send_prompt || prompt_ok=0; fi
      write_status "{\"ok\":false,\"ts\":\"$(now)\",\"event\":\"e2e-fail\",\"oldIp\":\"$OLD_IP\",\"newIp\":\"$TARGET_IP\",\"finalIp\":\"$(get_ip)\",\"public\":\"$(public_code)\",\"rolledBack\":$(bool "$rb_ok"),\"promptSent\":$(bool "$prompt_ok"),\"backup\":\"$(json_escape "$BAK")\"}"
      log "=== apply failed rolledBack=$(bool "$rb_ok") ==="
      exit 1
    fi
    log "E2E OK old=$OLD_IP new=$TARGET_IP public=401"
    ok=1; reverted=0; final_ip="$TARGET_IP"
    if [ "$KEEP" != "1" ]; then
      if switch_and_wait "$OLD_IP" blind; then
        reverted=1; final_ip="$OLD_IP"
        log "restored old ip $OLD_IP public=401"
      else
        log "restore old ip failed — пробую оставить рабочий $TARGET_IP"
        if switch_and_wait "$TARGET_IP" blind; then
          reverted=0; final_ip="$TARGET_IP"
          log "оставлен новый IP $TARGET_IP"
        else
          ok=0; final_ip=$(get_ip)
          log "оба IP не поднялись"
        fi
      fi
    fi
    prompt_ok=1
    if [ -n "$SID" ]; then send_prompt || prompt_ok=0; fi
    write_status "{\"ok\":$(bool "$ok"),\"ts\":\"$(now)\",\"oldIp\":\"$OLD_IP\",\"newIp\":\"$TARGET_IP\",\"public\":\"$(public_code)\",\"ipChanged\":true,\"reverted\":$(bool "$reverted"),\"finalIp\":\"$(json_escape "$final_ip")\",\"publicFinal\":\"$(public_code)\",\"promptSent\":$(bool "$prompt_ok"),\"backup\":\"$(json_escape "$BAK")\"}"
    log "=== apply done ok=$(bool "$ok") reverted=$(bool "$reverted") final=$final_ip ==="
    [ "$ok" = "1" ] || exit 1
    exit 0
    ;;
  *)
    echo "$USAGE" >&2
    exit 2
    ;;
esac
