#!/usr/bin/env bash
# @file scripts/proxy-net-ensure.sh
# @role Защита сети proxy_net от смены подсети/шлюза: проверка, идемпотентное создание с явным IPAM, безопасный откат.
# @usage: --check | --apply | --rollback | --status (на хосте stratum, root)
# @invariants: fail-closed (ошибка Docker не считается отсутствием сети); существующую чужую сеть не меняет;
#              --rollback удаляет только сеть, созданную этим скриптом (метка stratum.proxy-net.managed=true), и только пустую.
# Переменные для тестов: DOCKER_BIN, NETWORK_NAME, NETWORK_SUBNET, NETWORK_GATEWAY.
set -euo pipefail

MODE="${1:---check}"
shift || true
DOCKER="${DOCKER_BIN:-docker}"
NETWORK="${NETWORK_NAME:-proxy_net}"
SUBNET="${NETWORK_SUBNET:-172.20.0.0/24}"
GATEWAY="${NETWORK_GATEWAY:-172.20.0.1}"
EXPECTED="$SUBNET|$GATEWAY"
LABEL_KEY='stratum.proxy-net.managed'
LABEL_VAL='true'

fail() { echo "proxy-net-ensure: $*" >&2; exit 1; }

"$DOCKER" info >/dev/null 2>&1 || fail "Docker недоступен (docker info failed) — fail-closed"

has_network() {
  local out
  if out=$("$DOCKER" network inspect "$NETWORK" 2>&1 >/dev/null); then
    return 0
  fi
  case "$out" in
    *"not found"*|*"No such network"*|*"не найдена"*) return 1 ;;
    *) fail "docker network inspect $NETWORK: $out" ;;
  esac
}

current_ipam() {
  local out
  out=$("$DOCKER" network inspect "$NETWORK" -f '{{range .IPAM.Config}}{{.Subnet}}|{{.Gateway}};{{end}}' 2>&1) || fail "не удалось прочитать IPAM сети $NETWORK: $out"
  printf '%s' "$out"
}

ipam_ok() {
  local cur="$1"
  case ";$cur" in
    *";$EXPECTED;"*) return 0 ;;
    *) return 1 ;;
  esac
}

is_managed() {
  local out
  out=$("$DOCKER" network inspect "$NETWORK" -f "{{index .Labels \"$LABEL_KEY\"}}" 2>&1) || fail "не удалось прочитать метку сети $NETWORK: $out"
  [ "$out" = "$LABEL_VAL" ]
}

container_count() {
  local out
  out=$("$DOCKER" network inspect "$NETWORK" -f '{{len .Containers}}' 2>&1) || fail "не удалось проверить контейнеры сети $NETWORK: $out"
  case "$out" in
    ''|*[!0-9]*) fail "не удалось разобрать число контейнеров сети $NETWORK: '$out'" ;;
  esac
  printf '%s' "$out"
}

case "$MODE" in
  --check)
    has_network || fail "сеть $NETWORK не найдена — создайте: bash scripts/proxy-net-ensure.sh --apply"
    cur=$(current_ipam)
    ipam_ok "$cur" || fail "сеть $NETWORK: ожидается '$SUBNET gateway=$GATEWAY', фактически IPAM '$cur' — не меняю автоматически"
    echo "$NETWORK: ok subnet=$SUBNET gateway=$GATEWAY"
    ;;
  --apply)
    if has_network; then
      cur=$(current_ipam)
      ipam_ok "$cur" || fail "сеть $NETWORK уже есть с другим IPAM ('$cur') — автоизменение запрещено; разберите вручную"
      echo "$NETWORK: уже есть subnet=$SUBNET gateway=$GATEWAY — изменений нет"
    else
      "$DOCKER" network create --driver bridge --subnet "$SUBNET" --gateway "$GATEWAY" --label "$LABEL_KEY=$LABEL_VAL" "$NETWORK" >/dev/null
      echo "$NETWORK: создана subnet=$SUBNET gateway=$GATEWAY"
    fi
    ;;
  --rollback)
    has_network || { echo "$NETWORK: сети нет — откатывать нечего"; exit 0; }
    cur=$(current_ipam)
    ipam_ok "$cur" || fail "сеть $NETWORK с неожиданным IPAM ('$cur') — откат запрещён, разберите вручную"
    is_managed || fail "сеть $NETWORK не создана этим скриптом (нет метки $LABEL_KEY) — удаление запрещено"
    used=$(container_count)
    [ "$used" = "0" ] || fail "в сети $NETWORK есть контейнеры ($used) — удаление запрещено"
    "$DOCKER" network rm "$NETWORK" >/dev/null
    echo "$NETWORK: удалена (была пуста; создана скриптом; $SUBNET gateway=$GATEWAY)"
    ;;
  --status)
    if has_network; then
      echo "$NETWORK: есть ipam=$(current_ipam) managed=$(is_managed && echo true || echo false) containers=$(container_count)"
    else
      echo "$NETWORK: нет"
    fi
    ;;
  *)
    echo "использование: $0 --check | --apply | --rollback | --status" >&2
    exit 2
    ;;
esac
