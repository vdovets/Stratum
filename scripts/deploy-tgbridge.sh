#!/usr/bin/env bash
# Деплой моста Telegram: projects/tgbridge → /opt/stacks/tgbridge/app
#
# Использование:  scripts/deploy-tgbridge.sh [--skip-smoke] [--no-restart] [--no-portal] [--portal-only] [--allow-same-version]
# Нужен SSH-ключ агента (ops/ssh/id_ed25519_stratum) и токен Portainer в /run/secrets.
#
# Схема: проверка → smoke API → сборка каталога на сервере → бэкап → подмена →
# рестарт → страница кода на портале. Откат — из app.bak-<штамп> (см. README проекта).
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
if [ -f "$ROOT/scripts/lib/script-switch.mjs" ] && command -v node >/dev/null 2>&1; then
  node "$ROOT/scripts/lib/script-switch.mjs" "script:deploy-tgbridge" || exit 2
fi
HOST="${HOST:-agent@82.23.177.216}"
PORT="${PORT:-2222}"
# В worktree нет ops/ssh (ключи не версионируются) — берём их из основного дерева.
GIT_COMMON="$(git -C "$ROOT" rev-parse --path-format=absolute --git-common-dir)"
# Коммит, с которого собран мост: тег обязан лечь именно на него, а не на HEAD
# в момент тега — за время деплоя main успевает уйти вперёд (случай 13.12).
BUILD_COMMIT="$(git -C "$ROOT" rev-parse HEAD)"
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
ALLOW_SAME_VERSION=0
for arg in "$@"; do
  case "$arg" in
    --skip-smoke) SKIP_SMOKE=1 ;;
    --no-restart) NO_RESTART=1 ;;
    --no-portal) NO_PORTAL=1 ;;
    --portal-only) PORTAL_ONLY=1; NO_RESTART=1; SKIP_SMOKE=1 ;;
    --allow-dirty) ALLOW_DIRTY=1 ;;
    --allow-same-version) ALLOW_SAME_VERSION=1 ;;
    *) echo "неизвестный аргумент: $arg" >&2; exit 2 ;;
  esac
done

# Код бота — из origin/main, как сайт и портал: рабочее дерево может содержать
# чужие правки, а прод должен совпадать с влитым коммитом. Скрипт, тесты и tar
# берутся из архива; BUILD_COMMIT — коммит архива, на него ляжет тег релиза.
if [ "$PORTAL_ONLY" = 0 ]; then
  mapfile -t BINFO < <(bash "$ROOT/scripts/build-from-main.sh" "$ROOT")
  BOT_TREE="${BINFO[0]}"
  BUILD_COMMIT="${BINFO[1]}"
  SRC="$BOT_TREE/projects/tgbridge"
  trap 'rm -rf "$BOT_TREE"' EXIT
fi

ssh_run() {
  ssh -p "$PORT" -i "$KEY" -o UserKnownHostsFile="$KNOWN" -o BatchMode=yes "$HOST" "$@"
}

# Событие шины Спирали: факт для панели, а не условие выкладки. Журнал лежит
# в общем томе (--root), поэтому панель видит выкладку из любого дерева.
spiral_event() {
  node "$ROOT/scripts/spiral-event.mjs" emit "$1" --root "$MAIN_ROOT" \
    --session "${DSH_SESSION_ID:-deploy}" "${@:2}" \
    || echo "ВНИМАНИЕ: событие $1 не записано — панель останется без него" >&2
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

# Тег релиза: без него релиз не считается выложенным (правило владельца 13.12).
# Ставим только если коммит уже в origin/main — иначе тег лёг бы на невлитый код.
if [ "$PORTAL_ONLY" = 0 ]; then
  echo "== тег релиза"
  if node "$ROOT/scripts/release-tag.mjs" --project tgbridge --commit "$BUILD_COMMIT" --check >/dev/null 2>&1; then
    node "$ROOT/scripts/release-tag.mjs" --project tgbridge --commit "$BUILD_COMMIT"
  elif git -C "$ROOT" merge-base --is-ancestor "$BUILD_COMMIT" origin/main 2>/dev/null; then
    node "$ROOT/scripts/release-tag.mjs" --project tgbridge --commit "$BUILD_COMMIT" --apply --push \
      || echo "   ВНИМАНИЕ: тег не поставлен — поставьте вручную: scripts/release-tag.mjs --project tgbridge --apply --push" >&2
  else
    echo "   тег не ставлю: HEAD не в origin/main (сначала мерж и выкладка с main)" >&2
  fi
fi

if [ "$NO_PORTAL" = 0 ]; then
  echo "== страница кода на портале (сборка из origin/main)"
  # build.py живёт на хосте (в контейнере агента нет python), поэтому дерево
  # origin/main уезжает туда целиком: сборка не читает рабочее дерево и не тащит
  # незакоммиченный снимок чужой сессии (случай 13.12).
  mapfile -t PINFO < <(bash "$ROOT/scripts/build-from-main.sh" "$ROOT")
  PBUILD="${PINFO[0]}"
  PCOMMIT="${PINFO[1]}"
  PSHORT="$(git -C "$ROOT" rev-parse --short "$PCOMMIT")"
  # Карты портала пересобираются из реестров на каждой выкладке: живая страница
  # не ждёт ручного --write (инструменты, каталог админ-скриптов, правила).
  if [ -f "$PBUILD/scripts/maps-sync.mjs" ]; then
    node "$PBUILD/scripts/maps-sync.mjs" --write >/dev/null
    node "$PBUILD/scripts/maps-sync.mjs" --check >/dev/null
  else
    echo "   ВНИМАНИЕ: maps-sync нет в origin/main — карты не пересобраны" >&2
  fi
  PORTAL_VERSION="$(sed -n "s/^VERSION = '\([^']*\)'.*/\1/p" "$PBUILD/docs/portal/build.py" | head -1)"
  # Версия портала — та же пара с выкладкой: если тег этой версии уже есть,
  # второй раз под тем же номером выкладывать нельзя (иначе непонятно, что живое).
  PORTAL_SKIP=0
  if [ "$ALLOW_SAME_VERSION" != "1" ] && git -C "$ROOT" rev-parse -q --verify "refs/tags/portal-v$PORTAL_VERSION" >/dev/null 2>&1; then
    # Не exit: выкладка моста к этому моменту уже случилась и должна попасть
    # в журнал (13.12 поздний exit съел запись моста в реестре выкладок).
    echo "ВНИМАНИЕ: portal-v$PORTAL_VERSION уже выложен — поднимите VERSION в docs/portal/build.py; портал не трогаю" >&2
    PORTAL_SKIP=1
  fi
  PORTAL_BACKUP="/opt/stacks/portal/html.bak-$STAMP"
  if [ "$PORTAL_SKIP" = 1 ]; then
    PORTAL_FILES=0
  else
  HBUILD="/tmp/build-$STAMP"
  HOUT="/tmp/portal-out-$STAMP"
  tar -C "$PBUILD" -czf - . | ssh -p "$PORT" -i "$KEY" -o UserKnownHostsFile="$KNOWN" -o BatchMode=yes "$HOST" \
      "sudo rm -rf '$HBUILD' '$HOUT' && sudo mkdir -p '$HBUILD' && sudo tar -xzf - -C '$HBUILD' && sudo chown -R agent:agent '$HBUILD' && \
         sudo mkdir -p '$HBUILD/.cache' && sudo chown agent:agent '$HBUILD/.cache' && \
         if sudo test -f /srv/stratum/volume/.cache/host-status.json; then \
           sudo install -o agent -g agent -m 644 /srv/stratum/volume/.cache/host-status.json '$HBUILD/.cache/host-status.json'; \
           echo '   снимок задач: host-status.json из .cache'; \
         else \
           echo '   снимок задач: .cache/host-status.json нет — страница задач будет без статусов'; \
         fi && \
         if sudo test -f /srv/stratum/volume/inbox/duty/ledger.md; then \
           sudo mkdir -p '$HBUILD/inbox/duty' && sudo install -o agent -g agent -m 600 /srv/stratum/volume/inbox/duty/ledger.md '$HBUILD/inbox/duty/ledger.md' && \
           echo '   долги: ledger из inbox (канон)'; \
         else \
           echo '   долги: inbox/duty/ledger.md нет — портал покажет «недоступен»'; \
         fi && \
         if sudo test -d /srv/stratum/volume/.cache/session-claims; then \
           sudo cp -a /srv/stratum/volume/.cache/session-claims '$HBUILD/.cache/session-claims' && \
           sudo chown -R agent:agent '$HBUILD/.cache/session-claims' && \
           echo '   карта сессий: заявки из .cache'; \
         fi && \
         if sudo test -d /srv/stratum/volume/.cache/session-notes; then \
           sudo cp -a /srv/stratum/volume/.cache/session-notes '$HBUILD/.cache/session-notes' && \
           sudo chown -R agent:agent '$HBUILD/.cache/session-notes' && \
           echo '   диалог сессий: заметки из .cache'; \
         fi && \
         if ! sudo test -f /srv/stratum/volume/var/spiral/events.jsonl && sudo test -f /srv/stratum/volume/.cache/spiral/events.jsonl; then \
           sudo mkdir -p /srv/stratum/volume/var/spiral && \
           sudo cp -a /srv/stratum/volume/.cache/spiral/events.jsonl /srv/stratum/volume/var/spiral/events.jsonl && \
           sudo chown -R agent:agent /srv/stratum/volume/var/spiral && \
           echo '   события Спирали: старый журнал перенесён в var/spiral'; \
         fi && \
         if sudo test -d /srv/stratum/volume/var/spiral; then \
           sudo mkdir -p '$HBUILD/var' && \
           sudo cp -a /srv/stratum/volume/var/spiral '$HBUILD/var/spiral' && \
           sudo chown -R agent:agent '$HBUILD/var' && \
           echo '   события Спирали: журнал из var/spiral'; \
         elif sudo test -d /srv/stratum/volume/.cache/spiral; then \
           sudo cp -a /srv/stratum/volume/.cache/spiral '$HBUILD/.cache/spiral' && \
           sudo chown -R agent:agent '$HBUILD/.cache/spiral' && \
           echo '   события Спирали: старый .cache/spiral (миграция в var)'; \
         else \
           echo '   события Спирали: журнала нет — панель будет без событий'; \
         fi && \
         if sudo test -d /srv/stratum/volume/var/norma; then \
           sudo mkdir -p '$HBUILD/var' && \
           sudo cp -a /srv/stratum/volume/var/norma '$HBUILD/var/norma' && \
           sudo chown -R agent:agent '$HBUILD/var' && \
           echo '   норма: замер из var/norma'; \
         else \
           echo '   норма: замеров нет — подблок скажет «замеров ещё не было»'; \
         fi"
  if ssh_run "cd '$HBUILD' && PORTAL_COMMIT='$PSHORT' PORTAL_OUT='$HOUT' python3 docs/portal/build.py && \
      chmod -R a+rX '$HOUT' && \
      sudo rm -rf '$PORTAL_BACKUP' && sudo cp -a /opt/stacks/portal/html '$PORTAL_BACKUP' && \
      ( command -v rsync >/dev/null 2>&1 && sudo rsync -a --delete '$HOUT/' /opt/stacks/portal/html/ || \
        ( sudo find /opt/stacks/portal/html -mindepth 1 -delete && sudo cp -a '$HOUT/.' /opt/stacks/portal/html/ ) ) && \
      ls -dt /opt/stacks/portal/html.bak-* | tail -n +4 | xargs -r sudo rm -rf && \
      echo -n '   файлов: ' && sudo find /opt/stacks/portal/html -type f | wc -l && \
      sudo rm -rf '$HBUILD' '$HOUT'"; then
    echo "   портал обновлён"
    PORTAL_FILES="$(ssh_run "sudo find /opt/stacks/portal/html -type f | wc -l" | tr -d ' ')"
    spiral_event deploy.ok \
      --field target=portal \
      --field version="${PORTAL_VERSION:-?}" \
      --field commit="$PSHORT" \
      --field backup="$PORTAL_BACKUP" \
      --field files="${PORTAL_FILES:-0}" \
      --field result=ok
    if [ "$ALLOW_SAME_VERSION" = "1" ]; then
      echo "   тег portal-v$PORTAL_VERSION не двигаю: повторная выкладка статусов с той же версией (--allow-same-version)"
    elif node "$ROOT/scripts/release-tag.mjs" --project portal --version "$PORTAL_VERSION" --commit "$PCOMMIT" --check >/dev/null 2>&1; then
      :
    else
      node "$ROOT/scripts/release-tag.mjs" --project portal --version "$PORTAL_VERSION" --commit "$PCOMMIT" --apply --push \
        || echo "   ВНИМАНИЕ: тег портала не поставлен — scripts/release-tag.mjs --project portal --apply --push" >&2
    fi
  else
    echo "   ВНИМАНИЕ: портал не обновлён (бот задеплоен), повторите: scripts/deploy-tgbridge.sh --no-restart" >&2
    PORTAL_FILES=0
  fi
  rm -rf "$PBUILD"
  fi
fi

# Запись в журнал деплоя: версия, коммит, бэкап, время и /health известны скрипту,
# переносить их руками больше не нужно. DEPLOY_LOG — для проверки самого скрипта.
# С 13.12 запись идёт в .cache: файл в дереве оставлял /workspace грязным
# после каждой выкладки (тот же класс, что host-status.json).
LOG="${DEPLOY_LOG:-$ROOT/.cache/tgbridge-deploy-log.md}"
mkdir -p "$(dirname "$LOG")"
if [ "$PORTAL_ONLY" = 0 ]; then
  [ -f "$LOG" ] || printf "# Журнал выкладок моста (в git не хранится; историю переносим PR-ом)

" > "$LOG"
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

# JSONL-реестр выкладок (вне git, /opt/stacks/journal): одна строка на компонент.
# Старый markdown-журнал выше остаётся документом для людей; он не источник данных.
J_COMMIT="${BUILD_COMMIT:0:7}"
if [ "$PORTAL_ONLY" = 0 ]; then
  BOT_VERSION="$(node -e "process.stdout.write(require('$SRC/package.json').version)" 2>/dev/null || echo '?')"
  BOT_FILES="$(ssh_run "sudo find '$DST/src' -name '*.js' | wc -l" 2>/dev/null | tr -d ' ')"
  bash "$ROOT/scripts/deploy-journal.sh" tgbridge "$J_COMMIT" "$BOT_VERSION" \
    "${BOT_FILES:-0}" "$DST.bak-$STAMP" ok \
    || echo "ВНИМАНИЕ: реестр выкладок не записан" >&2
  if [ "$NO_RESTART" = 0 ]; then
    spiral_event deploy.ok \
      --field target=tgbridge \
      --field version="${BOT_VERSION:-?}" \
      --field commit="$J_COMMIT" \
      --field backup="$DST.bak-$STAMP" \
      --field files="${BOT_FILES:-0}" \
      --field result=ok
  else
    echo "   событие deploy.ok не пишу: --no-restart, /health не проверен" >&2
  fi
fi
if [ "$NO_PORTAL" = 0 ] && [ -n "${PORTAL_VERSION:-}" ] && [ "${PORTAL_SKIP:-0}" = 0 ]; then
  bash "$ROOT/scripts/deploy-journal.sh" portal "${PSHORT:-$J_COMMIT}" "${PORTAL_VERSION:-?}" \
    "${PORTAL_FILES:-0}" "${PORTAL_BACKUP:-}" \
    "$([ "${PORTAL_FILES:-0}" -gt 0 ] && echo ok || echo failed)" \
    || echo "ВНИМАНИЕ: реестр выкладок не записан" >&2
fi
if [ "$PORTAL_ONLY" = 1 ] && [ "${PORTAL_SKIP:-0}" = 1 ]; then
  echo "портал не трогал: версия ${PORTAL_VERSION:-?} уже выложена" >&2
  exit 0
fi
if [ "$PORTAL_ONLY" = 1 ] && [ "${PORTAL_FILES:-0}" = 0 ]; then
  echo "Деплой портала не удался — код 1" >&2
  exit 1
fi

# Живая проверка страниц портала: 200 или 401 (Access List) — норма; 5xx/таймаут — провал.
if [ "$NO_PORTAL" = 0 ] && [ -n "${PORTAL_VERSION:-}" ] && [ "${PORTAL_SKIP:-0}" = 0 ]; then
  echo "== живая проверка страниц портала (portal-live-check)"
  if ! node "$ROOT/scripts/portal-live-check.mjs" --internal; then
    echo "ошибка: живая проверка страниц портала не прошла (portal-live-check)" >&2
    exit 1
  fi
fi
