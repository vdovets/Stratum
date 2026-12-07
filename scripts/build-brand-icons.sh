#!/usr/bin/env bash
# Одна строка запуска для scripts/build-brand-icons.mjs: resvg ставится в /tmp,
# в репозиторий не попадает. Нужен node и сеть (npm) только в первый раз.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DEPS=/tmp/iconbuild

if [ ! -f "$DEPS/node_modules/@resvg/resvg-js/package.json" ]; then
  echo "== ставлю @resvg/resvg-js в $DEPS (в репозиторий не попадает)"
  mkdir -p "$DEPS"
  ( cd "$DEPS" && npm i --silent --no-audit --no-fund @resvg/resvg-js@2 )
fi

NODE_PATH="$DEPS/node_modules" node "$ROOT/scripts/build-brand-icons.mjs" "$@"
