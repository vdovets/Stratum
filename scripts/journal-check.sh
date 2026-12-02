#!/usr/bin/env bash
# Обёртка для проверки журнала. Аргументы: --quick
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
exec node "$ROOT/scripts/journal-check.mjs" "$@"
