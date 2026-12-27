#!/usr/bin/env bash
# Установка systemd-таймера зеркала вложений DSH в workspace (запускать на хосте stratum).
# Режимы: --check | --apply | --rollback
set -euo pipefail
MODE="${1:---check}"
SRC_DIR="$(cd "$(dirname "$0")" && pwd)"
SCRIPT="/usr/local/sbin/dsh-attachments-sync.py"
UNIT="/etc/systemd/system/dsh-attachments-sync.service"
TIMER="/etc/systemd/system/dsh-attachments-sync.timer"

case "$MODE" in
  --check)
    test -x "$SCRIPT" && echo "script=ok" || echo "script=missing"
    test -f "$UNIT" && echo "service=ok" || echo "service=missing"
    test -f "$TIMER" && echo "timer=ok" || echo "timer=missing"
    systemctl is-enabled dsh-attachments-sync.timer 2>&1 | sed 's/^/timer_enabled=/'
    systemctl is-active dsh-attachments-sync.timer 2>&1 | sed 's/^/timer_active=/'
    ;;
  --apply)
    test "$(id -u)" = 0 || { echo "run as root"; exit 1; }
    [ -f "$SRC_DIR/sync-dsh-attachments.py" ] || { echo "missing sync script"; exit 1; }
    install -m 755 "$SRC_DIR/sync-dsh-attachments.py" "$SCRIPT"
    cat > "$UNIT" <<'EOF'
[Unit]
Description=Mirror DSH attachments into /workspace/.dsh-attachments
After=local-fs.target

[Service]
Type=oneshot
ExecStart=/usr/bin/python3 /usr/local/sbin/dsh-attachments-sync.py
Nice=10
IOSchedulingClass=idle
EOF
    cat > "$TIMER" <<'EOF'
[Unit]
Description=Periodic DSH attachments mirror

[Timer]
OnBootSec=30s
OnUnitActiveSec=30s
AccuracySec=5s
Persistent=false

[Install]
WantedBy=timers.target
EOF
    systemctl daemon-reload
    systemctl enable --now dsh-attachments-sync.timer
    systemctl start dsh-attachments-sync.service
    echo "installed"
    ;;
  --rollback)
    test "$(id -u)" = 0 || { echo "run as root"; exit 1; }
    systemctl disable --now dsh-attachments-sync.timer 2>/dev/null || true
    rm -f "$UNIT" "$TIMER" "$SCRIPT"
    systemctl daemon-reload
    echo "rolled-back"
    ;;
  *) echo "usage: $0 [--check|--apply|--rollback]"; exit 2 ;;
esac
