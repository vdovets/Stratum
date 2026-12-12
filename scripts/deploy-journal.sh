#!/usr/bin/env bash
# deploy-journal — одна строка в реестр выкладок на хосте.
#
# Пишут только деплой-скрипты, руками не правят. Журнал живёт вне git
# (/opt/stacks/journal/deploys.jsonl), потому что это данные прогонов, а не решение:
# строки копятся с каждой выкладкой, каталог закрыт (0750), файл ротируется по размеру.
#
# Использование (вызывают scripts/deploy-*.sh):
#   deploy-journal.sh <target> <commit> <version> <files> <backup> <result> [session]
#
# Переменные как у деплой-скриптов: HOST, PORT, KEY, KNOWN. JOURNAL_DIR — только
# для проверки самого скрипта (по умолчанию /opt/stacks/journal).
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
GIT_COMMON="$(git -C "$ROOT" rev-parse --path-format=absolute --git-common-dir 2>/dev/null || true)"
MAIN_ROOT="$(dirname "${GIT_COMMON:-$ROOT/.git}")"
HOST="${HOST:-agent@82.23.177.216}"
PORT="${PORT:-2222}"
KEY="${KEY:-$MAIN_ROOT/ops/ssh/id_ed25519_stratum}"
KNOWN="${KNOWN:-$MAIN_ROOT/ops/ssh/known_hosts}"
JOURNAL_DIR="${JOURNAL_DIR:-/opt/stacks/journal}"

TARGET="${1:?target: portal|spiral-site|tgbridge}"
COMMIT="${2:?commit}"
VERSION="${3:?version}"
FILES="${4:?files}"
BACKUP="${5:-}"
RESULT="${6:?result: ok|failed}"
SESSION="${7:-${DSH_SESSION_ID:-manual}}"

case "$TARGET" in
  portal|spiral-site|tgbridge) ;;
  *) echo "deploy-journal: неизвестный target «$TARGET»" >&2; exit 2 ;;
esac
case "$RESULT" in
  ok|failed) ;;
  *) echo "deploy-journal: result должен быть ok или failed" >&2; exit 2 ;;
esac
case "$FILES" in
  ''|*[!0-9]*) echo "deploy-journal: files — целое число" >&2; exit 2 ;;
esac

# JSON собирает node: экранирование в bash для путей и сессий — источник ошибок.
ENTRY="$(TARGET="$TARGET" COMMIT="$COMMIT" VERSION="$VERSION" FILES="$FILES" \
  BACKUP="$BACKUP" RESULT="$RESULT" SESSION="$SESSION" TS="$(date -u +%FT%TZ)" \
  node -e 'process.stdout.write(JSON.stringify({
    ts: process.env.TS, target: process.env.TARGET, commit: process.env.COMMIT,
    version: process.env.VERSION, files: Number(process.env.FILES),
    backup: process.env.BACKUP || null, result: process.env.RESULT,
    session: process.env.SESSION,
  }))')"

TMP="$(mktemp /tmp/deploy-journal.XXXXXX)"
trap 'rm -f "$TMP"' EXIT
printf '%s' "$ENTRY" > "$TMP"

# Каталог — 0750, файл — 0640 (данные прогона, не секрет, но и не публичный).
# flock держит и ротацию, и дописывание: две одновременные выкладки не порвут строку.
ssh -p "$PORT" -i "$KEY" -o UserKnownHostsFile="$KNOWN" -o BatchMode=yes "$HOST" \
  "sudo mkdir -p '$JOURNAL_DIR' && sudo chmod 0750 '$JOURNAL_DIR' && sudo chgrp agent '$JOURNAL_DIR' && \
   sudo flock -x '$JOURNAL_DIR/.lock' sh -c '\
     f=\"$JOURNAL_DIR/deploys.jsonl\"; \
     if [ -f \"\$f\" ] && [ \"\$(stat -c%s \"\$f\")\" -gt 1048576 ]; then mv -f \"\$f\" \"\$f.1\"; fi; \
     cat >> \"\$f\"; printf \"\\n\" >> \"\$f\"; \
     chmod 0640 \"\$f\"; chgrp agent \"\$f\"'" < "$TMP"

echo "журнал: $JOURNAL_DIR/deploys.jsonl ← $TARGET $VERSION $RESULT"
