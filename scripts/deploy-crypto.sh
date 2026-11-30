#!/usr/bin/env bash
# Deploy the crypto stack: build the collector image on the host and update the
# Portainer stack. Run from the agent container (needs SSH key + Portainer token).
#
# Usage:
#   scripts/deploy-crypto.sh --check     # verify access, change nothing
#   scripts/deploy-crypto.sh [version]   # build + deploy (version defaults to package.json)
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
HOST="${CRYPTO_HOST:-82.23.177.216}"
PORT="${CRYPTO_SSH_PORT:-2222}"
SSH_KEY="${CRYPTO_SSH_KEY:-$ROOT/ops/ssh/id_ed25519_stratum}"
KNOWN_HOSTS="${CRYPTO_KNOWN_HOSTS:-$ROOT/ops/ssh/known_hosts}"
PORTAINER_URL="${PORTAINER_URL:-http://portainer:9000}"
PORTAINER_TOKEN_FILE="${PORTAINER_TOKEN_FILE:-/run/secrets/portainer-token}"
STACK_NAME="crypto"
IMAGE="stratum/crypto-collector"

MODE="deploy"
if [[ "${1:-}" == "--check" ]]; then
    MODE="check"
    shift
fi

TAG="${1:-$(node -p "require('$ROOT/projects/crypto-collector/package.json').version")}"
if [[ ! "$TAG" =~ ^[A-Za-z0-9._-]+$ ]]; then
    echo "invalid image tag: $TAG" >&2
    exit 1
fi

[[ -f "$SSH_KEY" ]] || { echo "ssh key not found: $SSH_KEY" >&2; exit 1; }
[[ -f "$PORTAINER_TOKEN_FILE" ]] || { echo "portainer token not found: $PORTAINER_TOKEN_FILE" >&2; exit 1; }

TOKEN="$(cat "$PORTAINER_TOKEN_FILE")"
SSH=(ssh -p "$PORT" -o BatchMode=yes -o ConnectTimeout=15 -o UserKnownHostsFile="$KNOWN_HOSTS" -i "$SSH_KEY" "agent@$HOST")

log() { printf '%s %s\n' "$(date -u +%H:%M:%S)" "$*"; }
api() { curl -sS --fail-with-body -H "X-API-Key: $TOKEN" "$@"; }

endpoint_id() {
    api "$PORTAINER_URL/api/endpoints" | node -e '
        let data = "";
        process.stdin.on("data", (chunk) => (data += chunk));
        process.stdin.on("end", () => {
            const list = JSON.parse(data);
            const local = list.find((item) => item.Name === "local") ?? list[0];
            if (!local) process.exit(1);
            process.stdout.write(String(local.Id));
        });
    '
}

stack_id() {
    api "$PORTAINER_URL/api/stacks" | node -e '
        let data = "";
        process.stdin.on("data", (chunk) => (data += chunk));
        process.stdin.on("end", () => {
            const list = JSON.parse(data);
            const stack = list.find((item) => item.Name === "crypto");
            process.stdout.write(stack ? String(stack.Id) : "");
        });
    '
}

payload() {
    local mode="$1"
    node -e '
        const mode = process.argv[1];
        let content = "";
        process.stdin.on("data", (chunk) => (content += chunk));
        process.stdin.on("end", () => {
            const body = mode === "create"
                ? { name: "crypto", stackFileContent: content, env: [] }
                : { stackFileContent: content, env: [], prune: false, pullImage: false };
            process.stdout.write(JSON.stringify(body));
        });
    ' "$mode"
}

log "host: $HOST:$PORT, image: $IMAGE:$TAG"

if ! "${SSH[@]}" 'hostname' >/dev/null 2>&1; then
    echo "cannot ssh to $HOST:$PORT" >&2
    exit 1
fi
log "ssh: ok"

ENDPOINT="$(endpoint_id)"
if [[ -z "$ENDPOINT" ]]; then
    echo "cannot determine Portainer endpoint" >&2
    exit 1
fi
EXISTING_STACK="$(stack_id)"
log "portainer: endpoint $ENDPOINT, stack ${EXISTING_STACK:-absent}"

if [[ "$MODE" == "check" ]]; then
    "${SSH[@]}" 'sudo -n docker image ls --format "{{.Repository}}:{{.Tag}}" | grep -c "^stratum/crypto-collector:" || true' \
        | sed 's/^/local image tags: /'
    log "check finished, nothing changed"
    exit 0
fi

# 1. Directories, ownership and secrets (created once, never printed).
log "preparing directories and secrets"
"${SSH[@]}" 'sudo -n sh -s' <<'REMOTE'
set -eu
mkdir -p /opt/stacks/crypto/app /opt/stacks/crypto/secrets /opt/stacks/crypto/backup \
         /opt/stacks/crypto/grafana /srv/crypto/pgdata /srv/crypto/grafana

for name in postgres_password collector_password grafana_password grafana_admin_password; do
    file="/opt/stacks/crypto/secrets/$name"
    if [ ! -s "$file" ]; then
        umask 077
        openssl rand -hex 24 > "$file"
    fi
    chmod 600 "$file"
done

# TimescaleDB (alpine) runs as postgres uid 70; Grafana as uid 472.
if [ -z "$(ls -A /srv/crypto/pgdata 2>/dev/null || true)" ]; then
    chown 70:70 /srv/crypto/pgdata
    chmod 700 /srv/crypto/pgdata
fi
chown -R 472:472 /srv/crypto/grafana
chmod 750 /srv/crypto/grafana
REMOTE

# 2. Source code and deployment files.
log "syncing sources"
tar -C "$ROOT/projects/crypto-collector" --exclude node_modules --exclude dist --exclude .git -czf - . \
    | "${SSH[@]}" 'sudo -n tar -xzf - -C /opt/stacks/crypto/app'

tar -C "$ROOT/infra/crypto" -czf - docker-compose.yml config.yml grafana README.md \
    | "${SSH[@]}" 'sudo -n tar -xzf - -C /opt/stacks/crypto'

# 3. Image build on the host (build logs go to stderr via ssh).
log "building $IMAGE:$TAG"
"${SSH[@]}" "sudo -n docker build -t '$IMAGE:$TAG' /opt/stacks/crypto/app"

# 4. Render the compose with the new tag and push it to Portainer.
COMPOSE_CONTENT="$(sed "s|$IMAGE:[A-Za-z0-9._-]*|$IMAGE:$TAG|g" "$ROOT/infra/crypto/docker-compose.yml")"
if ! printf '%s' "$COMPOSE_CONTENT" | grep -q "$IMAGE:$TAG"; then
    echo "compose render failed: tag not found" >&2
    exit 1
fi

if [[ -n "$EXISTING_STACK" ]]; then
    log "updating stack $STACK_NAME (id $EXISTING_STACK)"
    printf '%s' "$COMPOSE_CONTENT" | payload update > /tmp/crypto-stack-payload.json
    api -X PUT "$PORTAINER_URL/api/stacks/$EXISTING_STACK?endpointId=$ENDPOINT" \
        -H 'Content-Type: application/json' --data @/tmp/crypto-stack-payload.json > /dev/null
else
    log "creating stack $STACK_NAME"
    printf '%s' "$COMPOSE_CONTENT" | payload create > /tmp/crypto-stack-payload.json
    api -X POST "$PORTAINER_URL/api/stacks?type=2&method=string&endpointId=$ENDPOINT" \
        -H 'Content-Type: application/json' --data @/tmp/crypto-stack-payload.json > /dev/null
fi
rm -f /tmp/crypto-stack-payload.json

# 5. Host units: daily pg_dump before restic.
log "installing dump units"
"${SSH[@]}" 'sudo -n mkdir -p /tmp/crypto-units-new'
tar -C "$ROOT/infra/crypto/host" -czf - crypto-dump.sh crypto-dump.service crypto-dump.timer \
    | "${SSH[@]}" 'sudo -n tar -xzf - -C /tmp/crypto-units-new'
"${SSH[@]}" 'sudo -n install -m 755 /tmp/crypto-units-new/crypto-dump.sh /usr/local/bin/crypto-dump.sh && \
    sudo -n install -m 644 /tmp/crypto-units-new/crypto-dump.service /etc/systemd/system/crypto-dump.service && \
    sudo -n install -m 644 /tmp/crypto-units-new/crypto-dump.timer /etc/systemd/system/crypto-dump.timer && \
    sudo -n systemctl daemon-reload && \
    sudo -n systemctl enable --now crypto-dump.timer'

log "deployed $TAG"
log "next: check /api/stacks/$STACK_NAME in Portainer and http://crypto-collector:8080/readyz from the proxy network"
