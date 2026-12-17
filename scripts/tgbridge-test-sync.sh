#!/usr/bin/env bash
# Всегда держим tgbridge-test на origin/main. Это правило L4: не использовать
# --no-app и не проверять старый стенд. Скрипт — только синхронизация кода/стека;
# деплой делает существующий deploy-tgbridge-test.sh (бэкапы app/env, restart).
#
# Использование:
#   bash scripts/tgbridge-test-sync.sh --check   # сравнить версии, ничего не менять
#   bash scripts/tgbridge-test-sync.sh --apply   # собрать origin/main во временном worktree и выкатить
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
GIT_COMMON="$(git -C "$ROOT" rev-parse --path-format=absolute --git-common-dir)"
MAIN_ROOT="$(dirname "$GIT_COMMON")"
KEY="${KEY:-$MAIN_ROOT/ops/ssh/id_ed25519_stratum}"
KNOWN="${KNOWN:-$MAIN_ROOT/ops/ssh/known_hosts}"
HOST="${HOST:-agent@82.23.177.216}"
PORT="${PORT:-2222}"
APPLY=0
for arg in "$@"; do
  case "$arg" in
    --check) APPLY=0 ;;
    --apply) APPLY=1 ;;
    --no-app) echo "нельзя: тестовый стенд всегда синхронизируется с origin/main, --no-app запрещён" >&2; exit 2 ;;
    *) echo "неизвестный аргумент: $arg" >&2; exit 2 ;;
  esac
done

[ -f "$KEY" ] || { echo "нет SSH-ключа: $KEY" >&2; exit 1; }
ssh_run() {
  ssh -p "$PORT" -i "$KEY" -o UserKnownHostsFile="$KNOWN" -o BatchMode=yes "$HOST" "$@"
}
git -C "$ROOT" fetch origin --quiet
MAIN_SHA="$(git -C "$ROOT" rev-parse origin/main)"
WANT="$(git -C "$ROOT" show origin/main:projects/tgbridge/package.json | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>console.log(JSON.parse(s).version))')"
CUR="$(ssh_run "sudo docker exec tgbridge-test node -e \"fetch('http://127.0.0.1:8098/health').then(r=>r.json()).then(j=>console.log(j.version))\" 2>/dev/null" | tail -1)"
echo "origin/main: tgbridge $WANT ($MAIN_SHA); tgbridge-test: $CUR"
if [ "$APPLY" = 0 ]; then
  [ "$CUR" = "$WANT" ] && { echo "стенд синхронизирован"; exit 0; }
  echo "стенд отстаёт от origin/main — нужно: bash scripts/tgbridge-test-sync.sh --apply" >&2
  exit 1
fi
if [ "$CUR" = "$WANT" ]; then echo "стенд уже на $WANT — деплой не нужен"; exit 0; fi

WT="$ROOT/.worktrees/tgbridge-test-sync-$$"
cleanup() { git -C "$ROOT" worktree remove --force "$WT" >/dev/null 2>&1 || true; }
trap cleanup EXIT
git -C "$ROOT" worktree add --detach "$WT" "$MAIN_SHA" >/dev/null
( cd "$WT" && bash scripts/deploy-tgbridge-test.sh --apply )
AFTER="$(ssh_run "sudo docker exec tgbridge-test node -e \"fetch('http://127.0.0.1:8098/health').then(r=>r.json()).then(j=>console.log(j.version))\" 2>/dev/null" | tail -1)"
[ "$AFTER" = "$WANT" ] || { echo "ОШИБКА: после синхронизации /health=$AFTER, ожидалось $WANT" >&2; exit 1; }
echo "готово: tgbridge-test на $AFTER"
