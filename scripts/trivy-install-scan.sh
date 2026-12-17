#!/usr/bin/env bash
# Trivy на host stratum (0 ИИ): установка бинарника (пин версии, sha256 из релиза)
# + weekly timer; скан образов HIGH/CRITICAL с отчётом. Запускать из файла (чекаута):
#   sudo bash scripts/trivy-install-scan.sh --apply [--enable] [--version v0.77.0]
#   sudo bash scripts/trivy-install-scan.sh --scan [--image <имя>]... [--report <файл>]
#   sudo bash scripts/trivy-install-scan.sh --rollback <бэкап>
#   sudo bash scripts/trivy-install-scan.sh --status
# Коды: 0 — ок; 1 — ошибка/откат; 2 — неверный вызов. Секреты не печатаются.
set -uo pipefail

MODE=""; ENABLE=0; VERSION="${TRIVY_VERSION:-v0.77.0}"; REPORT=""; BACKUP_DIR=""
IMAGES=()
while [ $# -gt 0 ]; do
  case "$1" in
    --apply|--scan|--status) MODE="$1"; shift ;;
    --enable) ENABLE=1; shift ;;
    --version) VERSION="${2:-}"; shift 2 ;;
    --image) IMAGES+=("${2:-}"); shift 2 ;;
    --report) REPORT="${2:-}"; shift 2 ;;
    --rollback) MODE="--rollback"; BACKUP_DIR="${2:-}"; shift 2 ;;
    *) echo "неизвестный аргумент: $1" >&2; exit 2 ;;
  esac
done

SRC_SELF=$(readlink -f "$0" 2>/dev/null || echo "$0")
BIN=/usr/local/bin/trivy
WRAPPER=/usr/local/bin/trivy-install-scan.sh
SERVICE=/etc/systemd/system/trivy-scan.service
TIMER=/etc/systemd/system/trivy-scan.timer
STATE_DIR=/var/lib/stratum
CACHE_DIR=/var/lib/stratum/trivy-cache
STATE_JSON=/var/lib/stratum/trivy-scan.json
DEF_REPORT=/var/lib/stratum/trivy-report.md
REPORT="${REPORT:-$DEF_REPORT}"
BACKUP_ROOT="${TRIVY_BACKUP_ROOT:-/srv/stratum/volume/inbox/backups}"
INSTALL_TMP=""

fail() { echo "trivy-install-scan: $*" >&2; exit 1; }
[ "$(id -u)" = 0 ] || fail "нужен root"
[ -n "$VERSION" ] || fail "пустая версия trivy"

timer_rc() { systemctl is-active trivy-scan.timer >/dev/null 2>&1 && echo active || echo inactive; }
timer_enabled() { systemctl is-enabled trivy-scan.timer >/dev/null 2>&1 && echo enabled || echo disabled; }

copy_out() {
  local f="$1" dst="$2"
  if [ -e "$dst" ]; then cp -a "$dst" "$f/$(echo "$dst" | tr '/' '_')"; fi
}

restore_from() {
  local bak="$1" dst
  for dst in "$BIN" "$WRAPPER" "$SERVICE" "$TIMER"; do
    local saved="$bak/$(echo "$dst" | tr '/' '_')"
    if [ -e "$saved" ]; then mkdir -p "$(dirname "$dst")"; cp -a "$saved" "$dst"; else rm -f "$dst"; fi
  done
  systemctl daemon-reload >/dev/null 2>&1 || true
  if [ -f "$bak/timer-was-enabled" ] && grep -q enabled "$bak/timer-was-enabled"; then
    systemctl enable trivy-scan.timer >/dev/null 2>&1 || true
  else
    systemctl disable --now trivy-scan.timer >/dev/null 2>&1 || true
  fi
}

write_units() {
  cat > "$SERVICE" <<'UNIT'
[Unit]
Description=Trivy vulnerability scan of running container images
After=docker.service

[Service]
Type=oneshot
Environment=HOME=/root
ExecStart=/usr/local/bin/trivy-install-scan.sh --scan
Nice=10
IOSchedulingClass=best-effort
IOSchedulingPriority=7
UNIT
  cat > "$TIMER" <<'UNIT'
[Unit]
Description=Weekly Trivy scan (Sunday 05:00)

[Timer]
OnCalendar=Sun 05:00:00
Persistent=true
Unit=trivy-scan.service

[Install]
WantedBy=timers.target
UNIT
}

do_apply() {
  [ -f "$SRC_SELF" ] || fail "запускайте из файла (чекаута), не из stdin"
  command -v python3 >/dev/null || fail "нужен python3 для разбора отчёта"
  [ "$(uname -m)" = "x86_64" ] || fail "поддерживается только x86_64"
  local ver="${VERSION#v}" stamp bak tar expected actual
  stamp=$(date -u +%Y%m%dT%H%M%SZ)
  bak="$BACKUP_ROOT/${stamp}-trivy"
  mkdir -p "$bak"; chmod 700 "$bak"
  copy_out "$bak" "$BIN"; copy_out "$bak" "$WRAPPER"; copy_out "$bak" "$SERVICE"; copy_out "$bak" "$TIMER"
  timer_enabled > "$bak/timer-was-enabled"
  timer_rc > "$bak/timer-was-active"
  echo "бэкап: $bak"

  INSTALL_TMP=$(mktemp -d /tmp/trivy-install.XXXXXX) || fail "не создать tmp"
  trap 'rm -rf "${INSTALL_TMP:-}"' EXIT
  tar="trivy_${ver}_Linux-64bit.tar.gz"
  local base="https://github.com/aquasecurity/trivy/releases/download/${VERSION}"
  if ! curl -fsSL --retry 3 --max-time 180 -o "$INSTALL_TMP/$tar" "$base/$tar" \
     || ! curl -fsSL --retry 3 --max-time 60 -o "$INSTALL_TMP/checksums.txt" "$base/trivy_${ver}_checksums.txt"; then
    fail "не скачать релиз $VERSION"
  fi
  expected=$(awk -v f="$tar" '$2==f {print $1}' "$INSTALL_TMP/checksums.txt" | head -1)
  actual=$(sha256sum "$INSTALL_TMP/$tar" | awk '{print $1}')
  [ -n "$expected" ] && [ "$expected" = "$actual" ] || fail "sha256 релиза не совпал"
  if ! tar -xzf "$INSTALL_TMP/$tar" -C "$INSTALL_TMP" trivy || [ ! -x "$INSTALL_TMP/trivy" ]; then fail "не распаковать trivy"; fi
  if ! "$INSTALL_TMP/trivy" --version >"$bak/version.log" 2>&1; then fail "бинарник trivy не запускается"; fi

  if ! install -o root -g root -m 755 "$INSTALL_TMP/trivy" "$BIN"; then restore_from "$bak"; fail "установка $BIN не прошла — откат"; fi
  if ! install -o root -g root -m 755 "$SRC_SELF" "$WRAPPER"; then restore_from "$bak"; fail "установка $WRAPPER не прошла — откат"; fi
  write_units
  if ! systemctl daemon-reload || ! systemd-analyze verify "$SERVICE" "$TIMER" >"$bak/verify.log" 2>&1; then
    restore_from "$bak"; fail "юниты не прошли проверку — откат"
  fi
  if [ "$ENABLE" = 1 ]; then
    if ! systemctl enable --now trivy-scan.timer >>"$bak/enable.log" 2>&1; then
      restore_from "$bak"; fail "enable trivy-scan.timer не прошёл — откат"
    fi
  fi
  "$BIN" --version >"$bak/version-installed.log" 2>&1 || { restore_from "$bak"; fail "trivy --version не прошёл — откат"; }
  echo "установлено: $BIN ($("$BIN" --version | head -1))"
  echo "обёртка/юниты: $WRAPPER, $SERVICE, $TIMER"
  echo "таймер: enabled=$(timer_enabled) active=$(timer_rc)"
  [ "$ENABLE" = 1 ] || echo "включение таймера: sudo bash $WRAPPER ... (или --apply --enable)"
}

do_scan() {
  [ -x "$BIN" ] || fail "trivy не установлен — сначала --apply"
  mkdir -p "$STATE_DIR" "$CACHE_DIR" "$(dirname "$REPORT")" || fail "не создать каталоги состояния"
  local tmp tsv errors img line rc=0
  tmp=$(mktemp -d /tmp/trivy-scan.XXXXXX) || fail "не создать tmp"
  tsv="$tmp/summary.tsv"; errors="$tmp/errors.tsv"; : > "$tsv"; : > "$errors"
  local list=()
  if [ "${#IMAGES[@]}" -gt 0 ]; then
    list=("${IMAGES[@]}")
  else
    while IFS= read -r img; do [ -n "$img" ] && list+=("$img"); done < <(docker ps --format '{{.Image}}' 2>/dev/null | sort -u)
    [ "${#list[@]}" -gt 0 ] || fail "нет запущенных контейнеров/образов"
  fi
  echo "trivy: образов к скану ${#list[@]}"
  for img in "${list[@]}"; do
    if ! "$BIN" image --quiet --scanners vuln --severity HIGH,CRITICAL --format json \
        --cache-dir "$CACHE_DIR" --timeout 8m "$img" >"$tmp/out.json" 2>"$tmp/err.txt"; then
      printf '%s\t%s\n' "$img" "$(tail -1 "$tmp/err.txt" | cut -c1-160)" >> "$errors"
      rc=1; continue
    fi
    line=$(python3 - "$tmp/out.json" <<'PY' 2>/dev/null
import json, sys
try: d = json.load(open(sys.argv[1]))
except Exception: print('0\t0\t0\terror'); sys.exit(0)
ids = []
crit = high = fix = 0
for r in d.get('Results') or []:
    for v in r.get('Vulnerabilities') or []:
        sev = (v.get('Severity') or '').upper()
        if sev == 'CRITICAL': crit += 1
        elif sev == 'HIGH': high += 1
        else: continue
        if v.get('FixedVersion'): fix += 1
        ids.append((sev, v.get('VulnerabilityID') or '?'))
ids.sort(key=lambda x: (0 if x[0] == 'CRITICAL' else 1, x[1]))
print(f"{crit}\t{high}\t{fix}\t{','.join(i for _, i in ids[:5])}")
PY
)
    printf '%s\t%s\n' "$img" "$line" >> "$tsv"
    echo "  $img: $line"
  done
  trap 'rm -rf "$tmp"' RETURN 2>/dev/null || true
  local total_c=0 total_h=0 total_f=0 n=0
  while IFS=$'\t' read -r img c h f top; do
    total_c=$((total_c + ${c:-0})); total_h=$((total_h + ${h:-0})); total_f=$((total_f + ${f:-0})); n=$((n + 1))
  done < "$tsv"
  {
    echo "# Trivy scan $(date -u +%Y-%m-%dT%H:%M:%SZ)"
    echo
    echo "- Образов: $n; ошибок: $(wc -l < "$errors")"
    echo "- Всего HIGH/CRITICAL: $((total_c + total_h)) (CRITICAL=$total_c, HIGH=$total_h, с доступным FixedVersion=$total_f)"
    echo
    echo "| Образ | CRITICAL | HIGH | fixable | топ CVE |"
    echo "|---|---:|---:|---:|---|"
    while IFS=$'\t' read -r img c h f top; do
      [ -n "${img:-}" ] || continue
      echo "| \`$img\` | ${c:-0} | ${h:-0} | ${f:-0} | ${top:-} |"
    done < "$tsv"
    if [ -s "$errors" ]; then
      echo
      echo "## Ошибки скана"
      while IFS=$'\t' read -r img e; do echo "- \`$img\`: $e"; done < "$errors"
    fi
    echo
    echo "Полный отчёт: этот файл; кэш/БД: $CACHE_DIR; машиночитаемое состояние: $STATE_JSON."
  } > "$REPORT"
  printf '{"at":"%s","images":%s,"errors":%s,"critical":%s,"high":%s,"fixable":%s,"report":"%s"}\n' \
    "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$n" "$(wc -l < "$errors")" "$total_c" "$total_h" "$total_f" "$REPORT" \
    > "$STATE_JSON"
  rm -rf "$tmp" 2>/dev/null || true
  echo "trivy: готово образов=$n ошибок=$(wc -l < "$errors") critical=$total_c high=$total_h fixable=$total_f report=$REPORT"
  [ "$rc" = 0 ] || { echo "trivy: часть образов не просканирована (см. отчёт)" >&2; return 1; }
}

case "$MODE" in
  --apply) do_apply ;;
  --scan) do_scan ;;
  --rollback)
    [ -n "$BACKUP_DIR" ] || fail "укажите каталог бэкапа"
    [ -d "$BACKUP_DIR" ] || fail "нет каталога $BACKUP_DIR"
    restore_from "$BACKUP_DIR"
    echo "откат выполнен из $BACKUP_DIR; timer: enabled=$(timer_enabled) active=$(timer_rc)"
    ;;
  --status)
    echo "trivy=$([ -x "$BIN" ] && "$BIN" --version | head -1 || echo нет)"
    echo "timer_enabled=$(timer_enabled) timer_active=$(timer_rc)"
    systemctl list-timers trivy-scan.timer --no-pager 2>/dev/null | sed -n '1,3p' || true
    [ -f "$STATE_JSON" ] && echo "last=$(cat "$STATE_JSON")" || echo "last=нет сканов"
    [ -f "$REPORT" ] && { echo "--- report"; sed -n '1,10p' "$REPORT"; } || true
    ;;
  *) echo "использование: $0 --apply [--enable] [--version vX] | --scan [--image img]... [--report file] | --rollback <бэкап> | --status" >&2; exit 2 ;;
esac
