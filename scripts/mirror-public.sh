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
  # В режиме --push dest — уже клонированный репозиторий: удалять его целиком
  # нельзя, иначе пропадает .git и git config падает с exit 128 (так и было).
  if [ -d "$dest/.git" ]; then
    find "$dest" -mindepth 1 -maxdepth 1 ! -name .git -exec rm -rf {} +
  else
    rm -rf "$dest"
  fi
  mkdir -p "$dest/docs" "$dest/assets"
  cp "$ROOT/docs/public/README.md" "$dest/README.md"
  cp "$ROOT/docs/public/LICENSE" "$dest/LICENSE"
  cp "$ROOT/docs/public/charter.md" "$ROOT/docs/public/protocol.md" \
     "$ROOT/docs/public/skills.md" "$ROOT/docs/public/versions.md" \
     "$ROOT/docs/public/versions.en.md" "$dest/docs/"
  cp "$ROOT/docs/public/assets/logo.svg" "$ROOT/docs/public/assets/social-preview.png" "$dest/assets/"
  # Страж публикации: адрес или внутренний путь в зеркале — ошибка сборки, а не «поправим потом».
  if grep -rInE '(/opt/|[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3})' "$dest" >/dev/null; then
    echo "mirror-public: в зеркале найден адрес или внутренний путь — публикация остановлена" >&2
    grep -rInE '(/opt/|[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3})' "$dest" >&2 || true
    exit 3
  fi
  echo "зеркало собрано: $dest ($(find "$dest" -path "$dest/.git" -prune -o -type f -print | wc -l) файлов)"
}

if [ "$PUSH" = 0 ]; then
  OUT="${OUT:-/tmp/public-mirror}"
  build "$OUT"
  exit 0
fi

TOKEN="$(printf '%s' "${PUBLIC_MIRROR_TOKEN:-}" | tr -d '\r\n')"
if [ -z "$TOKEN" ]; then
  echo "mirror-public: PUBLIC_MIRROR_TOKEN не задан — публикация не выполнена" >&2
  exit 4
fi

TMP="$(mktemp -d /tmp/mirror-public.XXXXXX)"
trap 'rm -rf "$TMP"' EXIT
GIT_TERMINAL_PROMPT=0
# Клон без токена в выводе ошибок: URL с токеном попадает в stderr git, поэтому
# stderr сохраняется и маскируется. Если клон не удался — падаем сразу, а не
# создаём пустой репозиторий без origin (тогда ошибка была бы «exit 128» без причины).
if ! git clone --quiet --depth 1 "https://x-access-token:${TOKEN}@github.com/vdovets/spiral_stratum.git" "$TMP/repo" 2>"$TMP/clone.err"; then
  sed "s|${TOKEN}|***|g" "$TMP/clone.err" >&2 || true
  echo "mirror-public: клон не удался. Проверьте: токен выдан на vdovets/spiral_stratum, Contents = Read and write, в секрете нет перевода строки." >&2
  exit 5
fi
find "$TMP/repo" -mindepth 1 -maxdepth 1 ! -name .git -exec rm -rf {} +
build "$TMP/repo"
git -C "$TMP/repo" config user.name "stratum-agent"
git -C "$TMP/repo" config user.email "agent@stratum.is"
git -C "$TMP/repo" add -A
if git -C "$TMP/repo" diff --cached --quiet; then
  echo "зеркало без изменений"
else
  git -C "$TMP/repo" commit --quiet -m "docs: sync public mirror"
  if ! git -C "$TMP/repo" push origin HEAD:main 2>"$TMP/push.err"; then
    sed "s|${TOKEN}|***|g" "$TMP/push.err" >&2 || true
    echo "mirror-public: push отклонён." >&2
    exit 6
  fi
  echo "зеркало обновлено: $PUBLIC_REPO"
fi
# Тег релиза ставится на коммит зеркала — из приватного репозитория тег не переносится:
# он указывает на коммит и тянет всю историю (AGENTS.md, sessions, infra).
VER="$(sed -n 's/^| [0-9-]\{10\} | \*\*[^0-9]*\([0-9][0-9]*\.[0-9][0-9]*\.[0-9][0-9]*\).*/\1/p' "$ROOT/docs/public/versions.md" | head -1)"
if [ -n "$VER" ]; then
  if git -C "$TMP/repo" ls-remote --tags origin "refs/tags/v$VER" | grep -q "refs/tags/v$VER$"; then
    echo "тег v$VER уже есть в зеркале"
  else
    git -C "$TMP/repo" tag -a "v$VER" -m "Release v$VER (public mirror)"
    if ! git -C "$TMP/repo" push origin "refs/tags/v$VER" 2>"$TMP/tag.err"; then
      sed "s|${TOKEN}|***|g" "$TMP/tag.err" >&2 || true
      echo "mirror-public: тег v$VER не отправлен." >&2
    else
      echo "тег v$VER поставлен на коммит зеркала"
    fi
  fi
fi

# GitHub Release для тега: тег — веха, Release — её описание. Проверяем по тегу,
# повторный вызов не ошибка; токен идёт в заголовке, не в URL. После релиза текущей
# версии добираем все теги зеркала — так исторические разрывы (v1.24.0) закрываются
# сами, без ручной работы.
API="https://api.github.com/repos/vdovets/spiral_stratum"
ensure_release() {
  tag="$1"
  code="$(curl -sS -o /dev/null -w '%{http_code}' -H "Authorization: Bearer $TOKEN" \
    -H 'Accept: application/vnd.github+json' "$API/releases/tags/$tag" || echo 000)"
  if [ "$code" = 200 ]; then
    echo "релиз $tag уже есть"
    return
  fi
  RELEASE_JSON="$(TAG="$tag" node -e 'process.stdout.write(JSON.stringify({tag_name: process.env.TAG, name: process.env.TAG, body: "Публичное зеркало Spiral Stratum.\n\nИстория версий: https://spiral.stratum.is/history.html\nРелизы: https://github.com/vdovets/spiral_stratum/releases", draft: false, prerelease: false}))')"
  code="$(curl -sS -o "$TMP/release.json" -w '%{http_code}' -X POST \
    -H "Authorization: Bearer $TOKEN" -H 'Accept: application/vnd.github+json' \
    --data "$RELEASE_JSON" "$API/releases" || echo 000)"
  if [ "$code" = 201 ]; then
    echo "релиз $tag создан"
  elif [ "$code" = 422 ] && grep -q 'already_exists' "$TMP/release.json"; then
    echo "релиз $tag уже есть"
  else
    sed "s|${TOKEN}|***|g" "$TMP/release.json" >&2 || true
    echo "mirror-public: релиз $tag не создан (HTTP $code)" >&2
  fi
}

if [ -n "$VER" ]; then
  ensure_release "v$VER"
fi
# Все теги зеркала, включая те, что появились до автоматизации: только vX.Y.Z.
while read -r tag; do
  [ -n "$tag" ] || continue
  [ "$tag" = "v$VER" ] && continue
  ensure_release "$tag"
done < <(git -C "$TMP/repo" ls-remote --tags origin \
  | sed -n 's#.*refs/tags/\(v[0-9][0-9]*\.[0-9][0-9]*\.[0-9][0-9]*\)$#\1#p' | sort -u)
