#!/usr/bin/env bash
# Включить хук секретов в этом клоне/контейнере.
# Зачем: core.hooksPath живёт в .git/config, а не в репозитории; на новом
# клоне его нет, и check-secrets перед коммитом молча не запускается.
set -euo pipefail

ROOT="$(git rev-parse --show-toplevel)"
git -C "$ROOT" config core.hooksPath scripts/git-hooks
chmod +x "$ROOT/scripts/git-hooks/pre-commit"

echo "core.hooksPath = $(git -C "$ROOT" config --get core.hooksPath)"
echo "проверка: bash scripts/check-secrets.sh"
