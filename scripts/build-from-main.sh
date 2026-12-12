#!/usr/bin/env bash
# build-from-main — дерево сборки из origin/main в /tmp/build-XXXXXX.
#
# Деплой не читает рабочее дерево: иначе в прод уходит неревьюенный снимок
# (случай 13.12: страница «Задачи» получила чужой незакоммиченный файл).
# Печатает две строки: путь сборки и полный коммит.
set -euo pipefail

ROOT="${1:-$(cd "$(dirname "$0")/.." && pwd)}"
git -C "$ROOT" fetch origin --quiet
COMMIT="$(git -C "$ROOT" rev-parse --verify origin/main)"
BUILD="$(mktemp -d /tmp/build-XXXXXX)"
git -C "$ROOT" archive "$COMMIT" | tar -x -C "$BUILD"
printf '%s\n%s\n' "$BUILD" "$COMMIT"
