#!/usr/bin/env bash
# Синхронизация личного Obsidian-vault (Яндекс.Диск, WebDAV) с сервером.
#
# Запуск на хосте stratum от root:
#   секрет (пароль приложения WebDAV) подаётся через stdin:
#     ... memory-vault-sync.sh --setup --login <Яндекс-почта> < <(секрет)
#   проверка:  ... --check
#   синк:      ... --sync   (pull + push, без удалений; это же запускает таймер)
#   частично:  ... --pull | --push
#   статус:    ... --status
#   откат:     ... --rollback <daily-DATE.tar.gz | manual-DATE.tar.gz>
#
# Секрет не печатается и хранится только в rclone-конфиге (600) в obscured-виде.
# Синхронизация односторонне-обновляющая: rclone copy --update в обе стороны,
# удаления не переносятся; при расхождении побеждает более новый файл.
set -euo pipefail

fail() { echo "memory-vault: $*" >&2; exit 1; }
log() { echo "memory-vault: $*"; }

CONFIG="${MV_CONFIG:-/root/.config/rclone/memory-vault.conf}"
LOCAL="${MV_LOCAL:-/srv/stratum/volume/var/memory-vault}"
STATE="${MV_STATE:-/srv/stratum/volume/var/memory-vault-sync}"
BACKUPS="${MV_BACKUP_ROOT:-/srv/stratum/volume/inbox/backups/memory-vault}"
REMOTE="${MV_REMOTE:-yandex-memory}"
REMOTE_PATH="${MV_REMOTE_PATH:-Obsidian_memory}"
RCLONE="${MV_RCLONE:-/usr/bin/rclone}"
MARKER=".memory-vault"

# То, что Remotely Save по умолчанию не синхронизирует (скрытые файлы,
# .obsidian/.trash, имена на «_»), а также сам маркер локальной копии.
EXCLUDES=(--exclude '.obsidian/**' --exclude '.trash/**' --exclude '.*' --exclude '_*' --exclude '**/.*' --exclude '**/_*')

RCLONE_OPTS=(--update --create-empty-src-dirs --modify-window 2s --transfers 4 --checkers 8 --retries 3 --low-level-retries 5)

usage() {
  cat <<'EOF'
memory-vault-sync.sh — зеркало личного vault с Яндекс.Диска (WebDAV) на сервер.

  --setup --login <почта>   прочитать пароль приложения WebDAV из stdin,
                            записать rclone-конфиг (600) и сделать первый pull
  --check                   проверить конфиг и доступ к папке (read-only)
  --sync                    pull + push (таймер вызывает это)
  --pull | --push           только одно направление
  --status                  состояние зеркала и время последнего успеха
  --rollback <архив.tar.gz> вернуть локальное зеркало из бэкапа
  --help                    эта справка

Переменные для тестов: MV_CONFIG, MV_LOCAL, MV_STATE, MV_BACKUP_ROOT,
MV_REMOTE, MV_REMOTE_PATH, MV_RCLONE.
EOF
}

need_rclone() {
  [ -x "$RCLONE" ] || fail "rclone не найден или не исполняемый: $RCLONE"
}

need_config() {
  need_rclone
  [ -f "$CONFIG" ] || fail "нет конфига: $CONFIG (сначала --setup)"
  local perms
  perms="$(stat -c '%a' "$CONFIG" 2>/dev/null || echo '?')"
  [ "$perms" = "600" ] || fail "права конфига $perms, ожидается 600"
}

remote_spec() { printf '%s:%s' "$REMOTE" "$REMOTE_PATH"; }

do_pull() {
  "$RCLONE" --config "$CONFIG" copy "$(remote_spec)" "$LOCAL" \
    "${RCLONE_OPTS[@]}" "${EXCLUDES[@]}" \
    --log-file "$STATE/rclone.log" --log-level INFO
}

do_push() {
  "$RCLONE" --config "$CONFIG" copy "$LOCAL" "$(remote_spec)" \
    "${RCLONE_OPTS[@]}" "${EXCLUDES[@]}" \
    --log-file "$STATE/rclone.log" --log-level INFO
}

write_status() {
  mkdir -p "$STATE"
  printf '%s %s files=%s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$1" \
    "$(find "$LOCAL" -type f 2>/dev/null | wc -l | tr -d ' ')" > "$STATE/last-run"
}

snapshot() {
  local label="$1"
  [ -d "$LOCAL" ] || return 0
  [ -n "$(ls -A "$LOCAL" 2>/dev/null)" ] || return 0
  mkdir -p "$BACKUPS"
  chmod 700 "$BACKUPS" 2>/dev/null || true
  local file="$BACKUPS/${label}-$(date -u +%Y%m%dT%H%M%SZ).tar.gz"
  tar -C "$LOCAL" -czf "$file" .
  chmod 600 "$file"
  log "бэкап: $file"
}

daily_snapshot() {
  mkdir -p "$BACKUPS"
  local file="$BACKUPS/daily-$(date -u +%F).tar.gz"
  if [ ! -f "$file" ] && [ -d "$LOCAL" ] && [ -n "$(ls -A "$LOCAL" 2>/dev/null)" ]; then
    tar -C "$LOCAL" -czf "$file" .
    chmod 600 "$file"
    log "дневной бэкап: $file"
  fi
  find "$BACKUPS" -maxdepth 1 -name 'daily-*.tar.gz' -mtime +14 -delete 2>/dev/null || true
}

cmd_setup() {
  local login=""
  while [ "$#" -gt 0 ]; do
    case "$1" in
      --login) login="${2:-}"; shift 2 ;;
      *) fail "неизвестный аргумент: $1" ;;
    esac
  done
  [ -n "$login" ] || fail "нужен --login <Яндекс-почта>"
  case "$login" in
    *[[:space:]]*|*'='*|*'['*|*']'*|*'#'*|*$'\n'*) fail "некорректный логин" ;;
  esac
  need_rclone

  umask 077
  local pass=""
  IFS= read -r pass || true
  pass="${pass%$'\r'}"
  [ -n "$pass" ] || fail "пароль приложения не передан через stdin"
  local obscured
  obscured="$(printf '%s' "$pass" | "$RCLONE" obscure - 2>/dev/null)" || fail "не удалось закодировать пароль"
  unset pass
  [ -n "$obscured" ] || fail "пустой результат rclone obscure"

  local conf_dir
  conf_dir="$(dirname "$CONFIG")"
  mkdir -p "$conf_dir"
  chmod 700 "$conf_dir" 2>/dev/null || true
  if [ -f "$CONFIG" ]; then
    mkdir -p "$BACKUPS"
    chmod 700 "$BACKUPS" 2>/dev/null || true
    snapshot "before-setup" || true
    cp -a "$CONFIG" "$BACKUPS/config-before-setup-$(date -u +%Y%m%dT%H%M%SZ).conf"
    chmod 600 "$BACKUPS"/config-before-setup-*.conf 2>/dev/null || true
  fi

  local tmp="${CONFIG}.tmp.$$"
  {
    printf '[%s]\n' "$REMOTE"
    printf 'type = webdav\n'
    printf 'url = https://webdav.yandex.ru\n'
    printf 'vendor = other\n'
    printf 'user = %s\n' "$login"
    printf 'pass = %s\n' "$obscured"
  } > "$tmp"
  chmod 600 "$tmp"
  mv "$tmp" "$CONFIG"
  unset obscured

  mkdir -p "$LOCAL" "$STATE"
  chmod 700 "$LOCAL" "$STATE"
  touch "$LOCAL/$MARKER"
  chmod 600 "$LOCAL/$MARKER"

  "$RCLONE" --config "$CONFIG" lsd "$(remote_spec)" --max-depth 1 >/dev/null \
    || fail "нет доступа к $(remote_spec): проверь логин, пароль приложения WebDAV и имя папки"
  log "конфиг записан: $CONFIG (600); доступ к $(remote_spec) подтверждён"

  do_pull
  write_status "setup-ok"
  log "первый pull выполнен: $LOCAL"
}

cmd_check() {
  need_config
  [ -d "$LOCAL" ] || fail "нет локальной папки: $LOCAL"
  "$RCLONE" --config "$CONFIG" lsd "$(remote_spec)" --max-depth 1 >/dev/null \
    || fail "нет доступа к $(remote_spec)"
  log "ok: доступ к $(remote_spec) есть; локально файлов: $(find "$LOCAL" -type f | wc -l | tr -d ' ')"
}

cmd_status() {
  local cfg_state="нет"
  if [ -f "$CONFIG" ]; then
    cfg_state="есть ($(stat -c '%a' "$CONFIG" 2>/dev/null || echo '?'), $(stat -c '%s' "$CONFIG" 2>/dev/null || echo '?') байт)"
  fi
  echo "memory-vault:"
  echo "  config: $CONFIG — $cfg_state"
  echo "  local:  $LOCAL ($(find "$LOCAL" -type f 2>/dev/null | wc -l | tr -d ' ') файлов)"
  echo "  remote: $(remote_spec)"
  echo "  last:   $(cat "$STATE/last-run" 2>/dev/null || echo 'нет')"
  if command -v systemctl >/dev/null 2>&1; then
    echo "  timer:  $(systemctl is-active memory-vault-sync.timer 2>/dev/null || echo 'не активен') / $(systemctl is-enabled memory-vault-sync.timer 2>/dev/null || echo 'не включён')"
  fi
}

cmd_sync() {
  need_config
  mkdir -p "$LOCAL" "$STATE"
  exec 9>"$STATE/lock"
  flock -n 9 || fail "синхронизация уже выполняется"
  daily_snapshot
  do_pull
  do_push
  write_status "sync-ok"
  log "синхронизировано (pull+push)"
}

cmd_pull() {
  need_config
  mkdir -p "$LOCAL" "$STATE"
  exec 9>"$STATE/lock"
  flock -n 9 || fail "синхронизация уже выполняется"
  snapshot "manual-pull"
  do_pull
  write_status "pull-ok"
  log "pull выполнен"
}

cmd_push() {
  need_config
  mkdir -p "$LOCAL" "$STATE"
  exec 9>"$STATE/lock"
  flock -n 9 || fail "синхронизация уже выполняется"
  snapshot "manual-push"
  do_push
  write_status "push-ok"
  log "push выполнен"
}

cmd_rollback() {
  local archive="${1:-}"
  [ -n "$archive" ] || fail "нужен путь к архиву бэкапа"
  [ -f "$archive" ] || fail "нет файла бэкапа: $archive"
  case "$LOCAL" in
    ""|"/"|"/srv"|"/srv/stratum"|"/srv/stratum/volume"|"/srv/stratum/volume/var")
      fail "отказ: подозрительный LOCAL=$LOCAL" ;;
  esac
  [ -f "$LOCAL/$MARKER" ] || fail "отказ: в $LOCAL нет маркера $MARKER (не похоже на зеркало памяти)"
  snapshot "before-rollback" || true
  rm -rf -- "$LOCAL"
  mkdir -p "$LOCAL"
  tar -xzf "$archive" -C "$LOCAL"
  chmod 700 "$LOCAL"
  write_status "rollback-ok"
  log "локальное зеркало восстановлено из $archive"
}

mode="${1:---help}"
shift 2>/dev/null || true
case "$mode" in
  --setup) cmd_setup "$@" ;;
  --check) cmd_check ;;
  --status) cmd_status ;;
  --sync) cmd_sync ;;
  --pull) cmd_pull ;;
  --push) cmd_push ;;
  --rollback) cmd_rollback "$@" ;;
  --help|-h) usage ;;
  *) fail "неизвестный режим: $mode (см. --help)" ;;
esac
