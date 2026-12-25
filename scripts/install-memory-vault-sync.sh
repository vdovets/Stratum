#!/usr/bin/env bash
# Установка таймера синхронизации личного vault (memory-vault-sync) на хост stratum.
# Запуск на хосте от root (или через ssh ... 'sudo -n bash -s -- --apply' < этот файл):
#   sudo bash scripts/install-memory-vault-sync.sh             # план
#   sudo bash scripts/install-memory-vault-sync.sh --apply     # установить и включить
#   sudo bash scripts/install-memory-vault-sync.sh --status    # состояние
#   sudo bash scripts/install-memory-vault-sync.sh --rollback <бэкап-каталог>
# Перед включением таймера должен быть выполнен --setup (rclone-конфиг).
set -euo pipefail

fail() { echo "memory-vault-install: $*" >&2; exit 1; }
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SRC_SCRIPT="$ROOT/scripts/memory-vault-sync.sh"
UNIT_SRC="$ROOT/infra/memory-vault/memory-vault-sync.service"
TIMER_SRC="$ROOT/infra/memory-vault/memory-vault-sync.timer"
TARGET_SCRIPT=/usr/local/bin/memory-vault-sync.sh
TARGET_UNIT=/etc/systemd/system/memory-vault-sync.service
TARGET_TIMER=/etc/systemd/system/memory-vault-sync.timer
BACKUP_ROOT="$ROOT/inbox/backups/memory-vault-install"
CONFIG=/root/.config/rclone/memory-vault.conf

plan_text() {
  echo "memory-vault-install: будет установлено:"
  echo "  $SRC_SCRIPT -> $TARGET_SCRIPT (755)"
  echo "  $UNIT_SRC -> $TARGET_UNIT (644)"
  echo "  $TIMER_SRC -> $TARGET_TIMER (644)"
  echo "  systemctl daemon-reload; systemctl enable --now memory-vault-sync.timer"
  echo "  конфиг rclone ожидается: $CONFIG (600, создаёт memory-vault-sync.sh --setup)"
  echo "  бэкап прежних файлов: $BACKUP_ROOT/<штамп>/ + rollback.sh"
}

status() {
  echo "memory-vault-install:"
  for f in "$TARGET_SCRIPT" "$TARGET_UNIT" "$TARGET_TIMER" "$CONFIG"; do
    if [ -f "$f" ]; then echo "  есть: $f"; else echo "  нет:  $f"; fi
  done
  if command -v systemctl >/dev/null 2>&1; then
    echo "  timer active:  $(systemctl is-active memory-vault-sync.timer 2>/dev/null || echo no)"
    echo "  timer enabled: $(systemctl is-enabled memory-vault-sync.timer 2>/dev/null || echo no)"
    echo "  last:          $(systemctl show -p ExecMainStatus --value memory-vault-sync.service 2>/dev/null || echo 'n/a')"
  fi
}

apply() {
  [ "$(id -u)" -eq 0 ] || fail "нужен root (sudo)"
  [ -f "$SRC_SCRIPT" ] || fail "нет $SRC_SCRIPT"
  [ -f "$UNIT_SRC" ] || fail "нет $UNIT_SRC"
  [ -f "$TIMER_SRC" ] || fail "нет $TIMER_SRC"
  [ -f "$CONFIG" ] || fail "нет $CONFIG — сначала memory-vault-sync.sh --setup --login ..."
  [ "$(stat -c '%a' "$CONFIG" 2>/dev/null || echo '?')" = "600" ] || fail "права $CONFIG не 600"
  command -v systemctl >/dev/null 2>&1 || fail "нет systemctl"
  command -v rclone >/dev/null 2>&1 || fail "нет rclone"

  mkdir -p "$BACKUP_ROOT" && chmod 700 "$BACKUP_ROOT"
  local ts bdir
  ts="$(date -u +%Y%m%dT%H%M%SZ)"
  bdir="$(mktemp -d "$BACKUP_ROOT/${ts}-XXXXXX")"
  chmod 700 "$bdir"
  : > "$bdir/absent.txt"

  local name dst src
  for pair in "memory-vault-sync.sh:$TARGET_SCRIPT:$SRC_SCRIPT" \
              "memory-vault-sync.service:$TARGET_UNIT:$UNIT_SRC" \
              "memory-vault-sync.timer:$TARGET_TIMER:$TIMER_SRC"; do
    name="${pair%%:*}"
    rest="${pair#*:}"
    dst="${rest%%:*}"
    src="${rest#*:}"
    if [ -f "$dst" ]; then
      cp -a "$dst" "$bdir/$name"
    else
      echo "$dst" >> "$bdir/absent.txt"
    fi
  done

  cat > "$bdir/rollback.sh" <<'EOS'
#!/usr/bin/env bash
# Откат установки memory-vault-sync из этого бэкапа.
set -euo pipefail
fail() { echo "memory-vault-install-rollback: $*" >&2; exit 1; }
bdir="$(cd "$(dirname "$0")" && pwd)"
[ "$(id -u)" -eq 0 ] || fail "нужен root"
systemctl disable --now memory-vault-sync.timer 2>/dev/null || true
for pair in "memory-vault-sync.sh:/usr/local/bin/memory-vault-sync.sh:755" \
            "memory-vault-sync.service:/etc/systemd/system/memory-vault-sync.service:644" \
            "memory-vault-sync.timer:/etc/systemd/system/memory-vault-sync.timer:644"; do
  name="${pair%%:*}"; rest="${pair#*:}"; dst="${rest%%:*}"; mode="${rest#*:}"
  if [ -f "$bdir/$name" ]; then
    install -o root -g root -m "$mode" "$bdir/$name" "$dst"
  elif grep -qxF "$dst" "$bdir/absent.txt" 2>/dev/null; then
    rm -f "$dst"
  fi
done
systemctl daemon-reload
if [ -f /etc/systemd/system/memory-vault-sync.timer ]; then
  systemctl enable --now memory-vault-sync.timer
fi
echo "memory-vault-install: откат выполнен из $bdir"
EOS
  chmod 700 "$bdir/rollback.sh"

  install -o root -g root -m 755 "$SRC_SCRIPT" "$TARGET_SCRIPT"
  install -o root -g root -m 644 "$UNIT_SRC" "$TARGET_UNIT"
  install -o root -g root -m 644 "$TIMER_SRC" "$TARGET_TIMER"
  systemctl daemon-reload
  systemctl enable --now memory-vault-sync.timer
  sleep 1
  systemctl is-enabled --quiet memory-vault-sync.timer || fail "таймер не включён"
  systemctl is-active --quiet memory-vault-sync.timer || fail "таймер не активен"
  echo "memory-vault-install: установлено и включено; бэкап: $bdir"
}

mode="${1:---plan}"
case "$mode" in
  --plan|--help|-h) plan_text ;;
  --status) status ;;
  --apply) apply ;;
  --rollback)
    bdir="${2:-}"
    [ -n "$bdir" ] || fail "нужен каталог бэкапа"
    [ -x "$bdir/rollback.sh" ] || fail "нет $bdir/rollback.sh"
    [ "$(id -u)" -eq 0 ] || fail "нужен root (sudo)"
    exec "$bdir/rollback.sh"
    ;;
  *) fail "неизвестный режим: $mode" ;;
esac
