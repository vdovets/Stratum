#!/usr/bin/env bash
# mirror-public — собрать публичное дерево из явного списка файлов и (по флагу) опубликовать.
#
#   scripts/mirror-public.sh --out /tmp/public    # только собрать
#   scripts/mirror-public.sh --push               # собрать и отправить в публичный репозиторий
#
# Токен берётся только из PUBLIC_MIRROR_TOKEN и никогда не печатается. Список
# разрешённых файлов — docs/public/mirror.md; всё остальное в зеркало не идёт.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PUBLIC_REPO="${PUBLIC_REPO:-https://github.com/vdovets/spiral_stratum.git}"
OUT=""
PUSH=0

while [ $# -gt 0 ]; do
  case "$1" in
    --out) OUT="${2:?--out требует каталог}"; shift 2 ;;
    --push) PUSH=1; shift ;;
    -h|--help) sed -n '2,10p' "$0"; exit 0 ;;
    *) echo "mirror-public: неизвестный аргумент $1" >&2; exit 2 ;;
  esac
done

build() {
  local dest="$1"
  rm -rf "$dest"
  mkdir -p "$dest/docs"
  cp "$ROOT/docs/public/README.md" "$dest/README.md"
  cp "$ROOT/docs/public/LICENSE" "$dest/LICENSE"
  cp "$ROOT/docs/public/charter.md" "$ROOT/docs/public/protocol.md" \
     "$ROOT/docs/public/skills.md" "$ROOT/docs/public/versions.md" \
     "$ROOT/docs/public/versions.en.md" "$dest/docs/"
  # Страж публикации: адрес или внутренний путь в зеркале — ошибка сборки, а не «поправим потом».
  if grep -rInE '(/opt/|[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3})' "$dest" >/dev/null; then
    echo "mirror-public: в зеркале найден адрес или внутренний путь — публикация остановлена" >&2
    grep -rInE '(/opt/|[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3})' "$dest" >&2 || true
    exit 3
  fi
  echo "зеркало собрано: $dest ($(find "$dest" -type f | wc -l) файлов)"
}

if [ "$PUSH" = 0 ]; then
  OUT="${OUT:-/tmp/public-mirror}"
  build "$OUT"
  exit 0
fi

TOKEN="${PUBLIC_MIRROR_TOKEN:-}"
if [ -z "$TOKEN" ]; then
  echo "mirror-public: PUBLIC_MIRROR_TOKEN не задан — публикация не выполнена" >&2
  exit 4
fi

TMP="$(mktemp -d /tmp/mirror-public.XXXXXX)"
trap 'rm -rf "$TMP"' EXIT
git clone --quiet --depth 1 "https://x-access-token:${TOKEN}@github.com/vdovets/spiral_stratum.git" "$TMP/repo" 2>/dev/null \
  || { mkdir -p "$TMP/repo" && git -C "$TMP/repo" init --quiet; }
find "$TMP/repo" -mindepth 1 -maxdepth 1 ! -name .git -exec rm -rf {} +
build "$TMP/repo"
git -C "$TMP/repo" config user.name "stratum-agent"
git -C "$TMP/repo" config user.email "agent@stratum.is"
git -C "$TMP/repo" add -A
if git -C "$TMP/repo" diff --cached --quiet; then
  echo "зеркало без изменений"
else
  git -C "$TMP/repo" commit --quiet -m "docs: sync public mirror"
  git -C "$TMP/repo" push --quiet origin HEAD:main
  echo "зеркало обновлено: $PUBLIC_REPO"
fi
# Теги релизов: веха — тег, таблица versions.md — её расшифровка.
for tag in $(git -C "$ROOT" tag -l 'v*'); do
  if ! git -C "$TMP/repo" ls-remote --tags origin "refs/tags/$tag" | grep -q "$tag"; then
    git -C "$ROOT" push --quiet "https://x-access-token:${TOKEN}@github.com/vdovets/spiral_stratum.git" "refs/tags/$tag" \
      || echo "тег $tag не отправлен (возможно, уже есть)" >&2
  fi
done
