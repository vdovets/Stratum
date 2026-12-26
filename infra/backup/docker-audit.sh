#!/bin/sh
# Аудит безопасности Docker: опасные флаги, дрейф состава и события create.
# Запускается ежедневным check-installed.sh (backup-drift.timer); новых таймеров нет.
# Коды: 0 — чисто; 1 — дрейф/опасный контейнер/новые create-события.
set -u

SNAP=${DOCKER_AUDIT_SNAPSHOT:-/var/lib/stratum/docker-audit-snapshot}
LAST=${DOCKER_AUDIT_LAST:-/var/lib/stratum/docker-audit-last}
ALLOW_SOCK=${DOCKER_AUDIT_ALLOW_SOCK:-"dozzle-socket-proxy beszel-socket-proxy portainer"}
ALLOW_HOSTNET=${DOCKER_AUDIT_ALLOW_HOSTNET:-""}
EVENTS_LAST=${DOCKER_AUDIT_EVENTS_LAST:-1}

drift=0
cur=$(mktemp) || exit 1
cleanup() { rm -f "$cur"; }
trap cleanup EXIT

if ! docker ps -q >/dev/null 2>&1; then
  echo "docker-аудит: Docker недоступен"
  exit 1
fi

# Снимок: имя, образ, privileged, сеть, user, docker.sock, монтирование корня.
docker ps -q | while IFS= read -r id; do
  [ -n "$id" ] || continue
  docker inspect --format '{{.Name}}|{{.Config.Image}}|{{.HostConfig.Privileged}}|{{.HostConfig.NetworkMode}}|{{.Config.User}}|{{range .Mounts}}{{if eq .Destination "/var/run/docker.sock"}}sock={{.Mode}},{{end}}{{end}}|{{range .Mounts}}{{if eq .Source "/"}}rootmount={{.Destination}},{{end}}{{end}}' "$id"
done | sed 's#^/##' | sort > "$cur"

# Явные запреты: сокет только у разрешённых, без privileged/host-network/корня.
while IFS='|' read -r name image priv net user sock rootmnt; do
  [ -n "$name" ] || continue
  case " $ALLOW_SOCK " in
    *" $name "*) ;;
    *) [ -n "$sock" ] && { echo "дрейф: $name монтирует docker.sock"; drift=1; } ;;
  esac
  if [ "$priv" = "true" ]; then
    echo "дрейф: $name privileged=true"
    drift=1
  fi
  if [ "$net" = "host" ]; then
    case " $ALLOW_HOSTNET " in
      *" $name "*) ;;
      *) echo "дрейф: $name network=host"; drift=1 ;;
    esac
  fi
  if [ -n "$rootmnt" ]; then
    echo "дрейф: $name монтирует корень хоста ($rootmnt)"
    drift=1
  fi
done < "$cur"

# Дрейф состава/образов/монтирований относительно прошлого успешного снимка.
if [ -f "$SNAP" ]; then
  if ! diff -u "$SNAP" "$cur" >/tmp/docker-audit-diff.txt 2>/dev/null; then
    echo "дрейф состава контейнеров:"
    sed 's/^/  /' /tmp/docker-audit-diff.txt | head -30
    drift=1
  fi
else
  echo "docker-аудит: baseline создан"
fi

# События create с прошлого прогона (первый прогон — только короткое окно).
now_iso=$(date -u +%Y-%m-%dT%H:%M:%SZ)
if [ -s "$LAST" ]; then
  since_iso=$(cat "$LAST")
else
  since_iso=$(date -u -d "$EVENTS_LAST minute ago" +%Y-%m-%dT%H:%M:%SZ 2>/dev/null || date -u +%Y-%m-%dT%H:%M:%SZ)
fi
events=$(docker events --since "$since_iso" --until "$now_iso" --filter type=container --filter event=create --format '{{.Actor.Attributes.name}} {{.Actor.Attributes.image}}' 2>/dev/null | sort -u)
if [ -n "$events" ]; then
  echo "новые create-события Docker:"
  printf '%s\n' "$events" | sed 's/^/  /'
  drift=1
fi

mkdir -p "$(dirname "$SNAP")" "$(dirname "$LAST")" 2>/dev/null || true
cp "$cur" "$SNAP.tmp" && mv "$SNAP.tmp" "$SNAP"
printf '%s\n' "$now_iso" > "$LAST"

if [ "$drift" -ne 0 ]; then
  echo "docker-аудит: дрейф"
  exit 1
fi
echo "docker-аудит: ок ($(wc -l < "$cur" | tr -d ' ') контейнеров; docker.sock разрешён только: $ALLOW_SOCK)"
exit 0
