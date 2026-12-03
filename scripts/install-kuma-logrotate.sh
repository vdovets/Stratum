#!/usr/bin/env bash
# Ротация error.log Uptime Kuma: установка logrotate и конфига.
#
# Зачем: Kuma дописывает каждую ошибку сервера в /opt/stacks/monitor/kuma/error.log
# без собственной ротации. 2026-12-03 файл был 44 МБ и не обновлялся с 27.11.
#
# Использование:
#   scripts/install-kuma-logrotate.sh            # проверки и план, ничего не менять
#   scripts/install-kuma-logrotate.sh --apply    # пакет + конфиг + таймер
#
# Конфиг — infra/kuma/logrotate-kuma-error (20 МБ, 3 копии, сжатие, copytruncate).
# Откат: sudo rm /etc/logrotate.d/kuma-error; пакет можно оставить (нужен и другим логам).
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
GIT_COMMON="$(git -C "$ROOT" rev-parse --path-format=absolute --git-common-dir)"
MAIN_ROOT="$(dirname "$GIT_COMMON")"
KEY="${KEY:-$MAIN_ROOT/ops/ssh/id_ed25519_stratum}"
KNOWN="${KNOWN:-$MAIN_ROOT/ops/ssh/known_hosts}"
HOST="${HOST:-agent@82.23.177.216}"
PORT="${PORT:-2222}"
CONF="$ROOT/infra/kuma/logrotate-kuma-error"
APPLY=0
for arg in "$@"; do
  case "$arg" in
    --apply) APPLY=1 ;;
    *) echo "неизвестный аргумент: $arg" >&2; exit 2 ;;
  esac
done

[ -f "$CONF" ] || { echo "нет $CONF" >&2; exit 1; }

ssh_run() {
  ssh -p "$PORT" -i "$KEY" -o UserKnownHostsFile="$KNOWN" -o BatchMode=yes "$HOST" "$@"
}

echo "== текущее состояние"
ssh_run 'command -v logrotate >/dev/null && logrotate --version | head -1 || echo "logrotate: не установлен"'
ssh_run 'ls -l /opt/stacks/monitor/kuma/error.log 2>/dev/null || echo "error.log: нет файла"'

if [ "$APPLY" = 0 ]; then
  cat <<EOF
== план (ничего не изменено)
   1. при отсутствии — sudo apt-get install -y logrotate
   2. конфиг: /etc/logrotate.d/kuma-error (root:root 644) из infra/kuma/logrotate-kuma-error
      размер 20 МБ, 3 копии, сжатие, copytruncate, missingok, notifempty
   3. sudo logrotate -d /etc/logrotate.d/kuma-error — проверка синтаксиса
   4. sudo systemctl enable --now logrotate.timer
   Запуск: scripts/install-kuma-logrotate.sh --apply
EOF
  exit 0
fi

if ! ssh_run 'command -v logrotate >/dev/null'; then
  echo "== установка logrotate"
  if ! ssh_run 'sudo DEBIAN_FRONTEND=noninteractive apt-get update -qq && sudo DEBIAN_FRONTEND=noninteractive apt-get install -y logrotate'; then
    echo "ОШИБКА: не удалось установить logrotate (нет сети до репозитория?)" >&2
    exit 1
  fi
fi

echo "== конфиг /etc/logrotate.d/kuma-error"
ssh_run 'sudo tee /etc/logrotate.d/kuma-error >/dev/null' < "$CONF"
ssh_run 'sudo chown root:root /etc/logrotate.d/kuma-error && sudo chmod 644 /etc/logrotate.d/kuma-error && \
  echo "   $(stat -c "%a %U:%G" /etc/logrotate.d/kuma-error)"'

echo "== проверка синтаксиса (logrotate -d)"
ssh_run 'sudo logrotate -d /etc/logrotate.d/kuma-error' 2>&1 | grep -E "reading config|considering log|does not need rotation|rotating pattern|error" | head -10 || true

echo "== таймер"
ssh_run 'sudo systemctl enable --now logrotate.timer' >/dev/null 2>&1 || true
ssh_run 'systemctl is-enabled logrotate.timer 2>/dev/null; systemctl is-active logrotate.timer 2>/dev/null; \
  systemctl list-timers logrotate.timer --no-pager 2>/dev/null | head -2'
ssh_run 'logrotate --version | head -1'

echo "== готово: ротация error.log включена через logrotate.timer"
