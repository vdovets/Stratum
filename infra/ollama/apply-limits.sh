#!/bin/sh
# Лимиты Ollama без пересоздания контейнера: 4 ядра из 6, своп запрещён.
#
# Зачем: 13.12 сборка индекса заняла все 6 vCPU (load 8.0), а контейнеру dsh
# нужны ядра для агента и бота. Пересоздание стека обрывает текущий запрос,
# а `docker update` меняет NanoCpus на живом контейнере.
#
# Запускать на хосте: sudo /srv/stratum/volume/infra/ollama/apply-limits.sh
# Стековые значения (те же) — infra/ollama/docker-compose.yml: при пересоздании
# стека лимиты возьмутся из файла, этот скрипт станет не нужен.
set -eu

NAME=${NAME:-ollama}
CPUS=${CPUS:-4}
MEM=${MEM:-3g}

show() {
  docker inspect "$NAME" --format \
    'cpus={{.HostConfig.NanoCpus}} memory={{.HostConfig.Memory}} swap={{.HostConfig.MemorySwap}}'
}

echo "== до:"
show
docker update --cpus "$CPUS" --memory "$MEM" --memory-swap "$MEM" "$NAME" >/dev/null
echo "== после:"
show
echo "== проверка (CPU% контейнера за 1 с):"
docker stats --no-stream --format '{{.Name}} cpu={{.CPUPerc}} mem={{.MemUsage}}' "$NAME"
