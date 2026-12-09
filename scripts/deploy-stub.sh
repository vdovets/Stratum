#!/usr/bin/env bash
# Выкладка заглушек доменов: docs/portal/stub.html + бренд-набор (иконки, манифест).
#
# Использование:  scripts/deploy-stub.sh [--dry-run]
# Нужен SSH-ключ агента (ops/ssh/id_ed25519_stratum) — тот же, что у deploy-tgbridge.sh.
#
# Заглушка одна на три домена (stratum.is, stratumuniverse.com, stratumworld.com):
# стек `stub` (nginx:1.27-alpine) отдаёт /opt/stacks/stub/html. Скрипт кладёт
# index.html = docs/portal/stub.html и /icons из infra/pwa/assets, делает бэкап
# прежнего каталога и не трогает сам стек (перезапуск не нужен — статика).
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
HOST="${HOST:-agent@82.23.177.216}"
PORT="${PORT:-2222}"
# В worktree нет ops/ssh (ключи не версионируются) — берём их из основного дерева.
GIT_COMMON="$(git -C "$ROOT" rev-parse --path-format=absolute --git-common-dir)"
MAIN_ROOT="$(dirname "$GIT_COMMON")"
KEY="${KEY:-$MAIN_ROOT/ops/ssh/id_ed25519_stratum}"
KNOWN="${KNOWN:-$MAIN_ROOT/ops/ssh/known_hosts}"
STAMP="$(date +%Y%m%d-%H%M%S)"
ICONS="$ROOT/infra/pwa/assets"
DRY=0
for arg in "$@"; do
  case "$arg" in
    --dry-run) DRY=1 ;;
    *) echo "неизвестный аргумент: $arg" >&2; exit 2 ;;
  esac
done

ssh_run() {
  ssh -p "$PORT" -i "$KEY" -o UserKnownHostsFile="$KNOWN" -o BatchMode=yes "$HOST" "$@"
}

# Путь на хосте: /workspace в контейнере смонтирован как /srv/stratum/volume.
HOST_ROOT="${ROOT/#\/workspace//srv/stratum/volume}"

for f in docs/portal/stub.html infra/pwa/assets/favicon.svg infra/pwa/assets/manifest.stub.json; do
  [ -f "$ROOT/$f" ] || { echo "нет файла: $f" >&2; exit 1; }
done

# Набор для заглушки: то же, что у портала, плюс обложка для карточки ссылки.
FILES=(favicon.svg favicon.ico favicon-16.png favicon-32.png favicon-48.png
       apple-touch-icon.png icon-192.png icon-512.png icon-maskable-512.png icon-monochrome-512.png
       mask-icon.svg og-image.png telegram-avatar-512.png github-avatar-512.png
       github-social-preview-1280x640.png portainer-logo.png "portainer-logo@2x.png"
       # 09.12: знак агента (ракета) и обложки профиля Plane — 1600×400 под широкую полосу.
       telegram-avatar-agent-512.png cover-owner-1280x640.png cover-agent-1280x640.png
       cover-plane-owner-1600x400.png cover-plane-agent-1600x400.png)
for f in "${FILES[@]}"; do
  [ -f "$ICONS/$f" ] || { echo "нет иконки: infra/pwa/assets/$f" >&2; exit 1; }
done

echo "== заглушка: $HOST:/opt/stacks/stub/html (бэкап html.bak-$STAMP)"
if [ "$DRY" = 1 ]; then
  echo "   --dry-run: ничего не менять. Файлы: index.html + icons/{${FILES[*]},site.json}"
  exit 0
fi

ssh_run "sudo cp -a /opt/stacks/stub/html /opt/stacks/stub/html.bak-$STAMP && \
  sudo cp -a '$HOST_ROOT/docs/portal/stub.html' /opt/stacks/stub/html/index.html && \
  sudo mkdir -p /opt/stacks/stub/html/icons && \
  cd '$HOST_ROOT/infra/pwa/assets' && \
  sudo install -m 644 ${FILES[*]} /opt/stacks/stub/html/icons/ && \
  sudo install -m 644 manifest.stub.json /opt/stacks/stub/html/icons/site.json && \
  ls -dt /opt/stacks/stub/html.bak-* | tail -n +4 | xargs -r sudo rm -rf && \
  echo -n '   файлов в icons: ' && ls /opt/stacks/stub/html/icons | wc -l"

echo "== проверка"
for url in https://stratum.is/ https://stratum.is/icons/favicon.svg https://stratum.is/icons/site.json; do
  printf '   %s → %s\n' "$url" "$(curl -s -o /dev/null -w '%{http_code}' "$url")"
done
echo "   откат: sudo rm -rf /opt/stacks/stub/html && sudo cp -a /opt/stacks/stub/html.bak-$STAMP /opt/stacks/stub/html"
