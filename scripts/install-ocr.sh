#!/usr/bin/env bash
# install-ocr.sh — OCR (tesseract + rus/eng) в контейнер dsh через хост.
# Использование: bash scripts/install-ocr.sh --check | --apply | --rollback
# Защита: бэкап dpkg в inbox/ocr-dpkg.before (не перезаписывается); откат
# выполняется только если tesseract не был установлен до операции.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
HOST="${HOST:-agent@82.23.177.216}"
PORT="${PORT:-2222}"
GIT_COMMON="$(git -C "$ROOT" rev-parse --path-format=absolute --git-common-dir)"
MAIN_ROOT="$(dirname "$GIT_COMMON")"
KEY="${KEY:-$MAIN_ROOT/ops/ssh/id_ed25519_stratum}"
KNOWN="${KNOWN:-$MAIN_ROOT/ops/ssh/known_hosts}"
BACKUP="/workspace/inbox/ocr-dpkg.before"

if [ -f "$ROOT/scripts/lib/script-switch.mjs" ] && command -v node >/dev/null 2>&1; then
  node "$ROOT/scripts/lib/script-switch.mjs" "script:install-ocr" || exit 2
fi
ssh_run() {
  ssh -p "$PORT" -i "$KEY" -o UserKnownHostsFile="$KNOWN" -o BatchMode=yes "$HOST" "$@"
}
remote() {
  # Скрипт идёт через stdin — никаких кавычек/инъекций в аргументах ssh.
  ssh_run 'sudo -n docker exec -i dsh sh -s' <<<"$1"
}

check() {
  remote 'tesseract --version >/dev/null && tesseract --list-langs 2>&1 | grep -qw rus && tesseract --list-langs 2>&1 | grep -qw eng'
}

rollback() {
  if ! remote 'dpkg -s tesseract-ocr >/dev/null 2>&1'; then
    echo "install-ocr: tesseract уже отсутствует"
    return 0
  fi
  if remote "test -s '$BACKUP' && grep -Eq '^tesseract-(ocr|ocr-rus|ocr-eng)[[:space:]]' '$BACKUP'"; then
    echo "install-ocr: в бэкапе tesseract уже был — слепой откат отменён" >&2
    exit 6
  fi
  remote 'DEBIAN_FRONTEND=noninteractive apt-get purge -y tesseract-ocr tesseract-ocr-rus tesseract-ocr-eng'
  echo "install-ocr: tesseract удалён"
}

apply() {
  if check 2>/dev/null; then
    echo "install-ocr: tesseract уже установлен — бэкап не трогаю"
    return 0
  fi
  if ! remote "test -s '$BACKUP'"; then
    remote "mkdir -p /workspace/inbox && dpkg --get-selections > '$BACKUP' && cp /var/lib/dpkg/status /workspace/inbox/ocr-dpkg-status.before"
    echo "install-ocr: бэкап dpkg сохранён в inbox/ocr-dpkg.before"
  else
    echo "install-ocr: бэкап dpkg уже есть — сохраняю исходный"
  fi
  if ! remote 'DEBIAN_FRONTEND=noninteractive apt-get update -qq && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends tesseract-ocr tesseract-ocr-rus'; then
    echo "install-ocr: установка не удалась — откат" >&2
    rollback || true
    exit 3
  fi
  if ! check; then
    echo "install-ocr: проверка не прошла — откат" >&2
    rollback || true
    exit 5
  fi
  echo "install-ocr: tesseract и rus/eng готовы"
}

case "${1:-}" in
  --check)
    if check; then
      echo "ocr: tesseract rus+eng на месте"
    else
      echo "ocr: tesseract rus+eng НЕ найден" >&2
      exit 1
    fi
    ;;
  --apply)
    apply
    ;;
  --rollback)
    rollback
    ;;
  *)
    echo "использование: bash scripts/install-ocr.sh --check | --apply | --rollback" >&2
    exit 2
    ;;
esac
