#!/usr/bin/env bash
# Синхронизация глобальных правил (docs/agents-global.md → глобальный AGENTS.md).
# Использование (на хосте stratum, root):
#   cd /srv/stratum/volume && bash scripts/agents-global-sync.sh --check
#   cd /srv/stratum/volume && bash scripts/agents-global-sync.sh --apply
#   bash scripts/agents-global-sync.sh --rollback <бэкап>
set -euo pipefail

fail() { echo "agents-global: $*" >&2; exit 1; }

if [ -z "${AGENTS_GLOBAL_SOURCE:-}" ] || [ -z "${AGENTS_GLOBAL_PATH:-}" ] || [ -z "${AGENTS_GLOBAL_BACKUP_DIR:-}" ]; then
  ROOT="${AGENTS_GLOBAL_ROOT:-}"
  if [ -z "$ROOT" ]; then
    ROOT="$(git rev-parse --show-toplevel 2>/dev/null || true)"
  fi
  if [ -z "$ROOT" ] && [ -f /srv/stratum/volume/docs/agents-global.md ]; then
    ROOT="/srv/stratum/volume"
  fi
  [ -n "$ROOT" ] || fail "не найден корень репозитория (задайте AGENTS_GLOBAL_ROOT или запускайте из /srv/stratum/volume)"
fi
SOURCE="${AGENTS_GLOBAL_SOURCE:-$ROOT/docs/agents-global.md}"
TARGET="${AGENTS_GLOBAL_PATH:-/opt/stacks/dsh/home/AGENTS.md}"
BACKUP_ROOT="${AGENTS_GLOBAL_BACKUP_DIR:-$ROOT/inbox/backups/agents-global}"

check_source() {
  [ -s "$SOURCE" ] || fail "пустой источник: $SOURCE"
  for marker in goal-plan-standard owner-token-rule second-opinion-rule expert-gate-rule; do
    grep -q "<!-- ${marker}:start -->" "$SOURCE" || fail "в источнике нет обязательного блока ${marker}"
  done
}

mode="${1:---check}"
case "$mode" in
  --check)
    check_source
    [ -f "$TARGET" ] || fail "нет цели: $TARGET"
    if cmp -s "$SOURCE" "$TARGET"; then
      echo "agents-global: синхронизировано"
      exit 0
    fi
    echo "agents-global: отличается (нужен --apply)" >&2
    exit 1
    ;;
  --apply)
    check_source
    [ -f "$TARGET" ] || fail "нет цели: $TARGET (установка с нуля запрещена)"
    target_mode="$(stat -c '%a' "$TARGET")"
    mkdir -p "$BACKUP_ROOT"
    ts="$(date -u +%Y%m%dT%H%M%SZ)"
    backup_dir="$(mktemp -d "$BACKUP_ROOT/${ts}-XXXXXX")"
    backup="$backup_dir/AGENTS.md"
    cp -a "$TARGET" "$backup"
    cmp -s "$TARGET" "$backup" || fail "бэкап не совпал с целью — отказ до изменений"
    tmp="$TARGET.tmp.$$"
    cp "$SOURCE" "$tmp"
    chmod "$target_mode" "$tmp"
    mv "$tmp" "$TARGET"
    if ! cmp -s "$SOURCE" "$TARGET"; then
      cp -a "$backup" "$TARGET"
      fail "проверка после установки не прошла — восстановлен бэкап $backup"
    fi
    echo "agents-global: применено; бэкап: $backup"
    ;;
  --rollback)
    backup="${2:-}"
    [ -n "$backup" ] || fail "нужен путь к бэкапу: --rollback <бэкап>"
    [ -f "$backup" ] || fail "нет бэкапа: $backup"
    [ -d "$(dirname "$TARGET")" ] || fail "нет каталога цели: $(dirname "$TARGET")"
    tmp="$TARGET.tmp.$$"
    cp -a "$backup" "$tmp"
    mv "$tmp" "$TARGET"
    cmp -s "$backup" "$TARGET" || fail "откат не подтверждён: $backup"
    echo "agents-global: откат выполнен из $backup"
    ;;
  *)
    fail "режим: --check | --apply | --rollback <бэкап>"
    ;;
esac
