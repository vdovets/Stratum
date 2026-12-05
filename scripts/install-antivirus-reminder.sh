#!/usr/bin/env bash
# Напоминание об антивирусной проверке хостинга: скрипт + systemd-таймер на хосте.
#
# Что ставит:
#   /usr/local/sbin/stratum-antivirus-reminder        (root:root 755)
#   /etc/systemd/system/stratum-antivirus-reminder.service
#   /etc/systemd/system/stratum-antivirus-reminder.timer   (ежедневно 09:00 CET)
#   /etc/stratum/kuma-antivirus-push                 (root:root 600, push-URL монитора)
#   /var/lib/stratum/                                (каталог отметок)
#
# Использование:
#   scripts/install-antivirus-reminder.sh           # только проверки и план
#   scripts/install-antivirus-reminder.sh --apply   # установить и включить таймер
#
# Секрет берётся из /tmp/dsh-secrets/kuma-antivirus-push (его кладёт scripts/ask-secret.sh
# в контейнере) и передаётся на хост по stdin; на экран не выводится, после установки
# временный файл удаляется.
#
# Что должно быть готово до --apply: монитор «Антивирус сайтов (неделя)» создан в Kuma,
# канал Telegram подключён, push-URL введён через ask-secret. Порядок и откат —
# infra/kuma/antivirus-reminder/README.md
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
GIT_COMMON="$(git -C "$ROOT" rev-parse --path-format=absolute --git-common-dir)"
MAIN_ROOT="$(dirname "$GIT_COMMON")"
KEY="${KEY:-$MAIN_ROOT/ops/ssh/id_ed25519_stratum}"
KNOWN="${KNOWN:-$MAIN_ROOT/ops/ssh/known_hosts}"
HOST="${HOST:-agent@82.23.177.216}"
PORT="${PORT:-2222}"
SECRET_FILE="${SECRET_FILE:-/tmp/dsh-secrets/kuma-antivirus-push}"
SRC="$ROOT/infra/kuma/antivirus-reminder"

APPLY=0
KEEP_SECRET=0
for arg in "$@"; do
  case "$arg" in
    --apply) APPLY=1 ;;
    --keep-secret) KEEP_SECRET=1 ;;
    *) echo "неизвестный аргумент: $arg" >&2; exit 2 ;;
  esac
done

for f in antivirus-reminder.sh antivirus-reminder.service antivirus-reminder.timer; do
  [ -f "$SRC/$f" ] || { echo "нет $SRC/$f" >&2; exit 1; }
done

ssh_run() {
  ssh -p "$PORT" -i "$KEY" -o UserKnownHostsFile="$KNOWN" -o BatchMode=yes "$HOST" "$@"
}

echo "== текущее состояние"
ssh_run 'sudo test -f /usr/local/sbin/stratum-antivirus-reminder && echo "скрипт: есть" || echo "скрипт: нет"'
ssh_run 'sudo test -f /etc/stratum/kuma-antivirus-push && echo "push-URL: есть (не печатаю)" || echo "push-URL: нет"'
ssh_run 'systemctl is-enabled stratum-antivirus-reminder.timer 2>/dev/null || echo "таймер: не включён"'

if [ "$APPLY" = 0 ]; then
  cat <<'EOF'
== план (ничего не изменено)
   1. /usr/local/sbin/stratum-antivirus-reminder из infra/kuma/antivirus-reminder/antivirus-reminder.sh
   2. юниты stratum-antivirus-reminder.{service,timer} в /etc/systemd/system
   3. /etc/stratum/kuma-antivirus-push — из /tmp/dsh-secrets/kuma-antivirus-push (600, root:root)
   4. /var/lib/stratum — каталог отметок проверки
   5. systemctl daemon-reload && enable --now stratum-antivirus-reminder.timer
   6. один пробный запуск сервиса (строка «status=…» в journalctl)
   Запуск: scripts/install-antivirus-reminder.sh --apply
EOF
  exit 0
fi

[ -r "$SECRET_FILE" ] || { echo "нет $SECRET_FILE — сначала: bash scripts/ask-secret.sh kuma-antivirus-push --pattern '^https://status\\.offlinenet\\.io/api/push/[A-Za-z0-9]+'" >&2; exit 1; }
if ! grep -Eq '^https://status\.offlinenet\.io/api/push/[A-Za-z0-9]+/?$' "$SECRET_FILE"; then
  echo "в $SECRET_FILE не тот формат: жду https://status.offlinenet.io/api/push/<токен>" >&2
  exit 1
fi
echo "== установка файлов"
# Скрипт, юниты и секрет идут через stdin: так значение не попадает ни в аргументы,
# ни в историю команд, ни в ps. Права выставляются сразу после записи.
ssh_run 'sudo install -d -m 755 /var/lib/stratum /usr/local/sbin /etc/systemd/system'
ssh_run 'sudo install -d -m 755 -o root -g root /etc/stratum'
ssh_run 'sudo sh -c "cat > /usr/local/sbin/stratum-antivirus-reminder && chown root:root /usr/local/sbin/stratum-antivirus-reminder && chmod 755 /usr/local/sbin/stratum-antivirus-reminder"' < "$SRC/antivirus-reminder.sh"
ssh_run 'sudo sh -c "cat > /etc/systemd/system/stratum-antivirus-reminder.service && chown root:root /etc/systemd/system/stratum-antivirus-reminder.service && chmod 644 /etc/systemd/system/stratum-antivirus-reminder.service"' < "$SRC/antivirus-reminder.service"
ssh_run 'sudo sh -c "cat > /etc/systemd/system/stratum-antivirus-reminder.timer && chown root:root /etc/systemd/system/stratum-antivirus-reminder.timer && chmod 644 /etc/systemd/system/stratum-antivirus-reminder.timer"' < "$SRC/antivirus-reminder.timer"
ssh_run 'sudo sh -c "umask 077; cat > /etc/stratum/kuma-antivirus-push && chown root:root /etc/stratum/kuma-antivirus-push && chmod 600 /etc/stratum/kuma-antivirus-push"' < "$SECRET_FILE"

echo "== включение таймера"
ssh_run 'sudo systemctl daemon-reload && sudo systemctl enable --now stratum-antivirus-reminder.timer'
ssh_run 'systemctl list-timers stratum-antivirus-reminder.timer --no-pager | head -3'

echo "== пробный запуск"
ssh_run 'sudo systemctl start stratum-antivirus-reminder.service && journalctl -u stratum-antivirus-reminder -n 3 --no-pager'

if [ "$KEEP_SECRET" = 0 ]; then
  rm -f "$SECRET_FILE"
  echo "секрет применён и удалён из контейнера"
else
  echo "секрет оставлен: $SECRET_FILE (--keep-secret)"
fi

echo "== дальше"
echo "   статус монитора: https://status.offlinenet.io (монитор «Антивирус сайтов (неделя)»)"
echo "   отметка о проверке: scripts/antivirus-check-mark.sh"
echo "   откат: infra/kuma/antivirus-reminder/README.md, раздел «Откат»"
