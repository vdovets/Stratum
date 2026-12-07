#!/usr/bin/env bash
# Деплой моста Telegram: projects/tgbridge → /opt/stacks/tgbridge/app
#
# Использование:  scripts/deploy-tgbridge.sh [--skip-smoke] [--no-restart] [--no-portal] [--portal-only]
# Нужен SSH-ключ агента (ops/ssh/id_ed25519_stratum) и токен Portainer в /run/secrets.
#
# Схема: проверка → smoke API → сборка каталога на сервере → бэкап → подмена →
# рестарт → страница кода на портале. Откат — из app.bak-<штамп> (см. README проекта).
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
HOST="${HOST:-agent@82.23.177.216}"
PORT="${PORT:-2222}"
# В worktree нет ops/ssh (ключи не версионируются) — берём их из основного дерева.
GIT_COMMON="$(git -C "$ROOT" rev-parse --path-format=absolute --git-common-dir)"
MAIN_ROOT="$(dirname "$GIT_COMMON")"
KEY="${KEY:-$MAIN_ROOT/ops/ssh/id_ed25519_stratum}"
KNOWN="${KNOWN:-$MAIN_ROOT/ops/ssh/known_hosts}"
SRC="$ROOT/projects/tgbridge"
DST="/opt/stacks/tgbridge/app"
STAGE="/opt/stacks/tgbridge/app.new"
STAMP="$(date +%Y%m%d-%H%M%S)"
SKIP_SMOKE=0
NO_RESTART=0
NO_PORTAL=0
PORTAL_ONLY=0
ALLOW_DIRTY=0
for arg in "$@"; do
  case "$arg" in
    --skip-smoke) SKIP_SMOKE=1 ;;
    --no-restart) NO_RESTART=1 ;;
    --no-portal) NO_PORTAL=1 ;;
    --portal-only) PORTAL_ONLY=1; NO_RESTART=1; SKIP_SMOKE=1 ;;
    --allow-dirty) ALLOW_DIRTY=1 ;;
    *) echo "неизвестный аргумент: $arg" >&2; exit 2 ;;
  esac
done

ssh_run() {
  ssh -p "$PORT" -i "$KEY" -o UserKnownHostsFile="$KNOWN" -o BatchMode=yes "$HOST" "$@"
}

if [ "$PORTAL_ONLY" = 0 ]; then
  echo "== проверка кода (версия $(node -e "process.stdout.write(require('$SRC/package.json').version)" 2>/dev/null || echo '?'), ветка $(git -C "$ROOT" rev-parse --abbrev-ref HEAD 2>/dev/null || echo '?'))"
  if [ -n "$(git -C "$ROOT" status --porcelain 2>/dev/null)" ]; then
    # Правило 2026-12-05: деплой из грязного дерева не воспроизводим — останавливаемся.
    if [ "$ALLOW_DIRTY" = 1 ]; then
      echo "ВНИМАНИЕ: в дереве есть незакоммиченные изменения (--allow-dirty)." >&2
    else
      echo "Деплой остановлен: в дереве есть незакоммиченные изменения." >&2
      echo "Закоммитьте их (ветка + PR) или повторите с --allow-dirty, если это осознанно." >&2
      git -C "$ROOT" status --porcelain >&2
      exit 3
    fi
  fi
  node "$SRC/tools/check.js"
  node --test "$SRC"/test/*.test.js >/dev/null

  if [ "$SKIP_SMOKE" = 0 ]; then
    echo "== smoke-тест API dsh web"
    if ! node "$ROOT/scripts/api-smoke.mjs" --quick --timeout 30; then
      echo "API не прошёл smoke-тест — деплой остановлен (--skip-smoke, чтобы пропустить)" >&2
      exit 1
    fi
  fi

  echo "== сборка $SRC → $HOST:$STAGE"
  ssh_run "sudo rm -rf '$STAGE' && sudo mkdir -p '$STAGE'"
  tar -C "$SRC" -cz bridge.js src package.json \
    | ssh -p "$PORT" -i "$KEY" -o UserKnownHostsFile="$KNOWN" -o BatchMode=yes "$HOST" \
        "sudo tar -xzf - -C '$STAGE'"

  echo "== бэкап текущего каталога"
  ssh_run "sudo rm -rf '$DST.bak-$STAMP' && sudo cp -a '$DST' '$DST.bak-$STAMP' && \
    sudo rm -rf '$DST/src' && sudo cp -a '$STAGE/src' '$DST/src' && \
    sudo install -m 644 '$STAGE/bridge.js' '$DST/bridge.js' && \
    sudo install -m 644 '$STAGE/package.json' '$DST/package.json' && sudo rm -rf '$STAGE' && \
    ls -dt /opt/stacks/tgbridge/app.bak-* | tail -n +4 | xargs -r sudo rm -rf && \
    echo '   файлов в src:' \$(find '$DST/src' -name '*.js' | wc -l)"

  if [ "$NO_RESTART" = 1 ]; then
    echo "== без рестарта (--no-restart)"
  else
    echo "== рестарт контейнера tgbridge"
    TOKEN="$(tr -d '\r\n' < /run/secrets/portainer-token)"
    curl -sS -X POST -H "X-API-Key: $TOKEN" \
      -o /dev/null -w '   restart: %{http_code}\n' \
      'https://infra.offlinenet.io/api/endpoints/3/docker/containers/tgbridge/restart?t=10'
    sleep 6
    curl -sS -H "X-API-Key: $TOKEN" \
      'https://infra.offlinenet.io/api/endpoints/3/docker/containers/tgbridge/logs?stdout=1&stderr=1&tail=5' \
      | tr -d '\000-\010' | tail -4

    # Контейнер мог уйти в crash-loop (так было с package.json в 1.3.0):
    # проверяем, что процесс жив и /health отвечает, иначе — стоп с подсказкой отката.
    echo "== проверка /health"
    HEALTH=""
    for _ in 1 2 3 4 5 6 7 8 9 10; do
      HEALTH="$(ssh_run "sudo docker exec tgbridge node -e 'fetch(\"http://127.0.0.1:8098/health\").then(r=>r.text()).then(t=>process.stdout.write(t)).catch(()=>process.exit(1))'" 2>/dev/null || true)"
      printf '%s' "$HEALTH" | grep -q '"ok":true' && break
      sleep 2
    done
    if printf '%s' "$HEALTH" | grep -q '"ok":true'; then
      echo "   health: $HEALTH"
    else
      echo "ВНИМАНИЕ: /health не отвечает после рестарта. Логи: Portainer → tgbridge." >&2
      echo "Откат: скопировать app.bak-<штамп> в /opt/stacks/tgbridge/app (см. README) и Restart." >&2
      exit 1
    fi
  fi
fi

if [ "$NO_PORTAL" = 0 ]; then
  echo "== страница кода на портале"
  # build.py живёт на хосте (в контейнере агента нет python); дерево то же —
  # /workspace в контейнере смонтирован как /srv/stratum/volume.
  # Новые файлы агент создаёт с umask 077, и хостовый python их не читает —
  # это уже роняло сборку портала на 1.3.0 и снова на 1.4.0.
  chmod -R a+rX "$SRC" "$ROOT/docs" 2>/dev/null || true
  # Путь на хосте: /workspace в контейнере смонтирован как /srv/stratum/volume.
  HOST_ROOT="${ROOT/#\/workspace//srv/stratum/volume}"
  # Коммит берём из дерева, из которого деплоим: worktree на хосте git не видит
  # (его .git указывает в контейнер), и в подвале стояло «—».
  PORTAL_COMMIT="$(git -C "$ROOT" rev-parse --short HEAD 2>/dev/null || echo '')"
  if ssh_run "cd '$HOST_ROOT' && rm -rf /tmp/portal-out && PORTAL_COMMIT='$PORTAL_COMMIT' PORTAL_OUT=/tmp/portal-out python3 docs/portal/build.py && \
      sudo cp -a /opt/stacks/portal/html '/opt/stacks/portal/html.bak-$STAMP' && \
      sudo install -m 644 /tmp/portal-out/*.html /tmp/portal-out/style.css /opt/stacks/portal/html/ && \
      sudo mkdir -p /opt/stacks/portal/html/icons && \
      sudo install -m 644 /tmp/portal-out/icons/* /opt/stacks/portal/html/icons/ && \
      ls -dt /opt/stacks/portal/html.bak-* | tail -n +4 | xargs -r sudo rm -rf && \
      echo -n '   страниц: ' && ls /opt/stacks/portal/html/*.html | wc -l && \
      rm -rf /tmp/portal-out"; then
      echo "   портал обновлён"
  else
      echo "   ВНИМАНИЕ: портал не обновлён (бот задеплоен), повторите: scripts/deploy-tgbridge.sh --no-restart" >&2
  fi
fi

# Запись в журнал деплоя: версия, коммит, бэкап, время и /health известны скрипту,
# переносить их руками больше не нужно. DEPLOY_LOG — для проверки самого скрипта.
LOG="${DEPLOY_LOG:-$ROOT/docs/tgbridge-deploy-log.md}"
if [ "$PORTAL_ONLY" = 0 ] && [ -f "$LOG" ]; then
  ENTRY_VERSION="$(node -e "process.stdout.write(require('$SRC/package.json').version)" 2>/dev/null || echo '?')"
  ENTRY_COMMIT="$(git -C "$ROOT" rev-parse --short HEAD 2>/dev/null || echo '?')"
  ENTRY_BRANCH="$(git -C "$ROOT" rev-parse --abbrev-ref HEAD 2>/dev/null || echo '?')"
  BACKUP_DIR=""
  PREV_VERSION=""
  if [ -d "$DST.bak-$STAMP" ]; then
    BACKUP_DIR="$DST.bak-$STAMP"
    PREV_VERSION="$(node -e "try{process.stdout.write(require('$DST.bak-$STAMP/package.json').version)}catch{}" 2>/dev/null || true)"
  fi
  if node "$ROOT/scripts/deploy-log-entry.js" "$LOG" "$(date -u +%F)" \
      "$(date -u '+%F %H:%M UTC')" "$ENTRY_VERSION" "$ENTRY_COMMIT" "$ENTRY_BRANCH" \
      "$BACKUP_DIR" "$PREV_VERSION" "${HEALTH:-}"; then
    echo "   журнал деплоя обновлён ($LOG) — закоммитьте запись"
  else
    echo "ВНИМАНИЕ: не удалось дописать журнал деплоя — допишите запись вручную." >&2
  fi
fi
