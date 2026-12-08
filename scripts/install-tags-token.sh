#!/usr/bin/env bash
# Положить токен тегов туда, откуда его читает клиентский плагин «Теги».
#
# Зачем: мост tgbridge читает /run/secrets/tags-token из своего стека, а DSH —
# из /opt/stacks/dsh/secrets. Это один и тот же секрет в двух каталогах; копия
# нужна, чтобы окно тегов в вебе/PWA читало магазин через серверный прокси
# (Bearer в браузер не попадает). Пересоздавать контейнер dsh не нужно:
# каталог /run/secrets уже смонтирован.
#
# Использование:  bash scripts/install-tags-token.sh [--check]
#   без аргумента — копирует (только если у моста токен есть);
#   --check — ничего не меняет, пишет только «есть/нет».
#
# Значение токена не печатается и в вывод не попадает.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
HOST="${HOST:-agent@82.23.177.216}"
PORT="${PORT:-2222}"
GIT_COMMON="$(git -C "$ROOT" rev-parse --path-format=absolute --git-common-dir)"
MAIN_ROOT="$(dirname "$GIT_COMMON")"
KEY="${KEY:-$MAIN_ROOT/ops/ssh/id_ed25519_stratum}"
KNOWN="${KNOWN:-$MAIN_ROOT/ops/ssh/known_hosts}"
SRC="/opt/stacks/tgbridge/secrets/tags-token"
DST_DIR="/opt/stacks/dsh/secrets"
DST="$DST_DIR/tags-token"
CHECK=0

for arg in "$@"; do
  case "$arg" in
    --check) CHECK=1 ;;
    *) echo "неизвестный аргумент: $arg" >&2; exit 2 ;;
  esac
done

ssh_run() {
  ssh -p "$PORT" -i "$KEY" -o UserKnownHostsFile="$KNOWN" -o BatchMode=yes "$HOST" "$@"
}

if [ "$CHECK" = 1 ]; then
  # Каталог секретов DSH — 700 root, обычному пользователю его не прочитать: sudo.
  ssh_run "test -s '$SRC' && echo 'у моста: есть' || echo 'у моста: нет'; sudo test -s '$DST' && echo 'у dsh: есть' || echo 'у dsh: нет'"
  exit 0
fi

if ! ssh_run "test -s '$SRC'"; then
  echo "Стоп: у моста нет токена ($SRC). Сначала секрет tags-token в стеке tgbridge." >&2
  exit 1
fi

# Копия с правами 600 и владельцем root: читать может только контейнер dsh.
ssh_run "set -e; sudo install -d -m 700 '$DST_DIR'; sudo install -m 600 '$SRC' '$DST'; stat -c '%n %a %U' '$DST'"
echo "токен тегов скопирован для DSH ($DST, 600) — плагин «Теги» прочитает его при следующей загрузке"
echo "проверка без изменений: bash scripts/install-tags-token.sh --check"
