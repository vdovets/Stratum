#!/usr/bin/env bash
# Установка ExecStartPost для ioainet-volume.service (запускать на хосте stratum).
# Режимы: --check | --apply | --rollback
set -euo pipefail
MODE="${1:---check}"
UNIT="/etc/systemd/system/ioainet-volume.service"
SCRIPT="/usr/local/sbin/ioainet-dsh-remount.sh"
BACKUP="/etc/systemd/system/ioainet-volume.service.bak-20261223-remount"
SRC_DIR="$(cd "$(dirname "$0")" && pwd)"
LINE="ExecStartPost=/usr/local/sbin/ioainet-dsh-remount.sh --apply"

case "$MODE" in
  --check)
    test -x "$SCRIPT" && echo "script=ok" || echo "script=missing"
    grep -qF "$LINE" "$UNIT" && echo "hook=ok" || echo "hook=missing"
    ;;
  --apply)
    test "$(id -u)" = 0 || { echo "run as root"; exit 1; }
    [ -f "$SRC_DIR/ioainet-dsh-remount.sh" ] || { echo "missing remount script"; exit 1; }
    install -m 755 "$SRC_DIR/ioainet-dsh-remount.sh" "$SCRIPT"
    if ! grep -qF "$LINE" "$UNIT"; then
      [ -f "$BACKUP" ] || cp -a "$UNIT" "$BACKUP"
      python3 - "$UNIT" "$LINE" <<'PY'
import sys
path, line = sys.argv[1], sys.argv[2]
text = open(path, encoding="utf-8").read()
if line not in text:
    anchor = "ExecStart="
    pos = text.find(anchor)
    if pos < 0:
        raise SystemExit("ExecStart not found")
    end = text.find("\n", pos)
    text = text[:end+1] + line + "\n" + text[end+1:]
    open(path, "w", encoding="utf-8").write(text)
PY
    fi
    systemctl daemon-reload
    echo "installed"
    ;;
  --rollback)
    test "$(id -u)" = 0 || { echo "run as root"; exit 1; }
    if [ -f "$BACKUP" ]; then cp -a "$BACKUP" "$UNIT"; fi
    if [ -f "$SCRIPT" ]; then rm -f "$SCRIPT"; fi
    systemctl daemon-reload
    echo "rolled-back"
    ;;
  *) echo "usage: $0 [--check|--apply|--rollback]"; exit 2 ;;
esac
