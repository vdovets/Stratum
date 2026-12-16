#!/usr/bin/env bash
# install-ocr.sh — OCR (tesseract + rus/eng) в контейнер dsh через хост.
# Использование: bash scripts/install-ocr.sh --check | --apply | --rollback
# Защита: бэкап dpkg в inbox/ocr-dpkg.before; при сбое --apply — откат.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
HOST="${HOST:-agent@82.23.177.216}"
PORT="${PORT:-2222}"
GIT_COMMON="$(git -C "$ROOT" rev-parse --path-format=absolute --git-common-dir)"
MAIN_ROOT="$(dirname "$GIT_COMMON")"
KEY="${KEY:-$MAIN_ROOT/ops/ssh/id_ed25519_stratum}"
KNOWN="${KNOWN:-$MAIN_ROOT/ops/ssh/known_hosts}"

ssh_run() {
  ssh -p "$PORT" -i "$KEY" -o UserKnownHostsFile="$KNOWN" -o BatchMode=yes "$HOST" "$@"
}
remote() {
  ssh_run "sudo -n docker exec dsh sh -c '$1'"
}

check() {
  remote 'tesseract --version >/dev/null && tesseract --list-langs 2>&1 | grep -qw rus && tesseract --list-langs 2>&1 | grep -qw eng'
}

rollback() {
  remote 'DEBIAN_FRONTEND=noninteractive apt-get purge -y tesseract-ocr tesseract-ocr-rus tesseract-ocr-eng'
  echo "install-ocr: tesseract удалён"
}

apply() {
  remote 'mkdir -p /workspace/inbox && dpkg --get-selections > /workspace/inbox/ocr-dpkg.before && cp /var/lib/dpkg/status /workspace/inbox/ocr-dpkg-status.before'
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
    check && echo "ocr: tesseract rus+eng на месте"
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
